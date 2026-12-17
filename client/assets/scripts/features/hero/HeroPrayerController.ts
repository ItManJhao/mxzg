/** 召唤页在场时查询祈愿状态。兑换由认证通道重放，资产和弹奖沿用全局推送。 */
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountOperations } from "../account/AccountOperations";
import type { HeroPrayerDrawData, HeroPrayerState } from "./data/HeroPrayerData";
import { HeroPrayerModel } from "./HeroPrayerModel";
import { HeroPrayerEvent } from "./utils/HeroPrayerEvent";

export class HeroPrayerController extends BaseController {
    public static readonly instance = new HeroPrayerController();
    public readonly model = HeroPrayerModel.instance;
    private readonly gate = new SerialRequestGate<HeroPrayerDrawData>();
    private operations!: Pick<AccountOperations, "deliver">;
    private visible = false;
    private connected = false;
    private attempt = 0;

    public get busy(): boolean {
        return !this.connected || this.gate.busy;
    }

    public configure(operations: Pick<AccountOperations, "deliver">): void {
        this.operations = operations;
    }

    public enter(): void {
        this.visible = true;
        this.resume();
    }

    /** 离开召唤页取消只读请求。已提交的兑换仍须收尾。 */
    public leave(): void {
        this.visible = false;
        this.cancelRead();
        this.model.reset();
    }

    /** 弹窗关闭时作废迟到查询，给仍可见的入口单独补读红点。 */
    public closeWindow(): void {
        if (this.gate.inFlight && !this.gate.pending) {
            this.status();
        }
    }

    private cancelRead(): void {
        if (!this.gate.pending && this.gate.inFlight) {
            this.attempt++;
            this.gate.reset();
        }
    }

    /** 鉴权恢复先重发未决兑换，不能用过期或余额不足拦截已成功的旧请求。 */
    public sync(): void {
        this.connected = true;
        this.resume();
    }

    private resume(): void {
        if (this.connected && this.gate.pending) {
            this.send();
        } else {
            this.status();
        }
    }

    public pause(): void {
        this.connected = false;
        this.attempt++;
        this.gate.fail(!!this.gate.pending, true);
        this.changed();
    }

    /** 新报价、背包或权益变化时淘汰较早的查询，兑换完成后统一补读。 */
    public status(): void {
        if (this.visible && this.connected && !this.gate.pending) {
            this.cancelRead();
            this.send();
        }
    }

    public tick(): void {
        // 原兑换遇忙后沿用召唤页秒钟续办，不接收新元素覆盖旧指令。
        if (this.connected && this.gate.pending && !this.gate.inFlight) {
            this.send();
        } else if (this.model.state?.active && this.model.remaining < 0 && !this.busy) {
            this.status();
        }
    }

    /** 按钮只能提交选中的属性，失败待重试时仍使用原编号。 */
    public draw(element: number): boolean {
        if (!this.visible || this.busy || !this.model.ready) {
            return false;
        }
        this.gate.enqueue({ requestId: RequestIdUtils.create(), element });
        this.send();
        return true;
    }

    public onNotify(protocol: ProtocolName, body: unknown): void {
        this.gate.complete();
        if (protocol === Protocol.HERO_PRAYER_DRAW) {
            this.status();
        } else {
            this.model.replace(body as HeroPrayerState);
            this.changed();
        }
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [Protocol.HERO_PRAYER_STATUS, Protocol.HERO_PRAYER_DRAW]));
    }

    protected onResetSession(): void {
        this.connected = false;
        this.visible = false;
        this.attempt++;
        this.gate.reset();
        this.model.reset();
        this.changed();
    }

    private send(): void {
        if (!this.gate.begin()) {
            return;
        }
        const command = this.gate.pending;
        const name = command ? Protocol.HERO_PRAYER_DRAW : Protocol.HERO_PRAYER_STATUS;
        const attempt = ++this.attempt;
        this.changed();
        void this.operations.deliver(name, command ?? {}, frame => {
            if (this.attempt === attempt) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (this.attempt !== attempt) {
                return;
            }
            if (error instanceof SocketFailure && (error.interrupted || error.unauthorized)) {
                this.pause();
                return;
            }
            const retry = this.gate.reloadAfterReplay && error instanceof SocketFailure && error.code === "BUSY";
            this.gate.fail(!!command, retry);
            if (this.visible && !retry) {
                GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("commerce.feedback.requestFailed"));
                if (command) {
                    this.status();
                }
                this.changed();
            }
        });
    }

    private changed(): void {
        this.emit(HeroPrayerEvent.Changed, undefined);
    }
}
