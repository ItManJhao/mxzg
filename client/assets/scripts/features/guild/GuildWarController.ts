/**
 * 公会战认证通道，提交地图、战况及宝箱快照，并为页面返回核验过的原战报。
 * 布阵、调序和领取以服务端回执为准，连接中断时保留原操作编号。
 */
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import {
    Protocol, type GuildWarActiveRoad, type GuildWarBattleResults, type GuildWarChestClaim, type GuildWarChestState,
    type GuildWarMemberFormation, type GuildWarState, type GuildWarWriteReceipt, type ProtocolName,
} from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import { BattleReplayUtils } from "../battle/utils/BattleReplayUtils";
import type { FormationSaveRequest } from "../hero/data/FormationData";
import type { RewardNotice } from "../reward/data/RewardNoticeData";
import { GuildModel } from "./GuildModel";
import { GuildWarModel } from "./GuildWarModel";
import { GuildEvent } from "./utils/GuildEvent";

/** 布阵与调序共用的认证请求上下文，重连时原样重发。 */
type GuildWarLineupWrite = {
    name: typeof Protocol.GUILD_WAR_FORMATION_SAVE | typeof Protocol.GUILD_WAR_ORDER_ADJUST;
    body: {
        requestId: string;
        guildId: string;
        roundStartSeconds: number;
        expectedRevision: number;
        road: number;
    } & ({ formationId: number; slots: FormationSaveRequest["slots"]; goddessId?: number }
        | { targetRoleId: string; sort: number });
    done?: (success: boolean) => void;
};

/** 宝箱写入复用认证重试，轮次和位置都随原业务编号保留。 */
type GuildWarChestWrite = {
    name: typeof Protocol.GUILD_WAR_REWARD_CLAIM;
    body: { requestId: string; guildId: string; roundStartSeconds: number; position: number };
    done?: (success: boolean) => void;
};

type GuildWarWrite = GuildWarLineupWrite | GuildWarChestWrite;

/** 各详情读请求与当前公会及窗口所看的对象绑定。 */
type DetailRead = { guildId: string; reportFailure: boolean } & (
    { name: typeof Protocol.GUILD_WAR_HISTORY; body: { road: number; roundStartSeconds: number } }
    | { name: typeof Protocol.GUILD_WAR_ROAD_ACTIVE; body: { road: number; roundStartSeconds: number } }
    | { name: typeof Protocol.GUILD_WAR_MEMBER_DETAIL; body: { memberRoleId: string; roundStartSeconds: number } }
    | { name: typeof Protocol.GUILD_WAR_REWARDS; body: Record<string, never> }
    | { name: typeof Protocol.GUILD_WAR_REPLAY; body: { battleId: string }; done: (replay: Uint8Array | null) => void }
);

/** 宝箱领取成功后的盘面和这次唯一的通用奖励反馈。 */
type ChestReceipt = {
    requestId: string;
    claim: GuildWarChestClaim;
    state: GuildWarChestState;
    notice: RewardNotice;
};

export class GuildWarController extends BaseController {
    /** 应用持有的唯一控制器，窗口关闭不卸载协议。 */
    public static readonly instance = new GuildWarController();
    /** 当前应用的认证请求通道，应用销毁时释放。 */
    private operations: AccountOperations | null = null;
    /** 应用的账号快照，只用于页面标识本人。 */
    private account: AccountModel | null = null;
    /** 应用从已确认持久回执恢复通用奖励展示。 */
    private showReward: ((notice: RewardNotice) => void) | null = null;
    /** 正在展示地图的公会，关闭地图后交还主城入口。 */
    private visibleGuild: string | null = null;
    /** 主城地图可见时需要展示赛程的公会。 */
    private shortcutGuild: string | null = null;
    /** 当前展示查询的身份标记，会籍变化或关闭后使迟到回复失效。 */
    private pending: { guildId: string } | null = null;
    /** 自动查询的最早重试时间，单位为服务器 Unix 秒。 */
    private retryAtSeconds = 0;
    /** 布阵、调序和领取共用的写入槽，断线后保留直到补交或会籍失效。 */
    private readonly writeRequest = new SerialRequestGate<GuildWarWrite>();
    /** 查询期间收到后续刷新要求，收到当前回复后再查一次。 */
    private refreshQueued = false;
    /** 当前打开的路况窗口所看的路号，关闭时为空。 */
    private historyRoad: number | null = null;
    /** 已打开阵容详情的成员编号，窗口关闭时为空。 */
    private selectedMember: string | null = null;
    /** 为真表示当前地图的宝箱窗口正在查看。 */
    private rewardsOpen = false;
    /** 键为详情协议，值为这类详情唯一的在途上下文。 */
    private readonly detailReads = new Map<DetailRead["name"], DetailRead>();

