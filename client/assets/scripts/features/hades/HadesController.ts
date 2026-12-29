/** 冥域双域进度、挑战与共享报价。换页保留原单与战报，角色切换统一释放。 */
import { HADES_RULES } from "../../game/config/HadesRules.generated";
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { GlobalErrorUtils } from "../../kernel/core/GlobalErrorUtils";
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
import type { RewardBinding } from "../reward/RewardBinding";
import type { HadesChallengeReceipt, HadesRankState, HadesReceipt, HadesReward, HadesState } from "./data/HadesData";
import { HadesModel } from "./HadesModel";
import { HadesEvent } from "./utils/HadesEvent";
import { HadesRulesUtils as Rules } from "./utils/HadesRulesUtils";

const { HADES_INFO: info, HADES_CHALLENGE: challenge, HADES_SWEEP: sweep, HADES_RANK: rank } = Protocol;

interface Command {
    name: typeof challenge | typeof sweep;
    body: { requestId: string; domain: number; expectedFloor?: number; expectedSweepCount?: number };
}

export class HadesController extends BaseController {
    public static readonly instance = new HadesController();
    private readonly model = HadesModel.instance;
    private readonly gate = new SerialRequestGate<Command>();
    private operations?: Pick<AccountOperations, "deliver">;
    private account?: AccountModel;
    private rewards?: Pick<RewardBinding, "restoreItems">;
    private enabled = false;
    private paused = false;
    private attempt = 0;
    private rankAttempt = 0;
    private pendingRank?: { domain: number; retries: number; retryAt: number };
    private retryAt = 0;

    /** 启动时注入认证出口、当前角色和全局奖励队列。 */
    public configure(operations: Pick<AccountOperations, "deliver">, account: AccountModel,
        rewards: Pick<RewardBinding, "restoreItems">): void {
        this.operations = operations;
        this.account = account;
        this.rewards = rewards;
    }

    public get state(): HadesState | null { return this.model.state; }
    public get rank(): HadesRankState | null { return this.model.rank; }
    public get busy(): boolean { return this.paused || this.gate.busy; }
    public get reminder(): boolean { return this.domainDot(1) || this.domainDot(2); }

    /** 未取得玩法快照时按同源门槛展示，世界等级来自权威资产包。 */
    public get gateCode(): string {
        const rules = this.state ?? HADES_RULES;
        if ((this.account?.snapshot.role?.level ?? 0) < rules.requiredRoleLevel) {
            return "HADES_ROLE_LEVEL";
        }
        const world = HeroRosterModel.instance.snapshot.godEquipment?.worldLevel ?? 0;
        return world < rules.requiredWorldLevel ? "HADES_WORLD_LEVEL" : "";
    }

    public passFloor(domain: number): number {
        return (domain === 1 ? this.state?.domain1Floor : this.state?.domain2Floor) ?? 0;
    }

    public quantity(itemId: number): number {
        return BagModel.instance.quantity(itemId);
    }

    /** 1024200 只提示够券的下一关及免钻扫荡；付费档不主动催付。 */
    public domainDot(domain: number): boolean {
        if (!this.enabled || !this.state) {
            return false;
        }
        const passed = this.passFloor(domain);
        const next = HADES_RULES.floors.find(row => row.domain === domain && row.floor === passed + 1);
        const costs: readonly HadesReward[] | undefined = HADES_RULES.sweepCosts[this.state.sweepCount];
        return (!!next && this.quantity(next.cost.itemId) >= next.cost.quantity)
            || (passed > 0 && !!costs && costs.every(cost => cost.itemId !== 900002
                && this.quantity(cost.itemId) >= cost.quantity));
    }

    /** 主城、角色升级与库存快照共用，补查仅在首次解锁或重连发起。 */
    public sync(ready: boolean, authenticated = false): void {
        const enabled = ready && !this.gateCode;
        const entering = enabled && !this.enabled;
        this.enabled = enabled;
        if (authenticated) {
            this.paused = false;
        }
        if (enabled && (entering || authenticated)) {
            this.refresh();
            this.readRank();
        }
        this.emit(HadesEvent.Updated, undefined);
    }

    /** 共用主城秒钟；跨日只读最新次数，客户端不猜测重置结果。 */
    public tick(): void {
        const now = GlobalClock.instance.nowSeconds() ?? 0;
        const due = this.retryAt || this.state?.resetAtSeconds;
        if (due && now >= due) {
            this.refresh();
        }
        if (this.pendingRank?.retryAt && now >= this.pendingRank.retryAt) {
            this.readRank();
        }
    }

