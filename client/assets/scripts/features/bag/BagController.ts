/**
 * 背包协议控制器，接收统一快照并交给 BagModel 提交库存，通知背包和详情页刷新。
 * 碎片合成、自选兑换与随机开箱由这里提交，真实回执交给通用奖励队列，库存始终由快照更新。
 */
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { GlobalEvent } from "../../kernel/framework/GlobalEvent";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import { Protocol } from "../../game/protocol/Protocol";
import type { ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { ProtocolStateUtils, STATE_PROTOCOLS } from "../../game/protocol/ProtocolStateUtils";
import type { AccountOperations } from "../account/AccountOperations";
import type { RewardBinding } from "../reward/RewardBinding";
import type { RewardNotice } from "../reward/data/RewardNoticeData";
import { BagModel } from "./BagModel";
import { BagEvent } from "./utils/BagEvent";
import type { BagChangeReason } from "./data/BagEventData";
import type { BagChoiceCommand, BagChoiceReceipt } from "./data/BagChoiceData";
import type { BagChangeSet } from "./data/BagChangeSet";
import type { BagState } from "./data/BagState";

/** 已完成协议格式校验的合成回执，含原选择和服务端实际发放明细。 */
interface FragmentCombineReceipt {
    readonly itemId: number;
    readonly quantity: number;
    readonly receiptId: string;
    readonly assetRevision: number;
    readonly actual: unknown;
}

/** 开箱使用当前堆叠的配置 ID，重放保留原编号和开箱数量。 */
interface BagRandomBoxCommand {
    readonly itemId: number;
    readonly count: number;
    readonly requestId: string;
}

type BagBoxCommand =
    | { readonly protocol: typeof Protocol.BAG_CHOICE_USE; readonly body: BagChoiceCommand }
    | { readonly protocol: typeof Protocol.BAG_RANDOM_BOX_USE; readonly body: BagRandomBoxCommand };

type BagOperations = Pick<AccountOperations, "send"> & Partial<Pick<AccountOperations, "deliver">>;
type BagRewards = Pick<RewardBinding, "restoreActual"> & Partial<Pick<RewardBinding, "restore">>;

export class BagController extends BaseController {
    /** 应用唯一背包入口，与窗口生命周期无关。 */
    static readonly instance = new BagController(BagModel.instance);

    /** 应用装配的认证请求入口；仅展示背包的环境可省略，销毁时清空。 */
    private operations: BagOperations | null = null;
    /** 已确认的回执交给应用共用的奖励队列，等待对应快照后展示。 */
    private rewards: BagRewards | null = null;
    /** 礼盒命令跨关窗保留，同角色自动重连时按原编号重放。 */
    private readonly boxUse = new SerialRequestGate<BagBoxCommand>();

    /** 注入唯一库存 Model，构造时不联网。
     * @param model 应用持有的唯一库存，控制器只提交服务端确认的数据。 */
    constructor(private readonly model: BagModel) {
        super();
    }

    /** 接入应用的角色请求与奖励队列，供背包窗口提交实际操作。 */
    public configure(operations: BagOperations, rewards: BagRewards): void {
        this.operations = operations;
        this.rewards = rewards;
    }

    /** 当前模块可以受理合成请求时为 true，库存、等级和容量由服务端决定。 */
    public get canComposeHeroPieces(): boolean {
        return this.isInitialized && this.operations !== null;
    }

    public get boxBusy(): boolean {
        return this.boxUse.busy;
    }

    public get canUseBox(): boolean {
        return this.isInitialized && !!this.operations?.deliver && !!this.rewards?.restore;
    }

    /** 一次兑换一盒，提交旧表选项编号。 */
    public useChoice(itemId: number, optionIndex: number): string | null {
        return this.queueBox({
            protocol: Protocol.BAG_CHOICE_USE,
            body: { itemId, quantity: 1, optionIndex, requestId: RequestIdUtils.create() },
        });
    }

    /** 使用当前堆叠中的指定数量，实际开奖与库存扣减由服务端处理。 */
    public useRandomBox(itemId: number, count: number): string | null {
        return this.queueBox({
            protocol: Protocol.BAG_RANDOM_BOX_USE,
            body: { itemId, count, requestId: RequestIdUtils.create() },
        });
    }

    /** 同一时刻只交付一笔礼盒请求。 */
    private queueBox(command: BagBoxCommand): string | null {
        if (!this.canUseBox || !this.boxUse.enqueue(command)) {
            return null;
        }
        this.sendBox();
        this.emit(BagEvent.BoxUseChanged, undefined);
        return command.body.requestId;
    }

    /** 断线后保留原命令，鉴权快照交付后重发。 */
    private sendBox(): void {
        const command = this.boxUse.pending;
        const operations = this.operations;
        if (!command || !operations?.deliver || !this.boxUse.begin()) {
            return;
        }
        void operations.deliver(command.protocol, command.body, frame => {
            if (this.boxUse.pending === command) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => this.onBoxFailed(command, error));
    }

    /** 自选回执还关联原来的物品、数量和选项。 */
    private onChoiceReceipt(receipt: BagChoiceReceipt): void {
        const command = this.boxUse.pending;
        if (command?.protocol !== Protocol.BAG_CHOICE_USE || !this.boxUse.inFlight) {
            return;
        }
        if (receipt.itemId !== command.body.itemId || receipt.quantity !== command.body.quantity
            || receipt.optionIndex !== command.body.optionIndex) {
            this.onBoxFailed(command, new SocketFailure("INVALID_MESSAGE"));
            return;
        }
        this.onBoxReward(command.protocol, receipt.rewards);
    }

    /** 只交付本次命令的实际结果，实时通知与回执共用发奖队列。 */
    private onBoxReward(protocol: BagBoxCommand["protocol"], notice: RewardNotice): void {
        const command = this.boxUse.pending;
        if (command?.protocol !== protocol || !this.boxUse.inFlight) {
            return;
        }
        if (notice.requestId !== command.body.requestId) {
            this.onBoxFailed(command, new SocketFailure("INVALID_MESSAGE"));
            return;
        }
        this.boxUse.complete();
        this.emit(BagEvent.BoxUseChanged, command.body.requestId);
        try {
            this.rewards?.restore?.(notice);
        } catch (error) {
            GlobalLog.shared.classified("MODULE", "warn", "BagController", "交付礼盒奖励失败：" + String(error));
        }
    }

    /** 明确拒绝后允许重试；连接中断保留命令并等待鉴权。 */
    private onBoxFailed(command: BagBoxCommand, error: unknown): void {
        if (this.boxUse.pending !== command) {
            return;
        }
        const failure = error instanceof SocketFailure ? error : null;
        const interrupted = failure?.interrupted === true;
        this.boxUse.fail(true, interrupted);
        this.emit(BagEvent.BoxUseChanged, undefined);
        if (failure?.unauthorized) {
            return;
        }
        const i18n = GlobalI18n.instance;
        const choice = command.protocol === Protocol.BAG_CHOICE_USE;
        const message = interrupted ? i18n.t(choice ? "bag.choicePending" : "bag.randomBoxPending")
            : failure && failure.code !== "INVALID_MESSAGE" ? failure.message
                : i18n.t(choice ? "bag.choiceFailed" : "bag.randomBoxFailed");
        GlobalUI.instance.toast(message);
    }

    /** 发送玩家选定的碎片和合成次数，回包与本次选择一致时才交给奖励窗。 */
    public composeHeroPieces(itemId: number, quantity: number): void {
        if (!this.operations || !this.isInitialized) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("bag.noShardCombine"));
            return;
        }
        this.operations.send(this, Protocol.HERO_FRAGMENT_COMBINE, { itemId, quantity }, this.onComposeFailed, data => {
            const receipt = data as FragmentCombineReceipt;
            if (receipt.itemId !== itemId || receipt.quantity !== quantity) {
                throw new Error("碎片合成回执与请求不符");
            }
        });
    }

    /** 合成失败时显示服务端原因，断线时提示玩家等待背包同步。 */
    private onComposeFailed(error: unknown): void {
        const message = error instanceof SocketFailure && error.interrupted
            ? GlobalI18n.instance.t("bag.composePending")
            : error instanceof Error ? error.message : GlobalI18n.instance.t("bag.composeFailed");
        GlobalUI.instance.toast(message);
    }

    /** 只声明模块处理的真实消息；网络身份与版本由应用统一检查。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            ...STATE_PROTOCOLS, Protocol.HERO_FRAGMENT_COMBINE, Protocol.BAG_CHOICE_USE, Protocol.BAG_RANDOM_BOX_USE,
        ]));
        this.resetSession();
    }

    /** 换号或退出时清空旧库存与在途兑换，不触发查询。 */
    protected onResetSession(): void {
        this.boxUse.reset();
        this.emit(BagEvent.BoxUseChanged, undefined);
        const previous = this.model.snapshot;
        const changes = this.isInitialized ? this.model.reset() : this.model.dispose();
        this.notify(changes, "session-reset", previous);
    }

    /** 将库存快照交给 Model，合成成功回执交给通用奖励展示。 */
    onNotify(protocol: ProtocolName, data: unknown): void {
        switch (protocol) {
            case Protocol.SESSION_LOGIN:
            case Protocol.SESSION_AUTHENTICATE:
            case Protocol.STATE_CHANGED:
                this.onInventoryState(protocol, data);
                if (protocol === Protocol.SESSION_AUTHENTICATE) {
                    this.sendBox();
                }
                break;
            case Protocol.BAG_CHOICE_USE:
                this.onChoiceReceipt(data as BagChoiceReceipt);
                break;
            case Protocol.BAG_RANDOM_BOX_USE:
                this.onBoxReward(protocol, (data as { notice: RewardNotice }).notice);
                break;
            case Protocol.HERO_FRAGMENT_COMBINE: {
                const receipt = data as FragmentCombineReceipt;
                this.rewards?.restoreActual(receipt.receiptId, receipt.assetRevision, receipt.actual);
                break;
            }
            default:
                // 路由会拒绝非法回包；模块仅忽略不属于自身的通知，不触碰Model。
                GlobalLog.shared.warnOnce("MODULE", "BagController", "UNHANDLED_PROTOCOL:" + protocol,
                    "背包未登记协议：" + protocol + "；已忽略，未更新数据");
                return;
        }
    }

    /** 应用卸载背包时释放认证通道与奖励队列引用。 */
    protected onDispose(): void {
        this.operations = null;
        this.rewards = null;
    }

    /** 同帧提交普通库存、期限及精灵实例；首次不播放获得演出，未知精灵能力不伪装成空库存。 */
    private onInventoryState(protocol: ProtocolName, data: unknown): void {
        const state = ProtocolStateUtils.statePayload(protocol, data);
        const previous = this.model.snapshot;
        const changes = this.model.replaceAll(state.inventory, state.timedInventory, state.spiritInventory);
        this.notify(changes, protocol === Protocol.STATE_CHANGED ? "unknown" : "initial-sync", previous);
    }

    /** Model 完成提交后通知状态/增删改及汇总；首次同步不触发获得物品演出。 */
    private notify(changes: BagChangeSet | null, reason: BagChangeReason, previous: BagState): void {
        GlobalEvent.batchNotifications(() => {
            const state = this.model.snapshot;
            if (reason === "session-reset" || previous.status !== state.status || previous.synced !== state.synced) {
                this.emit(BagEvent.BagSyncStateChanged, Object.freeze({
                    revision: state.revision,
                    status: state.status, synced: state.synced
                }));
            }
            // 每个已接纳版本均刷新汇总，期限列表或实例身份变化也必须可见。
            if (changes) {
                const update = Object.freeze({ ...changes, reason: changes.initialSync ? "initial-sync" : reason });
                const header = { revision: update.revision, reason: update.reason };
                if (update.added.length) this.emit(BagEvent.BagAdd, Object.freeze({ ...header, added: update.added }));
                if (update.removed.length) this.emit(BagEvent.BagRemove, Object.freeze({
                    ...header,
                    removed: update.removed
                }));
                if (update.quantityChanged.length) this.emit(BagEvent.BagQuantityChanged, Object.freeze({
                    ...header,
                    quantityChanged: update.quantityChanged
                }));
                this.emit(BagEvent.BagUpdate, update);
            }
        });
    }
}
