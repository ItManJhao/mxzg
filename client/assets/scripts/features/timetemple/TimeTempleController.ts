/** 时光神殿认证通道。查询只在主窗可见时执行，写单独立于窗口，重连优先重放原单。 */
import { TIME_TEMPLE_RULES as rules } from "../../game/config/TimeTempleRules.generated";
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalErrorUtils } from "../../kernel/core/GlobalErrorUtils";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import { HeroRosterModel } from "../hero/HeroRosterModel";
import type { TimeTempleOrder, TimeTempleOverview, TimeTemplePreview, TimeTempleReceipt } from "./data/TimeTempleData";
import { TimeTempleModel } from "./TimeTempleModel";
import { TimeTempleEvent } from "./utils/TimeTempleEvent";

const { TIME_TEMPLE_OVERVIEW: overview, TIME_TEMPLE_ROLLBACK_PREVIEW: preview,
    TIME_TEMPLE_SWITCH: exchange, TIME_TEMPLE_ROLLBACK: rollback } = Protocol;

interface Command {
    name: typeof exchange | typeof rollback;
    body: TimeTempleOrder & { requestId: string };
}

export class TimeTempleController extends BaseController {
    public static readonly instance = new TimeTempleController();
    public readonly model = TimeTempleModel.instance;
    private readonly gate = new SerialRequestGate<Command>();
    private operations: Pick<AccountOperations, "deliver" | "refreshSnapshot"> | null = null;
    private account: AccountModel | null = null;
    private homeReady = false;
    private paused = false;
    private visible = false;
    private revision = 0;
    private awaiting = 0;
    private attempt = 0;
    private wanted = "";
    private recovery?: ReturnType<typeof setTimeout>;

    /** 绑定角色与统一认证通道。 */
    public configure(operations: Pick<AccountOperations, "deliver" | "refreshSnapshot">, account: AccountModel): void {
        this.operations = operations;
        this.account = account;
    }

    public get open(): boolean {
        return this.homeReady && (this.account?.snapshot.role?.level ?? 0) >= rules.minimumLevel
            && (HeroRosterModel.instance.snapshot.godEquipment?.worldLevel ?? 0) >= rules.worldLevel;
    }

    public get busy(): boolean { return this.paused || this.gate.busy || this.awaiting > this.revision; }

    /** 首登无需预取，断线恢复保留原命令与当前回退选择。 */
    public sync(homeReady: boolean, authenticated = false): void {
        this.homeReady = homeReady;
        if (authenticated) {
            this.paused = false;
        }
        this.resume();
    }

    /** 资产提交后按新版本重取占用和报价，迟到的过期快照不允许覆盖。 */
    public observeAssets(revision: number): void {
        if (revision <= this.revision) {
            return;
        }
        this.revision = revision;
        if (revision >= this.awaiting) {
            clearTimeout(this.recovery);
        }
        if (this.visible && this.model.overview?.assetRevision !== revision) {
            this.model.reset();
            this.resume();
        }
    }

    /** 关窗取消只读交付，不撤销已交付到认证通道的写单。 */
    public setVisible(visible: boolean): void {
        this.visible = visible;
        this.wanted = "";
        this.model.reset();
        if (!this.gate.pending) {
            this.attempt++;
            this.gate.reset();
        }
        this.resume();
    }

    /** 先记录最新选择；连续点选只补查最终源英雄。 */
    public requestPreview(heroId: string): void {
        this.wanted = heroId;
        this.model.setPreview(null);
        this.resume();
    }

    /** 仅使用确认窗打开时冻结的原报价和实例 ID。 */
    public submit(order: TimeTempleOrder): void {
        if (this.visible && this.open && !this.busy && this.model.overview) {
            this.send({ name: order.targetTemplateId ? exchange : rollback,
                body: { ...order, requestId: RequestIdUtils.create() } });
        }
    }

