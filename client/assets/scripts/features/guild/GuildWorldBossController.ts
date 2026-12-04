/**
 * 公会世界首领认证请求入口，负责区服赛程、个人活动查询、独立阵容、挑战与掠夺。
 * 请求经统一账号通道，所有权威状态仅写入模块 Model，断线保持原业务编号。
 */
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import {
    Protocol, type AuthenticatedGameProtocol, type GuildWorldBossBattleCommand,
    type GuildWorldBossFormationSaved, type GuildWorldBossHistory, type GuildWorldBossLast,
    type GuildWorldBossOpponents, type GuildWorldBossRanking, type GuildWorldBossReceipt,
    type GuildWorldBossSchedule, type GuildWorldBossState, type ProtocolName,
} from "../../game/protocol/Protocol";
import type { GameFrame } from "../../game/protocol/GameProtocolCodecUtils";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import type { AccountOperations } from "../account/AccountOperations";
import { BattleReplayUtils } from "../battle/utils/BattleReplayUtils";
import type { FormationSaveRequest } from "../hero/data/FormationData";
import { GuildModel } from "./GuildModel";
import { GuildWorldBossModel } from "./GuildWorldBossModel";
import { GuildEvent } from "./utils/GuildEvent";

/** 同一次持久操作断线后使用完整原请求恢复。 */
type WorldBossWrite = {
    readonly protocol: typeof Protocol.GUILD_WORLD_BOSS_FORMATION_SAVE;
    readonly body: FormationSaveRequest;
} | {
    readonly protocol: typeof Protocol.GUILD_WORLD_BOSS_CHALLENGE | typeof Protocol.GUILD_WORLD_BOSS_PLUNDER;
    readonly body: GuildWorldBossBattleCommand;
};

/** 一次辅助查询的公会、赛程与页面上下文。 */
interface WorldBossRead {
    readonly guildId: string;
    readonly roundStart: number;
}

export class GuildWorldBossController extends BaseController {
    /** 由应用用统一认证通道装配的玩法控制器。 */
    public static readonly instance = new GuildWorldBossController();

    /** 账号统一通道，卸载时释放。 */
    private operations: AccountOperations | null = null;
    /** 当前可见的公会，关页后中止新读取。 */
    private visibleGuild: string | null = null;
    /** 活动状态和持久写入共用的请求槽，断线时保留原命令。 */
    private readonly requests = new SerialRequestGate<WorldBossWrite>();
    /** 在途请求结束后再补读的状态刷新。 */
    private refreshQueued = false;
    /** 待回应的布阵确认操作，提交或失败后清除。 */
    private formationDone: ((success: boolean) => void) | null = null;
    /** 当前显示的榜类型，页面退出时不再刷新该榜。 */
    private rankKind: GuildWorldBossRanking["kind"] = "GUILD";
    /** 键为协议类型的在途辅助读请求，读窗口关闭或换号时失效。 */
    private readonly reads = new Map<AuthenticatedGameProtocol, WorldBossRead>();
    /** 当前区服赛程查询的关联标记，回包、失败或重连时释放。 */
    private scheduleRequest: object | null = null;
    /** 最近一次查询后允许再次发送的服务器秒数，用于限制失败重试。 */
    private scheduleRetryAtSeconds = 0;

    /** 装配统一账号请求通道。 */
    public configure(operations: AccountOperations): void {
        this.operations = operations;
    }

    /** 为真时正在等活动状态或写入回执。 */
    public get busy(): boolean {
        return this.requests.inFlight;
    }

    /** 写请求产生不确定结果时可用原命令刷新。 */
    public get needsRetry(): boolean {
        return !this.requests.inFlight && this.requests.pending !== null;
    }

    /** 进入大厅读取活动状态，关页时失效辅助窗口请求和播放指令。 */
    public setVisible(guildId: string | null): void {
        this.visibleGuild = guildId;
        this.rankKind = "GUILD";
        this.reads.clear();
        if (guildId) {
            this.refreshVisible();
        } else {
            this.refreshQueued = false;
            GuildWorldBossModel.instance.showPlayback(null);
        }
    }

    /** 重连或活动阶段边界后优先恢复可能已提交的操作。 */
    public refreshVisible(): void {
        if (!this.visibleGuild || !this.operations) {
            return;
        }
        if (this.requests.inFlight) {
            this.refreshQueued = true;
            return;
        }
        this.send();
    }

