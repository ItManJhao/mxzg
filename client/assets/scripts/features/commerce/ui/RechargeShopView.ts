/** 促销壳的充值子页展示累充和钻石商品；下单意图交给 CommerceController。 */
import { _decorator, Label, Node, ProgressBar, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { CommerceController } from "../CommerceController";
import { CommerceModel } from "../CommerceModel";
import type { CommerceProductData } from "../data/CommerceData";
import { CommerceDisplayUtils } from "../utils/CommerceDisplayUtils";
import { CommerceEvent } from "../utils/CommerceEvent";
import { RechargeProductCell } from "./RechargeProductCell";

const { ccclass, property } = _decorator;

@ccclass("RechargeShopView")
export class RechargeShopView extends BaseView {
    @property(Label) private progressText!: Label;
    @property(ProgressBar) private progressBar!: ProgressBar;
    @property(SuperScroll) private productScroll!: SuperScroll;

    /** 挂载时订阅目录与语言更新；促销壳关闭时由基类释放监听。 */
    public onOpen(): void {
        this.bindScroll(this.productScroll, this.renderProduct);
        this.onEvent(CommerceEvent.Updated, this.render);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.render();
        CommerceController.instance.refreshCatalog();
    }

    /** 宿主调整可见范围后，Prefab 的 Widget 同步商品列表的裁剪区域。 */
    public setContentSize(width: number, height: number): void {
        this.node.getComponent(UITransform)!.setContentSize(width, height);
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

    /** 商品可点击性跟随统一支付通道；点击只提交商品配置编号。 */
    private renderProduct(node: Node, product: CommerceProductData): void {
        const controller = CommerceController.instance;
        node.getComponent(RechargeProductCell)!.render(product, !controller.canUseQuote,
            () => controller.create(product.productId));
    }

}
