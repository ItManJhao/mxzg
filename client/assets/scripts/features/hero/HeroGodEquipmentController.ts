/**
 * 英雄神装操作由共用认证通道发送。穿卸、探宝、商城、洗炼和回收的实际结果只写服务端，
 * 回包结束按钮等待，持有实例与每日状态由统一快照刷新。
 */
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import type { RewardNotice } from "../reward/data/RewardNoticeData";
import type { GodEquipmentAmount } from "./data/HeroUtilityData";
import { BaseController } from "../../kernel/framework/BaseController";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import { BagItemCatalog } from "../bag/utils/BagItemCatalog";
import type { HeroRosterModel } from "./HeroRosterModel";
import { HeroGodEquipmentUtils } from "./utils/HeroGodEquipmentUtils";
import { HeroEvent } from "./utils/HeroEvent";

/** 一次穿戴或卸下的真实选择，换装同时核对已见槽位实例。 */
interface GodEquipmentChange {
    readonly heroId: string;
    readonly slot: number;
    readonly action: "EQUIP" | "UNEQUIP";
    readonly instanceId: string;
    readonly expectedInstanceId?: string;
}

/** 探宝真实扣钻和到账摘要，用于本次反馈。 */
interface GodEquipmentDrawReceipt {
    readonly count: number;
    readonly diamondsPaid: number;
    readonly rewards: readonly { templateId: number; quantity: number }[];
}

/** 商城确认和成功回包共用的请求参数。 */
interface GodEquipmentShopBuy {
    readonly productId: number;
    readonly count: number;
    readonly resetAt: number;
}

type ImproveCommand = {
    name: typeof Protocol.HERO_GOD_EQUIPMENT_WASH | typeof Protocol.HERO_GOD_EQUIPMENT_WASH_SAVE
        | typeof Protocol.HERO_GOD_EQUIPMENT_RECYCLE;
    body: { requestId: string } & ({ instanceId: string; lockSorts: number[] }
        | { instanceId: string; expectedCandidateRevision: number } | { instanceIds: string[] });
};

interface ImproveReceipt {
    requestId: string;
    roleId: string;
    assetRevision: number;
    rewards?: readonly GodEquipmentAmount[];
}

const improveErrors: Record<string, string> = {
    BUSY: "login.failure.BUSY",
    NOT_ENOUGH_GOLD: "socket.failure.INSUFFICIENT_GOLD",
    NOT_ENOUGH_DIAMONDS: "socket.failure.SUMMON_DIAMONDS_INSUFFICIENT",
    GOD_EQUIPMENT_WASH_MAX_LEVEL: "heroGrowth.god.washCapped",
    GOD_EQUIPMENT_WASH_UNAVAILABLE: "heroGrowth.god.washUnavailable",
    GOD_EQUIPMENT_WASH_INSUFFICIENT: "heroGrowth.god.washInsufficient",
    GOD_EQUIPMENT_WASH_EMPTY: "heroGrowth.god.washStale",
    GOD_EQUIPMENT_WASH_STALE: "heroGrowth.god.washStale",
    GOD_EQUIPMENT_RECYCLE_WORN: "heroGrowth.god.changed",
    GOD_EQUIPMENT_NOT_FOUND: "heroGrowth.god.changed",
};

export class HeroGodEquipmentController extends BaseController {
    /** 英雄详情和神装选择共用的单一协议入口。 */
    public static readonly instance = new HeroGodEquipmentController();
    /** 应用装配的认证长连接，销毁时解除。 */
    private operations: Pick<AccountOperations, "send" | "deliver" | "refreshSnapshot"> | null = null;
    /** 唯一英雄名册与神装状态，选择及卸下不会读缓存副本。 */
    private roster: HeroRosterModel | null = null;
    /** 唯一角色状态，用于展示真实解锁等级，销毁时解除。 */
    private account: AccountModel | null = null;
    /** 穿卸、探宝或商城在途为 true；回包、失败或账号重置后解除。 */
    private waiting = false;
    private readonly improve = new SerialRequestGate<ImproveCommand>();
    private readRevision!: () => number;
    private restore!: (notice: RewardNotice) => void;
    private awaiting: ImproveReceipt | null = null;
    private recovery?: ReturnType<typeof setTimeout>;

