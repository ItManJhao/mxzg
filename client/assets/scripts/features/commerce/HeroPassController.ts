/** 战令认证请求、重连幂等重放与自然日刷新，现金订单交给通用商城。 */
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountOperations } from "../account/AccountOperations";
import type { RewardBinding } from "../reward/RewardBinding";
import { CommerceController } from "./CommerceController";
import { HERO_PASS_PERIODS, type HeroPassRewardReceipt, type HeroPassState, type HeroPassTaskData, type HeroPassTrack } from "./data/HeroPassData";
import { HeroPassModel } from "./HeroPassModel";
import { HeroPassEvent } from "./utils/HeroPassEvent";

type Command =
    | { name: typeof Protocol.COMMERCE_HERO_PASS_STATUS; body: object; observation: number }
    | { name: typeof Protocol.COMMERCE_HERO_PASS_CLAIM_REWARD; body: {
        seasonId: number; claimAll: boolean; requestId: string; level?: number; track?: HeroPassTrack;
    } }
    | { name: typeof Protocol.COMMERCE_HERO_PASS_CLAIM_TASK; body: {
        seasonId: number; taskId: number; periodKey: string; requestId: string;
    } }
    | { name: typeof Protocol.COMMERCE_HERO_PASS_BUY_LEVELS; body: {
        seasonId: number; levels: number; requestId: string;
    } };
type WriteCommand = Exclude<Command, { name: typeof Protocol.COMMERCE_HERO_PASS_STATUS }>;

export class HeroPassController extends BaseController {
    public static readonly instance = new HeroPassController();
    public readonly model = HeroPassModel.instance;
    private readonly gate = new SerialRequestGate<Command>();
    private operations?: Pick<AccountOperations, "deliver">;
    private rewards?: Pick<RewardBinding, "restore">;
    private ready = false;
    private readRequested = false;
    private observation = 0;
    private timer?: ReturnType<typeof setTimeout>;

    public get nowMs(): number {
        return (GlobalClock.instance.nowSeconds() ?? 0) * 1000;
    }

    public get busy(): boolean {
        return this.gate.busy;
    }

    public configure(operations: Pick<AccountOperations, "deliver">, rewards: Pick<RewardBinding, "restore">): void {
        this.operations = operations;
        this.rewards = rewards;
    }

    /** 认证后重放原写请求，再补查并订阅当前连接的战令状态。 */
    public sync(): void {
        this.ready = true;
        this.refresh();
    }

    public refresh(): void {
        this.readRequested = true;
        this.drain();
    }

    public claimReward(level: number, track: HeroPassTrack): boolean {
        return this.claimRewards(false, level, track);
    }

    public claimAll(): boolean {
        return this.claimRewards(true);
    }

    public claimTask(task: HeroPassTaskData): boolean {
        const state = this.model.availableAt(this.nowMs);
        const current = HERO_PASS_PERIODS.some(period => this.model.tasksAt(period, this.nowMs)
            .some(row => row.taskId === task.taskId && row.periodKey === task.periodKey && this.model.canClaim(row)));
        return !!state && current && this.write({ name: Protocol.COMMERCE_HERO_PASS_CLAIM_TASK, body: {
            seasonId: state.seasonId, taskId: task.taskId, periodKey: task.periodKey, requestId: RequestIdUtils.create(),
        } });
    }

    public buyLevels(levels: number): boolean {
        const state = this.model.availableAt(this.nowMs);
        return !!state && this.write({ name: Protocol.COMMERCE_HERO_PASS_BUY_LEVELS, body: {
            seasonId: state.seasonId, levels, requestId: RequestIdUtils.create(),
        } });
    }

    /** 使用现有现金链冻结报价并沿用支付确认、到账反馈与订单恢复。 */
    public buyPremium(): boolean {
        const state = this.model.availableAt(this.nowMs);
        if (!state || state.premiumUnlocked) {
            return false;
        }
        const commerce = CommerceController.instance;
        commerce.ensureQuote();
        return commerce.create(state.premiumProductId);
    }