    /** 主城可见时按需读取区服赛程，活动阶段内复用快照，开服不足时等到开放日。 */
    public refreshCitySchedule(): void {
        const operations = this.operations;
        const now = GlobalClock.instance.nowSeconds();
        if (!operations || now === null || this.scheduleRequest || now < this.scheduleRetryAtSeconds) {
            return;
        }
        const schedule = GuildWorldBossModel.instance.schedule;
        if (schedule) {
            const refreshAt = !schedule.eligible && schedule.eligibleAtSeconds > 0
                ? schedule.eligibleAtSeconds
                : schedule.nextStageTime;
            if (now < refreshAt) {
                return;
            }
        }
        const request = {};
        this.scheduleRequest = request;
        this.scheduleRetryAtSeconds = now + 5;
        void operations.deliver(Protocol.GUILD_WORLD_BOSS_SCHEDULE, {}, frame => {
            if (this.scheduleRequest === request) {
                this.scheduleRequest = null;
                this.scheduleRetryAtSeconds = 0;
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, () => {
            if (this.scheduleRequest === request) {
                this.scheduleRequest = null;
            }
        });
    }

    /** 已恢复鉴权时废弃旧区服赛程，主城再次可见时通过同一连接补读。 */
    public resetCitySchedule(): void {
        this.scheduleRequest = null;
        this.scheduleRetryAtSeconds = 0;
        if (GuildWorldBossModel.instance.schedule) {
            GuildWorldBossModel.instance.commitSchedule(null);
        }
    }

    /** 请求服务器当期顺位。奖励窗可查询另一列，仍保留主界面的页签。 */
    public selectRanking(kind: GuildWorldBossRanking["kind"], remember = true): void {
        if (remember) {
            this.rankKind = kind;
        }
        this.read(Protocol.GUILD_WORLD_BOSS_RANKING, { kind });
    }

    /** 打开掠夺窗口时获取当前赛程的可选对手。 */
    public loadOpponents(): void {
        const model = GuildWorldBossModel.instance;
        model.opponents = null;
        this.read(Protocol.GUILD_WORLD_BOSS_OPPONENTS, {});
    }

    /** 读取本人攻防记录，已读标记由服务器处理。 */
    public loadHistory(): void {
        const model = GuildWorldBossModel.instance;
        model.history = null;
        this.read(Protocol.GUILD_WORLD_BOSS_HISTORY, {});
    }

    /** 读取已经结算且属于本人的战报，不改变玩法进度。 */
    public loadReplay(recordId: string): void {
        this.read(Protocol.GUILD_WORLD_BOSS_REPLAY, { recordId });
    }

    /** 读取本人的最近一次已结算战斗。 */
    public loadLast(): void {
        this.read(Protocol.GUILD_WORLD_BOSS_LAST, {});
    }

    /** 保存稳定版本下的独立阵容，成功回包后完成布阵确认。 */
    public saveFormation(draft: Omit<FormationSaveRequest, "requestId">, done: (success: boolean) => void): void {
        const state = GuildWorldBossModel.instance.state;
        if (!this.canWrite(state) || state.formation.version !== draft.expectedVersion) {
            done(false);
            return;
        }
        this.formationDone = done;
        this.requests.enqueue({
            protocol: Protocol.GUILD_WORLD_BOSS_FORMATION_SAVE,
            body: { ...draft, requestId: RequestIdUtils.create() },
        });
        this.send();
    }

    /** 按当前阶段提交战斗，服务器重新检查次数、冷却、阵容和目标。 */
    public fight(roundStart: number, targetRoleId?: string): void {
        const state = GuildWorldBossModel.instance.state;
        if (!this.canWrite(state) || state.roundStartSeconds !== roundStart || state.formation.slots.length === 0) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.activityChanged"));
            return;
        }
        const protocol = targetRoleId ? Protocol.GUILD_WORLD_BOSS_PLUNDER : Protocol.GUILD_WORLD_BOSS_CHALLENGE;
        this.requests.enqueue({
            protocol,
            body: {
                requestId: RequestIdUtils.create(),
                guildId: state.guildId,
                roundStartSeconds: roundStart,
                formationVersion: state.formation.version,
                ...(targetRoleId ? { targetRoleId } : {}),
            },
        });
        this.send();
    }

    /** 认证路由只向本模块交付已校验的业务回包。 */
    public onNotify(name: ProtocolName, data: unknown): void {
        const model = GuildWorldBossModel.instance;
        switch (name) {
            case Protocol.GUILD_WORLD_BOSS_SCHEDULE:
                model.commitSchedule(data as GuildWorldBossSchedule);
                this.emit(GuildEvent.WorldBossSchedule, undefined);
                return;
            case Protocol.GUILD_WORLD_BOSS_INFO:
                this.acceptState(data as GuildWorldBossState);
                this.finish();
                this.selectRanking(this.rankKind);
                return;
            case Protocol.GUILD_WORLD_BOSS_FORMATION_SAVE:
                this.acceptFormation(data as GuildWorldBossFormationSaved);
                return;
            case Protocol.GUILD_WORLD_BOSS_CHALLENGE:
            case Protocol.GUILD_WORLD_BOSS_PLUNDER:
                this.acceptBattle(data as GuildWorldBossReceipt);
                return;
            case Protocol.GUILD_WORLD_BOSS_RANKING:
                model.commitRanking(data as GuildWorldBossRanking);
                break;
            case Protocol.GUILD_WORLD_BOSS_OPPONENTS:
                this.acceptOpponents(data as GuildWorldBossOpponents);
                break;
            case Protocol.GUILD_WORLD_BOSS_HISTORY:
                this.acceptHistory(data as GuildWorldBossHistory);
                break;
            case Protocol.GUILD_WORLD_BOSS_LAST:
                this.acceptLast((data as GuildWorldBossLast).receipt);
                break;
            case Protocol.GUILD_WORLD_BOSS_REPLAY:
                model.showPlayback({ bytes: BattleReplayUtils.encodeVerified(data as GuildWorldBossReceipt["replay"]) });
                break;
        }
        this.notifyViews();
    }

    /** 注册实际已接通的请求回包。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.GUILD_WORLD_BOSS_SCHEDULE, Protocol.GUILD_WORLD_BOSS_INFO, Protocol.GUILD_WORLD_BOSS_FORMATION_SAVE,
            Protocol.GUILD_WORLD_BOSS_CHALLENGE, Protocol.GUILD_WORLD_BOSS_PLUNDER,
            Protocol.GUILD_WORLD_BOSS_RANKING, Protocol.GUILD_WORLD_BOSS_OPPONENTS,
            Protocol.GUILD_WORLD_BOSS_HISTORY, Protocol.GUILD_WORLD_BOSS_LAST, Protocol.GUILD_WORLD_BOSS_REPLAY,
        ]));
    }

    /** 账号改变后清除等待状态与旧快照，迟到认证回包由账号层丢弃。 */
    protected onResetSession(): void {
        this.visibleGuild = null;
        this.requests.reset();
        this.formationDone = null;
        this.refreshQueued = false;
        this.reads.clear();
        this.resetCitySchedule();
        GuildWorldBossModel.instance.reset();
    }

    /** 释放应用装配的认证通道。 */
    protected onDispose(): void {
        this.operations = null;
    }

    /** 当前人在同一公会且处于活动期时才可发起新写入。 */
    private canWrite(state: GuildWorldBossState | null): state is GuildWorldBossState {
        const now = GlobalClock.instance.nowSeconds();
        return !!state && !!this.operations && !this.requests.busy && state.eligible
            && state.guildId === this.visibleGuild && state.guildId === GuildModel.instance.snapshot?.guild?.id
            && now !== null && now >= state.roundStartSeconds && now < state.nextStageTime
            && (state.stage === "CHALLENGE" || state.stage === "PLUNDER");
    }

    /** 同时最多发出一个权威状态或持久写入请求，辅助查询使用独立关联。 */
    private send(): void {
        const operations = this.operations;
        if (!operations || !this.requests.begin()) {
            return;
        }
        const pending = this.requests.pending;
        this.notifyViews();
        void operations.deliver(pending?.protocol ?? Protocol.GUILD_WORLD_BOSS_INFO, pending?.body ?? {},
            frame => ProtocolRouter.instance.dispatch(this, frame),
            error => this.onFailure(error));
    }

    /** 仅在活动已向所在区服开放时查询列表，忽略旧标签或窗口的迟到回复。 */
    private read(protocol: AuthenticatedGameProtocol, body: object): void {
        const state = GuildWorldBossModel.instance.state;
        if (!state?.eligible || !this.operations || state.guildId !== this.visibleGuild) {
            return;
        }
        const query = { guildId: state.guildId, roundStart: state.roundStartSeconds };
        this.reads.set(protocol, query);
        void this.operations.deliver(protocol, body, frame => this.acceptRead(protocol, query, frame), error => {
            if (this.reads.get(protocol) === query) {
                this.reads.delete(protocol);
                GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("guild.bossReadFailed"));
            }
        });
    }

