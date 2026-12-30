/** 浮空岛请求与结算入口。沿用主城校准时钟，换页不断单，换号丢弃全部请求。 */
import { FLOATING_ISLANDS_RULES as rules } from "../../game/config/FloatingIslandsRules.generated";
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
import type {
    FloatingIslandsBuyCountReceipt, FloatingIslandsChallengeReceipt, FloatingIslandsRankState, FloatingIslandsState,
} from "./data/FloatingIslandsData";
import { FloatingIslandsModel } from "./FloatingIslandsModel";
import { FloatingIslandsEvent } from "./utils/FloatingIslandsEvent";

const { FLOATING_INFO: info, FLOATING_CHALLENGE: challenge, FLOATING_BUY_COUNT: buy, FLOATING_RANK: rank } = Protocol;

interface Command {
    name: typeof challenge | typeof buy;
    body: { requestId: string; expectedSessionDay: string; expectedBoughtCount?: number; expectedPrice?: number };
}

export class FloatingIslandsController extends BaseController {
    public static readonly instance = new FloatingIslandsController();
    private readonly model = FloatingIslandsModel.instance;
    private readonly gate = new SerialRequestGate<Command>();
    private operations?: Pick<AccountOperations, "deliver">;
    private account?: AccountModel;
    private enabled = false;
    private paused = false;
    private revision = 0;
    private attempt = 0;
    private retryAt = 0;
    private rankAttempt = 0;
    private board?: { retries: number; retryAt: number };

    /** FeatureSessions 注入当前角色与认证通道。 */
    public configure(operations: Pick<AccountOperations, "deliver">, account: AccountModel): void {
        this.operations = operations;
        this.account = account;
    }

    public get state(): FloatingIslandsState | null { return this.model.state; }
    public get rank(): FloatingIslandsRankState | null { return this.model.rank; }
    public get busy(): boolean { return this.paused || this.gate.busy; }
    public get tokens(): number { return BagModel.instance.quantity(rules.challengeRewards[0].itemId); }

    /** 首次读取前用导表门槛。世界等级随英雄名册的资产快照同步。 */
    public get gateCode(): string {
        const gate = this.state ?? rules;
        if ((this.account?.snapshot.role?.level ?? 0) < gate.requiredRoleLevel) {
            return "FLOATING_ROLE_LEVEL";
        }
        const world = HeroRosterModel.instance.snapshot.godEquipment?.worldLevel ?? 0;
        return world < gate.requiredWorldLevel ? "FLOATING_WORLD_LEVEL" : "";
    }

    public get remainingSeconds(): number {
        const now = GlobalClock.instance.nowSeconds();
        return now === null || !this.state ? 0 : Math.max(0, this.state.stageEndAtSeconds - now);
    }

    public get active(): boolean {
        return this.enabled && !this.paused && !this.gateCode && this.state?.stage === 2 && this.remainingSeconds > 0;
    }

    /** 1017500 只看可用次数，不引导付费购买。 */
    public get reminder(): boolean { return this.active && this.state.remainingAttempts > 0; }

    /** 资产推送只刷新显示，首次解锁和重连才补读。未决原单优先于当前资格。 */
    public sync(ready: boolean, authenticated = false, revision = this.revision): void {
        const entering = ready && !this.enabled;
        this.enabled = ready && !this.gateCode;
        this.revision = revision;
        if (authenticated) {
            this.paused = false;
        }
        if (ready && (entering || authenticated) && (this.enabled || this.gate.pending)) {
            this.refresh();
        }
        this.emit(FloatingIslandsEvent.Updated, undefined);
    }

    /** 共用主城秒钟。仅按服务端给定的阶段末补读，不在客户端推算下一活动日。 */
    public tick(): void {
        const now = GlobalClock.instance.nowSeconds() ?? 0;
        const due = this.retryAt || this.state?.stageEndAtSeconds;
        if (due && now >= due) {
            this.refresh();
        }
        if (this.board?.retryAt && now >= this.board.retryAt) {
            this.readRank();
        }
    }

    /** 断线保留原请求号及确认时的整笔报价，旧回调全部失效。 */
    public pause(): void {
        this.paused = true;
        this.attempt++;
        this.rankAttempt++;
        this.gate.fail(!!this.gate.pending, true);
        this.emit(FloatingIslandsEvent.Updated, undefined);
    }

    public refresh(): void {
        this.send();
    }

    /** 布阵确认可能跨场或过期。不能替玩家消耗下一场免费次数。 */
    public selectChallenge(owner: BaseView): void {
        const state = this.state;
        const available = () => this.reminder && !this.busy && !BattleSessionManager.instance.get("floating")
            && this.state.roleId === state.roleId && this.state.sessionDay === state.sessionDay;
        if (available()) {
            this.emit(FloatingIslandsEvent.Formation, {
                owner,
                complete: confirmed => {
                    if (confirmed && available()) {
                        this.send({ name: challenge, body: {
                            requestId: RequestIdUtils.create(), expectedSessionDay: state.sessionDay,
                        } });
                    }
                },
            });
        }
    }

