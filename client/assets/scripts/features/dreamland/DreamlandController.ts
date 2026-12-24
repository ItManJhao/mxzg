/**
 * 永恒梦境认证协议入口。接收最新进度与已冻结战报，提交 DreamlandModel 后通知页面。
 * 断线操作使用同一请求键补读。实际奖励交应用统一展示，库存和角色由统一资产快照维护。
 */
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import {
    Protocol, type DreamlandAction, type DreamlandActData, type DreamlandActRequest, type DreamlandAssistanceData,
    type DreamlandFormationPowerData, type DreamlandFormationPowerRequest,
    type DreamlandRankingData, type DreamlandStateData, type ProtocolName,
} from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import type { AccountOperations } from "../account/AccountOperations";
import { BattleSessionManager } from "../battle/BattleSessionManager";
import { BattleReplayUtils } from "../battle/utils/BattleReplayUtils";
import type { FormationSaveRequest } from "../hero/data/FormationData";
import { FormationEvent } from "../hero/utils/FormationEvent";
import type { RewardBinding } from "../reward/RewardBinding";
import { DreamlandModel } from "./DreamlandModel";
import { DreamlandEvent } from "./utils/DreamlandEvent";

/** 支援命令使用日内公开状态，其目标与战斗的增益或里程碑不同。 */
type DreamlandAssistAction = "DISPATCH_ASSIST" | "SELECT_ASSIST" | "CLEAR_ASSIST";

export class DreamlandController extends BaseController {
    /** 应用装配的唯一永恒梦境控制器。 */
    public static readonly instance = new DreamlandController();

    /** 所有请求经应用注入的账号通道发送，应用销毁时释放。 */
    private operations: AccountOperations | null = null;

    /** 已提交资产变更的通用奖励展示入口，销毁时释放。 */
    private rewards: Pick<RewardBinding, "restoreActual"> | null = null;

    /** 梦境主页显示时主动补读，关页仍接收已经发出的确认结果。 */
    private visible = false;

    /** 首次支援回包前断线时，依此在认证恢复后重读支援；窗口关闭和换号时清除。 */
    private assistanceVisible = false;

    /** 串行提交主进度请求，中断后用原键读取持久结果。 */
    private readonly requests = new SerialRequestGate<DreamlandActRequest>();

    /** 阵容编辑窗等待当前保存结果的回调。明确失败或收到确认时释放。 */
    private saved: ((success: boolean) => void) | null = null;

    /** 页面禁用重复操作，允许用刷新按钮恢复断线未知结果。 */
    public get busy(): boolean {
        return this.requests.inFlight;
    }

    /** 服务端处理明确前，禁止从同一界面提交另一项写入。 */
    public get awaitingResult(): boolean {
        return this.requests.pending !== null;
    }

    /** 注入当前应用的认证通道及真实奖励展示。 */
    public configure(operations: AccountOperations, rewards: Pick<RewardBinding, "restoreActual">): void {
        this.operations = operations;
        this.rewards = rewards;
    }

    /** 页面打开立刻读取权威状态，关闭仅停止主动查询。 */
    public setVisible(visible: boolean): void {
        this.visible = visible;
        if (visible) {
            this.refreshVisible();
        }
    }

    /** 打开、到达服务器时间或认证恢复后，优先补读结果未知的同一操作。 */
    public refreshVisible(): void {
        if (this.visible) {
            this.send();
            this.loadRanking();
            if (this.assistanceVisible || DreamlandModel.instance.assistance) {
                this.loadAssistance();
            }
        }
    }

    /** 用当前进度版本提交挑战、选增益、推进、退出或领奖。 */
    public act(action: Exclude<DreamlandAction, "SAVE_FORMATION" | DreamlandAssistAction>, choice?: number): void {
        const state = DreamlandModel.instance.snapshot?.state;
        if (state && !this.requests.busy) {
            this.execute({ action, expectedVersion: state.version, ...(choice === undefined ? {} : { choice }) });
        }
    }

    /** 向服务端查询可选好友镜像及派遣奖，窗口不读取其他角色资产。 */
    public loadAssistance(): void {
        this.readPanel(Protocol.DREAMLAND_ASSISTANCE);
    }

    /** 支援开窗时立即读取，重连则沿当前窗口可见性恢复未完成的首次读取。 */
    public setAssistanceVisible(visible: boolean): void {
        this.assistanceVisible = visible;
        if (visible) {
            this.loadAssistance();
        }
    }

