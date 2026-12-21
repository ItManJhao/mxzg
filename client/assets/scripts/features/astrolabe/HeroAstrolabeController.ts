/** 星盘单通道。合并主阵、材料和开窗触发的轻读，断线只保留未决的原单。 */
import { EntryGateUtils } from "../../game/config/EntryGateUtils";
import { GlobalConfig } from "../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../game/config/ProjectConfigStore";
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalErrorUtils } from "../../kernel/core/GlobalErrorUtils";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import type { HeroAstrolabeReceipt, HeroAstrolabeState } from "./data/HeroAstrolabeData";
import { HeroAstrolabeModel } from "./HeroAstrolabeModel";
import { HeroAstrolabeEvent } from "./utils/HeroAstrolabeEvent";

interface Command {
    readonly name: typeof Protocol.ASTROLABE_DRAW_ELEMENT | typeof Protocol.ASTROLABE_ACTIVATE
        | typeof Protocol.ASTROLABE_LIGHT | typeof Protocol.ASTROLABE_RESET;
    readonly body: { requestId: string; nodeIndex?: number; skillId?: number };
}

export class HeroAstrolabeController extends BaseController {
    public static readonly instance = new HeroAstrolabeController();
    public readonly model = HeroAstrolabeModel.instance;
    private operations: Pick<AccountOperations, "deliver"> | null = null;
    private account: AccountModel | null = null;
    private readonly gate = new SerialRequestGate<Command>();
    private open = false;
    private paused = false;
    private attempt = 0;
    private refreshTimer: ReturnType<typeof setTimeout> | null = null;
    private reload = false;

    /** 随场景注入当前角色与认证通道。 */
    public configure(operations: Pick<AccountOperations, "deliver">, account: AccountModel): void {
        this.operations = operations;
        this.account = account;
    }

    public get enabled(): boolean {
        return this.open;
    }

    public get busy(): boolean {
        return this.paused || this.gate.busy;
    }

    /** 主城就绪或等级变化时检查开放表，恢复鉴权后优先重放未决原单。 */
    public sync(homeReady: boolean, authenticated = false): void {
        const store = ProjectConfigStore.instance;
        const gate = homeReady && store.getPackageVersion()
            ? store.getConfig(GlobalConfig.OpenCondition, "hero_astrolabe") : undefined;
        const level = this.account?.snapshot.role?.level ?? 0;
        const open = !!gate && EntryGateUtils.isEntryOpen(gate, level, 0);
        if (!authenticated && open === this.open) {
            return;
        }
        this.open = open;
        if (authenticated) {
            this.paused = false;
        }
        if (open) {
            this.refresh();
        } else {
            this.cancelRefresh();
        }
        this.emit(HeroAstrolabeEvent.Updated, undefined);
    }

    /** 200ms 内的多次变化合并为一次查询。在途回包可能早于通知，只在必要时补读一次。 */
    public refresh(): void {
        if (!this.open || this.paused || this.refreshTimer !== null) {
            return;
        }
        this.refreshTimer = setTimeout(() => {
            this.refreshTimer = null;
            this.reload = this.gate.inFlight;
            this.send();
        }, 200);
    }

    /** 旧连接不再交付，当前未决操作保留协议、目标与原请求号。 */
    public pause(): void {
        this.paused = true;
        this.attempt++;
        this.gate.fail(!!this.gate.pending, true);
        this.cancelRefresh();
        this.emit(HeroAstrolabeEvent.Updated, undefined);
    }

    public drawElement(): string | undefined {
        if (this.model.state?.canDrawElement) {
            return this.submit(Protocol.ASTROLABE_DRAW_ELEMENT);
        }
    }

    public activate(): string | undefined {
        if (this.model.state?.canActivate) {
            return this.submit(Protocol.ASTROLABE_ACTIVATE);
        }
    }

    /** 只提交当前可点亮星位，技能选择与材料由服务端最终校验。 */
    public light(nodeIndex: number, skillId: number): string | undefined {
        const state = this.model.state;
        if (state?.canLight && nodeIndex === state.litNodes.length + 1) {
            return this.submit(Protocol.ASTROLABE_LIGHT, { nodeIndex, skillId });
        }
    }