    /** 注入统一认证通道、只读账号资料及奖励显示入口。 */
    public configure(operations: AccountOperations, account: AccountModel, showReward: (notice: RewardNotice) => void): void {
        this.operations = operations;
        this.account = account;
        this.showReward = showReward;
    }

    /** 正读赛程或等待写回执时阻止重复操作。 */
    public get busy(): boolean {
        return this.pending !== null || this.writeRequest.busy;
    }

    /** 返回本人标识以高亮对应队伍，未登录时为空。 */
    public get currentRoleId(): string | null {
        return this.account?.snapshot.role?.id ?? null;
    }

    /** 宝箱盘面尚未返回或本人已有一次领取命令等待确认。 */
    public get rewardBusy(): boolean {
        return this.detailReads.has(Protocol.GUILD_WAR_REWARDS)
            || this.writeRequest.pending?.name === Protocol.GUILD_WAR_REWARD_CLAIM;
    }

    /** 地图打开时强制读取，关闭时由仍可见的主城入口延续同一快照。 */
    public setVisible(guildId: string | null): void {
        const previous = this.currentGuild();
        this.visibleGuild = guildId;
        this.reconcile(previous);
        if (guildId && previous === guildId) {
            this.refreshVisible();
        }
    }

    /** 绑定主城活动入口。切离地图即停止主城的主动补读。 */
    public setShortcutGuild(guildId: string | null): void {
        const previous = this.currentGuild();
        this.shortcutGuild = guildId;
        this.reconcile(previous);
    }

    /** 对于仍属当前公会的中断命令先完成补交，之后读取权威赛程。 */
    public refreshVisible(): void {
        const write = this.writeRequest.pending;
        if (write && write.body.guildId !== GuildModel.instance.snapshot?.guild?.id) {
            this.finishWrite(false, false);
        }
        if (this.writeRequest.pending) {
            this.sendWrite();
            return;
        }
        if (this.pending) {
            this.refreshQueued = true;
            return;
        }
        this.request(true);
    }