    /** 刷新大厅排行摘要和双页排行窗口。 */
    public loadRanking(): void {
        this.readPanel(Protocol.DREAMLAND_RANKING);
    }

    /** 提交本日支援操作。派遣目标为英雄实例，借用目标为好友。 */
    public actAssistance(action: DreamlandAssistAction, targetId?: string): void {
        const model = DreamlandModel.instance;
        const state = model.assistance;
        if (state && state.version === model.snapshot?.state.version && !this.requests.busy) {
            this.execute({ action, expectedVersion: state.version, ...(targetId ? { targetId } : {}) });
        }
    }

    /** 以阵容编辑窗的原版本保存梦境阵容，成功时才允许其关闭。 */
    public saveFormation(draft: Omit<FormationSaveRequest, "requestId">, saved: (success: boolean) => void): void {
        if (!this.operations || this.requests.busy) {
            saved(false);
            return;
        }
        this.saved = saved;
        this.execute({ ...draft, action: "SAVE_FORMATION" });
    }

    /** 只读预估不影响保存或战斗操作；按请求号和版本核对回包，过期时补读权威阵容。 */
    public previewFormationPower(draft: Omit<DreamlandFormationPowerRequest, "requestId">): string | null {
        const operations = this.operations;
        if (!this.isInitialized || !operations) {
            return null;
        }
        const requestId = RequestIdUtils.create();
        void operations.deliver(Protocol.DREAMLAND_FORMATION_POWER, { ...draft, requestId }, frame => {
            const result = frame.body as DreamlandFormationPowerData;
            if (result.requestId !== requestId || result.version !== draft.expectedVersion) {
                throw new Error("梦境阵容战力回包与请求不符");
            }
            ProtocolRouter.instance.dispatch(this, frame);
        }, error => {
            this.emit(FormationEvent.PowerPreviewed, { requestId, power: null });
            if (this.visible && error instanceof SocketFailure
                && (error.code === "DREAMLAND_STATE_CHANGED" || error.code === "DREAMLAND_FORMATION_INVALID")) {
                this.send();
            }
        });
        return requestId;
    }

    /** 按真实回包提交状态，实际奖励通过现有队列消费。 */
    public onNotify(protocol: ProtocolName, data: unknown): void {
        const model = DreamlandModel.instance;
        const previouslyHighest = model.snapshot?.state.highestFloor;
        let updateAssistance = false;
        switch (protocol) {
            case Protocol.DREAMLAND_FORMATION_POWER: {
                const { requestId, power } = data as DreamlandFormationPowerData;
                this.emit(FormationEvent.PowerPreviewed, { requestId, power });
                return;
            }
            case Protocol.DREAMLAND_ASSISTANCE: {
                const assistance = data as DreamlandAssistanceData;
                model.commitAssistance(assistance);
                // 辅助查询也会补推进已到期的冒险；同步主进度后方可提交下一条命令。
                if (this.visible && assistance.version > (model.snapshot?.state.version ?? -1)) {
                    this.send();
                }
                this.emit(DreamlandEvent.Updated, undefined);
                return;
            }
            case Protocol.DREAMLAND_RANKING:
                model.ranking = data as DreamlandRankingData;
                this.emit(DreamlandEvent.Updated, undefined);
                return;
            case Protocol.DREAMLAND_STATE:
                this.acceptState(data as DreamlandStateData);
                break;
            case Protocol.DREAMLAND_ACT: {
                const receipt = data as DreamlandActData;
                this.acceptState(receipt.state);
                updateAssistance = receipt.action === "DISPATCH_ASSIST"
                    || receipt.action === "SELECT_ASSIST" || receipt.action === "CLEAR_ASSIST";
                if (receipt.actual) {
                    this.rewards?.restoreActual(receipt.requestId, receipt.assetRevision, receipt.actual);
                }
                break;
            }
            default:
                return;
        }
        this.requests.complete();
        const saved = this.saved;
        this.saved = null;
        saved?.(true);
        this.emit(DreamlandEvent.Updated, undefined);
        if (this.visible && (updateAssistance
            || (model.assistance && model.assistance.version !== model.snapshot?.state.version))) {
            this.loadAssistance();
        }
        if (this.visible && previouslyHighest !== undefined && (model.snapshot?.state.highestFloor ?? 0) > previouslyHighest) {
            this.loadRanking();
        }
    }

