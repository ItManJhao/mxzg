/** 领取状态、到期刷新与现金下单全部走认证通道并附原报价。 */
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountOperations } from "../account/AccountOperations";
import { CommerceController } from "./CommerceController";
import type { TriggerGiftChangedData, TriggerGiftState } from "./data/TriggerGiftData";
import { TriggerGiftModel } from "./TriggerGiftModel";
import { TriggerGiftEvent } from "./utils/TriggerGiftEvent";

export class TriggerGiftController extends BaseController {
    public static readonly instance = new TriggerGiftController();
    public readonly model = TriggerGiftModel.instance;
    private readonly read = new SerialRequestGate<{ readonly observation: number }>();
    private operations?: Pick<AccountOperations, "deliver">;
    private timer?: ReturnType<typeof setTimeout>;
    private observation = 0;
    private connected = false;

    public get nowMs(): number {
        return (GlobalClock.instance.nowSeconds() ?? Infinity) * 1000;
    }

    public configure(operations: Pick<AccountOperations, "deliver">): void {
        this.operations = operations;
    }

    /** 每次新鉴权重新订阅服务端推送；重连只补读，历史报价不弹提示。 */
    public sync(): void {
        this.onResetSession();
        this.connected = true;
        this.refresh();
    }

    public refresh(): void {
        const operations = this.operations;
        const read = { observation: this.observation };
        if (!operations || !this.connected || !this.isInitialized || !this.read.begin(read)) {
            return;
        }
        void operations.deliver(Protocol.COMMERCE_TRIGGER_GIFT_STATUS, {}, frame => {
            if (this.read.pending === read) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (this.read.pending !== read) {
                return;
            }
            this.read.reset();
            if (error instanceof SocketFailure && (error.interrupted || error.unauthorized)) {
                this.onResetSession();
            } else {
                this.schedule(2_000);
            }
        });
    }

    public buy(offerId: string): boolean {
        const offer = this.model.offersAt(this.nowMs).find(row => row.offerId === offerId);
        if (!offer) {
            this.refresh();
            return false;
        }
        const commerce = CommerceController.instance;
        commerce.ensureQuote();
        return commerce.create(offer.productId, offer.offerId);
    }

    public onNotify(protocol: ProtocolName, body: unknown): void {
        if (protocol === Protocol.COMMERCE_TRIGGER_GIFT_CHANGED) {
            const changed = body as TriggerGiftChangedData;
            this.observation++;
            this.model.replace(changed.status, changed.newlyTriggeredOfferIds);
        } else if (protocol === Protocol.COMMERCE_TRIGGER_GIFT_STATUS) {
            const read = this.read.pending;
            this.read.reset();
            // 同连接的提交推送先于回包到达时保留较新的货架。
            if (!read || read.observation === this.observation) {
                this.model.replace(body as TriggerGiftState);
            }
        } else {
            return;
        }
        this.schedule();
        this.emit(TriggerGiftEvent.Changed, undefined);
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this,
            [Protocol.COMMERCE_TRIGGER_GIFT_STATUS, Protocol.COMMERCE_TRIGGER_GIFT_CHANGED]));
    }

    protected onResetSession(): void {
        clearTimeout(this.timer);
        this.connected = false;
        this.read.reset();
        this.observation = 0;
        this.model.reset();
        this.emit(TriggerGiftEvent.Changed, undefined);
    }

    protected onDispose(): void {
        this.operations = undefined;
    }

    /** 到点先让本地立即过滤旧报价，随后读取权威货架。 */
    private schedule(retry?: number): void {
        clearTimeout(this.timer);
        const now = this.nowMs;
        const expiry = this.model.nextExpiry(now);
        if (retry !== undefined || expiry !== undefined) {
            this.timer = setTimeout(() => {
                this.emit(TriggerGiftEvent.Changed, undefined);
                this.refresh();
            }, retry ?? Math.max(50, Math.ceil(expiry! / 1000) * 1000 - now));
        }
    }
}