    /** 未决命令保留原编号和报价，旧连接回调全部失效。 */
    public pause(): void {
        this.paused = true;
        this.attempt++;
        this.rankAttempt++;
        this.gate.fail(!!this.gate.pending, true);
        this.emit(HadesEvent.Updated, undefined);
    }

    public refresh(): void {
        this.send();
    }

    /** 重新进入同域也先清空旧名次；快速切域只交付最后一次选择。 */
    public loadRank(domain: number): void {
        this.model.commitRank(null);
        this.pendingRank = { domain, retries: 2, retryAt: 0 };
        this.readRank();
    }

    /** 关闭榜单时只撤销榜单读取，不影响挑战与扫荡。 */
    public cancelRank(): void {
        this.rankAttempt++;
        this.pendingRank = undefined;
    }

    /** 首次读取与断线补读共用两次繁忙重试额度，不另启计时器。 */
    private readRank(): void {
        const pending = this.pendingRank;
        if (!pending || this.paused || !this.enabled || !this.operations) {
            return;
        }
        pending.retryAt = 0;
        const current = ++this.rankAttempt;
        void this.operations.deliver(rank, { domain: pending.domain }, frame => {
            if (current === this.rankAttempt) {
                this.cancelRank();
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
            const busy = failure?.code === "BUSY";
            if (busy && pending.retries > 0) {
                pending.retries--;
                pending.retryAt = (GlobalClock.instance.nowSeconds() ?? 0) + 1;
                return;
            }
            this.cancelRank();
            this.emit(HadesEvent.RankFailed, pending.domain);
            const key = busy ? "login.failure.BUSY" : failure?.code === "HADES_INVALID"
                ? "hades.failure.HADES_INVALID" : "socket.failure.INVALID_MESSAGE";
            GlobalUI.instance.toast(GlobalI18n.instance.t(key));
        });
    }

    /** 只向应用请求打开统一主阵；确认且战报通道空闲时才真正发出挑战。 */
    public selectChallenge(domain: number, floor: number, owner: BaseView): void {
        const available = () => this.enabled && this.state && !this.busy && !BattleSessionManager.instance.get("hades")
            && floor === this.passFloor(domain) + 1 && Rules.floor(domain, floor);
        if (available()) {
            this.emit(HadesEvent.Formation, {
                owner,
                complete: confirmed => {
                    if (confirmed && available()) {
                        this.send({ name: challenge, body: { requestId: RequestIdUtils.create(), domain, expectedFloor: floor } });
                    }
                },
            });
        }
    }

    /** 二次确认后比较整段范围、日界与扣费档位；报价变化必须重新查看并确认。 */
    public sweep(domain: number, expectedSweepCount: number, expectedFloor: number, resetAtSeconds: number): void {
        const state = this.state;
        if (!state || this.busy) {
            return;
        }
        if (state.resetAtSeconds !== resetAtSeconds || state.sweepCount !== expectedSweepCount
            || (GlobalClock.instance.nowSeconds() ?? 0) >= resetAtSeconds || expectedFloor !== this.passFloor(domain)
            || !expectedFloor || state.sweepCount >= state.maxSweepCount) {
            this.reject("HADES_SWEEP_COUNT_MISMATCH", domain);
            return;
        }
        this.send({ name: sweep, body: { requestId: RequestIdUtils.create(), domain, expectedSweepCount } });
    }

    public buyTicket(domain: number): void {
        this.emit(HadesEvent.STALL, domain === 1 ? 22 : 23);
    }

    /** 战报和断线恢复奖励按原单交付一次；旧日状态即使失效也不丢结算。 */
    public onNotify(name: ProtocolName, data: unknown): void {
        if (name === rank) {
            this.model.commitRank(data as HadesRankState);
        } else if (name === info) {
            this.gate.complete();
            this.model.commit(data as HadesState);
        } else {
            const receipt = data as HadesReceipt;
            const command = this.gate.pending;
            if (name !== command?.name || command.body.requestId !== receipt.requestId) {
                return;
            }
            const replay = this.gate.complete();
            if ((GlobalClock.instance.nowSeconds() ?? 0) < receipt.state.resetAtSeconds) {
                this.model.commit(receipt.state);
            }
            if (name === challenge) {
                this.play(receipt as HadesChallengeReceipt);
            } else if (replay) {
                this.rewards?.restoreItems(receipt.requestId, receipt.state.assetRevision, receipt.rewards);
            }
            if (replay || this.state !== receipt.state) {
                this.refresh();
            }
        }
        this.emit(HadesEvent.Updated, undefined);
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [info, rank, challenge, sweep]));
    }

    /** 统一换号时由 FeatureSessions 清理播放管家；此处撤销原单及两条读链。 */
    protected onResetSession(): void {
        this.attempt++;
        this.cancelRank();
        this.gate.reset();
        this.model.reset();
        this.retryAt = 0;
        this.enabled = this.paused = false;
        this.emit(HadesEvent.Updated, undefined);
    }

    protected onDispose(): void {
        this.account = this.operations = this.rewards = undefined;
    }

    /** 会话先于舞台创建，允许回执在后台到达。 */
    private play(receipt: HadesChallengeReceipt): void {
        try {
            const i18n = GlobalI18n.instance;
            const title = i18n.t("hades.battle", i18n.t("hades.domain" + receipt.domain), receipt.floor);
            BattleSessionManager.instance.startHades(receipt, title);
            this.emit(HadesEvent.Challenge, undefined);
        } catch (error) {
            GlobalLog.shared.classified("MODULE", "warn", "HadesController", String(error));
            GlobalUI.instance.toast(GlobalI18n.instance.t("battle.replayFailed"));
        }
    }

    /** 串行查询与扣费，刷新时优先补投未决原单。 */
    private send(command?: Command): void {
        if (!this.operations || !this.enabled || this.paused || !this.gate.begin(command)) {
            return;
        }
        this.retryAt = 0;
        const current = ++this.attempt;
        const pending = this.gate.pending;
        this.emit(HadesEvent.Updated, undefined);
        void this.operations.deliver(pending?.name ?? info, pending?.body ?? {}, frame => {
            if (current !== this.attempt || !this.gate.inFlight) {
                return;
            }
            if (pending && (frame.body as HadesReceipt).requestId !== pending.body.requestId) {
                throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.INVALID_MESSAGE"));
            }
            ProtocolRouter.instance.dispatch(this, frame);
        }, error => {
            if (current === this.attempt && this.gate.inFlight) {
                this.failed(error);
            }
        });
    }

    /** 断线等认证；繁忙等公共时钟原单重试；业务拒绝绝不换编号补发。 */
    private failed(error: unknown): void {
        const failure = error instanceof SocketFailure ? error : null;
        if (failure?.interrupted || failure?.unauthorized) {
            this.pause();
            return;
        }
        const pending = this.gate.pending;
        const retry = failure?.code === "BUSY";
        this.gate.fail(!!pending, retry);
        if (retry || !pending) {
            this.retryAt = (GlobalClock.instance.nowSeconds() ?? 0) + (retry ? 1 : 10);
        }
        if (!retry) {
            if (pending && failure) {
                this.reject(failure.code, pending.body.domain, pending.name === sweep);
            } else {
                GlobalUI.instance.toast(GlobalErrorUtils.messageOf(error));
            }
        }
        this.emit(HadesEvent.Updated, undefined);
    }

    /** 锁定/材料不足走真实来源。关卡或报价过期只补读，等待玩家下一次确认。 */
    private reject(code: string, domain: number, sweeping = false): void {
        const localized = code.startsWith("HADES_") || code === "IDEMPOTENCY_CONFLICT" || code === "NOT_ENOUGH_DIAMONDS";
        GlobalUI.instance.toast(GlobalI18n.instance.t((localized ? "hades.failure." : "socket.failure.") + code));
        switch (code) {
            case "HADES_ROLE_LEVEL":
            case "HADES_WORLD_LEVEL":
                this.emit(HadesEvent.Guide, "ancient");
                break;
            case "HADES_EMPTY_TEAM":
                this.emit(HadesEvent.Guide, "formation");
                break;
            case "HADES_TICKET_INSUFFICIENT": {
                const missing = sweeping ? [1, 2].find(id => !this.quantity(Rules.floor(id, 1).cost.itemId)) : undefined;
                this.emit(HadesEvent.Guide, (missing ?? domain) === 1 ? 22 : 23);
                break;
            }
            case "NOT_ENOUGH_DIAMONDS":
                this.emit(HadesEvent.Guide, "diamonds");
                break;
            case "HADES_MAX_FLOOR":
            case "HADES_FLOOR_MISMATCH":
            case "HADES_SWEEP_LOCKED":
            case "HADES_SWEEP_COUNT_MAX":
            case "HADES_SWEEP_COUNT_MISMATCH":
                this.refresh();
                break;
        }
    }
}
