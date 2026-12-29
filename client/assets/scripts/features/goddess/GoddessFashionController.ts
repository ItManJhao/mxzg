/** 羁绊幻化的认证通道。串行投递读写，合并进度变化，资产到账后才发布对应状态。 */
import { GODDESS_FASHION_RULES as rules } from "../../game/config/GoddessFashionRules.generated";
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
import { BagModel } from "../bag/BagModel";
import { HeroRosterModel } from "../hero/HeroRosterModel";
import { VipModel } from "../vip/VipModel";
import type { GoddessFashionReceipt, GoddessFashionState } from "./data/GoddessFashionData";
import { GoddessController } from "./GoddessController";
import { GoddessFashionModel } from "./GoddessFashionModel";
import { GoddessFashionEvent } from "./utils/GoddessFashionEvent";
import { GoddessFashionUtils } from "./utils/GoddessFashionUtils";

const { GODDESS_FASHION_STATE: state, GODDESS_FASHION_SMELT: smelt, GODDESS_FASHION_ACTIVATE: activate,
    GODDESS_FASHION_EQUIP: equip, GODDESS_FASHION_CLAIM_TASK: claim } = Protocol;

interface Command {
    name: typeof smelt | typeof activate | typeof equip | typeof claim;
    body: { requestId: string; recipeId?: number; quantity?: number; taskId?: number; type?: number };
}

export class GoddessFashionController extends BaseController {
    public static readonly instance = new GoddessFashionController();
    public readonly model = GoddessFashionModel.instance;
    private operations?: Pick<AccountOperations, "deliver" | "refreshSnapshot">;
    private account?: AccountModel;
    private readonly gate = new SerialRequestGate<Command>();
    private ready = false;
    private paused = false;
    private attempt = 0;
    private revision = 0;
    private facts = "";
    private lastHearts = 0;
    private timer?: ReturnType<typeof setTimeout>;
    private reload = false;
    private awaiting?: GoddessFashionState;
    private recovery?: ReturnType<typeof setTimeout>;

    /** 应用注入当前身份和认证通道。 */
    public configure(operations: Pick<AccountOperations, "deliver" | "refreshSnapshot">, account: AccountModel): void {
        this.operations = operations;
        this.account = account;
    }

    public get open(): boolean {
        return this.ready && (this.account?.snapshot.role?.level ?? 0) >= rules.minimumLevel
            && (HeroRosterModel.instance.snapshot.godEquipment?.worldLevel ?? 0) >= rules.minimumWorldLevel;
    }

    public get busy(): boolean { return this.paused || this.gate.busy || !!this.awaiting; }
    public get hearts(): number { return BagModel.instance.quantity(rules.recipe.costItemId); }
    public get spirit(): number { return BagModel.instance.quantity(rules.recipe.rewardItemId); }

    public get reminder(): boolean {
        return this.open && GoddessFashionUtils.hasReminder(this.model.state, this.spirit);
    }

    /** 主城初次进入错峰读红点。重连优先重送未决原单，已打开窗口也得到刷新。 */
    public sync(ready: boolean, authenticated = false): void {
        const entering = ready && !this.ready;
        this.ready = ready;
        if (authenticated) {
            this.paused = false;
        }
        if (!this.open) {
            this.cancelRefresh();
        } else if (this.gate.pending || authenticated) {
            this.refresh();
        } else if (entering) {
            this.invalidate();
        }
    }

    /** 仅当任务、准入或灵力可能变化才补查。购买之心只需更新熔炼余额。 */
    public observeAssets(revision: number): void {
        if (revision < this.revision) {
            return;
        }
        this.revision = revision;
        const facts = [this.account?.snapshot.role?.level, HeroRosterModel.instance.snapshot.godEquipment?.worldLevel,
            VipModel.instance.state?.level, this.spirit].join("/");
        const changed = this.facts !== facts;
        this.facts = facts;
        const heartsChanged = this.lastHearts !== this.hearts;
        this.lastHearts = this.hearts;
        const arrived = this.awaiting && revision >= this.awaiting.assetRevision ? this.awaiting : undefined;
        if (arrived) {
            this.accept(arrived);
        } else if (changed) {
            this.invalidate();
        }
        if (arrived || changed || heartsChanged) {
            this.emit(GoddessFashionEvent.UPDATED, undefined);
        }
    }

    /** 塔层与先知页面也会在操作开始、失败时广播。仅进度确实不同才合并一次补读。 */
    public observeTask(taskId: number, progress: number | undefined): void {
        const task = this.model.state?.tasks.find(entry => entry.taskId === taskId);
        if (progress !== undefined && (!task || (!task.claimed && Math.min(task.target, progress) !== task.progress))) {
            this.invalidate();
        }
    }

    /** 合并短时同源通知，并避开主城首次进入的并发峰值。 */
    public invalidate(): void {
        if (!this.open || this.paused || this.timer !== undefined) {
            return;
        }
        this.timer = setTimeout(() => {
            this.timer = undefined;
            this.reload = this.gate.inFlight || !!this.awaiting;
            this.refresh();
        }, 360);
    }

    /** 进窗即查，已有请求时由其统一交付。 */
    public refresh(): void {
        if (this.open && !this.paused && !this.awaiting) {
            this.send();
        }
    }