    /** 模块初始化时登记梦境挑战、搭档、同服排行榜和独立阵容战力回包。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [Protocol.DREAMLAND_STATE, Protocol.DREAMLAND_ACT,
            Protocol.DREAMLAND_ASSISTANCE, Protocol.DREAMLAND_RANKING, Protocol.DREAMLAND_FORMATION_POWER]));
    }

    /** 由应用层在换号时统一清理操作和玩法状态。 */
    protected onResetSession(): void {
        this.visible = false;
        this.assistanceVisible = false;
        this.requests.reset();
        this.saved = null;
        DreamlandModel.instance.reset();
    }

    /** 应用销毁后撤销对认证通道和奖励队列的引用。 */
    protected onDispose(): void {
        this.operations = null;
        this.rewards = null;
    }

    /** 生成一次性持久请求编号，重复补读沿用完整请求。 */
    private execute(fields: Omit<DreamlandActRequest, "requestId">): void {
        this.requests.enqueue({ ...fields, requestId: RequestIdUtils.create() });
        this.send();
    }

    /** 独立读取展示数据，回包不会清除正在等待确认的挑战请求。 */
    private readPanel(name: typeof Protocol.DREAMLAND_ASSISTANCE | typeof Protocol.DREAMLAND_RANKING): void {
        void this.operations?.deliver(name, {}, frame => ProtocolRouter.instance.dispatch(this, frame), error => {
            if (this.visible && !(error instanceof SocketFailure && error.interrupted)) {
                GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("dreamland.readFailed"));
            }
        });
    }

    /** 交付前核对同一个写入请求和动作，防止错误回包引发领奖或推进。 */
    private send(): void {
        if (!this.operations || !this.requests.begin()) {
            return;
        }
        const command = this.requests.pending;
        const protocol = command ? Protocol.DREAMLAND_ACT : Protocol.DREAMLAND_STATE;
        this.emit(DreamlandEvent.Updated, undefined);
        void this.operations.deliver(protocol, command ?? {}, frame => {
            if (command) {
                const receipt = frame.body as DreamlandActData;
                if (receipt.requestId !== command.requestId || receipt.action !== command.action) {
                    throw new Error("永恒梦境回包与本次操作不符");
                }
            }
            ProtocolRouter.instance.dispatch(this, frame);
        }, error => this.failed(command, error));
    }

    /** 先核验附带战报，再一次性提交进度和可恢复演出。 */
    private acceptState(state: DreamlandStateData): void {
        const battle = state.battle;
        if ((state.phase === "RESULT") !== Boolean(battle)) {
            throw new Error("永恒梦境状态与战报不符");
        }
        if (battle && (battle.floor !== state.currentFloor + 1
            || (battle.replay as { scenario?: unknown }).scenario !== `dreamland:${battle.floor}`)) {
            throw new Error("永恒梦境战报与当前层不符");
        }
        const replay = battle ? BattleReplayUtils.encodeVerified(battle.replay) : null;
        const model = DreamlandModel.instance;
        model.commit(state, replay);
        if (model.snapshot?.state !== state) {
            return;
        }
        // 只有服务端确认推进或退出后才丢弃本层，重复补读不能重置播放进度。
        const sessions = BattleSessionManager.instance;
        const current = sessions.get("dreamland");
        if (current && current.payload.battle?.battleId !== battle?.battleId) {
            sessions.clear(current);
        }
        if (battle && replay && current?.payload.battle?.battleId !== battle.battleId) {
            sessions.start("dreamland", replay, GlobalI18n.instance.t("city.dream"), state);
        }
    }

    /** 断线后保留请求和保存回调，明确失败时释放两者并读取最新进度。 */
    private failed(command: DreamlandActRequest | null, error: unknown): void {
        const interrupted = error instanceof SocketFailure && error.interrupted;
        this.requests.fail(command !== null, interrupted);
        if (!interrupted) {
            const saved = this.saved;
            this.saved = null;
            saved?.(false);
        }
        this.emit(DreamlandEvent.Updated, undefined);
        if (this.visible) {
            GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("dreamland.requestFailed"));
            if (!interrupted && command) {
                this.refreshVisible();
            }
        }
    }
}
