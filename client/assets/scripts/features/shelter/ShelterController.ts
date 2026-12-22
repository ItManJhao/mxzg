/** 月神庇护所认证通道。按轮次和层数提交原单，重连时恢复回执后重新读取棋盘。 */
import { EntryGateUtils } from "../../game/config/EntryGateUtils";
import { GlobalConfig } from "../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../game/config/ProjectConfigStore";
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { GlobalErrorUtils } from "../../kernel/core/GlobalErrorUtils";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalRedDot } from "../../kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import { GameRedDotKey } from "../common/utils/GameRedDotKey";
import type { RewardNotice } from "../reward/data/RewardNoticeData";
import { RewardUtils } from "../reward/utils/RewardUtils";
import type { ShelterActionReceipt, ShelterRankState, ShelterState } from "./data/ShelterData";
import { ShelterModel } from "./ShelterModel";
import { ShelterEvent } from "./utils/ShelterEvent";

const writes = [
    Protocol.SHELTER_LOCK_TEAM, Protocol.SHELTER_CHALLENGE, Protocol.SHELTER_FLIP_GRID,
    Protocol.SHELTER_COLLECT_GRID, Protocol.SHELTER_NEXT_FLOOR, Protocol.SHELTER_USE_ITEM,
    Protocol.SHELTER_CLAIM_KILL_REWARD, Protocol.SHELTER_SHOP_BUY,
] as const;

interface Command {
    readonly name: typeof writes[number];
    readonly body: {
        requestId: string;
        expectedRoundId: number;
        expectedFloor: number;
        heroIds?: readonly string[];
        heroSlot?: number;
        bossIndex?: number;
        skipReplay?: boolean;
        gridX?: number;
        gridY?: number;
        itemId?: number;
        kills?: number;
        shopIndex?: number;
    };
    readonly page: number;
}

export class ShelterController extends BaseController {
    public static readonly instance = new ShelterController();
    public readonly model = ShelterModel.instance;
    private operations: Pick<AccountOperations, "deliver"> | null = null;
    private account: AccountModel | null = null;
    private restore: ((notice: RewardNotice) => void) | null = null;
    private readonly gate = new SerialRequestGate<Command>();
    private enabled = false;
    private visible = false;
    private page = 0;
    private paused = false;
    private attempt = 0;
    private rankAttempt = 0;
    private rankPending = false;
    private retryAt = 0;

    /** 由应用注入当前认证通道、角色与真实发奖反馈的恢复入口。 */
    public configure(operations: Pick<AccountOperations, "deliver">, account: AccountModel,
        restore: (notice: RewardNotice) => void): void {
        this.operations = operations;
        this.account = account;
        this.restore = restore;
    }

    public get busy(): boolean {
        return this.paused || this.gate.busy;
    }

    public get needsRetry(): boolean {
        return this.retryAt > 0;
    }

    /** 首次开放与重连成功时同步红点，断线前的未决写操作优先走原单。 */
    public sync(homeReady: boolean, authenticated = false): void {
        const store = ProjectConfigStore.instance;
        const gate = homeReady && store.getPackageVersion()
            ? store.getConfig(GlobalConfig.OpenCondition, "main_dungeon") : undefined;
        const enabled = !!gate && EntryGateUtils.isEntryOpen(gate, this.account?.snapshot.role?.level ?? 0, 0);
        if (!authenticated && this.enabled === enabled) {
            return;
        }
        this.enabled = enabled;
        if (authenticated) {
            this.paused = false;
        }
        if (enabled) {
            this.refresh();
            if (authenticated && this.rankPending) {
                this.loadRank();
            }
        }
        this.update();
    }

    /** 主城秒钟驱动倒计时换轮及失败重试，离开玩法后继续维护大厅红点。 */
    public tick(): void {
        if (!this.enabled || this.paused || this.gate.inFlight) {
            return;
        }
        const next = this.retryAt || this.model.state?.endsAtSeconds;
        const now = GlobalClock.instance.nowSeconds();
        if (next && now !== null && now >= next) {
            this.refresh();
        }
    }

    /** 失联立即隔离上一条连接；只保留尚未确认的原始写操作。 */
    public pause(): void {
        this.paused = true;
        this.attempt++;
        this.rankAttempt++;
        this.gate.fail(!!this.gate.pending, true);
        this.update();
    }

