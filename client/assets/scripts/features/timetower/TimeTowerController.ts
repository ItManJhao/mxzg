/** 时空魔塔的角色会话。权威状态控制挑战资格，断线只补投已提交的原单。 */
import { TIME_TOWER_RULES as rules } from "../../game/config/TimeTowerRules.generated";
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import type { BaseView } from "../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import { BagModel } from "../bag/BagModel";
import { BattleSessionManager } from "../battle/BattleSessionManager";
import { HeroRosterModel } from "../hero/HeroRosterModel";
import type { TimeTowerChallengeReceipt, TimeTowerRankState, TimeTowerState } from "./data/TimeTowerData";
import { TimeTowerModel } from "./TimeTowerModel";
import { TimeTowerEvent } from "./utils/TimeTowerEvent";

const { TIME_TOWER_INFO: info, TIME_TOWER_CHALLENGE: challenge, TIME_TOWER_RANK: rank } = Protocol;

interface Command {
    readonly requestId: string;
    readonly expectedSeasonWeek: string;
    readonly expectedMission: number;
}

export class TimeTowerController extends BaseController {
    public static readonly instance = new TimeTowerController();
    private readonly model = TimeTowerModel.instance;
    private readonly gate = new SerialRequestGate<Command>();
    private operations?: Pick<AccountOperations, "deliver">;
    private account?: AccountModel;
    private enabled = false;
    private paused = false;
    private revision = 0;
    private attempt = 0;
    private retryAt = 0;
    private acceptedDay = -1;
    private sentDay = -1;
    private confirmed?: { state: TimeTowerState; day: number };
    private rankAttempt = 0;
    private board?: { retries: number; retryAt: number };

    /** FeatureSessions 注入当前角色与认证通道。 */
    public configure(operations: Pick<AccountOperations, "deliver">, account: AccountModel): void {
        this.operations = operations;
        this.account = account;
    }

    public get state(): TimeTowerState | null { return this.model.state; }
    public get rank(): TimeTowerRankState | null { return this.model.rank; }
    public get busy(): boolean { return this.paused || this.gate.busy || !!this.confirmed; }
    public get tokens(): number { return BagModel.instance.quantity(902035); }

    /** 首次读取前用导表门槛。世界等级随英雄名册的资产快照同步。 */
    public get gateCode(): string {
        const gate = this.state ?? rules;
        if ((this.account?.snapshot.role?.level ?? 0) < gate.requiredRoleLevel) {
            return "TIME_TOWER_ROLE_LEVEL";
        }
        const world = HeroRosterModel.instance.snapshot.godEquipment?.worldLevel ?? 0;
        return world < gate.requiredWorldLevel ? "TIME_TOWER_WORLD_LEVEL" : "";
    }

    public get remainingSeconds(): number {
        const now = GlobalClock.instance.nowSeconds();
        return now === null || !this.state ? 0 : Math.max(0, this.state.stageEndAtSeconds - now);
    }

    /** 两颗红点和挑战按钮使用同一份状态。资产更新或上海跨日后先熄灭，待重读再判断。 */
    public get challengeCode(): string {
        const state = this.state;
        const gate = this.gateCode;
        if (!this.enabled || this.paused || gate || !this.fresh || state.stage !== 2) {
            return gate || "TIME_TOWER_NOT_OPEN";
        }
        if (state.currentLayer >= rules.limit) {
            return "TIME_TOWER_FINISHED";
        }
        if (!state.remainingHearts) {
            return "TIME_TOWER_HEARTS_EXHAUSTED";
        }
        return state.teamJewelStars < state.nextRequiredJewelStars ? "TIME_TOWER_JEWEL_STAR" : "";
    }

    public get reminder(): boolean { return !this.challengeCode; }

    /** 仅用于识别上海日期变化，绝不在本地推算赛季或恢复挑战心。 */
    private get day(): number {
        const now = GlobalClock.instance.nowSeconds();
        return now === null ? -1 : Math.floor((now + 8 * 3600) / 86400);
    }

    private get fresh(): boolean {
        return this.remainingSeconds > 0 && this.acceptedDay === this.day && this.state.assetRevision >= this.revision;
    }

    /** 首次入城错开登录预读峰值。资产连推只更新版本，下一次主城秒钟合并补读。 */
    public sync(ready: boolean, authenticated = false, revision = this.revision): void {
        const wasEnabled = this.enabled;
        this.enabled = ready && !this.gateCode;
        this.revision = revision;
        if (authenticated) {
            this.paused = false;
            this.acceptedDay = -1;
        }
        if (ready && this.gate.pending && !this.paused) {
            this.refresh();
        } else if (this.enabled && !wasEnabled) {
            this.retryAt = (GlobalClock.instance.nowSeconds() ?? 0) + 2;
        } else if (this.enabled && authenticated) {
            this.refresh();
        }
        this.emit(TimeTowerEvent.Updated, undefined);
    }

