/** 先知树内常驻货架。和黑市第三签共用库存、幂等订单与余额，关窗仅结束可见期查询。 */
import { _decorator, Button, Label, Sprite, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BlackMarketController } from "../../blackmarket/BlackMarketController";
import { BLACK_MARKET_PROPHET } from "../../blackmarket/data/BlackMarketData";
import { BlackMarketEvent } from "../../blackmarket/utils/BlackMarketEvent";
import { BlackMarketShelfUtils } from "../../blackmarket/utils/BlackMarketShelfUtils";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "prophet-shop",
    prefab: "bundles/module/prophet/prefabs/ProphetShopView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("ProphetShopView")
export class ProphetShopView extends BaseView {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(UITabGroup) private elements!: UITabGroup;
    @property(SuperScroll) private shelf!: SuperScroll;
    @property(Sprite) private currency!: Sprite;
    @property(Label) private balance!: Label;
    @property(Label) private status!: Label;
    private element = 0;

    /** 首次打开总是读取先知商店，避免显示其他黑市页签。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel);
        this.onClick(this.closeButton, () => this.close());
        this.ownListener(this.elements.onChange(key => {
            this.element = Number(key);
            this.render();
            this.shelf.toStart();
        }));
        this.onEvent(BlackMarketEvent.Updated, this.render);
        this.onEvent(BagEvent.BagUpdate, this.createRefreshListener(this.render));
        GlobalRes.setSprite(this.currency.node, GameAssetPathUtils.item(900603));
        BlackMarketController.instance.setVisible(true, BLACK_MARKET_PROPHET);
    }

    public onClose(): void {
        BlackMarketController.instance.setVisible(false);
    }

    /** 不限购商品仍按当前背包余额计算数量上限。 */
    private render(): void {
        const controller = BlackMarketController.instance;
        const state = controller.selectedShopType === BLACK_MARKET_PROPHET ? BlackMarketShelfUtils.current() : null;
        const offers = BlackMarketShelfUtils.offers(state, this.element);
        this.shelf.list.setData(offers, (node, offer) => {
            BlackMarketShelfUtils.renderCell(this, node, state!, offer, "blackmarket.limit");
        });
        this.status.string = offers.length ? "" : GlobalI18n.instance.t(controller.busy ? "blackmarket.loading" : "blackmarket.empty");
        this.balance.string = LocalizedNumberUtils.formatCompact(controller.balance(900603));
    }
}
