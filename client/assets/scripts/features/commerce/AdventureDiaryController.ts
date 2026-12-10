/** 冒险日记会话订阅、单档领取及周期刷新。 */
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountOperations } from "../account/AccountOperations";
import type { RewardBinding } from "../reward/RewardBinding";
import { AdventureDiaryModel } from "./AdventureDiaryModel";
import type { AdventureDiaryClaimReceipt, AdventureDiaryState, AdventureDiaryTaskData } from "./data/AdventureDiaryData";
import { AdventureDiaryEvent } from "./utils/AdventureDiaryEvent";

type ClaimKind = "TASK" | "LEVEL" | "RECHARGE";
type Command =
    | { name: typeof Protocol.COMMERCE_ADVENTURE_DIARY_STATUS; body: object; observation: number }
    | { name: typeof Protocol.COMMERCE_ADVENTURE_DIARY_CLAIM; body: {
        roundId: number; kind: ClaimKind; key: number; periodKey?: string; requestId: string;
    } };

export class AdventureDiaryController extends BaseController {
    public static readonly instance = new AdventureDiaryController();
    public readonly model = AdventureDiaryModel.instance;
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

    /** 鉴权后重放未确认的原命令，并通过查询订阅本连接的推送。 */
    public sync(): void {
        this.ready = true;
        this.refresh();
    }

    public refresh(): void {
        this.readRequested = true;
        this.drain();
    }

    public claimTask(task: AdventureDiaryTaskData): boolean {
        const current = this.model.tasksAt(this.nowMs)
            .find(row => row.taskId === task.taskId && row.periodKey === task.periodKey);
        return !!current && this.model.canClaim(current) && this.claim("TASK", task.taskId, task.periodKey);
    }

    public claimLevel(level: number): boolean {
        return this.claim("LEVEL", level);
    }

    public claimRecharge(tierId: number): boolean {
        return this.claim("RECHARGE", tierId);
    }

    public onNotify(protocol: ProtocolName, body: unknown): void {
        if (protocol === Protocol.COMMERCE_ADVENTURE_DIARY_CHANGED) {
            this.observation++;
            this.accept((body as { status: AdventureDiaryState }).status);
            this.emit(AdventureDiaryEvent.Changed, undefined);
            return;
        }
        const request = this.gate.pending;
        this.gate.complete();
        if (protocol === Protocol.COMMERCE_ADVENTURE_DIARY_STATUS) {
            if (request?.name === protocol && request.observation === this.observation) {
                this.accept(body as AdventureDiaryState);
            }
        } else {
            // 冻结回执可跨日重放；发奖反馈可恢复，现行状态重新读取。
            const { notice } = body as AdventureDiaryClaimReceipt;
            if (notice) {
                this.rewards?.restore(notice);
            }
            this.readRequested = true;
        }
        this.drain();
        this.emit(AdventureDiaryEvent.Changed, undefined);
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.COMMERCE_ADVENTURE_DIARY_STATUS, Protocol.COMMERCE_ADVENTURE_DIARY_CLAIM,
            Protocol.COMMERCE_ADVENTURE_DIARY_CHANGED,
        ]));
    }

    protected onResetSession(): void {
        clearTimeout(this.timer);
        this.ready = false;
        this.readRequested = false;
        this.observation = 0;
        this.gate.reset();
        this.model.reset();
        this.emit(AdventureDiaryEvent.Changed, undefined);
    }

    protected onDispose(): void {
        this.operations = undefined;
        this.rewards = undefined;
    }

    private claim(kind: ClaimKind, key: number, periodKey?: string): boolean {
        const state = this.model.availableAt(this.nowMs);
        if (!state || !this.ready || !this.gate.enqueue({
            name: Protocol.COMMERCE_ADVENTURE_DIARY_CLAIM,
            body: { roundId: state.roundId, kind, key, ...(periodKey ? { periodKey } : {}), requestId: RequestIdUtils.create() },
        })) {
            return false;
        }
        this.drain();
        this.emit(AdventureDiaryEvent.Changed, undefined);
        return true;
    }

    private drain(): void {
        const operations = this.operations;
        if (!operations || !this.ready || !this.isInitialized || this.gate.inFlight) {
            return;
        }
        const queued = this.gate.pending;
        const request = queued ?? (this.readRequested
            ? { name: Protocol.COMMERCE_ADVENTURE_DIARY_STATUS, body: {}, observation: this.observation } as const : undefined);
        if (!request || !(queued ? this.gate.begin() : this.gate.begin(request))) {
            return;
        }
        const writing = request.name === Protocol.COMMERCE_ADVENTURE_DIARY_CLAIM;
        if (!writing) {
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
            const interrupted = error instanceof SocketFailure && error.interrupted;
            this.gate.fail(writing, interrupted);
            if (interrupted || error instanceof SocketFailure && error.unauthorized) {
                this.ready = false;
            } else if (writing) {
                this.refresh();
            } else {
                this.schedule(2_000);
            }
            this.emit(AdventureDiaryEvent.Changed, undefined);
        });
    }

    private accept(state: AdventureDiaryState): void {
        this.model.replace(state);
        this.schedule();
    }

    /** 到日、轮或下一次开启时间时立即更新入口，随后补读权威状态。 */
    private schedule(retry?: number): void {
        clearTimeout(this.timer);
        const now = this.nowMs;
        const next = this.model.nextRefreshAt();
        if (retry !== undefined || (next !== undefined && now > 0)) {
            this.timer = setTimeout(() => {
                this.emit(AdventureDiaryEvent.Changed, undefined);
                this.refresh();
            }, retry ?? Math.min(2_147_483_647, Math.max(200, next! - now + 50)));
        }
    }
}