    /** 进场补读，离场取消旧窗口的一次性反馈，保留持久状态和原单。 */
    public setVisible(visible: boolean): void {
        this.visible = visible;
        this.page++;
        if (visible) {
            this.refresh();
        } else {
            this.rankAttempt++;
            this.rankPending = false;
        }
    }

    /** 手动重试或自动换轮时，未决请求号不得被覆盖。 */
    public refresh(): void {
        this.send();
    }

    /** 本服榜与个人棋盘独立，鉴权恢复时续查中断的榜单，后发查询作废旧回包。 */
    public loadRank(): void {
        if (!this.enabled || !this.operations) {
            return;
        }
        this.rankPending = true;
        if (this.paused) {
            return;
        }
        const attempt = ++this.rankAttempt;
        void this.operations.deliver(Protocol.SHELTER_RANK, {}, frame => {
            if (attempt === this.rankAttempt) {
                this.rankPending = false;
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (attempt !== this.rankAttempt) {
                return;
            }
            if (error instanceof SocketFailure && error.interrupted) {
                this.pause();
                return;
            }
            this.rankPending = false;
            if (this.visible) {
                GlobalUI.instance.toast(GlobalErrorUtils.messageOf(error));
            }
        });
    }

    /** 冻结参战顺序，避免关窗前的草稿变动改变断线补单内容。 */
    public lockTeam(heroIds: readonly string[]): void {
        this.submit(Protocol.SHELTER_LOCK_TEAM, { heroIds: [...heroIds] });
    }

    /** 跳过仅决定战报表现，挑战及双方剩余生命始终由服务端结算。 */
    public challenge(heroSlot: number, bossIndex: number, skipReplay: boolean): void {
        this.submit(Protocol.SHELTER_CHALLENGE, { heroSlot, bossIndex, skipReplay });
    }

    /** 揭开事件格。 */
    public flipGrid(gridX: number, gridY: number): void {
        this.submit(Protocol.SHELTER_FLIP_GRID, { gridX, gridY });
    }

    /** 领取事件结果或使用钥匙开箱。 */
    public collectGrid(gridX: number, gridY: number): void {
        this.submit(Protocol.SHELTER_COLLECT_GRID, { gridX, gridY });
    }

    /** 按当前层请求上楼。 */
    public nextFloor(): void {
        this.submit(Protocol.SHELTER_NEXT_FLOOR);
    }

    /** 回血指定英雄，驱散指定守军，召商无需目标。 */
    public useItem(itemId: number, heroSlot?: number, bossIndex?: number): void {
        this.submit(Protocol.SHELTER_USE_ITEM, {
            itemId, ...(heroSlot ? { heroSlot } : {}), ...(bossIndex ? { bossIndex } : {}),
        });
    }

    /** 领取本轮指定击杀档位。 */
    public claimKillReward(kills: number): void {
        this.submit(Protocol.SHELTER_CLAIM_KILL_REWARD, { kills });
    }

    /** 按当前货架位置购买。 */
    public shopBuy(shopIndex: number): void {
        this.submit(Protocol.SHELTER_SHOP_BUY, { shopIndex });
    }

    /** 推送不结束原单。重放冻结回执仅恢复遗漏的奖励通知，随后补读当前轮次。 */
    public onNotify(name: ProtocolName, payload: unknown): void {
        if (name === Protocol.SHELTER_RANK) {
            this.model.commitRank(payload as ShelterRankState);
        } else if (name === Protocol.SHELTER_CHANGED) {
            this.commit(payload as ShelterState);
        } else if (name === Protocol.SHELTER_STATE) {
            this.gate.complete();
            this.commit(payload as ShelterState);
        } else {
            const command = this.gate.pending;
            const receipt = payload as ShelterActionReceipt;
            if (!command || name !== command.name || receipt.requestId !== command.body.requestId) {
                return;
            }
            if (this.gate.complete()) {
                if (receipt.actual) {
                    const mode = receipt.operation === "COLLECT_GRID" ? "TIPS" : "POPUP";
                    const notice = RewardUtils.fromActual(receipt.receiptId, receipt.assetRevision, receipt.actual, mode);
                    if (notice) {
                        this.restore?.(notice);
                    }
                }
                this.refresh();
                return;
            }
            if (this.commit(receipt.state) && this.visible && command.page === this.page) {
                this.emit(ShelterEvent.Settled, receipt);
            }
        }
        this.update();
    }

    /** 集中注册棋盘、榜单、提交后推送和全部八笔写协议。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.SHELTER_STATE, Protocol.SHELTER_RANK, Protocol.SHELTER_CHANGED, ...writes,
        ]));
    }

    /** 换号同时废弃未决请求、旧连接、榜单和红点。 */
    protected onResetSession(): void {
        this.enabled = this.visible = this.paused = false;
        this.attempt++;
        this.rankAttempt++;
        this.rankPending = false;
        this.retryAt = 0;
        this.gate.reset();
        this.model.reset();
        this.update();
    }

    protected onDispose(): void {
        this.operations = null;
        this.account = null;
        this.restore = null;
    }

    /** 只有第一次接到新轮次快照提示换轮，旧版本回执不驱动任何演出。 */
    private commit(state: ShelterState): boolean {
        const previous = this.model.state;
        if (!this.model.commit(state)) {
            return false;
        }
        if (previous && state.roundId > previous.roundId) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("shelter.roundStarted"));
        }
        return true;
    }

    private update(): void {
        const state = this.model.state;
        GlobalRedDot.instance.set(GameRedDotKey.SHELTER,
            this.enabled && !!state && (!state.teamLocked || this.model.canClaim));
        this.emit(ShelterEvent.Updated, undefined);
    }

    /** 冻结发起时的轮次、层数和请求号，连续点击不得产生第二笔操作。 */
    private submit(name: Command["name"], target: Partial<Command["body"]> = {}): void {
        const state = this.model.state;
        if (state && !this.busy && this.enabled) {
            this.send({ name, page: this.page, body: {
                ...target, requestId: RequestIdUtils.create(),
                expectedRoundId: state.roundId, expectedFloor: state.currentFloor,
            } });
        }
    }

    /** 只接受本次连接的回包，挑战战报必须对应原单中的场景和跳过选择。 */
    private send(command?: Command): void {
        if (!this.enabled || this.paused || !this.operations || !this.gate.begin(command)) {
            return;
        }
        this.retryAt = 0;
        const pending = this.gate.pending;
        const attempt = ++this.attempt;
        this.update();
        void this.operations.deliver(pending?.name ?? Protocol.SHELTER_STATE, pending?.body ?? {}, frame => {
            if (attempt !== this.attempt || !this.gate.inFlight) {
                return;
            }
            if (pending) {
                const { requestId, expectedRoundId, expectedFloor, bossIndex, skipReplay } = pending.body;
                const receipt = frame.body as ShelterActionReceipt;
                if (receipt.requestId !== requestId || receipt.state.roundId !== expectedRoundId
                    || (pending.name === Protocol.SHELTER_CHALLENGE && (receipt.skipReplay !== skipReplay
                        || receipt.battleReport?.scenario !== `shelter:${expectedFloor}:${bossIndex}`))) {
                    throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.INVALID_MESSAGE"));
                }
            }
            ProtocolRouter.instance.dispatch(this, frame);
        }, error => {
            if (attempt === this.attempt && this.gate.inFlight) {
                this.failed(error);
            }
        });
    }

    /** 断线等鉴权，忙时原单稍后再发，明确拒绝后补读；换轮提示只在新快照到达时弹出。 */
    private failed(error: unknown): void {
        const failure = error instanceof SocketFailure ? error : null;
        if (failure?.interrupted || failure?.unauthorized) {
            this.pause();
            return;
        }
        const pending = this.gate.pending;
        const busy = failure?.code === "BUSY";
        this.gate.fail(!!pending, busy && this.gate.reloadAfterReplay);
        if (busy && pending && !this.gate.pending) {
            this.gate.enqueue(pending);
        }
        if (!busy && failure?.code !== "SHELTER_ROUND_CHANGED") {
            const message = GlobalErrorUtils.messageOf(error);
            if (this.visible) {
                GlobalUI.instance.toast(message);
            } else {
                GlobalLog.shared.classified("MODULE", "warn", "ShelterController", message);
            }
        }
        if (pending && !busy) {
            this.refresh();
        } else {
            this.retryAt = (GlobalClock.instance.nowSeconds() ?? 0) + (busy ? 1 : 10);
            this.update();
        }
    }
}
