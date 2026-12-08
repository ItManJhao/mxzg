/** 串行查询和领取当前角色的月卡，由控制器保留中断命令和跨日计时。 */
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountOperations } from "../account/AccountOperations";
import type { RewardBinding } from "../reward/RewardBinding";
import { MonthCardModel } from "./MonthCardModel";
import type { MonthCardClaimReceipt, MonthCardState } from "./data/MonthCardData";
import { CommerceEvent } from "./utils/CommerceEvent";

const BUSY_RETRY_DELAY_MS = 500;
const OVERDUE_RESET_DELAY_MS = 2_000;

type MonthCardCommand =
    | { name: typeof Protocol.COMMERCE_MONTH_CARD_STATUS; body: object; busyRetry: boolean }
    | { name: typeof Protocol.COMMERCE_MONTH_CARD_CLAIM; body: { cardType: number; requestId: string } };

export class MonthCardController extends BaseController {
    public static readonly instance = new MonthCardController();

    private readonly request = new SerialRequestGate<MonthCardCommand>();
    private operations: Pick<AccountOperations, "deliver"> | null = null;
    private rewards: Pick<RewardBinding, "restore"> | null = null;
    private ready = false;
    private statusRequested = false;
    private statusRetryTimer: ReturnType<typeof setTimeout> | undefined;
    private resetTimer: ReturnType<typeof setTimeout> | undefined;

    public get busy(): boolean {
        return this.request.busy;
    }

    /** 注入当前应用的认证通道和按回执去重的奖励展示能力。 */
    public configure(operations: Pick<AccountOperations, "deliver">, rewards: Pick<RewardBinding, "restore">): void {
        this.operations = operations;
        this.rewards = rewards;
    }

    /** 应用接纳登录或重连资产后同步状态，优先重放未获结果的领取。 */
    public sync(): void {
        this.ready = true;
        this.refresh();
    }

    /** 状态未到达或已经跨过区服自然日时，暂不能使用缓存的领奖资格。 */
    public get statusDue(): boolean {
        const state = MonthCardModel.instance.snapshot;
        const now = GlobalClock.instance.nowSeconds();
        return !state || (state.nextResetAtEpochMillis > 0 && now !== null && state.nextResetAtEpochMillis <= now * 1000);
    }

    /** 开窗时主动补读未到达或已过期的状态。 */
    public refreshIfDue(): void {
        if (this.statusDue) {
            this.refresh();
        }
    }

    /** 一次领取指定卡的累计未领日奖，结果未知时保留本次操作编号。 */
    public claim(cardType: number): boolean {
        const state = MonthCardModel.instance.snapshot;
        if (!this.ready || !this.isInitialized || !this.operations || this.busy || !state?.open
            || !state.cards.some(card => card.cardType === cardType && card.active && card.claimableDays > 0)) {
            return false;
        }
        this.request.enqueue({
            name: Protocol.COMMERCE_MONTH_CARD_CLAIM,
            body: { cardType, requestId: RequestIdUtils.create() },
        });
        this.drain();
        this.emit(CommerceEvent.MonthCardUpdated, undefined);
        return true;
    }

    /** 状态回包替换模型，提交推送与领取回执触发权威状态补读。 */
    public onNotify(protocol: ProtocolName, data: unknown): void {
        switch (protocol) {
            case Protocol.COMMERCE_MONTH_CARD_CHANGED:
                this.refresh();
                return;
            case Protocol.COMMERCE_MONTH_CARD_STATUS: {
                const state = data as MonthCardState;
                this.request.complete();
                MonthCardModel.instance.replace(state);
                this.scheduleReset(state.nextResetAtEpochMillis);
                break;
            }
            case Protocol.COMMERCE_MONTH_CARD_CLAIM:
                this.acceptClaim(data as MonthCardClaimReceipt);
                break;
            default:
                return;
        }
        this.drain();
        this.emit(CommerceEvent.MonthCardUpdated, undefined);
    }

    /** 由统一路由登记本模块的回包及事务提交后推送。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.COMMERCE_MONTH_CARD_STATUS,
            Protocol.COMMERCE_MONTH_CARD_CLAIM,
            Protocol.COMMERCE_MONTH_CARD_CHANGED,
        ]));
    }

    /** 退出或换号时废弃原角色的待发命令、计时和状态。 */
    protected onResetSession(): void {
        this.ready = false;
        this.request.reset();
        this.statusRequested = false;
        clearTimeout(this.statusRetryTimer);
        clearTimeout(this.resetTimer);
        this.statusRetryTimer = undefined;
        this.resetTimer = undefined;
        MonthCardModel.instance.reset();
        this.emit(CommerceEvent.MonthCardUpdated, undefined);
    }

