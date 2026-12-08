/** 充值商城显示当前目录、累充和权威钱包，支付意图交给 CommerceController。 */
import { _decorator, Button, Label, Node, ProgressBar, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { CurrencyBar } from "../../common/ui/CurrencyBar";
import { CommerceController } from "../CommerceController";
import { CommerceModel } from "../CommerceModel";
import type { CommerceProductData } from "../data/CommerceData";
import type { RechargeShopArgs } from "../data/CommerceViewArgs";
import { CommerceDisplayUtils } from "../utils/CommerceDisplayUtils";
import { CommerceEvent } from "../utils/CommerceEvent";
import { CommerceSandboxView } from "./CommerceSandboxView";
import { RechargeProductCell } from "./RechargeProductCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "recharge-shop",
    prefab: "bundles/module/commerce/prefabs/RechargeShopView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
    openFailedKey: "commerce.feedback.openFailed",
})
@ccclass("RechargeShopView")
export class RechargeShopView extends BaseView<RechargeShopArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(Node) private currencyBar!: Node;
    @property(Label) private progressText!: Label;
    @property(ProgressBar) private progressBar!: ProgressBar;
    @property(SuperScroll) private productScroll!: SuperScroll;

    /** 开窗订阅目录与语言更新。关窗由基类释放显示期监听，已发请求继续结算。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel, 0.96, 0.92);
        this.onClick(this.closeButton, this.close);
        this.bindScroll(this.productScroll, this.renderProduct);
        this.onEvent(CommerceEvent.Updated, this.render);
        this.onEvent(CommerceEvent.SandboxReady, this.openSandbox);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        const wallet = this.currencyBar.getComponent(CurrencyBar)!;
        wallet.bindAccount(this.args!.account);
        wallet.configure([{ itemId: 900002 }]);
        this.render();
        CommerceController.instance.refreshCatalog();
    }

    /** 累充沿用尊贵门槛与相同的定点展示单位。 */
    private render(): void {
        const { catalog, totalRecharge } = CommerceModel.instance.snapshot;
        const { current, next, fraction } = CommerceDisplayUtils.peerageProgress(totalRecharge);
        const i18n = GlobalI18n.instance;
        this.progressBar.progress = fraction;
        this.progressText.string = next === null
            ? i18n.t("commerce.progressMax", current)
            : i18n.t("commerce.progress", current, next);
        this.productScroll.list.setData(catalog?.products.filter(product => product.category === "RECHARGE_DIAMOND") ?? []);
    }

    private renderProduct(node: Node, product: CommerceProductData): void {
        const controller = CommerceController.instance;
        node.getComponent(RechargeProductCell)!.render(product, !controller.canUseQuote,
            () => controller.create(product.productId));
    }

    /** 确认窗随本页关闭，取消挂载也不影响原订单。 */
    private openSandbox(): void {
        const { catalog, sandboxOrder } = CommerceModel.instance.snapshot;
        const ui = GlobalUI.instance;
        if (catalog?.sandboxEnabled && sandboxOrder && !ui.isOpen(CommerceSandboxView)) {
            void ui.openChild(this, CommerceSandboxView, { order: sandboxOrder }).catch(error => {
                if (!GlobalUI.isOpenCancelled(error) && CommerceModel.instance.snapshot.sandboxOrder === sandboxOrder) {
                    CommerceController.instance.dismissSandbox();
                }
            });
        }
    }
}