    /** 到期、跨日或资产迟到时以权威快照为准。繁忙退避期间不重复请求。 */
    public tick(): void {
        const now = GlobalClock.instance.nowSeconds();
        if (now === null || this.paused) {
            return;
        }
        if (this.retryAt ? now >= this.retryAt : this.enabled && !this.fresh) {
            this.refresh();
        }
        if (this.board?.retryAt && now >= this.board.retryAt && this.fresh) {
            this.readRank();
        }
    }

    /** 切断迟到回调。布阵确认未写入前可取消，已发出的挑战保留完整幂等参数。 */
    public pause(): void {
        this.paused = true;
        this.confirmed = undefined;
        this.attempt++;
        this.rankAttempt++;
        this.gate.fail(!!this.gate.pending, true);
        this.emit(TimeTowerEvent.Updated, undefined);
    }

    /** 入塔、结算返回或阶段到期时重读。未决挑战优先查回原单。 */
    public refresh(): void {
        this.send();
    }

    /** 布阵确认后才查当前主队的宝石星数，在途的旧阵容查询不能代替这次重读。 */
    public selectChallenge(owner: BaseView): void {
        if (!this.reminder || this.busy || BattleSessionManager.instance.get("timetower")) {
            return;
        }
        const state = this.state;
        const day = this.acceptedDay;
        let closed = false;
        this.emit(TimeTowerEvent.Formation, {
            owner,
            complete: confirmed => {
                if (closed) {
                    return;
                }
                closed = true;
                if (!confirmed || this.paused || !this.enabled || this.gate.pending || this.state?.roleId !== state.roleId) {
                    return;
                }
                if (day !== this.day) {
                    this.notifyFailure("TIME_TOWER_DAY_CHANGED");
                } else {
                    this.confirmed = { state, day };
                }
                this.gate.reset();
                this.refresh();
            },
        });
    }

    /** 只提交玩家确认的那一周、那一关。新进度须重新确认。 */
    private challengeConfirmed(selected: TimeTowerState): void {
        const code = selected.seasonWeek !== this.state.seasonWeek ? "TIME_TOWER_SEASON_CHANGED"
            : selected.currentLayer !== this.state.currentLayer ? "TIME_TOWER_MISSION_CHANGED" : this.challengeCode;
        if (code) {
            this.notifyFailure(code);
        } else if (!BattleSessionManager.instance.get("timetower")) {
            this.send({ requestId: RequestIdUtils.create(), expectedSeasonWeek: selected.seasonWeek,
                expectedMission: selected.currentLayer + 1 });
        }
    }

    /** 榜单与主状态分别读取，切阶段或断线恢复时重取打开中的榜单。 */
    public loadRank(): void {
        this.model.commitRank(null);
        this.board = { retries: 2, retryAt: 0 };
        this.readRank();
    }

    public cancelRank(): void {
        this.rankAttempt++;
        this.board = undefined;
    }

    /** 只读榜单最多额外重试两次，关窗后迟到的错误不再弹提示。 */
    private readRank(): void {
        const board = this.board;
        if (!board || !this.enabled || this.paused || !this.operations || !this.fresh) {
            return;
        }
        board.retryAt = 0;
        const current = ++this.rankAttempt;
        void this.operations.deliver(rank, { seasonWeek: this.state.seasonWeek }, frame => {
            if (current === this.rankAttempt) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (current !== this.rankAttempt) {
                return;
            }
            const failure = error instanceof SocketFailure ? error : null;
            if (failure?.interrupted || failure?.unauthorized) {
                this.pause();
                return;
            }
            if (failure?.code === "BUSY" && board.retries > 0) {
                board.retries--;
                board.retryAt = (GlobalClock.instance.nowSeconds() ?? 0) + 1;
                return;
            }
            this.cancelRank();
            this.emit(TimeTowerEvent.RankFailed, undefined);
            this.notifyFailure(failure?.code);
        });
    }

