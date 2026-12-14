/** 幻境之塔的认证协议入口。保存专用阵容和结算后提交塔状态，背包与角色仍使用统一资产快照。 */
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import type { TowerReportListState, TowerReportSummary, TowerState } from "./data/TowerModelData";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import { Protocol, type AuthenticatedGameProtocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import type { AccountOperations } from "../account/AccountOperations";
import { BattleReplayUtils } from "../battle/utils/BattleReplayUtils";
import type { FormationSaveRequest } from "../hero/data/FormationData";
import type { RewardBinding } from "../reward/RewardBinding";
import { RewardUtils } from "../reward/utils/RewardUtils";
import { TowerModel } from "./TowerModel";
import { TowerEvent } from "./utils/TowerEvent";

/** 在同一次登录内保留结果未知的幂等请求，重连后沿用原编号与预期报价。 */
interface TowerCommand {
    /** 原写请求的协议。 */
    readonly protocol: AuthenticatedGameProtocol;
    /** 与首发一致的操作参数。 */
    readonly body: { requestId: string; floor?: number; milestoneId?: number; maxDiamonds?: number };
    /** 结算用途决定展示战报或通用奖励反馈。 */
    readonly action: "CHALLENGE" | "SWEEP" | "MILESTONE";
}

/** 服务端冻结的挑战、扫荡或里程碑结果。 */
interface TowerReceipt {
    readonly requestId: string;
    readonly assetRevision: number;
    readonly action: TowerCommand["action"];
    readonly floor: number;
    readonly won: boolean;
    readonly replay?: object;
    readonly actual?: unknown;
    readonly state: TowerState;
}

export class TowerController extends BaseController {
    /** 应用装配的唯一幻境之塔控制器。 */
    public static readonly instance = new TowerController();
    /** 认证通道由应用注入，离开场景时清理。 */
    private operations: AccountOperations | null = null;
    /** 扫荡和里程碑进入应用唯一的奖励展示。 */
    private rewards: Pick<RewardBinding, "restoreActual"> | null = null;
    /** 塔页面显示时可以主动刷新并接管当前挑战结果。 */
    private visible = false;
    /** 串行读取和写入，断线保留原挑战、扫荡和领奖命令。 */
    private readonly requests = new SerialRequestGate<TowerCommand>();
    /** 只读查询随弹窗取消，不占用挑战、扫荡和领奖的重试通道。 */
    private readonly reportReads = new SerialRequestGate<{ floor: number }>();
    /** 当前编辑窗口的专用阵容保存回调，收到结果后释放。 */
    private saved: ((success: boolean) => void) | null = null;

    /** 等待当前操作回包时为 true，断线后允许尝试恢复。 */
    public get busy(): boolean {
        return this.requests.inFlight;
    }

    /** 注入现有的认证通道和奖励展示。 */
    public configure(operations: AccountOperations, rewards: Pick<RewardBinding, "restoreActual">): void {
        this.operations = operations;
        this.rewards = rewards;
    }

    /** 进入塔时取得当前进度，离开时阻止后来打开旧战斗。 */
    public setVisible(visible: boolean): void {
        this.visible = visible;
        if (visible) {
            this.refreshVisible();
        }
    }

    /** 进页、自然恢复或重连发起查询；结果不明时先安全重发原操作。 */
    public refreshVisible(): void {
        if (!this.visible || this.busy) {
            return;
        }
        const command = this.requests.pending;
        this.send(command?.protocol ?? Protocol.TOWER_STATE, command?.body ?? {});
    }

    /** 向服务端保存独立塔阵容；当前状态随响应一起返回。 */
    public saveFormation(draft: Omit<FormationSaveRequest, "requestId">, saved: (success: boolean) => void): void {
        if (this.requests.busy) {
            saved(false);
            return;
        }
        this.saved = saved;
        this.send(Protocol.TOWER_FORMATION_SAVE, draft);
    }

    /** 提交当前塔层挑战，结算后交给当前页面播放原战报。 */
    public challenge(floor: number): void {
        this.execute(Protocol.TOWER_CHALLENGE, "CHALLENGE", { floor });
    }

    /** 扫荡当前最高通关层，服务器确认报价后发奖。 */
    public sweep(floor: number, maxDiamonds: number): void {
        this.execute(Protocol.TOWER_SWEEP, "SWEEP", { floor, maxDiamonds });
    }

    /** 领取达到指定层数的独立里程碑。 */
    public claimMilestone(milestoneId: number): void {
        this.execute(Protocol.TOWER_MILESTONE_CLAIM, "MILESTONE", { milestoneId });
    }

    /** 打开或切换楼层时重新取两槽摘要，同层重开也不接收上次的回包。 */
    public loadReports(floor: number): void {
        this.closeReports();
        this.readReport(Protocol.TOWER_REPORTS, { floor });
    }

    /** 只按当前列表中的原记录取回放，记录被替换时由服务端拒绝。 */
    public replayReport(entry: TowerReportSummary): void {
        const reports = TowerModel.instance.reports;
        if (reports?.entries.includes(entry)) {
            this.readReport(Protocol.TOWER_REPORT, { floor: reports.floor, slot: entry.slot, reportId: entry.reportId });
        }
    }

    /** 关窗立即撤销交付，保留塔主页的操作及进度。 */
    public closeReports(): void {
        this.reportReads.reset();
        TowerModel.instance.clearReports();
    }

    /** 根据真回包提交塔状态和相应反馈；不修改背包。 */
    public onNotify(protocol: ProtocolName, data: unknown): void {
        const model = TowerModel.instance;
        if (protocol === Protocol.TOWER_REPORTS) {
            model.reports = data as TowerReportListState;
            this.reportReads.complete();
            this.emit(TowerEvent.ReportsUpdated, undefined);
            return;
        }
        if (protocol === Protocol.TOWER_REPORT) {
            model.reportReplay = BattleReplayUtils.encodeVerified((data as { replay: object }).replay);
            this.reportReads.complete();
            this.emit(TowerEvent.ReportReady, undefined);
            return;
        }
        if (protocol === Protocol.TOWER_STATE || protocol === Protocol.TOWER_FORMATION_SAVE) {
            model.state = data as TowerState;
        } else {
            this.acceptSettlement(data as TowerReceipt);
        }
        const saved = this.saved;
        this.saved = null;
        this.requests.complete();
        saved?.(true);
        this.emit(TowerEvent.Updated, undefined);
    }

    /** 模块初始化时登记本玩法的状态、保存及结算回包。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.TOWER_STATE, Protocol.TOWER_FORMATION_SAVE, Protocol.TOWER_CHALLENGE,
            Protocol.TOWER_SWEEP, Protocol.TOWER_MILESTONE_CLAIM, Protocol.TOWER_REPORTS, Protocol.TOWER_REPORT,
        ]));
    }

    /** 账号切换由应用统一通知，清理旧操作和塔进度。 */
    protected onResetSession(): void {
        this.visible = false;
        this.requests.reset();
        this.reportReads.reset();
        this.saved = null;
        TowerModel.instance.reset();
    }

    /** 随应用回收结束注入引用。 */
    protected onDispose(): void {
        this.operations = null;
        this.rewards = null;
    }

    /** 以本次请求对象识别已关闭的窗口。战报过期只刷新列表，等待玩家再次选择。 */
    private readReport(
        protocol: typeof Protocol.TOWER_REPORTS | typeof Protocol.TOWER_REPORT,
        request: { floor: number; slot?: TowerReportSummary["slot"]; reportId?: string },
    ): void {
        if (!this.operations || !this.reportReads.begin(request)) {
            return;
        }
        void this.operations.deliver(protocol, request, frame => {
            if (this.reportReads.pending === request) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (this.reportReads.pending !== request) {
                return;
            }
            this.reportReads.complete();
            GlobalUI.instance.toast(error instanceof SocketFailure ? error.message : GlobalI18n.instance.t("tower.requestFailed"));
            if (protocol === Protocol.TOWER_REPORTS) {
                this.emit(TowerEvent.ReportsUpdated, undefined);
            } else if (error instanceof SocketFailure && error.code === "TOWER_REPORT_EXPIRED") {
                this.loadReports(request.floor);
            }
        });
    }

    /** 只接受一个在途幂等操作，下一步须等待原服务端结算。 */
    private execute(
        protocol: AuthenticatedGameProtocol,
        action: TowerCommand["action"],
        fields: Omit<TowerCommand["body"], "requestId">,
    ): void {
        if (!this.operations || this.requests.busy) {
            return;
        }
        const body = { ...fields, requestId: RequestIdUtils.create() };
        this.requests.enqueue({ protocol, action, body });
        this.send(protocol, body);
    }

    /** 认证交付前核对原请求号、动作及目标楼层或领奖档位。 */
    private send(protocol: AuthenticatedGameProtocol, body: object): void {
        const operations = this.operations;
        if (!operations || !this.requests.begin()) {
            return;
        }
        this.emit(TowerEvent.Updated, undefined);
        void operations.deliver(protocol, body, frame => {
            const command = this.requests.pending;
            if (command) {
                const receipt = frame.body as TowerReceipt;
                if (receipt.requestId !== command.body.requestId || receipt.action !== command.action
                    || (command.body.floor !== undefined && receipt.floor !== command.body.floor)) {
                    throw new Error("幻境之塔回包与本次操作不符");
                }
                if (command.body.milestoneId !== undefined) {
                    const milestone = receipt.state.milestones.find(row => row.id === command.body.milestoneId);
                    if (milestone?.floor !== receipt.floor || !milestone.claimed) {
                        throw new Error("幻境之塔领取回包与原档位不符");
                    }
                }
            }
            ProtocolRouter.instance.dispatch(this, frame);
        }, error => this.failed(protocol, error));
    }

    /** 战场和通用奖励窗互斥，同一真实奖励只展示一次。 */
    private acceptSettlement(result: TowerReceipt): void {
        const model = TowerModel.instance;
        if (result.action === "CHALLENGE" && this.visible) {
            if (!result.replay) {
                throw new Error("幻境之塔挑战缺少原始战报");
            }
            const bytes = BattleReplayUtils.encodeVerified(result.replay);
            const rewards = result.actual
                ? RewardUtils.fromActual(result.requestId, result.assetRevision, result.actual)?.items ?? [] : [];
            model.setBattle({ bytes, won: result.won, notice: GlobalI18n.instance.t("tower.battleNotice", result.floor),
                rewards: rewards.map(item => ({ itemId: item.itemId, quantity: item.credited })) });
        } else if (result.actual) {
            this.rewards?.restoreActual(result.requestId, result.assetRevision, result.actual);
        }
        model.state = result.state;
    }

    /** 确定失败后重新查询，断线等待统一认证恢复或玩家主动确认结果。 */
    private failed(protocol: AuthenticatedGameProtocol, error: unknown): void {
        const interrupted = error instanceof SocketFailure && error.interrupted;
        this.requests.fail(this.requests.pending !== null, interrupted);
        const saved = this.saved;
        this.saved = null;
        saved?.(false);
        this.emit(TowerEvent.Updated, undefined);
        if (!this.visible) {
            return;
        }
        GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("tower.requestFailed"));
        if (!interrupted && protocol !== Protocol.TOWER_STATE) {
            this.refreshVisible();
        }
    }
}
