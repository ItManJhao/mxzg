/** 共鸣魔方的认证通道。窗口拥有查询，角色会话拥有请求号、未确认写单和快照版本。 */
import { MAGIC_CUBE_RULES as rules } from "../../game/config/MagicCubeRules.generated";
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
import type { OwnedHeroData } from "../hero/data/HeroSnapshotData";
import { HeroRosterModel } from "../hero/HeroRosterModel";
import type { ProphetState } from "../prophet/data/ProphetData";
import { ProphetModel } from "../prophet/ProphetModel";
import type { MagicCubeReceipt, MagicCubeState } from "./data/MagicCubeData";
import { MagicCubeModel } from "./MagicCubeModel";
import { MagicCubeEvent } from "./utils/MagicCubeEvent";
import { MagicCubeUtils } from "./utils/MagicCubeUtils";

const { MAGIC_CUBE_STATE: state, MAGIC_CUBE_PLACE: place, MAGIC_CUBE_REMOVE: remove, MAGIC_CUBE_UNLOCK: unlock,
    MAGIC_CUBE_CLEAR_COOLDOWN: clear, PROPHET_STATE: prophet } = Protocol;

interface Command {
    name: typeof place | typeof remove | typeof unlock | typeof clear;
    body: { requestId: string; slotIndex?: number; heroId?: string; expectedOpenCount?: number };
}

export class MagicCubeController extends BaseController {
    public static readonly instance = new MagicCubeController();
    public readonly model = MagicCubeModel.instance;
    private readonly gate = new SerialRequestGate<Command>();
    private operations?: Pick<AccountOperations, "deliver" | "refreshSnapshot">;
    private account?: AccountModel;
    private ready = false;
    private visible = false;
    private paused = false;
    private revision = 0;
    private attempt = 0;
    private swapSource?: string;
    private awaiting?: MagicCubeState;
    private recovery?: ReturnType<typeof setTimeout>;

    /** 注册统一认证通道，不在登录首包期间预取魔方。 */
    public configure(operations: Pick<AccountOperations, "deliver" | "refreshSnapshot">, account: AccountModel): void {
        this.operations = operations;
        this.account = account;
    }

    public get open(): boolean {
        return this.ready && (this.account?.snapshot.role?.level ?? 0) >= rules.minimumLevel
            && (HeroRosterModel.instance.snapshot.godEquipment?.worldLevel ?? 0) >= rules.minimumWorldLevel;
    }

    public get diamonds(): number { return this.account?.snapshot.role?.diamonds ?? 0; }

    public get busy(): boolean { return this.paused || this.gate.busy || !!this.awaiting; }

    /** 冷登录后若先知页尚未打开，先等待决源查询完成，防止误选。 */
    public candidates(): OwnedHeroData[] {
        const current = this.model.state;
        return current && MagicCubeUtils.active(current) && this.swapSource !== undefined
            ? MagicCubeUtils.candidates(current, HeroRosterModel.instance.snapshot.heroes, this.swapSource) : [];
    }

    /** 重新鉴权后先重放原单，再按当前资产补读。 */
    public sync(ready: boolean, authenticated = false): void {
        this.ready = ready;
        if (authenticated) {
            this.paused = false;
        }
        this.resume();
    }

    /** 仅主窗持有可见标记。关窗即丢弃在途只读回包，未确认的写单仍属当前角色。 */
    public setVisible(visible: boolean): void {
        this.visible = visible;
        this.clearView();
        if (!this.gate.pending) {
            this.attempt++;
            this.gate.reset();
        }
        this.resume();
    }

    /** 统一资产已交付。若服务器状态更早到达，等同版本名册到位后整批展示。 */
    public observeAssets(revision: number): void {
        if (revision <= this.revision) {
            return;
        }
        this.revision = revision;
        if (!this.visible) {
            return;
        }
        if (this.awaiting && revision >= this.awaiting.assetRevision) {
            this.accept(this.awaiting);
        }
        this.resume();
        this.emit(MagicCubeEvent.UPDATED, undefined);
    }

    /** 确认窗提供原选择及报价，不从刷新后的列表下标反查英雄。 */
    public place(slotIndex: number, heroId: string): void {
        this.submit(place, { slotIndex, heroId });
    }

    public remove(slotIndex: number): void { this.submit(remove, { slotIndex }); }

    public unlock(expectedOpenCount: number): void { this.submit(unlock, { expectedOpenCount }); }