    /** 让按钮避免重复提交。 */
    public get busy(): boolean {
        return this.waiting || this.improve.busy;
    }

    /** 注入共享账号、角色及英雄资产状态。 */
    public configure(operations: Pick<AccountOperations, "send" | "deliver" | "refreshSnapshot">, model: HeroRosterModel,
        account: AccountModel, readRevision: () => number, restore: (notice: RewardNotice) => void): void {
        this.readRevision = readRevision;
        this.restore = restore;
        this.operations = operations;
        this.roster = model;
        this.account = account;
    }

    /** 读取真实解锁状态；只传星级时会额外检查英雄穿戴门槛。 */
    public gate(star?: number): string | null {
        const state = this.roster?.snapshot.godEquipment;
        const role = this.account?.snapshot.role;
        if (!state || !role) {
            return GlobalI18n.instance.t("heroGrowth.god.pending");
        }
        return HeroGodEquipmentUtils.gate(state, role.level, star);
    }

    /** 登记神装、探宝及商店的成功消息。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.HERO_GOD_EQUIPMENT_CHANGE,
            Protocol.HERO_GOD_EQUIPMENT_DRAW,
            Protocol.HERO_GOD_EQUIPMENT_SHOP_BUY,
            Protocol.HERO_GOD_EQUIPMENT_WASH,
            Protocol.HERO_GOD_EQUIPMENT_WASH_SAVE,
            Protocol.HERO_GOD_EQUIPMENT_RECYCLE,
        ]));
    }

    /** 提交背包里的真实同位置神装，旧已穿实例随意图一起提交。 */
    public wear(heroId: string, slot: number, itemId: string): void {
        const state = this.roster?.snapshot.godEquipment;
        if (!HeroGodEquipmentUtils.candidates(state, slot).some(item => item.instanceId === itemId)) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("heroGrowth.god.changed"));
            return;
        }
        const expected = HeroGodEquipmentUtils.worn(state, heroId, slot);
        this.change({ heroId, slot, action: "EQUIP", instanceId: itemId, expectedInstanceId: expected?.instanceId });
    }

    /** 提交当前已穿实例，服务器重新检查关联后返还到同一背包。 */
    public remove(heroId: string, slot: number): void {
        const current = HeroGodEquipmentUtils.worn(this.roster?.snapshot.godEquipment, heroId, slot);
        if (!current) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("heroGrowth.god.emptySlot"));
            return;
        }
        this.change({ heroId, slot, action: "UNEQUIP", instanceId: current.instanceId });
    }

    /** 总价由界面确认后发送，0 表示本次只允许免费或消耗道具。 */
    public draw(count: 1 | 10, maxDiamonds: number): void {
        if (!this.operations || this.busy) {
            return;
        }
        this.setWaiting(true);
        this.operations.send(this, Protocol.HERO_GOD_EQUIPMENT_DRAW, { count, maxDiamonds },
            error => this.onFailure(error), value => {
                const receipt = value as GodEquipmentDrawReceipt;
                if (receipt.count !== count || receipt.diamondsPaid > maxDiamonds) {
                    throw new Error("神装探宝回包与本次支付意图不符");
                }
            });
    }

    /** 商城仅提交真实商品、份数及玩家所见的自然日周期。 */
    public buy(productId: number, count: number, resetAt: number): void {
        if (!this.operations || this.busy) {
            return;
        }
        this.setWaiting(true);
        this.operations.send(this, Protocol.HERO_GOD_EQUIPMENT_SHOP_BUY, { productId, count, resetAt },
            error => this.onFailure(error), value => {
                const receipt = value as GodEquipmentShopBuy & { purchased: number };
                if (receipt.productId !== productId || receipt.count !== count || receipt.resetAt !== resetAt
                        || !Number.isSafeInteger(receipt.purchased) || receipt.purchased < count) {
                    throw new Error("神装商城回包与本次购买不符");
                }
            });
    }

    /** 固定本次锁位和请求号，断线时不重新取界面上已改变的勾选。 */
    public wash(instanceId: string, lockSorts: readonly number[]): void {
        this.submit({ name: Protocol.HERO_GOD_EQUIPMENT_WASH,
            body: { requestId: RequestIdUtils.create(), instanceId, lockSorts: [...lockSorts] } });
    }

    /** 提交用户看到的候选版本，防止较早的确认框覆盖新候选。 */
    public saveWash(instanceId: string, expectedCandidateRevision: number): void {
        this.submit({ name: Protocol.HERO_GOD_EQUIPMENT_WASH_SAVE,
            body: { requestId: RequestIdUtils.create(), instanceId, expectedCandidateRevision } });
    }

    /** 保留确认页的整批实例，禁止按刷新后的背包重新筛一次。 */
    public recycle(instanceIds: readonly string[]): void {
        this.submit({ name: Protocol.HERO_GOD_EQUIPMENT_RECYCLE,
            body: { requestId: RequestIdUtils.create(), instanceIds: [...instanceIds] } });
    }

    private submit(command: ImproveCommand): void {
        if (!this.operations || this.busy || !this.improve.enqueue(command)) {
            return;
        }
        this.emit(HeroEvent.GodEquipmentUpdated, undefined);
        this.resume();
    }

    /** 鉴权恢复只补发原命令。换号或已完成的命令不再接受回调。 */
    public resume(): void {
        const command = this.improve.pending;
        if (!command || !this.operations || !this.improve.begin()) {
            return;
        }
        clearTimeout(this.recovery);
        void this.operations.deliver(command.name, command.body, frame => {
            if (this.improve.pending === command) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (this.improve.pending !== command) {
                return;
            }
            const retry = error instanceof SocketFailure && error.code === "BUSY" && this.improve.reloadAfterReplay;
            const pending = error instanceof SocketFailure && (error.interrupted || error.unauthorized);
            this.improve.fail(true, retry || pending);
            if (retry) {
                this.recovery = setTimeout(() => this.resume(), 350);
            } else if (!pending) {
                const key = error instanceof SocketFailure && improveErrors[error.code];
                this.onFailure(key ? new Error(GlobalI18n.instance.t(key)) : error);
            }
        });
    }

    /** 回执和快照均到达后才允许下一次扣费，延迟时补读一次统一快照。 */
    private acceptImprove(name: ProtocolName, receipt: ImproveReceipt): void {
        const command = this.improve.pending;
        if (!command || name !== command.name || receipt.requestId !== command.body.requestId) {
            throw new SocketFailure("INVALID_MESSAGE");
        }
        this.awaiting = receipt;
        this.observeAssets(this.readRevision());
        if (this.awaiting) {
            this.recovery = setTimeout(() => {
                void this.operations?.refreshSnapshot().catch(error => {
                    if (this.awaiting === receipt && !(error instanceof SocketFailure && error.interrupted)) {
                        GlobalUI.instance.toast(GlobalI18n.instance.t("heroGrowth.god.resultPending"));
                    }
                });
            }, 1200);
        }
    }

    /** 重放丢失的回收通知，与实时发奖使用同一个回执号去重。 */
    public observeAssets(revision: number): void {
        const receipt = this.awaiting;
        if (!receipt || revision < receipt.assetRevision) {
            return;
        }
        const name = this.improve.pending?.name;
        this.clearImprove();
        this.emit(HeroEvent.GodEquipmentUpdated, undefined);
        if (name === Protocol.HERO_GOD_EQUIPMENT_WASH_SAVE) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("heroGrowth.god.saved"));
        } else if (receipt.rewards) {
            this.restore({ schemaVersion: 1, mode: "POPUP", receiptId: receipt.requestId, requestId: receipt.requestId,
                roleId: receipt.roleId, assetRevision: receipt.assetRevision,
                items: receipt.rewards.map(row => ({ itemId: row.itemId, credited: row.quantity })) });
        }
    }

    private clearImprove(): void {
        clearTimeout(this.recovery);
        this.awaiting = null;
        this.improve.reset();
    }

    /** 成功回包只处理操作反馈，库存和英雄属性由统一快照提交。 */
    public onNotify(name: ProtocolName, data: unknown): void {
        switch (name) {
            case Protocol.HERO_GOD_EQUIPMENT_WASH:
            case Protocol.HERO_GOD_EQUIPMENT_WASH_SAVE:
            case Protocol.HERO_GOD_EQUIPMENT_RECYCLE:
                this.acceptImprove(name, data as ImproveReceipt);
                break;
            case Protocol.HERO_GOD_EQUIPMENT_CHANGE:
                this.onChanged(data as GodEquipmentChange);
                break;
            case Protocol.HERO_GOD_EQUIPMENT_DRAW:
                this.onDrawn(data as GodEquipmentDrawReceipt);
                break;
            case Protocol.HERO_GOD_EQUIPMENT_SHOP_BUY:
                // 展示由通用发奖处理，商城购买次数随同一快照生效。
                this.setWaiting(false);
                break;
        }
    }

    /** 同样核对具体槽位及已见实例，错回包不触发任何 UI 成功反馈。 */
    private change(request: GodEquipmentChange): void {
        if (!this.operations || this.busy) {
            return;
        }
        this.setWaiting(true);
        this.operations.send(this, Protocol.HERO_GOD_EQUIPMENT_CHANGE, request,
            error => this.onFailure(error), value => {
                const receipt = value as GodEquipmentChange;
                if (receipt.heroId !== request.heroId || receipt.slot !== request.slot || receipt.action !== request.action
                    || receipt.instanceId !== request.instanceId || receipt.expectedInstanceId !== request.expectedInstanceId) {
                    throw new Error("神装穿卸回包与本次选择不符");
                }
            });
    }

    /** 告知原操作已经提交，已有红点和属性随名册刷新。 */
    private onChanged(receipt: GodEquipmentChange): void {
        this.setWaiting(false);
        GlobalUI.instance.toast(receipt.action === "EQUIP" ? GlobalI18n.instance.t("heroGrowth.god.equipped") : GlobalI18n.instance.t("heroGrowth.god.removed"));
    }

    /** 反馈实际得到的当次探宝结果，不从库存变动猜测。 */
    private onDrawn(receipt: GodEquipmentDrawReceipt): void {
        this.setWaiting(false);
        const rewards = receipt.rewards.map(reward => {
            const face = BagItemCatalog.face(reward.templateId, reward.quantity);
            return `${face.title} ×${reward.quantity}`;
        });
        GlobalUI.instance.toast(GlobalI18n.instance.t("heroGrowth.god.treasureReward", rewards.join(", ")));
    }

    /** 普通业务或网络拒绝均释放本次等待并用通用提示。 */
    private onFailure(error: unknown): void {
        this.setWaiting(false);
        const message = error instanceof SocketFailure && error.interrupted
            ? GlobalI18n.instance.t("heroGrowth.god.resultPending")
            : error instanceof Error ? error.message : GlobalI18n.instance.t("heroGrowth.god.failed");
        GlobalUI.instance.toast(message);
    }

    /** 在途状态交给当前订阅页面，换号时不会留下可交付的旧请求。 */
    private setWaiting(waiting: boolean): void {
        this.waiting = waiting;
        this.emit(HeroEvent.GodEquipmentUpdated, undefined);
    }

    /** 账号会话重置时清理等待标志。 */
    protected onResetSession(): void {
        this.clearImprove();
        this.setWaiting(false);
    }

    /** 整个应用销毁时释放认证及名册持有。 */
    protected onDispose(): void {
        this.clearImprove();
        this.operations = null;
        this.roster = null;
        this.account = null;
    }
}
