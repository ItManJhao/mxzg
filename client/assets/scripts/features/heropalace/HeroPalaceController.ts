/** 殿堂主城预读与页面操作共用一条认证通道。只同步快照，实际奖励由 reward.granted 统一展示。 */
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { EntryGateUtils } from "../../game/config/EntryGateUtils";
import { GlobalConfig } from "../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../game/config/ProjectConfigStore";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { GlobalErrorUtils } from "../../kernel/core/GlobalErrorUtils";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import type { HeroPalaceReceipt, HeroPalaceState } from "./data/HeroPalaceData";
import { HeroPalaceModel } from "./HeroPalaceModel";
import { HeroPalaceDisplayUtils } from "./utils/HeroPalaceDisplayUtils";
import { HeroPalaceEvent } from "./utils/HeroPalaceEvent";

interface PalaceCommand {
    readonly requestId: string;
    readonly palaceType: number;
    /** 仅膜拜指定目标原服，领奖由服务端确定本人原服。 */
    readonly originServerId?: string;
}

export class HeroPalaceController extends BaseController {
    public static readonly instance = new HeroPalaceController();
    public readonly model = HeroPalaceModel.instance;

    private operations: Pick<AccountOperations, "deliver"> | null = null;
    private account: AccountModel | null = null;
    private readonly gate = new SerialRequestGate<PalaceCommand>();
    private enabled = false;
    private paused = false;
    private attempt = 0;
    private day: number | null = null;
    private refreshTimer: ReturnType<typeof setTimeout> | null = null;
    private reload = false;

    /** 场景启动时注入认证操作和当前角色等级。 */
    public configure(operations: Pick<AccountOperations, "deliver">, account: AccountModel): void {
        this.operations = operations;
        this.account = account;
    }

    public get busy(): boolean {
        return this.paused || this.gate.busy;
    }

    /** 主城首次就绪、跨越门槛或重新鉴权时读取状态，重复提交同等级资产不触发预读。 */
    public sync(homeReady: boolean, authenticated = false): void {
        const store = ProjectConfigStore.instance;
        const gate = homeReady && store.getPackageVersion()
            ? store.getConfig(GlobalConfig.OpenCondition, "main_hero_palace") : undefined;
        const level = this.account?.snapshot.role?.level ?? 0;
        const enabled = !!gate && EntryGateUtils.isEntryOpen(gate, level, 0);
        if (authenticated) {
            this.paused = false;
        }
        if (enabled === this.enabled && !authenticated) {
            return;
        }
        this.enabled = enabled;
        if (enabled) {
            this.refresh();
        } else {
            this.clear();
        }
    }

    /** 开窗即时查询，已有查询可复用；重连后优先重放中断的原单。 */
    public refresh(): void {
        if (!this.enabled || this.paused || this.gate.inFlight) {
            return;
        }
        this.send();
    }

    /** 合并同一轮升星、公告与跨日通知。在途请求可能早于通知，结束后最多补查一次。 */
    public invalidate(delayMs = 200): void {
        if (!this.enabled || this.paused || this.refreshTimer !== null) {
            return;
        }
        this.refreshTimer = setTimeout(() => {
            this.refreshTimer = null;
            this.reload = this.gate.inFlight;
            this.refresh();
        }, delayMs);
    }

    /** 沿用主城秒钟，按服务端校时的上海自然日重新确认膜拜进度。 */
    public tick(): void {
        if (!this.enabled || this.paused) {
            return;
        }
        const day = this.serverDay();
        if (day !== null && this.day !== null && day > this.day) {
            this.invalidate();
        }
        this.day = day;
    }

    /** 区服日界为 UTC+8 零点，连接未校时不使用本机日期。 */
    private serverDay(): number | null {
        const now = GlobalClock.instance.nowSeconds();
        return now === null ? null : Math.floor((now + 8 * 3_600) / 86_400);
    }

    /** 断线撤销本轮交付，保留未决的写请求编号，等待同角色重新鉴权。 */
    public pause(): void {
        this.paused = true;
        this.attempt++;
        this.gate.fail(!!this.gate.pending, true);
        this.cancelRefresh();
        this.emit(HeroPalaceEvent.Updated, undefined);
    }