    public clearCooldown(slotIndex: number): void { this.submit(clear, { slotIndex }); }

    private submit(name: Command["name"], fields: Omit<Command["body"], "requestId">): void {
        if (this.visible && this.open && !this.busy && this.model.state?.assetRevision === this.revision) {
            this.send({ name, body: { ...fields, requestId: RequestIdUtils.create() } });
        }
    }

    /** 断线保留写命令和原号，关掉读回调与资产补读定时器。 */
    public pause(): void {
        this.paused = true;
        this.attempt++;
        this.gate.fail(!!this.gate.pending, true);
        this.clearView();
    }

    /** 多次版本推进只补到最后一次，同时只允许一条查询或一笔写操作。 */
    private resume(): void {
        if (this.paused || !this.open || this.gate.inFlight || this.awaiting) {
            return;
        }
        const current = this.model.state;
        if (this.gate.pending || (this.visible && current?.assetRevision !== this.revision)) {
            this.send();
        } else if (this.visible && current && this.swapSource === undefined && MagicCubeUtils.active(current)
            && HeroRosterModel.instance.snapshot.heroes.length > current.guardians.length) {
            const known = ProphetModel.instance.snapshot;
            if (known) {
                this.swapSource = known.pending?.sourceInstanceId ?? "";
            } else {
                this.send(undefined, prophet);
            }
        }
    }

    private send(command?: Command, query: typeof state | typeof prophet = state): void {
        if (!this.operations || !this.gate.begin(command)) {
            return;
        }
        const attempt = ++this.attempt;
        const pending = this.gate.pending;
        void this.operations.deliver(pending?.name ?? query, pending?.body ?? {}, frame => {
            if (attempt === this.attempt && this.gate.inFlight) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (attempt === this.attempt && this.gate.inFlight) {
                this.failed(error);
            }
        });
    }

    /** 身份与原单核对后才结束请求。重放成功只结算原操作，不把旧槽位盖回新名册。 */
    public onNotify(name: ProtocolName, data: unknown): void {
        const pending = this.gate.pending;
        const receipt = data as MagicCubeReceipt;
        if (receipt.roleId !== this.account?.snapshot.role?.id || (pending && (name !== pending.name
            || receipt.operation !== name || receipt.requestId !== pending.body.requestId))) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.INVALID_MESSAGE"));
        }
        this.gate.complete();
        if (name === prophet) {
            this.swapSource = (data as ProphetState).pending?.sourceInstanceId ?? "";
        } else if (this.visible) {
            this.accept(pending ? receipt.state : data as MagicCubeState);
        }
        if (pending) {
            this.emit(MagicCubeEvent.SETTLED, pending.name);
        }
        this.resume();
        this.emit(MagicCubeEvent.UPDATED, undefined);
    }

    /** 回执先于资产推送时留出正常交付窗口，超时才补一次统一快照。 */
    private accept(next: MagicCubeState): void {
        clearTimeout(this.recovery);
        this.awaiting = undefined;
        if (next.assetRevision === this.revision) {
            this.model.replace(next);
        } else if (next.assetRevision > this.revision) {
            this.awaiting = next;
            this.recovery = setTimeout(() => {
                void this.operations?.refreshSnapshot().catch(error => {
                    if (this.awaiting === next) {
                        GlobalUI.instance.toast(GlobalErrorUtils.messageOf(error));
                    }
                });
            }, 1200);
        }
    }

    /** 明确拒单才放弃原号。失败码由统一 SocketFailure 映射双语提示。 */
    private failed(error: unknown): void {
        if (error instanceof SocketFailure && (error.interrupted || error.unauthorized)) {
            this.pause();
            return;
        }
        const write = this.gate.pending;
        this.gate.reset();
        GlobalUI.instance.toast(GlobalErrorUtils.messageOf(error));
        if (write && this.visible) {
            this.clearView();
            this.resume();
        }
        this.emit(MagicCubeEvent.UPDATED, undefined);
    }

    private clearView(): void {
        clearTimeout(this.recovery);
        this.awaiting = this.swapSource = undefined;
        this.model.reset();
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [state, place, remove, unlock, clear, prophet]));
    }

    /** 换号后所有旧交付、原单、待刷新状态和先知待决源均失效。 */
    protected onResetSession(): void {
        this.attempt++;
        this.visible = this.ready = this.paused = false;
        this.revision = 0;
        this.gate.reset();
        this.clearView();
    }

    protected onDispose(): void {
        this.operations = this.account = undefined;
    }
}