    /** 连接断开时原单留在守卫中，过期查询和快照定时器立即失效。 */
    public pause(): void {
        this.paused = true;
        this.attempt++;
        clearTimeout(this.recovery);
        this.gate.fail(!!this.gate.pending, true);
        this.model.reset();
    }

    /** 协议路由完成角色和原单归属检查后，只提交与当前快照相符的查询结果。 */
    public onNotify(name: ProtocolName, payload: unknown): void {
        const pending = this.gate.pending;
        const receipt = payload as TimeTempleReceipt;
        if (receipt.roleId !== this.account?.snapshot.role?.id || (pending && (name !== pending.name
            || receipt.requestId !== pending.body.requestId || receipt.heroId !== pending.body.heroId))) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.INVALID_MESSAGE"));
        }
        this.gate.complete();
        if (pending) {
            this.model.reset();
            this.wanted = "";
            this.emit(TimeTempleEvent.SETTLED, undefined);
            if (name === exchange) {
                GlobalUI.instance.toast(GlobalI18n.instance.t("timeTemple.success"));
            }
        } else if (receipt.assetRevision === this.revision) {
            if (name === overview) {
                this.model.replace(payload as TimeTempleOverview);
            } else if (receipt.heroId === this.wanted) {
                this.model.setPreview(payload as TimeTemplePreview);
            }
        }
        if (receipt.assetRevision > this.revision) {
            this.awaiting = receipt.assetRevision;
            this.model.reset();
            this.scheduleRecovery();
        }
        this.resume();
        this.emit(TimeTempleEvent.UPDATED, undefined);
    }

    /** 写回执先到时，给正常推送留出窗口，迟到才补完整资产。 */
    private scheduleRecovery(): void {
        clearTimeout(this.recovery);
        this.recovery = setTimeout(() => {
            const attempt = this.attempt;
            void this.operations?.refreshSnapshot().catch(error => {
                if (attempt === this.attempt) {
                    GlobalUI.instance.toast(GlobalErrorUtils.messageOf(error));
                }
            });
        }, 1200);
    }

    /** 原单、占用、报价串行处理，关闭中的窗口不再拉取只读数据。 */
    private resume(): void {
        if (this.paused || !this.open || this.gate.inFlight || this.awaiting > this.revision) {
            return;
        }
        if (this.gate.pending || (this.visible && (!this.model.overview || (this.wanted && !this.model.preview)))) {
            this.send();
        }
    }

    private send(command?: Command): void {
        if (!this.operations || !this.gate.begin(command)) {
            return;
        }
        const attempt = ++this.attempt;
        const pending = this.gate.pending;
        const name = pending?.name ?? (this.model.overview ? preview : overview);
        const body = pending?.body ?? (name === preview ? { heroId: this.wanted } : {});
        void this.operations.deliver(name, body, frame => {
            if (attempt === this.attempt && this.gate.inFlight) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (attempt === this.attempt && this.gate.inFlight) {
                this.failed(error, name);
            }
        });
    }

    /** 断线保留请求号。明确拒单后作废选择依据，重查占用，不重发消费。 */
    private failed(error: unknown, name: ProtocolName): void {
        if (error instanceof SocketFailure && (error.interrupted || error.unauthorized)) {
            this.pause();
            return;
        }
        this.gate.reset();
        GlobalUI.instance.toast(GlobalErrorUtils.messageOf(error));
        if (name !== overview) {
            this.wanted = "";
            this.model.reset();
            this.resume();
        }
        this.emit(TimeTempleEvent.UPDATED, undefined);
    }

    /** 临时断线不会注销接收者。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [overview, preview, exchange, rollback]));
    }

    /** 换号清掉原单、选择和待补资产。 */
    protected onResetSession(): void {
        this.attempt++;
        clearTimeout(this.recovery);
        this.visible = this.homeReady = this.paused = false;
        this.awaiting = this.revision = 0;
        this.wanted = "";
        this.gate.reset();
        this.model.reset();
    }

    protected onDispose(): void {
        this.operations = null;
        this.account = null;
    }
}