    /** 只对当前可见的非空榜提交膜拜，重复点击和今日已膜拜不发包。 */
    public worship(originServerId: string, palaceType: number): void {
        const state = this.model.state;
        if (!state || !this.enabled || this.busy) {
            return;
        }
        const server = state.servers.find(row => row.originServerId === originServerId);
        if (!server) {
            return;
        }
        const board = HeroPalaceDisplayUtils.board(server, palaceType);
        if (!board.seats.length) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("heroPalace.emptyWorship"));
        } else if (HeroPalaceDisplayUtils.canWorship(state, board)) {
            this.send({ requestId: RequestIdUtils.create(), originServerId, palaceType });
        }
    }

    /** 领奖只提交本服本人已占席且未领取的榜号。 */
    public claim(palaceType: number): void {
        const state = this.model.state;
        if (!state || !this.enabled || this.busy || state.claimedTypes.includes(palaceType)) {
            return;
        }
        const server = HeroPalaceDisplayUtils.server(state);
        const board = HeroPalaceDisplayUtils.board(server, palaceType);
        if (HeroPalaceDisplayUtils.claimRank(state, server, board)) {
            this.send({ requestId: RequestIdUtils.create(), palaceType });
        }
    }

    /** 提交服务端快照。重放返回的是冻结回执，随后补读当前资格。 */
    public onNotify(protocol: ProtocolName, payload: unknown): void {
        if (this.gate.complete()) {
            this.refresh();
            return;
        }
        const state = protocol === Protocol.HERO_PALACE_STATUS
            ? payload as HeroPalaceState : (payload as HeroPalaceReceipt).state;
        this.model.replace(state);
        this.emit(HeroPalaceEvent.Updated, undefined);
        if (this.reload) {
            this.refresh();
        }
    }

    /** 只接收当前认证通道的三种殿堂响应。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.HERO_PALACE_STATUS, Protocol.HERO_PALACE_WORSHIP, Protocol.HERO_PALACE_CLAIM,
        ]));
    }

    /** 换号撤销旧请求、日界与待重放意图。 */
    protected onResetSession(): void {
        this.enabled = false;
        this.paused = false;
        this.clear();
    }

    /** 场景销毁断开账号引用。 */
    protected onDispose(): void {
        this.operations = null;
        this.account = null;
    }

    /** 同一时刻只允许一笔读写，连接恢复后的原单复用 requestId 和目标。 */
    private send(command?: PalaceCommand): void {
        if (!this.operations || !this.gate.begin(command)) {
            return;
        }
        this.cancelRefresh();
        this.day = this.serverDay();
        const attempt = ++this.attempt;
        const pending = this.gate.pending;
        const name = !pending ? Protocol.HERO_PALACE_STATUS
            : pending.originServerId ? Protocol.HERO_PALACE_WORSHIP : Protocol.HERO_PALACE_CLAIM;
        this.emit(HeroPalaceEvent.Updated, undefined);
        void this.operations.deliver(name, pending ?? {}, frame => {
            if (attempt !== this.attempt) {
                return;
            }
            if (pending && (frame.body as HeroPalaceReceipt).requestId !== pending.requestId) {
                throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.INVALID_MESSAGE"));
            }
            ProtocolRouter.instance.dispatch(this, frame);
        }, error => {
            if (attempt === this.attempt) {
                this.failed(error);
            }
        });
    }

    /** 通道拥塞时延后重试，业务拒绝后只补读状态，后台轻读失败不打断玩家操作。 */
    private failed(error: unknown): void {
        const failure = error instanceof SocketFailure ? error : null;
        if (failure?.interrupted || failure?.unauthorized) {
            this.pause();
            return;
        }
        const writing = !!this.gate.pending;
        const busy = failure?.code === "BUSY";
        this.gate.fail(writing, busy);
        if (busy) {
            this.invalidate(1_000);
        } else if (writing) {
            GlobalUI.instance.toast(GlobalErrorUtils.messageOf(error));
            this.refresh();
        } else {
            GlobalLog.shared.classified("MODULE", "warn", "HeroPalaceController", GlobalErrorUtils.messageOf(error));
            if (this.reload) {
                this.invalidate();
            }
        }
        this.emit(HeroPalaceEvent.Updated, undefined);
    }

    /** 已发起新请求或退出会话时移除合并中的轻读。 */
    private cancelRefresh(): void {
        if (this.refreshTimer !== null) {
            clearTimeout(this.refreshTimer);
            this.refreshTimer = null;
        }
        this.reload = false;
    }

    /** 失去准入或离开角色时销毁旧快照，同步熄灭红点。 */
    private clear(): void {
        this.attempt++;
        this.day = null;
        this.cancelRefresh();
        this.gate.reset();
        this.model.reset();
        this.emit(HeroPalaceEvent.Updated, undefined);
    }
}