    public onNotify(protocol: ProtocolName, body: unknown): void {
        if (protocol === Protocol.COMMERCE_HERO_PASS_CHANGED) {
            this.observation++;
            this.accept((body as { status: HeroPassState }).status);
            this.emit(HeroPassEvent.Changed, undefined);
            return;
        }
        const request = this.gate.pending;
        this.gate.complete();
        if (protocol === Protocol.COMMERCE_HERO_PASS_STATUS) {
            if (request?.name === Protocol.COMMERCE_HERO_PASS_STATUS && request.observation === this.observation) {
                this.accept(body as HeroPassState);
            }
        } else {
            // 历史幂等回执继续发实际奖励，不能替代本期或本日的状态。
            if (protocol === Protocol.COMMERCE_HERO_PASS_CLAIM_REWARD) {
                this.rewards?.restore((body as HeroPassRewardReceipt).notice);
            } else if (protocol === Protocol.COMMERCE_HERO_PASS_BUY_LEVELS) {
                this.emit(HeroPassEvent.LevelsBought, undefined);
            }
            this.readRequested = true;
        }
        this.drain();
        this.emit(HeroPassEvent.Changed, undefined);
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.COMMERCE_HERO_PASS_STATUS, Protocol.COMMERCE_HERO_PASS_CLAIM_REWARD,
            Protocol.COMMERCE_HERO_PASS_CLAIM_TASK, Protocol.COMMERCE_HERO_PASS_BUY_LEVELS, Protocol.COMMERCE_HERO_PASS_CHANGED,
        ]));
    }

    protected onResetSession(): void {
        this.ready = false;
        this.readRequested = false;
        this.observation = 0;
        this.gate.reset();
        this.model.reset();
        clearTimeout(this.timer);
        this.emit(HeroPassEvent.Changed, undefined);
    }

    protected onDispose(): void {
        this.operations = undefined;
        this.rewards = undefined;
    }

    private claimRewards(all: boolean, level?: number, track?: HeroPassTrack): boolean {
        const state = this.model.availableAt(this.nowMs);
        return !!state && this.write({ name: Protocol.COMMERCE_HERO_PASS_CLAIM_REWARD, body: {
            seasonId: state.seasonId, claimAll: all, requestId: RequestIdUtils.create(), ...(!all ? { level, track } : {}),
        } });
    }

    private write(command: WriteCommand): boolean {
        if (!this.ready || !this.gate.enqueue(command)) {
            return false;
        }
        this.drain();
        this.emit(HeroPassEvent.Changed, undefined);
        return true;
    }

    private drain(): void {
        const operations = this.operations;
        if (!operations || !this.ready || !this.isInitialized || this.gate.inFlight) {
            return;
        }
        const queued = this.gate.pending;
        const request = queued ?? (this.readRequested
            ? { name: Protocol.COMMERCE_HERO_PASS_STATUS, body: {}, observation: this.observation } as const : undefined);
        if (!request || !(queued ? this.gate.begin() : this.gate.begin(request))) {
            return;
        }
        if (request.name === Protocol.COMMERCE_HERO_PASS_STATUS) {
            this.readRequested = false;
        }
        void operations.deliver(request.name, request.body, frame => {
            if (this.gate.pending === request) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (this.gate.pending !== request) {
                return;
            }
            const writing = request.name !== Protocol.COMMERCE_HERO_PASS_STATUS;
            const interrupted = error instanceof SocketFailure && error.interrupted;
            this.gate.fail(writing, interrupted);
            if (interrupted || error instanceof SocketFailure && error.unauthorized) {
                this.ready = false;
            } else if (writing) {
                this.refresh();
            } else {
                this.schedule(2_000);
            }
            this.emit(HeroPassEvent.Changed, undefined);
        });
    }

    private accept(state: HeroPassState): void {
        this.model.replace(state);
        this.schedule();
    }

    /** 到日、周或季的任一个截止点先剔除旧入口，再向服务端读取当前周期。 */
    private schedule(retry?: number): void {
        clearTimeout(this.timer);
        const state = this.model.snapshot;
        const now = this.nowMs;
        const times = state?.active
            ? [state.dailyEndsAtMs, state.weeklyEndsAtMs, state.endsAtMs] : [state?.startsAtMs];
        const next = Math.min(...times.filter((time): time is number => time !== undefined && time > now));
        if (retry !== undefined || next < Infinity) {
            this.timer = setTimeout(() => {
                this.emit(HeroPassEvent.Changed, undefined);
                this.refresh();
            }, retry ?? Math.min(2_147_483_647, Math.max(50, next - now + 50)));
        }
    }
}
