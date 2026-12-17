/** 福利壳内的秘境商城。服务端决定商品顺序，余额只读背包，切签结束本页的只读查询。 */
import { _decorator, Label, Node, UITransform, Widget } from "cc";
import { EventScope } from "../../../kernel/framework/EventScope";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { BagModel } from "../../bag/BagModel";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import type { SecretShopOffer, SecretShopPageArgs } from "../data/SecretShopData";
import { SecretShopController } from "../SecretShopController";
import { SecretShopModel } from "../SecretShopModel";
import { SecretShopEvent } from "../utils/SecretShopEvent";
import { SecretShopBuyView } from "./SecretShopBuyView";
import { SecretShopCell } from "./SecretShopCell";
import { SecretShopSourceView } from "./SecretShopSourceView";

const { ccclass, property } = _decorator;

@ccclass("SecretShopPage")
export class SecretShopPage extends BaseView<SecretShopPageArgs> {
    @property(Node) private shopkeeper!: Node;
    @property(Node) private sourceButton!: Node;
    @property(Label) private balance!: Label;
    @property(I18nText) private status!: I18nText;
    @property(SuperScroll) private scroll!: SuperScroll;
    @property(Widget) private shelf!: Widget;
    @property private maxShelfTop = 212;
    @property private minShelfHeight = 556;
    private readonly subscriptions = new EventScope("SecretShopPage");

    /** 福利壳会缓存已挂载的子页，按钮、滚动列表与店员只装配一次。 */
    public onOpen(): void {
        this.onClick(this.sourceButton, this.openSources);
        this.onClick(this.status.node, () => {
            if (!SecretShopController.instance.busy) {
                SecretShopController.instance.enter();
            }
        });
        this.bindScroll(this.scroll, this.renderOffer);
        BattleSpineService.instance.mountNamedSpine(this.shopkeeper, "shangcheng", "act", { loop: true });
    }

    /** 壳选中页签后才查货架，隐藏期间不接收库存或订单刷新。 */
    protected onEnable(): void {
        const events = GlobalEvent.instance;
        this.subscriptions.add(events.on(SecretShopEvent.Changed, this, this.render));
        this.subscriptions.add(events.on(BagEvent.BagUpdate, this, this.renderBalance));
        this.subscriptions.add(() => SecretShopController.instance.leave());
        this.render();
        SecretShopController.instance.enter();
    }

    /** 切签只取消本次展示的监听与查询，已提交订单由控制器继续处理。 */
    protected onDisable(): void {
        this.subscriptions.clear();
    }

    /** 壳直接销毁页面时同步释放，避免延迟销毁影响下一次开页。 */
    public onClose(): void {
        this.subscriptions.clear();
    }

    /** 短屏先给两行商品留出空间，店员随柜台高度等比缩放并镜像站立。 */
    public setContentSize(width: number, height: number): void {
        this.node.getComponent(UITransform)!.setContentSize(width, height);
        this.shelf.top = Math.min(this.maxShelfTop, height - this.minShelfHeight);
        const scale = (this.shelf.top + 70) / 350;
        this.shopkeeper.setScale(-scale, scale, 1);
        for (const widget of this.node.getComponentsInChildren(Widget)) {
            widget.updateAlignment();
        }
    }

    /** 首次载入时允许重试失败的只读查询，购买后的刷新保留当前滚动位置。 */
    private render(): void {
        const state = SecretShopModel.instance.state;
        this.status.node.active = !state;
        if (!state) {
            this.status.setKey(SecretShopController.instance.busy ? "commerce.secretShop.loading" : "commerce.secretShop.retry");
        }
        this.scroll.list.setData(state?.offers ?? []);
        this.renderBalance();
    }

    /** 未收到本角色货架前不猜测余额，到账跟随背包快照。 */
    private renderBalance(): void {
        const state = SecretShopModel.instance.state;
        this.balance.string = state ? String(BagModel.instance.quantity(state.currencyItemId)) : "–";
    }

    /** 格子和价格牌都可查看购买详情，零余额也允许进入确认窗。 */
    private renderOffer(node: Node, offer: SecretShopOffer, index: number): void {
        node.getComponent(SecretShopCell)!.show(offer, index, () => this.openBuy(offer));
    }

    /** 单实例购买窗归本页，切签时由壳撤销在途开窗。 */
    private openBuy(offer: SecretShopOffer): void {
        const ui = GlobalUI.instance;
        if (!SecretShopController.instance.purchasing && !ui.isOpen(SecretShopBuyView)) {
            void ui.openChild(this, SecretShopBuyView, { offer, openItemInfo: this.args!.openItemInfo }).catch(() => {});
        }
    }

    /** 来源窗通过壳提供的回调切到当前角色可见的积天页。 */
    private openSources(): void {
        const ui = GlobalUI.instance;
        if (!ui.isOpen(SecretShopSourceView)) {
            void ui.openChild(this, SecretShopSourceView, this.args!).catch(() => {});
        }
    }
}
