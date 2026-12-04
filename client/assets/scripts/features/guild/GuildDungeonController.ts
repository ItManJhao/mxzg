/**
 * 公会副本的认证控制器，负责读取进度和排名、保存独立阵容、购买次数与挑战。
 * 在途写请求跨断线保留原编号，回执和统一资产均获确认后才交付购买或挑战结果。
 */
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import { Protocol, type GuildDungeonChallengeRequest, type GuildDungeonDamageRanking, type GuildDungeonFormationSaved,
    type GuildDungeonLast, type GuildDungeonPurchaseReceipt, type GuildDungeonPurchaseRequest, type GuildDungeonReceipt,
    type GuildDungeonState, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import type { AccountOperations } from "../account/AccountOperations";
import { BattleReplayUtils } from "../battle/utils/BattleReplayUtils";
import type { FormationSaveRequest } from "../hero/data/FormationData";
import { GuildDungeonModel } from "./GuildDungeonModel";
import { GuildModel } from "./GuildModel";
import { GuildEvent } from "./utils/GuildEvent";

/** 持久写入命令及发起时的公会上下文，重连重发时沿用原字段。 */
type GuildDungeonWrite = {
    readonly protocol: typeof Protocol.GUILD_DUNGEON_FORMATION_SAVE;
    readonly body: FormationSaveRequest;
} | {
    readonly protocol: typeof Protocol.GUILD_DUNGEON_CHALLENGE;
    readonly body: GuildDungeonChallengeRequest;
} | {
    readonly protocol: typeof Protocol.GUILD_DUNGEON_BUY;
    readonly body: GuildDungeonPurchaseRequest;
};

/** 等待统一资产版本的回执展示；成员归属变化时不再调用原窗回调。 */
interface GuildDungeonAssetConfirmation {
    readonly guildId: string;
    readonly assetRevision: number;
    readonly display: () => void;
}

/** 快照迟到多久后允许玩家手动重新鉴权，单位毫秒。 */
const ASSET_RECOVERY_DELAY = 3500;

export class GuildDungeonController extends BaseController {
    /** 由应用装配和重置的公会副本控制器。 */
    public static readonly instance = new GuildDungeonController();

    /** 当前应用提供的账号请求通道，释放后为空。 */
    private operations: AccountOperations | null = null;

    /** 当前打开公会副本的公会编号，关页后停止主动读取。 */
    private visibleGuild: string | null = null;

    /** 串行读取和写入。中断时保留原命令，资产确认后才结束写入。 */
    private readonly requests = new SerialRequestGate<GuildDungeonWrite>();

    /** 等待共享状态读取完成，写回执结束后补读真实进度。 */
    private refreshQueued = false;

    /** 伤害详情窗口打开时补读排名，关闭时清除等待标记。 */
    private rankingVisible = false;

    /** 先读取共享状态，再按最新首领读取详情页。 */
    private rankingQueued = false;

    /** 独立阵容页等待保存的回调，回执确认后释放。 */
    private formationSaved: ((success: boolean) => void) | null = null;

    /** 购买次数同步完资产后，回传收到确认的新首领供界面打开布阵。 */
    private purchased: ((state: GuildDungeonState) => void) | null = null;

    /** 回执通过校验，等待奖励或扣费对应版本的资产提交。 */
    private awaitingAssets: GuildDungeonAssetConfirmation | null = null;

    /** 同一会话已提交的统一资产版本，用于确认奖励实际到账。 */
    private assetRevision = 0;
    /** 对应当前回执的快照超时计时器，收到资产、换号或销毁时清除。 */
    private assetWaitTimer: ReturnType<typeof setTimeout> | null = null;
    /** 为真时允许用统一鉴权首包补读迟到资产。 */
    private assetRecoveryNeeded = false;

    /** 有在途请求或待确认资产时暂时禁止其他交互。 */
    public get busy(): boolean {
        return this.requests.inFlight || this.awaitingAssets !== null;
    }

    /** 断线后的待确认写请求可用原请求编号恢复。 */
    public get needsRetry(): boolean {
        return !this.busy && this.requests.pending !== null;
    }

    /** 首包迟到时开放刷新按钮，期间仍禁止再次挑战。 */
    public get canRecoverAssets(): boolean {
        return this.assetRecoveryNeeded;
    }

    /** 装配唯一认证通道。 */
    public configure(operations: AccountOperations): void {
        this.operations = operations;
    }

    /** 进入副本后读取当前公会进度；离开仅撤销展示，保留在途请求。 */
    public setVisible(guildId: string | null): void {
        this.visibleGuild = guildId;
        if (guildId) {
            this.refreshQueued = this.requests.pending !== null;
            this.refreshVisible();
        } else {
            this.refreshQueued = false;
            this.setRankingVisible(false);
            GuildDungeonModel.instance.takePlayback();
        }
    }

    /** 手动刷新和重新鉴权优先恢复未确认写请求，否则读取最新血量与次数。 */
    public refreshVisible(): void {
        if (!this.visibleGuild) {
            return;
        }
        if (this.busy) {
            this.refreshQueued = true;
            return;
        }
        const pending = this.requests.pending;
        if (pending) {
            this.send(pending.protocol, pending.body);
        } else {
            this.rankingQueued = this.rankingVisible;
            this.send(Protocol.GUILD_DUNGEON_INFO, {});
        }
    }

    /** 声明伤害排名详情可见，读取当前首领榜单。 */
    public setRankingVisible(visible: boolean): void {
        this.rankingVisible = visible;
        this.rankingQueued = visible;
        if (visible && this.visibleGuild && !this.busy && !this.requests.pending) {
            this.readRanking();
        }
    }

    /** 确认实际购买报价后下发一次订单；连接中断时保持同一个请求编号。 */
    public purchaseAttempt(quote: GuildDungeonState, done: (state: GuildDungeonState) => void): void {
        const state = GuildDungeonModel.instance.state;
        if (!this.canWrite(state) || state.guildId !== quote.guildId || state.resetAtSeconds !== quote.resetAtSeconds
            || state.purchasedAttempts !== quote.purchasedAttempts || state.nextPurchaseDiamonds !== quote.nextPurchaseDiamonds
            || !state.challengeOpen || state.remainingAttempts > 0
            || state.remainingPurchases < 1 || state.nextPurchaseDiamonds < 1) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.purchaseChanged"));
            return;
        }
        const body: GuildDungeonPurchaseRequest = {
            requestId: RequestIdUtils.create(),
            guildId: state.guildId,
            resetAtSeconds: state.resetAtSeconds,
            expectedPurchasedAttempts: state.purchasedAttempts,
            maxDiamonds: state.nextPurchaseDiamonds,
        };
        this.purchased = done;
        this.requests.enqueue({ protocol: Protocol.GUILD_DUNGEON_BUY, body });
        this.send(Protocol.GUILD_DUNGEON_BUY, body);
    }

    /** 只在编辑基准仍匹配时保存独立阵容，页面完成回调由服务端回执触发。 */
    public saveFormation(draft: Omit<FormationSaveRequest, "requestId">, done: (success: boolean) => void): void {
        const state = GuildDungeonModel.instance.state;
        if (!this.canWrite(state) || draft.expectedVersion !== state.formation.version) {
            done(false);
            return;
        }
        this.formationSaved = done;
        const body = { ...draft, requestId: RequestIdUtils.create() };
        this.requests.enqueue({ protocol: Protocol.GUILD_DUNGEON_FORMATION_SAVE, body });
        this.send(Protocol.GUILD_DUNGEON_FORMATION_SAVE, body);
    }

    /** 提交所见首领及刚保存的独立阵容版本，服务端检查共享进度与个人资格。 */
    public challenge(bossId: number): void {
        const state = GuildDungeonModel.instance.state;
        if (!this.canWrite(state)) {
            return;
        }
        if (state.boss.id !== bossId) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.bossChanged"));
            return;
        }
        if (!state.challengeOpen || state.remainingAttempts === 0 || state.formation.slots.length === 0) {
            return;
        }
        const body = {
            requestId: RequestIdUtils.create(),
            guildId: state.guildId,
            bossId,
            expectedVersion: state.version,
            formationVersion: state.formation.version,
        };
        this.requests.enqueue({ protocol: Protocol.GUILD_DUNGEON_CHALLENGE, body });
        this.send(Protocol.GUILD_DUNGEON_CHALLENGE, body);
    }

    /** 读取成员在当前公会的最近一场真实战报，不改变次数及资产。 */
    public openLastBattle(): void {
        if (this.visibleGuild && !this.busy && !this.requests.pending) {
            this.send(Protocol.GUILD_DUNGEON_LAST, {});
        }
    }

    /** 已确认结算的恢复只重新鉴权取首包，挑战命令保持已完成。 */
    public recoverAssets(): void {
        const playback = this.awaitingAssets;
        if (!playback || !this.assetRecoveryNeeded || !this.operations) {
            return;
        }
        this.assetRecoveryNeeded = false;
        this.emit(GuildEvent.DungeonUpdated, undefined);
        void this.operations.refreshSnapshot().then(() => {
            if (this.awaitingAssets === playback) {
                this.scheduleAssetRecovery();
            }
        }, error => {
            if (this.awaitingAssets === playback) {
                this.assetRecoveryNeeded = true;
                this.emit(GuildEvent.DungeonUpdated, undefined);
                if (this.visibleGuild) {
                    GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("guild.dungeonSettlementFailed"));
                }
            }
        });
    }

    /** 统一资产快照达到确认版本后交付本次真实结算。 */
    public observeAssets(revision: number): void {
        this.assetRevision = revision;
        const confirmation = this.awaitingAssets;
        if (!confirmation || confirmation.assetRevision > revision) {
            return;
        }
        const visible = this.visibleGuild === confirmation.guildId;
        this.finish(true, visible ? confirmation.display : undefined);
    }

    /** 公会副本状态提交后，延迟展示至统一资产达到真实回执版本。 */
    private confirmAssets(confirmation: GuildDungeonAssetConfirmation): void {
        this.awaitingAssets = confirmation;
        this.observeAssets(this.assetRevision);
        if (this.awaitingAssets) {
            this.scheduleAssetRecovery();
        }
    }

    /** 路由校验通过后把状态、独立阵容和冻结结算分别提交给模块。 */
    public onNotify(name: ProtocolName, data: unknown): void {
        switch (name) {
            case Protocol.GUILD_DUNGEON_INFO:
                this.acceptState(data as GuildDungeonState);
                this.finish();
                break;
            case Protocol.GUILD_DUNGEON_FORMATION_SAVE:
                this.acceptFormation(data as GuildDungeonFormationSaved);
                break;
            case Protocol.GUILD_DUNGEON_CHALLENGE:
                this.acceptBattle(data as GuildDungeonReceipt);
                break;
            case Protocol.GUILD_DUNGEON_LAST:
                this.acceptLast((data as GuildDungeonLast).receipt);
                break;
            case Protocol.GUILD_DUNGEON_RANKING:
                this.acceptRanking(data as GuildDungeonDamageRanking);
                break;
            case Protocol.GUILD_DUNGEON_BUY:
                this.acceptPurchase(data as GuildDungeonPurchaseReceipt);
                break;
        }
    }

    /** 注册认证通道交付的公会副本协议。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.GUILD_DUNGEON_INFO, Protocol.GUILD_DUNGEON_FORMATION_SAVE,
            Protocol.GUILD_DUNGEON_CHALLENGE, Protocol.GUILD_DUNGEON_LAST,
            Protocol.GUILD_DUNGEON_RANKING, Protocol.GUILD_DUNGEON_BUY,
        ]));
    }

    /** 应用切换角色时清理请求和快照，旧会话回包由认证通道隔离。 */
    protected onResetSession(): void {
        this.visibleGuild = null;
        this.requests.reset();
        this.refreshQueued = false;
        this.rankingVisible = false;
        this.rankingQueued = false;
        this.formationSaved = null;
        this.purchased = null;
        this.awaitingAssets = null;
        this.assetRevision = 0;
        this.clearAssetRecovery();
        GuildDungeonModel.instance.reset();
    }

    /** 应用销毁时释放账号通道。 */
    protected onDispose(): void {
        this.operations = null;
    }

    /** 当前窗口、成员归属和自然日匹配后才提交新操作。 */
    private canWrite(state: GuildDungeonState | null): state is GuildDungeonState {
        const now = GlobalClock.instance.nowSeconds();
        return !!state && !this.requests.busy && !this.awaitingAssets && state.guildId === this.visibleGuild
            && GuildModel.instance.snapshot?.guild?.id === state.guildId
            && now !== null && now < state.resetAtSeconds;
    }

    /** 从同一认证连接发送查询或写入，统一向依附窗口交付更新。 */
    private send(
        protocol: GuildDungeonWrite["protocol"] | typeof Protocol.GUILD_DUNGEON_INFO
            | typeof Protocol.GUILD_DUNGEON_LAST | typeof Protocol.GUILD_DUNGEON_RANKING,
        body: object,
    ): void {
        if (!this.operations || !this.isInitialized || !this.requests.begin()) {
            return;
        }
        this.emit(GuildEvent.DungeonUpdated, undefined);
        void this.operations.deliver(protocol, body, frame => ProtocolRouter.instance.dispatch(this, frame),
            error => this.onFailure(error));
    }

    /** 只提交当前公会的已校验状态，退会期间收到的旧公会快照直接忽略。 */
    private acceptState(state: GuildDungeonState): void {
        if (GuildModel.instance.snapshot?.guild?.id === state.guildId) {
            GuildDungeonModel.instance.commit(state);
        }
    }

    /** 若读取排名期间公会恰好击杀首领，先补读最新进度再获取新榜。 */
    private acceptRanking(ranking: GuildDungeonDamageRanking): void {
        const snapshot = GuildDungeonModel.instance.state;
        if (this.rankingVisible && ranking.guildId === this.visibleGuild
            && snapshot?.guildId === ranking.guildId && ranking.bossId > snapshot.boss.id) {
            this.refreshQueued = true;
        } else {
            GuildDungeonModel.instance.commitRanking(ranking);
        }
        this.finish();
    }

    /** 确认原阵容草稿，改动版递增一次，原样确认可保持版本。 */
    private acceptFormation(receipt: GuildDungeonFormationSaved): void {
        const pending = this.requests.pending;
        if (!pending || pending.protocol !== Protocol.GUILD_DUNGEON_FORMATION_SAVE
            || receipt.requestId !== pending.body.requestId
            || receipt.formation.version < pending.body.expectedVersion
            || receipt.formation.version > pending.body.expectedVersion + 1
            || receipt.formation.formationId !== pending.body.formationId
            || receipt.formation.slots.length !== pending.body.slots.length
            || pending.body.slots.some(slot => !receipt.formation.slots.some(
                confirm => slot.position === confirm.position && slot.heroId === confirm.heroId))) {
            throw new Error("公会副本阵容保存回执不符");
        }
        GuildDungeonModel.instance.commitFormation(receipt.formation);
        this.finish();
    }

    /** 同一操作的冻结战报、实际伤害和奖励一起校验，再等待资产版本。 */
    private acceptBattle(receipt: GuildDungeonReceipt): void {
        const pending = this.requests.pending;
        if (!pending || pending.protocol !== Protocol.GUILD_DUNGEON_CHALLENGE
            || pending.body.requestId !== receipt.requestId || pending.body.bossId !== receipt.bossId
            || pending.body.guildId !== receipt.state.guildId) {
            throw new Error("公会副本挑战回执不符");
        }
        const playback = { receipt, bytes: BattleReplayUtils.encodeVerified(receipt.replay) };
        this.acceptState(receipt.state);
        this.confirmAssets({
            guildId: receipt.state.guildId,
            assetRevision: receipt.assetRevision,
            display: () => GuildDungeonModel.instance.showPlayback(playback),
        });
    }

    /** 校验原购买命令及回执，资产同步后才打开已获次数的布阵。 */
    private acceptPurchase(receipt: GuildDungeonPurchaseReceipt): void {
        const pending = this.requests.pending;
        if (pending?.protocol !== Protocol.GUILD_DUNGEON_BUY || receipt.requestId !== pending.body.requestId
            || receipt.state.guildId !== pending.body.guildId || receipt.chargedDiamonds > pending.body.maxDiamonds) {
            throw new Error("公会副本购买回执与本次确认不符");
        }
        const purchased = this.purchased;
        this.acceptState(receipt.state);
        this.confirmAssets({
            guildId: receipt.state.guildId,
            assetRevision: receipt.assetRevision,
            display: () => purchased?.(receipt.state),
        });
    }

    /** 手动读取历史战报时只展示已冻结记录，保留此刻首领进度。 */
    private acceptLast(receipt: GuildDungeonReceipt | undefined): void {
        if (this.visibleGuild) {
            if (receipt?.state.guildId === this.visibleGuild) {
                GuildDungeonModel.instance.showPlayback({ receipt, bytes: BattleReplayUtils.encodeVerified(receipt.replay) });
            } else if (!receipt) {
                GlobalUI.instance.toast(GlobalI18n.instance.t("guild.dungeonNoReport"));
            }
        }
        this.finish();
    }

    /** 迟到的快照可由玩家主动恢复，网络自动重连也会正常补读。 */
    private scheduleAssetRecovery(): void {
        this.clearAssetRecovery();
        this.assetWaitTimer = setTimeout(() => {
            this.assetWaitTimer = null;
            this.assetRecoveryNeeded = true;
            this.emit(GuildEvent.DungeonUpdated, undefined);
        }, ASSET_RECOVERY_DELAY);
    }

    /** 完成结算或会话结束后取消恢复计时与入口。 */
    private clearAssetRecovery(): void {
        if (this.assetWaitTimer !== null) {
            clearTimeout(this.assetWaitTimer);
            this.assetWaitTimer = null;
        }
        this.assetRecoveryNeeded = false;
    }

    /** 释放待确认状态，重绘后按需补读在途期间变化的共享数据。 */
    private finish(success = true, display?: () => void): void {
        this.requests.complete();
        this.awaitingAssets = null;
        this.clearAssetRecovery();
        const refresh = this.refreshQueued;
        this.refreshQueued = false;
        const done = this.formationSaved;
        this.formationSaved = null;
        this.purchased = null;
        display?.();
        this.emit(GuildEvent.DungeonUpdated, undefined);
        done?.(success);
        if (refresh && !this.busy) {
            this.refreshVisible();
        } else if (this.rankingQueued && this.rankingVisible && this.visibleGuild && !this.busy) {
            this.readRanking();
        }
    }

    /** 依赖共享状态刷新完毕后只发送一次当前首领榜的查询。 */
    private readRanking(): void {
        this.rankingQueued = false;
        this.send(Protocol.GUILD_DUNGEON_RANKING, {});
    }

    /** 网络中断保留原操作；明确拒绝后解除按钮等待并补读首领进度。 */
    private onFailure(error: unknown): void {
        const pending = this.requests.pending !== null;
        if (error instanceof SocketFailure && error.interrupted) {
            this.requests.fail(pending, true);
            this.emit(GuildEvent.DungeonUpdated, undefined);
        } else {
            if (pending && this.visibleGuild) {
                this.refreshQueued = true;
            }
            this.finish(false);
        }
        if (this.visibleGuild) {
            GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("guild.dungeonRequestFailed"));
        }
    }
}
