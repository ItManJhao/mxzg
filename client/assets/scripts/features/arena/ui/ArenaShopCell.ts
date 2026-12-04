/** 竞技商店货位复用背包道具格，展示原兑换币报价与当周限购。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { PriceButton } from "../../common/ui/PriceButton";
import { BagModel } from "../../bag/BagModel";
import type { MarketOffer } from "../../market/data/MarketModelData";
import { _decorator, Component, Label, Node } from "cc";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";

const { ccclass, property } = _decorator;

@ccclass("ArenaShopCell")
export class ArenaShopCell extends Component {
    /** 原商店商品的道具格。 */
    @property(Node) private _itemNode: Node | null = null;
    /** 道具的策划名称。 */
    @property(Label) private _title: Label | null = null;
    /** 每份需要的竞技币。 */
    @property(PriceButton) private _price: PriceButton | null = null;
    /** 当期已购与上限。 */
    @property(Label) private _limit: Label | null = null;
    /** 当期限购用完后显示的原标识。 */
    @property(Node) private _soldOut: Node | null = null;
    /** 当前复用行的商品说明动作。 */
    private describe: (() => void) | null = null;
    private stopDescribe?: () => void;

    /** 每个货位仅绑定一次按钮，列表滚动时替换动作。 */
    protected onLoad(): void {
        const itemButton = this._itemNode?.getComponent(BagItemView)?.button;
        if (itemButton) {
            this.stopDescribe = UIButton.bind(itemButton.node, this.openDescription, this);
        }
    }

    /** 复用节点销毁后释放道具说明按钮。 */
    protected onDestroy(): void {
        this.stopDescribe?.();
        this.describe = null;
    }

    /** 根据本期货位和正在提交的状态显示物品及价格。 */
    public render(offer: MarketOffer, busy: boolean, describe: () => void, buy: () => void): void {
        const item = this._itemNode?.getComponent(BagItemView);
        if (!item || !this._title || !this._price || !this._limit || !this._soldOut) {
            throw new Error("ArenaShopCell.prefab 缺少商品绑定");
        }
        this.describe = describe;
        const face = BagItemCatalog.face(offer.itemId, offer.quantity);
        item.show(offer, false, face, true);
        this._title.string = face.title;
        const i18n = GlobalI18n.instance;
        this._limit.string = offer.purchaseLimit > 0
            ? i18n.t("arena.shopLimit", offer.purchased, offer.purchaseLimit) : i18n.t("arena.shopNoLimit");
        const sold = offer.purchaseLimit > 0 && offer.purchased >= offer.purchaseLimit;
        this._soldOut.active = sold;
        this._price.configure({ kind: "currency", itemId: offer.costItemId, amount: offer.costQuantity,
            amountText: LocalizedNumberUtils.formatCompact(offer.costQuantity),
            affordable: BagModel.instance.quantity(offer.costItemId) >= offer.costQuantity,
            disabled: busy || sold }, buy);
    }

    /** 描述动作交当前商店窗口。 */
    private openDescription(): void {
        this.describe?.();
    }

}