    /** 数量按配方份数提交，零库存走来源入口。 */
    public smelt(quantity: number): string | undefined {
        if (quantity > 0 && quantity <= GoddessFashionUtils.smeltLimit(this.hearts)) {
            return this.submit(smelt, { recipeId: rules.recipe.recipeId, quantity });
        }
    }

    public activate(type: number): void {
        const current = this.model.state;
        if (current && GoddessFashionUtils.canActivate(current, type, this.spirit)) {
            this.submit(activate, { type });
        }
    }

    public claimTask(taskId: number): void {
        const current = this.model.state;
        if (current?.allGoddessesUnlocked && current.tasks.some(row => row.taskId === taskId && GoddessFashionUtils.claimable(row))) {
            this.submit(claim, { taskId });
        }
    }

    /** 0 表示卸下，装备资格只看该款是否已激活。 */
    public equip(type: number): void {
        const current = this.model.state;
        if (current && current.equippedType !== type && (!type || current.activeTypes.includes(type))) {
            this.submit(equip, { type });
        }
    }

    private submit(name: Command["name"], fields: Omit<Command["body"], "requestId">): string | undefined {
        if (this.open && !this.busy) {
            const requestId = RequestIdUtils.create();
            this.send({ name, body: { ...fields, requestId } });
            return requestId;
        }
    }

    /** 回包和失败都核对当前尝试，断线前的迟到回调不会结束重放中的新尝试。 */
    private send(command?: Command): void {
        if (!this.operations || !this.gate.begin(command)) {
            return;
        }
        this.cancelRefresh();
        const attempt = ++this.attempt;
        const pending = this.gate.pending;
        this.emit(GoddessFashionEvent.UPDATED, undefined);
        void this.operations.deliver(pending?.name ?? state, pending?.body ?? {}, frame => {
            if (attempt === this.attempt && this.gate.inFlight) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (attempt === this.attempt && this.gate.inFlight) {
                this.failed(error);
            }
        });
    }

    /** 冻结回执仅确认原操作。已经重连时只读当前状态，通用领奖弹窗由推送统一处理。 */
    public onNotify(name: ProtocolName, data: unknown): void {
        const pending = this.gate.pending;
        const receipt = data as GoddessFashionReceipt;
        if (receipt.roleId !== this.account?.snapshot.role?.id || name !== (pending?.name ?? state)
            || (pending && (receipt.operation !== name || receipt.requestId !== pending.body.requestId))) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.INVALID_MESSAGE"));
        }
        const replayed = this.gate.complete();
        if (replayed) {
            this.refresh();
        } else {
            this.accept(pending ? receipt.state : data as GoddessFashionState);
        }
        if (pending) {
            this.emit(GoddessFashionEvent.SETTLED, pending.body.requestId);
        }
        this.emit(GoddessFashionEvent.UPDATED, undefined);
    }

    /** 资产先到则按版本接纳。回执先到时冻结操作，等待资产或超时恢复快照。 */
    private accept(next: GoddessFashionState): void {
        this.clearWait();
        if (next.assetRevision > this.revision) {
            this.awaiting = next;
            this.recovery = setTimeout(() => {
                void this.operations?.refreshSnapshot().catch(error => {
                    if (this.awaiting === next) {
                        GlobalUI.instance.toast(GlobalErrorUtils.messageOf(error));
                    }
                });
            }, 1200);
            return;
        }
        if (next.assetRevision === this.revision) {
            const previous = this.model.state;
            this.model.replace(next);
            const fashionId = rules.fashions.find(entry => entry.type === next.equippedType)?.fashionId;
            GoddessController.instance.syncFashion(fashionId, (previous?.equippedType ?? 0) !== next.equippedType);
        }
        if (next.assetRevision < this.revision || this.reload) {
            this.refresh();
        } else {
            this.cancelRefresh();
        }
    }

    /** 短时并发已满沿用原号重试。明确拒绝才撤单，恢复鉴权时自动续送中断的写单。 */
    private failed(error: unknown): void {
        const failure = error instanceof SocketFailure ? error : undefined;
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
        if (!busy) {
            GlobalUI.instance.toast(GlobalErrorUtils.messageOf(error));
        }
        if (busy || pending || this.reload) {
            this.invalidate();
        }
        this.emit(GoddessFashionEvent.UPDATED, undefined);
    }

    /** 中断时保留原单，清除旧连接的补读和超时。 */
    public pause(): void {
        this.paused = true;
        this.attempt++;
        this.gate.fail(!!this.gate.pending, true);
        this.cancelRefresh();
        this.clearWait();
        this.emit(GoddessFashionEvent.UPDATED, undefined);
    }

    private cancelRefresh(): void {
        clearTimeout(this.timer);
        this.timer = undefined;
        this.reload = false;
    }

    private clearWait(): void {
        clearTimeout(this.recovery);
        this.awaiting = undefined;
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [state, smelt, activate, claim, equip]));
    }

    /** 退出角色后任何旧回调都失效，不跨身份恢复请求。 */
    protected onResetSession(): void {
        this.attempt++;
        this.gate.reset();
        this.cancelRefresh();
        this.clearWait();
        this.ready = this.paused = false;
        this.revision = this.lastHearts = 0;
        this.facts = "";
        this.model.reset();
    }

    protected onDispose(): void {
        this.operations = this.account = undefined;
    }
}