    /** 提交本轮道路、英雄和已选女神，服务端校验草稿版本及持有。 */
    public saveFormation(road: number, draft: Omit<FormationSaveRequest, "requestId">, done: (success: boolean) => void): void {
        const state = GuildWarModel.instance.snapshot;
        if (!state?.lineup?.canSave || !this.canWrite(state)) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.warPreparationEnded"));
            done(false);
            return;
        }
        this.writeRequest.enqueue({
            name: Protocol.GUILD_WAR_FORMATION_SAVE,
            body: {
                requestId: RequestIdUtils.create(),
                guildId: state.guildId,
                roundStartSeconds: state.roundStartSeconds,
                expectedRevision: draft.expectedVersion,
                road,
                formationId: draft.formationId,
                slots: draft.slots.map(slot => ({ ...slot })),
                ...(draft.goddessId === undefined ? {} : { goddessId: draft.goddessId }),
            },
            done,
        });
        this.sendWrite();
    }

    /** 移动本方已报名队伍，路序从一开始；只在允许的时段提交。 */
    public adjust(targetRoleId: string, road: number, sort: number, done?: (success: boolean) => void): void {
        const state = GuildWarModel.instance.snapshot;
        const lineup = state?.lineup;
        const ownTeam = lineup?.canSave && targetRoleId === this.currentRoleId;
        if (!state || !lineup || (!ownTeam && !lineup.canAdjustOthers) || !this.canWrite(state)) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.warOrderUnavailable"));
            done?.(false);
            return;
        }
        this.writeRequest.enqueue({
            name: Protocol.GUILD_WAR_ORDER_ADJUST,
            body: {
                requestId: RequestIdUtils.create(),
                guildId: state.guildId,
                roundStartSeconds: state.roundStartSeconds,
                expectedRevision: lineup.revision,
                targetRoleId,
                road,
                sort,
            },
            done,
        });
        this.sendWrite();
    }

    /** 打开指定道路的历史；实时对抗时同步取得双方候战队列。 */
    public readHistory(road: number): void {
        this.historyRoad = road;
        this.requestHistory(true);
        this.requestActiveRoad();
    }

    /** 关闭路线查看时使该窗尚未返回的战况和播放请求失效。 */
    public closeHistory(road: number): void {
        if (this.historyRoad === road) {
            this.historyRoad = null;
            this.detailReads.delete(Protocol.GUILD_WAR_HISTORY);
            this.detailReads.delete(Protocol.GUILD_WAR_ROAD_ACTIVE);
            this.detailReads.delete(Protocol.GUILD_WAR_REPLAY);
        }
    }

    /** 打开本方成员的冻结详情，使用当前公会战轮次读取。 */
    public readMemberDetail(roleId: string): void {
        this.selectedMember = roleId;
        this.requestMemberDetail(true);
    }

    /** 关闭对应成员窗口，阻止迟到的查询更新当前展示。 */
    public closeMemberDetail(roleId: string): void {
        if (this.selectedMember === roleId) {
            this.selectedMember = null;
            this.detailReads.delete(Protocol.GUILD_WAR_MEMBER_DETAIL);
        }
    }

    /** 下载服务端持久的原战报并验证内容，失败交回空值。 */
    public readReplay(battleId: string, done: (replay: Uint8Array | null) => void): void {
        const guildId = this.visibleGuild;
        if (!guildId || this.historyRoad === null) {
            done(null);
            return;
        }
        this.sendDetail({ name: Protocol.GUILD_WAR_REPLAY, guildId, body: { battleId }, reportFailure: true, done });
    }

    /** 打开共享盘面并按当前会籍读取占用与自己的资格。 */
    public readRewards(): void {
        this.rewardsOpen = true;
        this.requestRewards(true);
    }

    /** 关闭宝箱后停止主动补读，未确认的实际领取继续走认证重试。 */
    public closeRewards(): void {
        this.rewardsOpen = false;
        this.detailReads.delete(Protocol.GUILD_WAR_REWARDS);
    }

    /** 提交当前表明可领取的一个未开启格子，由服务端在同一事务争抢格子。 */
    public claimReward(position: number): void {
        const board = GuildWarModel.instance.rewardState;
        if (!board || !board.eligible || board.claimed || this.writeRequest.busy || this.rewardBusy
            || board.guildId !== this.visibleGuild || board.claims.some(claim => claim.position === position)
            || position < 1 || position > board.boxCount) {
            return;
        }
        this.writeRequest.enqueue({
            name: Protocol.GUILD_WAR_REWARD_CLAIM,
            body: { requestId: RequestIdUtils.create(), guildId: board.guildId, roundStartSeconds: board.roundStartSeconds, position },
        });
        this.sendWrite();
    }

    /** 等待配对、到达阶段边界或进入下一场时，按服务器时钟补读。 */
    public refreshAtBoundary(): void {
        const now = GlobalClock.instance.nowSeconds();
        if (now === null || now < this.retryAtSeconds) {
            return;
        }
        const state = GuildWarModel.instance.snapshot;
        const battling = this.visibleGuild && state?.stage === "FIGHTING" && state.matchStatus === "MATCHED"
            && (!state.battle || (state.battle.status === "FIGHTING" && now >= state.battle.nextBattleSeconds));
        if (!state || state.matchStatus === "MATCHING" || battling || (state.nextStageTime > 0 && now >= state.nextStageTime)) {
            this.request(false);
        }
    }

    /** 按协议将统一通信入口交付的回复分给对应业务。 */
    public onNotify(name: ProtocolName, data: unknown): void {
        switch (name) {
            case Protocol.GUILD_WAR_INFO:
                this.acceptInfo(data as GuildWarState);
                break;
            case Protocol.GUILD_WAR_FORMATION_SAVE:
            case Protocol.GUILD_WAR_ORDER_ADJUST:
                this.acceptLineupWrite(name, data as GuildWarWriteReceipt);
                break;
            case Protocol.GUILD_WAR_HISTORY:
            case Protocol.GUILD_WAR_ROAD_ACTIVE:
            case Protocol.GUILD_WAR_MEMBER_DETAIL:
            case Protocol.GUILD_WAR_REPLAY:
            case Protocol.GUILD_WAR_REWARDS:
                this.acceptDetail(name, data);
                break;
            case Protocol.GUILD_WAR_REWARD_CLAIM:
                this.acceptChestWrite(data as ChestReceipt);
                break;
        }
    }

    /** 提交本会地图后刷新仍打开的历史、候战、宝箱和成员详情。 */
    private acceptInfo(state: GuildWarState): void {
        if (state.guildId !== this.currentGuild()) {
            throw new Error("公会战回包公会不匹配");
        }
        GuildWarModel.instance.commit(state);
        this.pending = null;
        if (state.matchStatus !== "MATCHING" && state.stage !== "FIGHTING") {
            this.retryAtSeconds = 0;
        }
        this.emit(GuildEvent.WarUpdated, undefined);
        this.requestHistory(false);
        this.requestActiveRoad();
        this.requestMemberDetail(false);
        this.requestRewards(false);
        if (this.refreshQueued) {
            this.refreshQueued = false;
            this.request(false);
        }
    }

    /** 核对布阵事务提交的版本与原写命令后读取完整三路。 */
    private acceptLineupWrite(name: GuildWarLineupWrite["name"], receipt: GuildWarWriteReceipt): void {
        const write = this.writeRequest.pending;
        if (write?.name !== name || receipt.requestId !== write.body.requestId || receipt.guildId !== write.body.guildId
            || receipt.roundStartSeconds !== write.body.roundStartSeconds || receipt.revision <= write.body.expectedRevision) {
            throw new Error("公会战布阵回执与命令不符");
        }
        this.finishWrite(true, true);
    }

    /** 使用实际已领取的格子与通用奖励反馈恢复反馈，过午夜仅显示当前盘面。 */
    private acceptChestWrite(receipt: ChestReceipt): void {
        const write = this.writeRequest.pending;
        if (write?.name !== Protocol.GUILD_WAR_REWARD_CLAIM || receipt.requestId !== write.body.requestId
            || receipt.state.guildId !== write.body.guildId || receipt.claim.position !== write.body.position) {
            throw new Error("战果宝箱回执与命令不符");
        }
        if (this.visibleGuild === receipt.state.guildId) {
            GuildWarModel.instance.commitRewards(receipt.state);
        }
        this.finishWrite(true, true);
        this.showReward?.(receipt.notice);
    }

    /** 从当前地图摘要取得真实轮次，打开的路线才订阅后续更新。 */
    private requestHistory(reportFailure: boolean): void {
        const guildId = this.visibleGuild;
        const road = this.historyRoad;
        if (guildId && road !== null) {
            const roundStartSeconds = GuildWarModel.instance.snapshot?.battle?.roundStartSeconds ?? 0;
            this.sendDetail({ name: Protocol.GUILD_WAR_HISTORY, guildId, body: { road, roundStartSeconds }, reportFailure });
        }
    }

    /** 对局结束前持续补读当前道路，单路结束时仍可显示当分钟的最后一战。 */
    private requestActiveRoad(): void {
        const guildId = this.visibleGuild;
        const road = this.historyRoad;
        const battle = GuildWarModel.instance.snapshot?.battle;
        if (!guildId || road === null || battle?.status !== "FIGHTING") {
            this.detailReads.delete(Protocol.GUILD_WAR_ROAD_ACTIVE);
            return;
        }
        this.sendDetail({ name: Protocol.GUILD_WAR_ROAD_ACTIVE, guildId,
            body: { road, roundStartSeconds: battle.roundStartSeconds }, reportFailure: false });
    }

    /** 读取已报名成员的冻结阵容，没有正在查看的目标则保持查询停止。 */
    private requestMemberDetail(reportFailure: boolean): void {
        const guildId = this.visibleGuild;
        const memberRoleId = this.selectedMember;
        const state = GuildWarModel.instance.snapshot;
        if (guildId && memberRoleId && state?.guildId === guildId && state.matchStatus === "MATCHED"
            && state.roundStartSeconds > 0) {
            this.sendDetail({ name: Protocol.GUILD_WAR_MEMBER_DETAIL, guildId,
                body: { memberRoleId, roundStartSeconds: state.roundStartSeconds }, reportFailure });
        }
    }

    /** 领取尚未确认时让原写回执先更新宝箱盘面。 */
    private requestRewards(reportFailure: boolean): void {
        const guildId = this.visibleGuild;
        if (guildId && this.rewardsOpen && this.writeRequest.pending?.name !== Protocol.GUILD_WAR_REWARD_CLAIM) {
            this.sendDetail({ name: Protocol.GUILD_WAR_REWARDS, guildId, body: {}, reportFailure });
        }
    }

    /** 发送详情查询，以同协议新目标为准，关窗后丢弃旧回复。 */
    private sendDetail(query: DetailRead): void {
        const operations = this.operations;
        const current = this.detailReads.get(query.name);
        if (!operations || (current && JSON.stringify(current.body) === JSON.stringify(query.body))) {
            return;
        }
        this.detailReads.set(query.name, query);
        this.emit(GuildEvent.WarUpdated, undefined);
        void operations.deliver(query.name, query.body, frame => {
            if (this.detailReads.get(query.name) === query && this.visibleGuild === query.guildId) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (this.detailReads.get(query.name) !== query) {
                return;
            }
            this.detailReads.delete(query.name);
            this.emit(GuildEvent.WarUpdated, undefined);
            if (query.name === Protocol.GUILD_WAR_REPLAY) {
                query.done(null);
            }
            if (query.reportFailure) {
                GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("guild.warDetailsFailed"));
            }
        });
    }

    /** 校验当前详情和轮次再提交 Model，原始战报经完整解析后交给播放器。 */
    private acceptDetail(name: DetailRead["name"], data: unknown): void {
        const query = this.detailReads.get(name);
        if (!query || query.guildId !== this.visibleGuild) {
            return;
        }
        if (query.name === Protocol.GUILD_WAR_HISTORY) {
            const state = data as GuildWarBattleResults;
            const { road, roundStartSeconds } = query.body;
            if (state.guildId !== query.guildId || (roundStartSeconds && state.roundStartSeconds !== roundStartSeconds)
                || state.roads.length !== 1 || state.roads[0].road !== road) {
                throw new Error("公会战路线战况与当前请求不符");
            }
            GuildWarModel.instance.commitHistory(road, state);
        } else if (query.name === Protocol.GUILD_WAR_ROAD_ACTIVE) {
            const state = data as GuildWarActiveRoad;
            if (state.guildId !== query.guildId || state.road !== query.body.road
                || state.roundStartSeconds !== query.body.roundStartSeconds) {
                throw new Error("公会战实时队列与当前请求不符");
            }
            const battle = GuildWarModel.instance.snapshot?.battle;
            if (battle?.status === "FIGHTING" && battle.roundStartSeconds === state.roundStartSeconds) {
                GuildWarModel.instance.commitActiveRoad(state);
            }
        } else if (query.name === Protocol.GUILD_WAR_MEMBER_DETAIL) {
            const { member } = data as { member: GuildWarMemberFormation };
            if (member.guildId !== query.guildId || member.roleId !== query.body.memberRoleId
                || member.roundStartSeconds !== query.body.roundStartSeconds) {
                throw new Error("公会战冻结阵容与当前请求不符");
            }
            if (GuildWarModel.instance.snapshot?.roundStartSeconds === member.roundStartSeconds) {
                GuildWarModel.instance.commitMemberDetail(member);
            }
        } else if (query.name === Protocol.GUILD_WAR_REWARDS) {
            const state = data as GuildWarChestState;
            if (state.guildId !== query.guildId) {
                throw new Error("公会战宝箱资料与当前公会不符");
            }
            GuildWarModel.instance.commitRewards(state);
        } else {
            const { battleId, replay } = data as { battleId: string; replay: Parameters<typeof BattleReplayUtils.encodeVerified>[0] };
            if (battleId !== query.body.battleId) {
                throw new Error("公会战回放与当前请求不符");
            }
            query.done(BattleReplayUtils.encodeVerified(replay));
        }
        this.detailReads.delete(name);
        this.emit(GuildEvent.WarUpdated, undefined);
    }

    /** 新写入需要当前会籍、地图和最近一版赛程同时有效。 */
    private canWrite(state: GuildWarState): boolean {
        return !!this.operations && !this.busy && this.visibleGuild === state.guildId
            && GuildModel.instance.snapshot?.guild?.id === state.guildId;
    }

    /** 发送已保留的命令；未知结果只等待重连，明确失败后补读当前阵容。 */
    private sendWrite(): void {
        const write = this.writeRequest.pending;
        if (!write || !this.operations || !this.writeRequest.begin()) {
            return;
        }
        this.emit(GuildEvent.WarUpdated, undefined);
        void this.operations.deliver(write.name, write.body, frame => {
            if (this.writeRequest.pending === write) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (this.writeRequest.pending !== write) {
                return;
            }
            if (error instanceof SocketFailure && error.interrupted) {
                this.writeRequest.fail(true, true);
                this.emit(GuildEvent.WarUpdated, undefined);
            } else {
                this.finishWrite(false, true);
            }
            if (this.visibleGuild === write.body.guildId) {
                GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("guild.warActionFailed"));
            }
        });
    }

    /** 结束本次写入，并在地图仍可见时从服务端取回完整三路。 */
    private finishWrite(success: boolean, refresh: boolean): void {
        const write = this.writeRequest.pending;
        this.writeRequest.complete();
        if (refresh) {
            this.request(false);
        }
        this.emit(GuildEvent.WarUpdated, undefined);
        write?.done?.(success);
    }

    /** 读取界面正在使用的公会，地图和它的主城入口共用身份。 */
    private currentGuild(): string | null {
        return this.visibleGuild ?? this.shortcutGuild;
    }

    /** 可见公会变化时清除旧快照，只为新的有效入口补读。 */
    private reconcile(previous: string | null): void {
        if (previous === this.currentGuild()) {
            return;
        }
        this.pending = null;
        this.refreshQueued = false;
        this.retryAtSeconds = 0;
        this.historyRoad = null;
        this.selectedMember = null;
        this.rewardsOpen = false;
        this.detailReads.clear();
        GuildWarModel.instance.reset();
        this.emit(GuildEvent.WarUpdated, undefined);
        this.refreshVisible();
    }

    /** 同一公会最多一个在途读请求，失败时保留旧结果并限制自动重试。 */
    private request(reportFailure: boolean): void {
        const guildId = this.currentGuild();
        const operations = this.operations;
        const now = GlobalClock.instance.nowSeconds();
        if (!guildId || !operations || this.busy || now === null || guildId !== GuildModel.instance.snapshot?.guild?.id) {
            return;
        }
        const request = { guildId };
        this.pending = request;
        this.retryAtSeconds = now + 5;
        this.emit(GuildEvent.WarUpdated, undefined);
        void operations.deliver(Protocol.GUILD_WAR_INFO, {}, frame => {
            if (this.pending !== request) {
                return;
            }
            if (request.guildId === GuildModel.instance.snapshot?.guild?.id) {
                ProtocolRouter.instance.dispatch(this, frame);
            } else {
                this.pending = null;
                this.emit(GuildEvent.WarUpdated, undefined);
            }
        }, error => {
            if (this.pending !== request) {
                return;
            }
            this.pending = null;
            this.refreshQueued = false;
            this.emit(GuildEvent.WarUpdated, undefined);
            if (reportFailure && this.visibleGuild === request.guildId) {
                GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("guild.warScheduleFailed"));
            }
        });
    }

    /** 登记地图、布阵、战报、成员详情和宝箱的正式回包。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.GUILD_WAR_INFO, Protocol.GUILD_WAR_FORMATION_SAVE, Protocol.GUILD_WAR_ORDER_ADJUST,
            Protocol.GUILD_WAR_HISTORY, Protocol.GUILD_WAR_REPLAY, Protocol.GUILD_WAR_REWARDS, Protocol.GUILD_WAR_REWARD_CLAIM,
            Protocol.GUILD_WAR_ROAD_ACTIVE, Protocol.GUILD_WAR_MEMBER_DETAIL,
        ]));
    }

    /** 应用切换角色时使旧查询失效，并清除两个界面的业务上下文。 */
    protected onResetSession(): void {
        this.visibleGuild = null;
        this.shortcutGuild = null;
        this.pending = null;
        this.refreshQueued = false;
        this.writeRequest.reset();
        this.historyRoad = null;
        this.selectedMember = null;
        this.rewardsOpen = false;
        this.detailReads.clear();
        this.retryAtSeconds = 0;
        GuildWarModel.instance.reset();
    }

    /** 应用退出时释放注入的连接通道引用。 */
    protected onDispose(): void {
        this.operations = null;
        this.account = null;
        this.showReward = null;
    }
}
