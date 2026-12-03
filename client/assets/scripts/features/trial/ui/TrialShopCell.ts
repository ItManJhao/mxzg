/**
 * 试炼商店三列滚动货位，复用背包图标和碎片展示。
 * 价格及限购读本次真实报价，复用时替换查看与购买回调，销毁时解除绑定。
 */
import { PriceButton } from "../../common/ui/PriceButton";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { MarketOffer } from "../../market/data/MarketModelData";
import { _decorator, Component, Label, Node } from "cc";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";

const { ccclass, property } = _decorator;

@ccclass("TrialShopCell")
export class TrialShopCell extends Component {
    /** 预制体内嵌的通用道具格，负责展示碎片角标、品质和件数。 */
    @property(Node) private _itemNode: Node | null = null;
    /** 策划物品名称，从物品本地化配置读取。 */
    @property(Label) private _title: Label | null = null;
    /** 仅限购商品显示当前周的已购次数与总数。 */
    @property(Label) private _limit: Label | null = null;
    /** 点击价格后进入公共购买份数窗。 */
    @property(PriceButton) private _purchase: PriceButton | null = null;
    /** 初始化后缓存当前道具格，直到节点销毁。 */
    private item: BagItemView | null = null;
    /** 当前虚拟货位对应的只读详情，复用后失效。 */
    private describe: (() => void) | null = null;
    private stopDescription?: () => void;

    /** 检查全部预制体绑定，静态按钮在货位存活期间只监听一次。 */
    protected onLoad(): void {
        this.item = this._itemNode?.getComponent(BagItemView) ?? null;
        if (!this.item?.button || !this._title || !this._limit || !this._purchase) {
            throw new Error("TrialShopCell.prefab 缺少兑换货位绑定");
        }
        this.stopDescription = UIButton.bind(this.item.button.node, () => this.describe?.());
    }

    /** 绑定实际商品及份数；虚拟列表在首次激活前已调用绑定，因此直接解析内嵌物品格。 */
    public render(offer: MarketOffer, busy: boolean, affordable: boolean, describe: () => void, buy: () => void): void {
        this.describe = describe;
        const face = BagItemCatalog.face(offer.itemId, offer.quantity);
        const item = this.item ?? this._itemNode?.getComponent(BagItemView);
        if (!item) {
            throw new Error("TrialShopCell.prefab 缺少内嵌物品格");
        }
        item.show(offer, false, face, true);
        this._title!.string = face.title;
        this._limit!.string = offer.purchaseLimit > 0
            ? GlobalI18n.instance.t("trial.shop.weeklyLimit", offer.purchased, offer.purchaseLimit) : "";
        const soldOut = offer.purchaseLimit > 0 && offer.purchased >= offer.purchaseLimit;
        this._purchase!.configure(soldOut ? { kind: "done" } : {
            kind: "currency", itemId: offer.costItemId, amount: offer.costQuantity, affordable, disabled: busy,
        }, buy);
    }

    /** 详情按钮可能先于货位被销毁，使用登记时返回的解除函数。 */
    protected onDestroy(): void {
        this.stopDescription?.();
        this.stopDescription = undefined;
        this.item = null;
        this.describe = null;
    }
}