    /** 只提交玩家刚确认的次数和价格，同价不同次也必须重新确认。 */
    public buyCount(quote: FloatingIslandsState): void {
        if (this.busy || !this.state || this.state.roleId !== quote.roleId) {
            return;
        }
        if (!this.active || this.state.sessionDay !== quote.sessionDay) {
            this.reject("FLOATING_SESSION_CHANGED");
            return;
        }
        if (!quote.nextBuyPrice || this.state.boughtCount !== quote.boughtCount
            || this.state.nextBuyPrice !== quote.nextBuyPrice) {
            this.reject("FLOATING_PRICE_CHANGED");
            return;
        }
        this.send({ name: buy, body: {
            requestId: RequestIdUtils.create(), expectedSessionDay: quote.sessionDay,
            expectedBoughtCount: quote.boughtCount, expectedPrice: quote.nextBuyPrice,
        } });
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
        if (!board || !this.enabled || this.paused || !this.operations || !this.state) {
            return;
        }
        board.retryAt = 0;
        const current = ++this.rankAttempt;
        void this.operations.deliver(rank, { sessionDay: this.state.sessionDay }, frame => {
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
            this.emit(FloatingIslandsEvent.RankFailed, undefined);
            this.notifyFailure(failure?.code);
        });
    }

    /** 只接收当前会话的成功回包。旧挑战可交付原战报，不得倒灌状态或资产。 */
    public onNotify(name: ProtocolName, data: unknown): void {
        if (name === rank) {
            this.model.commitRank(data as FloatingIslandsRankState);
        } else {
            const replay = this.gate.complete();
            if (name === info) {
                if (this.accept(data as FloatingIslandsState)) {
                    this.readRank();
                } else {
                    this.retryAt = (GlobalClock.instance.nowSeconds() ?? 0) + 1;
                }
            } else {
                const receipt = data as FloatingIslandsChallengeReceipt | FloatingIslandsBuyCountReceipt;
                const accepted = this.remainingSeconds > 0 && this.accept(receipt.state);
                if (name === challenge) {
                    this.play(receipt as FloatingIslandsChallengeReceipt);
                }
                if (replay || !accepted) {
                    this.refresh();
                }
            }
        }
        this.emit(FloatingIslandsEvent.Updated, undefined);
    }

    /** 统一资产包可能先于原单回执到达。 */
    private accept(state: FloatingIslandsState): boolean {
        return state.assetRevision >= this.revision && this.model.commit(state);
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [info, rank, challenge, buy]));
    }

    /** FeatureSessions 同时清空所有战斗通道。 */
    protected onResetSession(): void {
        this.attempt++;
        this.cancelRank();
        this.gate.reset();
        this.model.reset();
        this.retryAt = this.revision = 0;
        this.enabled = this.paused = false;
        this.emit(FloatingIslandsEvent.Updated, undefined);
    }

    protected onDispose(): void {
        this.account = this.operations = undefined;
    }

    /** 先创建会话再通知舞台，已离页时战报继续在后台推进。 */
    private play(receipt: FloatingIslandsChallengeReceipt): void {
        try {
            BattleSessionManager.instance.startFloating(receipt, GlobalI18n.instance.t("floating.title"));
            this.emit(FloatingIslandsEvent.Challenge, undefined);
        } catch (error) {
            GlobalLog.shared.classified("MODULE", "warn", "FloatingIslandsController", String(error));
            GlobalUI.instance.toast(GlobalI18n.instance.t("battle.replayFailed"));
        }
    }

    /** 查询、挑战、购次共用串行出口。补投等待期间拒绝覆盖原命令。 */
    private send(command?: Command): void {
        if (!this.operations || (!this.enabled && !this.gate.pending) || this.paused || !this.gate.begin(command)) {
            return;
        }
        this.retryAt = 0;
        const current = ++this.attempt;
        const pending = this.gate.pending;
        this.emit(FloatingIslandsEvent.Updated, undefined);
        void this.operations.deliver(pending?.name ?? info, pending?.body ?? {}, frame => {
            if (current !== this.attempt || !this.gate.inFlight) {
                return;
            }
            if (pending && (frame.body as FloatingIslandsChallengeReceipt).requestId !== pending.body.requestId) {
                throw new SocketFailure("INVALID_MESSAGE");
            }
            ProtocolRouter.instance.dispatch(this, frame);
        }, error => {
            if (current === this.attempt && this.gate.inFlight) {
                this.failed(error);
            }
        });
    }

    /** 断线等待鉴权。服务繁忙沿用原单，明确拒绝才解除报价锁。 */
    private failed(error: unknown): void {
        const failure = error instanceof SocketFailure ? error : null;
        if (failure?.interrupted || failure?.unauthorized) {
            this.pause();
            return;
        }
        const retry = failure?.code === "BUSY";
        const pending = this.gate.pending;
        const reloading = this.gate.reloadAfterReplay;
        this.gate.fail(!!pending, retry);
        if (retry || !pending) {
            this.retryAt = (GlobalClock.instance.nowSeconds() ?? 0) + (retry ? 1 : 10);
        }
        if (!retry) {
            if (pending) {
                this.reject(failure?.code, reloading);
            } else {
                this.notifyFailure(failure?.code);
            }
        }
        this.emit(FloatingIslandsEvent.Updated, undefined);
    }

    /** 不按新报价自动下单。次数、场次失效只更新状态。 */
    private reject(code: string, reloading = false): void {
        this.notifyFailure(code);
        if (reloading || ["FLOATING_NOT_OPEN", "FLOATING_SESSION_CHANGED", "FLOATING_ATTEMPTS_EXHAUSTED",
            "FLOATING_BUY_LIMIT", "FLOATING_PRICE_CHANGED"].includes(code)) {
            this.refresh();
        }
    }

    private notifyFailure(code: string): void {
        const localized = code?.startsWith("FLOATING_") || code === "IDEMPOTENCY_CONFLICT" || code === "NOT_ENOUGH_DIAMONDS";
        const key = localized ? "floating.failure." + code : code === "BUSY" ? "login.failure.BUSY" : "socket.failure.INVALID_MESSAGE";
        GlobalUI.instance.toast(GlobalI18n.instance.t(key));
    }
}
