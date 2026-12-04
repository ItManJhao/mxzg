/** 开发沙盒只展示已冻结报价。三种测试结果由 CommerceController 送达服务端。 */
import { _decorator, Button, Label, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { CommerceController } from "../CommerceController";
import { CommerceModel } from "../CommerceModel";
import type { CommerceSandboxArgs } from "../data/CommerceViewArgs";
import { CommerceDisplayUtils } from "../utils/CommerceDisplayUtils";
import { CommerceEvent } from "../utils/CommerceEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "commerce-sandbox",
    prefab: "bundles/module/commerce/prefabs/CommerceSandboxView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("CommerceSandboxView")
export class CommerceSandboxView extends BaseView<CommerceSandboxArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(Label) private diamondsText!: Label;
    @property(Label) private priceText!: Label;
    @property(Label) private orderText!: Label;
    @property(Button) private successButton!: Button;
    @property(Button) private failureButton!: Button;
    @property(Button) private cancelButton!: Button;

    /** 展示冻结报价；同一时刻只受理一个测试结果。 */
    public onOpen(): void {
        const controller = CommerceController.instance;
        this.bindPanelScale(this.panel, 0.94, 0.9);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.successButton, () => controller.confirm("SUCCESS"));
        this.onClick(this.failureButton, () => controller.confirm("FAILED"));
        this.onClick(this.cancelButton, () => controller.confirm("CANCELLED"));
        this.onEvent(CommerceEvent.Updated, this.refreshOrder);
        const order = this.args!.order;
        this.onViewClose(() => {
            if (CommerceModel.instance.snapshot.sandboxOrder === order) {
                controller.dismissSandbox();
            }
        });
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.render();
        this.refreshOrder();
    }

    /** 等待服务端回复再关闭。失败重试仍使用原订单。 */
    private refreshOrder(): void {
        const { catalog, sandboxOrder } = CommerceModel.instance.snapshot;
        if (!catalog?.sandboxEnabled || sandboxOrder !== this.args!.order) {
            this.close();
            return;
        }
        const ready = CommerceController.instance.canUseQuote;
        this.successButton.interactable = ready;
        this.failureButton.interactable = ready;
        this.cancelButton.interactable = ready;
    }

    private render(): void {
        const i18n = GlobalI18n.instance;
        const order = this.args!.order;
        const price = CommerceDisplayUtils.formatPrice(order.currency, order.priceMinor, i18n.locale);
        this.diamondsText.string = i18n.t("commerce.diamonds", order.baseDiamonds);
        this.priceText.string = i18n.t("commerce.sandboxPrice", price);
        this.orderText.string = i18n.t("commerce.sandboxOrder", order.orderId.slice(0, 8));
    }
}