    /** 只处理仍匹配本页、同一赛程及最后一次查询编号的回复。 */
    private acceptRead(protocol: AuthenticatedGameProtocol, query: WorldBossRead, frame: GameFrame): void {
        const state = GuildWorldBossModel.instance.state;
        if (this.reads.get(protocol) !== query || query.guildId !== this.visibleGuild
            || state?.guildId !== query.guildId || state.roundStartSeconds !== query.roundStart) {
            return;
        }
        this.reads.delete(protocol);
        ProtocolRouter.instance.dispatch(this, frame);
    }

    /** 同一成员状态中的活动快照才可覆盖当前页面读取。 */
    private acceptState(state: GuildWorldBossState): void {
        if (state.guildId === GuildModel.instance.snapshot?.guild?.id) {
            GuildWorldBossModel.instance.commit(state);
        }
    }

    /** 同轮次、同公会的候选才可显示在当前掠夺窗。 */
    private acceptOpponents(opponents: GuildWorldBossOpponents): void {
        const model = GuildWorldBossModel.instance;
        if (model.state?.guildId === opponents.guildId && model.state.roundStartSeconds === opponents.roundStartSeconds) {
            model.opponents = opponents;
        }
    }

    /** 交付当前赛程的历史记录并补读服务端已读状态。 */
    private acceptHistory(history: GuildWorldBossHistory): void {
        const model = GuildWorldBossModel.instance;
        if (model.state?.guildId === history.guildId && model.state.roundStartSeconds === history.roundStartSeconds) {
            model.history = history;
            this.refreshVisible();
        }
    }

