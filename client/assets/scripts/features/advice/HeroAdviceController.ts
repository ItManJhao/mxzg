/** 由会话装配的只读评分通道。开窗与重连查询，关闭或换号立即撤销原窗口的交付权。 */
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountOperations } from "../account/AccountOperations";
import type { AdviceHeroData } from "./data/HeroAdviceData";
import { HeroAdviceModel } from "./HeroAdviceModel";
import { HeroAdviceEvent } from "./utils/HeroAdviceEvent";

export class HeroAdviceController extends BaseController {
    public static readonly instance = new HeroAdviceController();
    private operations: Pick<AccountOperations, "deliver"> | null = null;
    private readonly reads = new SerialRequestGate<object>();
    private visible = false;

    /** 复用账号认证与响应归属校验。 */
    public configure(operations: Pick<AccountOperations, "deliver">): void {
        this.operations = operations;
    }

    /** 同一账号快速关窗重开也要重新取分。 */
    public setVisible(visible: boolean): void {
        this.visible = visible;
        if (visible) {
            this.refreshVisible();
        } else {
            this.reads.reset();
            HeroAdviceModel.instance.heroes = null;
        }
    }

    /** 以空请求对象本身区分两次打开，丢弃已关闭窗口的成功与失败回包。 */
    public refreshVisible(): void {
        const request = {};
        if (!this.visible || !this.operations || !this.reads.begin(request)) {
            return;
        }
        void this.operations.deliver(Protocol.HERO_ADVICE_STATUS, request, frame => {
            if (this.reads.pending === request) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (this.reads.pending === request) {
                this.reads.complete();
                GlobalUI.instance.toast(error instanceof SocketFailure ? error.message : GlobalI18n.instance.t("advice.failed"));
            }
        });
    }

    /** 提交服务端主阵顺序与各项分值，不按客户端战力重算。 */
    public onNotify(_protocol: ProtocolName, data: unknown): void {
        this.reads.complete();
        HeroAdviceModel.instance.heroes = (data as { heroes: AdviceHeroData[] }).heroes;
        this.emit(HeroAdviceEvent.Updated, undefined);
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [Protocol.HERO_ADVICE_STATUS]));
    }

    protected onResetSession(): void {
        this.setVisible(false);
    }

    protected onDispose(): void {
        this.operations = null;
    }
}
