/** 开发沙盒只展示已冻结报价。三种测试结果由 CommerceController 送达服务端。 */
import { _decorator, Button, Label, UITransform } from "cc";
import { HERO_FASHION_RULES } from "../../../game/config/HeroFashionRules.generated";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { CommerceController } from "../CommerceController";
import { CommerceModel } from "../CommerceModel";
import { HERO_PRAYER_PRODUCT, type CommerceOrderData } from "../data/CommerceData";
import { FUND_PRODUCT_NAMES } from "../data/FundData";
import { HERO_PASS_PREMIUM_PRODUCT } from "../data/HeroPassData";
import { TRIGGER_GIFT_PRODUCT_PREFIX } from "../data/TriggerGiftData";
import type { CommerceSandboxArgs } from "../data/CommerceViewArgs";
import { CommerceDisplayUtils } from "../utils/CommerceDisplayUtils";
import { CommerceEvent } from "../utils/CommerceEvent";
import { PrivilegeShopDisplayUtils } from "../utils/PrivilegeShopDisplayUtils";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "commerce-sandbox",
    prefab: "bundles/module/commerce/prefabs/CommerceSandboxView",
    layer: UILayer.Dialog,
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

    /** 应用在祈愿页显示期调用，父窗关闭后由全局页面框架撤销迟到的子窗。 */
    public static openHeroPrayer(parent: BaseView): void {
        const state = CommerceModel.instance.snapshot;
        const ui = GlobalUI.instance;
        if (state.catalog?.sandboxEnabled && state.sandboxOrder?.productId === HERO_PRAYER_PRODUCT && !ui.isOpen(CommerceSandboxView)) {
            void ui.openChild(parent, CommerceSandboxView, { order: state.sandboxOrder }).catch(() => {});
        }
    }

    /** 仅确认本店冻结的沙盒订单，不接管其他商业化窗口的订单。 */
    public static openFashion(parent: BaseView): void {
        const order = CommerceModel.instance.snapshot.sandboxOrder;
        const ui = GlobalUI.instance;
        if (order && CommerceSandboxView.fashion(order) && !ui.isOpen(CommerceSandboxView)) {
            void ui.openChild(parent, CommerceSandboxView, { order }).catch(() => {});
        }
    }

    private static fashion(order: CommerceOrderData) {
        return HERO_FASHION_RULES.shops.find(row => String(row.productId) === order.productId);
    }

    /** 展示冻结报价；同一时刻只受理一个测试结果。 */
    public onOpen(): void {
        const controller = CommerceController.instance;
        this.bindPanelScale(this.panel, 0.94, 0.9);
        const order = this.args!.order;
        const frozen = CommerceSandboxView.isFrozenEntitlementOrder(order);
        this.onClick(this.closeButton, () => {
            if (frozen) {
                controller.confirm("CANCELLED");
            } else {
                controller.dismissSandbox();
            }
        });
        this.onClick(this.successButton, () => controller.confirm("SUCCESS"));
        this.onClick(this.failureButton, () => controller.confirm("FAILED"));
        this.onClick(this.cancelButton, () => controller.confirm("CANCELLED"));
        this.onEvent(CommerceEvent.Updated, this.refreshOrder);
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
        const ready = CommerceController.instance.canConfirmSandbox;
        this.closeButton.interactable = !CommerceSandboxView.isFrozenEntitlementOrder(sandboxOrder) || ready;
        this.successButton.interactable = ready;
        this.failureButton.interactable = ready;
        this.cancelButton.interactable = ready;
    }

    /** 特权现金单的结果由沙盒权威确认，强制关闭窗口时保留同一订单凭证。 */
    public static isPrivilegeOrder(order: CommerceOrderData): boolean {
        return PrivilegeShopDisplayUtils.cashGiftId(order.productId) !== undefined;
    }

    private static isFrozenEntitlementOrder(order: CommerceOrderData): boolean {
        return !!FUND_PRODUCT_NAMES[order.productId] || order.productId.startsWith("limited_pack_")
            || order.productId.startsWith(TRIGGER_GIFT_PRODUCT_PREFIX) || order.productId === HERO_PASS_PREMIUM_PRODUCT
            || order.productId === HERO_PRAYER_PRODUCT
            || !!CommerceSandboxView.fashion(order)
            || CommerceSandboxView.isPrivilegeOrder(order);
    }

    private render(): void {
        const i18n = GlobalI18n.instance;
        const order = this.args!.order;
        const price = CommerceDisplayUtils.formatPrice(order.currency, order.priceMinor, i18n.locale);
        const giftId = PrivilegeShopDisplayUtils.cashGiftId(order.productId);
        const label = FUND_PRODUCT_NAMES[order.productId] ?? (giftId ? "commerce.privilege.gift." + giftId + ".name" : null)
            ?? (order.productId.startsWith("limited_pack_") ? "commerce.packs.purchaseTitle" : null)
            ?? (order.productId.startsWith(TRIGGER_GIFT_PRODUCT_PREFIX) ? "city.pack" : null)
            ?? (order.productId === HERO_PRAYER_PRODUCT ? "commerce.heroPrayer.title" : null)
            ?? (order.productId === HERO_PASS_PREMIUM_PRODUCT ? "commerce.heroPass.premiumTitle" : null);
        const fashion = CommerceSandboxView.fashion(order);
        this.diamondsText.string = fashion ? i18n.t("fashion.order", fashion.diamonds)
            : label ? i18n.t(label) : i18n.t("commerce.diamonds", order.baseDiamonds);
        this.priceText.string = i18n.t("commerce.sandboxPrice", price);
        this.orderText.string = i18n.t("commerce.sandboxOrder", order.orderId.slice(0, 8));
    }
}