    /** 核对独立阵容、预期版本与本次草稿后交付保存结果。 */
    private acceptFormation(result: GuildWorldBossFormationSaved): void {
        const pending = this.requests.pending;
        if (pending?.protocol !== Protocol.GUILD_WORLD_BOSS_FORMATION_SAVE || result.requestId !== pending.body.requestId
            || result.formation.version < pending.body.expectedVersion || result.formation.version > pending.body.expectedVersion + 1
            || result.formation.formationId !== pending.body.formationId || result.formation.slots.length !== pending.body.slots.length
            || pending.body.slots.some(slot => !result.formation.slots.some(
                saved => saved.position === slot.position && saved.heroId === slot.heroId))) {
            throw new Error("世界首领阵容回执与本次保存不符");
        }
        GuildWorldBossModel.instance.commitFormation(result.formation);
        this.finish();
    }

    /** 核对原战斗请求并准备一次播放，即使断线重试也不生成新的业务编号。 */
    private acceptBattle(result: GuildWorldBossReceipt): void {
        const pending = this.requests.pending;
        const expectedKind = pending?.protocol === Protocol.GUILD_WORLD_BOSS_PLUNDER ? "PLUNDER" : "CHALLENGE";
        if (!pending || pending.protocol === Protocol.GUILD_WORLD_BOSS_FORMATION_SAVE
            || pending.body.requestId !== result.requestId
            || pending.body.guildId !== result.state.guildId || result.kind !== expectedKind) {
            throw new Error("世界首领战斗与本次请求不符");
        }
        const bytes = BattleReplayUtils.encodeVerified(result.replay);
        this.acceptState(result.state);
        if (this.visibleGuild === result.state.guildId) {
            GuildWorldBossModel.instance.showPlayback({ receipt: result, bytes });
        }
        this.finish();
        this.selectRanking(this.rankKind);
    }

    /** 主动重播最近的一场，不将旧回执写回当前活动进度。 */
    private acceptLast(result?: GuildWorldBossReceipt): void {
        if (!result) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.bossNoBattle"));
            return;
        }
        if (result.state.guildId === this.visibleGuild) {
            GuildWorldBossModel.instance.showPlayback({ receipt: result, bytes: BattleReplayUtils.encodeVerified(result.replay) });
        }
    }

    /** 释放在途标记后交付保存，并补读等待期间变化的活动状态。 */
    private finish(success = true): void {
        this.requests.complete();
        const done = this.formationDone;
        const refresh = this.refreshQueued;
        this.formationDone = null;
        this.refreshQueued = false;
        this.notifyViews();
        done?.(success);
        if (refresh) {
            this.refreshVisible();
        }
    }

    /** 可疑断线保留原命令，明确拒绝则归还交互并提示。 */
    private onFailure(error: unknown): void {
        if (error instanceof SocketFailure && error.interrupted) {
            this.requests.fail(this.requests.pending !== null, true);
            this.notifyViews();
        } else {
            this.finish(false);
        }
        if (this.visibleGuild) {
            GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("guild.bossRequestFailed"));
        }
    }

    /** 统一通知当前页面读取已校验状态。 */
    private notifyViews(): void {
        this.emit(GuildEvent.WorldBossUpdated, undefined);
    }
}