    public resetNodes(): string | undefined {
        if (this.model.state?.litNodes.length) {
            return this.submit(Protocol.ASTROLABE_RESET);
        }
    }

    /** 冻结回执可能早于当前进度。重放后只补读最新状态，不重复广播结算表现。 */
    public onNotify(protocol: ProtocolName, payload: unknown): void {
        if (this.gate.complete()) {
            this.send();
            return;
        }
        if (protocol === Protocol.ASTROLABE_STATUS) {
            this.model.replace(payload as HeroAstrolabeState);
        } else {
            const receipt = payload as HeroAstrolabeReceipt;
            this.model.replace(receipt.state);
            this.emit(HeroAstrolabeEvent.Settled, receipt);
        }
        this.emit(HeroAstrolabeEvent.Updated, undefined);
        if (this.reload) {
            this.send();
        }
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.ASTROLABE_STATUS, Protocol.ASTROLABE_DRAW_ELEMENT, Protocol.ASTROLABE_ACTIVATE,
            Protocol.ASTROLABE_LIGHT, Protocol.ASTROLABE_RESET,
        ]));
    }

    /** 换号时撤销旧请求交付、计时器与重放命令。 */
    protected onResetSession(): void {
        this.open = false;
        this.paused = false;
        this.attempt++;
        this.cancelRefresh();
        this.gate.reset();
        this.model.reset();
        this.emit(HeroAstrolabeEvent.Updated, undefined);
    }

    protected onDispose(): void {
        this.operations = null;
        this.account = null;
    }

    /** 仅由发起窗口持有原单号，避免重开后的窗口响应前一笔结算。 */
    private submit(name: Command["name"], target?: { nodeIndex: number; skillId: number }): string | undefined {
        if (this.open && !this.busy && this.operations) {
            const requestId = RequestIdUtils.create();
            this.send({ name, body: { requestId, ...target } });
            return requestId;
        }
    }

    /** 读写共用同一守卫，回执须匹配当前连接尝试和原请求号。 */
    private send(command?: Command): void {
        if (!this.open || this.paused || !this.operations || !this.gate.begin(command)) {
            return;
        }
        this.cancelRefresh();
        const pending = this.gate.pending;
        const attempt = ++this.attempt;
        this.emit(HeroAstrolabeEvent.Updated, undefined);
        void this.operations.deliver(pending?.name ?? Protocol.ASTROLABE_STATUS, pending?.body ?? {}, frame => {
            if (attempt !== this.attempt) {
                return;
            }
            if (pending && (frame.body as HeroAstrolabeReceipt).requestId !== pending.body.requestId) {
                throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.INVALID_MESSAGE"));
            }
            ProtocolRouter.instance.dispatch(this, frame);
        }, error => {
            if (attempt === this.attempt) {
                this.failed(error);
            }
        });
    }

    /** 断线等待重新鉴权，通道忙保留原单，明确拒绝后重读资格。 */
    private failed(error: unknown): void {
        const failure = error instanceof SocketFailure ? error : null;
        if (failure?.interrupted || failure?.unauthorized) {
            this.pause();
            return;
        }
        const pending = this.gate.pending;
        const busy = failure?.code === "BUSY";
        // BUSY 的原单尚未执行，只有先前真正断线才需跳过冻结回执。
        this.gate.fail(!!pending, busy && this.gate.reloadAfterReplay);
        if (busy && pending && !this.gate.pending) {
            this.gate.enqueue(pending);
        }
        if (!busy) {
            const message = GlobalErrorUtils.messageOf(error);
            if (pending) {
                GlobalUI.instance.toast(message);
            } else {
                GlobalLog.shared.classified("MODULE", "warn", "HeroAstrolabeController", message);
            }
        }
        if (busy || pending || this.reload) {
            this.refresh();
        }
        this.emit(HeroAstrolabeEvent.Updated, undefined);
    }

    private cancelRefresh(): void {
        if (this.refreshTimer !== null) {
            clearTimeout(this.refreshTimer);
            this.refreshTimer = null;
        }
        this.reload = false;
    }
}