    /** 原单回执中的快照可能已过期，仍可播放当时的战报，不得覆盖当前状态。 */
    public onNotify(name: ProtocolName, data: unknown): void {
        if (name === rank) {
            this.model.commitRank(data as TimeTowerRankState);
        } else if (name === info) {
            this.gate.complete();
            const selected = this.confirmed;
            const expired = selected && selected.day !== this.day;
            if (expired) {
                this.confirmed = undefined;
                this.notifyFailure("TIME_TOWER_DAY_CHANGED");
            }
            if (this.accept(data as TimeTowerState)) {
                this.confirmed = undefined;
                this.readRank();
                if (selected && !expired) {
                    this.challengeConfirmed(selected.state);
                }
            } else {
                this.retryAt = (GlobalClock.instance.nowSeconds() ?? 0) + 1;
            }
        } else {
            const receipt = data as TimeTowerChallengeReceipt;
            if (this.gate.complete() || !this.accept(receipt.state)) {
                this.acceptedDay = -1;
                this.refresh();
            }
            this.play(receipt);
        }
        this.emit(TimeTowerEvent.Updated, undefined);
    }

    /** 统一资产快照可能先于回包到达，跨日中的旧查询不计入今天。 */
    private accept(state: TimeTowerState): boolean {
        if (this.sentDay !== this.day || state.assetRevision < this.revision
            || state.stageEndAtSeconds <= GlobalClock.instance.nowSeconds() || !this.model.commit(state)) {
            return false;
        }
        this.acceptedDay = this.sentDay;
        return true;
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [info, rank, challenge]));
    }

    /** FeatureSessions 同时清空所有战斗通道。 */
    protected onResetSession(): void {
        this.attempt++;
        this.cancelRank();
        this.gate.reset();
        this.model.reset();
        this.retryAt = this.revision = 0;
        this.acceptedDay = this.sentDay = -1;
        this.confirmed = undefined;
        this.enabled = this.paused = false;
        this.emit(TimeTowerEvent.Updated, undefined);
    }

    protected onDispose(): void {
        this.account = this.operations = undefined;
    }

    /** 先创建会话再通知舞台，已离页时战报继续在后台推进。 */
    private play(receipt: TimeTowerChallengeReceipt): void {
        try {
            BattleSessionManager.instance.startTimeTower(receipt, GlobalI18n.instance.t("timetower.battle", receipt.mission));
            this.emit(TimeTowerEvent.Challenge, undefined);
        } catch (error) {
            GlobalLog.shared.classified("MODULE", "warn", "TimeTowerController", String(error));
            GlobalUI.instance.toast(GlobalI18n.instance.t("battle.replayFailed"));
        }
    }

    /** 读写串行，资产仅由公共快照链路投递。 */
    private send(command?: Command): void {
        if (!this.operations || (!this.enabled && !this.gate.pending) || this.paused || !this.gate.begin(command)) {
            return;
        }
        this.retryAt = 0;
        this.sentDay = this.day;
        const current = ++this.attempt;
        const pending = this.gate.pending;
        this.emit(TimeTowerEvent.Updated, undefined);
        void this.operations.deliver(pending ? challenge : info, pending ?? {}, frame => {
            if (current !== this.attempt || !this.gate.inFlight) {
                return;
            }
            if (pending && (frame.body as TimeTowerChallengeReceipt).requestId !== pending.requestId) {
                throw new SocketFailure("INVALID_MESSAGE");
            }
            ProtocolRouter.instance.dispatch(this, frame);
        }, error => {
            if (current === this.attempt && this.gate.inFlight) {
                this.failed(error);
            }
        });
    }

    /** 断线等重新鉴权。首次写明确繁忙时撤回确认，只有结果未知的原单才允许再次追查。 */
    private failed(error: unknown): void {
        const failure = error instanceof SocketFailure ? error : null;
        if (failure?.interrupted || failure?.unauthorized) {
            this.pause();
            return;
        }
        const pending = this.gate.pending;
        const retry = failure?.code === "BUSY" && (!pending || this.gate.reloadAfterReplay);
        this.gate.fail(!!pending, retry);
        if (retry || !pending) {
            this.retryAt = (GlobalClock.instance.nowSeconds() ?? 0) + (retry ? 1 : 10);
        }
        if (!retry) {
            this.confirmed = undefined;
            this.notifyFailure(failure?.code);
            if (pending) {
                this.acceptedDay = -1;
                this.refresh();
            }
        }
        this.emit(TimeTowerEvent.Updated, undefined);
    }

    private notifyFailure(code: string): void {
        const localized = code?.startsWith("TIME_TOWER_") || code === "IDEMPOTENCY_CONFLICT";
        const key = localized ? "timetower.failure." + code : code === "BUSY" ? "login.failure.BUSY" : "socket.failure.INVALID_MESSAGE";
        GlobalUI.instance.toast(GlobalI18n.instance.t(key));
    }
}