    /** 释放应用注入的认证通道和奖励展示能力。 */
    protected onDispose(): void {
        this.operations = null;
        this.rewards = null;
    }

    /** 领取完成后重新查询状态，奖励与实时到账推送共用去重队列。 */
    private acceptClaim(receipt: MonthCardClaimReceipt): void {
        this.request.complete();
        this.statusRequested = true;
        try {
            this.rewards?.restore(receipt.rewards);
        } catch (error) {
            GlobalLog.shared.classified("MODULE", "warn", "MonthCardController", "交付月卡奖励失败：" + String(error));
        }
    }

    /** 合并同一请求期间的多个查询触发。 */
    private refresh(busyRetry = false): void {
        this.statusRequested = true;
        if (this.drain(busyRetry)) {
            this.emit(CommerceEvent.MonthCardUpdated, undefined);
        }
    }

    /** 查询与领取共用单通道，迟到的回复只能交付给原命令。 */
    private drain(busyRetry = false): boolean {
        const operations = this.operations;
        if (!this.ready || !this.isInitialized || !operations || this.request.inFlight) {
            return false;
        }
        let command = this.request.pending;
        if (command) {
            this.request.begin();
        } else if (this.statusRequested) {
            this.statusRequested = false;
            clearTimeout(this.statusRetryTimer);
            this.statusRetryTimer = undefined;
            command = { name: Protocol.COMMERCE_MONTH_CARD_STATUS, body: {}, busyRetry };
            this.request.begin(command);
        } else {
            return false;
        }
        const sent = command;
        void operations.deliver(sent.name, sent.body, frame => {
            if (this.request.pending === sent) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => this.onFailure(sent, error));
        return true;
    }

    /** 中断时等待认证接管，明确拒绝后补查领取结果，查询 BUSY 后只延时重试一次。 */
    private onFailure(command: MonthCardCommand, error: unknown): void {
        if (this.request.pending !== command) {
            return;
        }
        const failure = error instanceof SocketFailure ? error : null;
        const claiming = command.name === Protocol.COMMERCE_MONTH_CARD_CLAIM;
        this.request.fail(claiming, failure?.interrupted === true);
        if (failure?.interrupted || failure?.unauthorized) {
            this.ready = false;
        } else {
            if (claiming) {
                this.statusRequested = true;
                GlobalLog.shared.classified("MODULE", "warn", "MonthCardController", "领取月卡奖励失败：" + (failure?.code ?? "UNKNOWN"));
                GlobalUI.instance.toast(GlobalI18n.instance.t("commerce.feedback.requestFailed"));
            } else if (failure?.code === "BUSY" && !command.busyRetry && !this.statusRequested) {
                this.statusRetryTimer = setTimeout(() => {
                    this.statusRetryTimer = undefined;
                    this.refresh(true);
                }, BUSY_RETRY_DELAY_MS);
            } else {
                GlobalLog.shared.classified("MODULE", "warn", "MonthCardController", "查询月卡状态失败：" + (failure?.code ?? "UNKNOWN"));
                if (this.resetTimer === undefined) {
                    this.scheduleReset(MonthCardModel.instance.snapshot?.nextResetAtEpochMillis ?? 0);
                }
            }
            this.drain();
        }
        this.emit(CommerceEvent.MonthCardUpdated, undefined);
    }

    /** 按区服重置时间调度下次读取，过期边界延时两秒避免连续查询。 */
    private scheduleReset(nextResetAtEpochMillis: number): void {
        clearTimeout(this.resetTimer);
        this.resetTimer = undefined;
        const nowSeconds = GlobalClock.instance.nowSeconds();
        if (!nextResetAtEpochMillis || nowSeconds === null) {
            return;
        }
        const delay = nextResetAtEpochMillis - nowSeconds * 1000;
        this.resetTimer = setTimeout(() => {
            this.resetTimer = undefined;
            this.refresh();
        }, delay > 0 ? delay : OVERDUE_RESET_DELAY_MS);
    }
}
