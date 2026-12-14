/**
 * 黑市商品格。共用背包展示道具数量、品质、星级和碎片标记，单次报价与限购由外部传入。
 * 详情及购买点击委托给所属页面，列表复用时只更新当前行绑定。
 */
import { _decorator, Component, Label, Node, Sprite } from "cc";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { PriceButton } from "../../common/ui/PriceButton";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { BlackMarketOffer } from "../data/BlackMarketData";

const { ccclass, property } = _decorator;

@ccclass("BlackMarketItemCell")
export class BlackMarketItemCell extends Component {
    /** 预制体嵌套的通用物品格，用同一配置展示物品和星级。 */
    @property(Node) private _itemNode: Node | null = null;
    /** 道具摊位以外的货架使用暖色底图，复用时重新设置可见性。 */
    @property(Node) private _warmCard: Node | null = null;
    /** 每份商品的配置名称。 */
    @property(Label) private _title: Label | null = null;
    /** 当前周期已购和上限，永久货架也明确展示不限购。 */
    @property(Label) private _limit: Label | null = null;
    /** 价签按钮只打开购买确认窗。 */
    @property(PriceButton) private _purchase: PriceButton | null = null;
    /** 原优惠背景，只有折扣报价才显示。 */
    @property(Node) private _promotion: Node | null = null;
    private stopDescription?: () => void;
    /** 由所属页面在挂载当前行时绑定并在销毁时清理。 */
    private describe: (() => void) | null = null;

    /** 校验静态绑定，注册物品说明及价签两个互相独立的点击区。 */
    protected onLoad(): void {
        const item = this._itemNode?.getComponent(BagItemView);
        if (!item?.button || !this._warmCard || !this._title || !this._limit || !this._purchase || !this._promotion) {
            throw new Error("BlackMarketItemCell.prefab 缺少商品显示绑定");
        }
        this.stopDescription = UIButton.bind(item.button.node, this.openDescription, this);
    }

    /**
     * 绑定实际报价和可售状态。限购前缀已由页面按货架周期决定。
     * @param warmCard true 使用非摊位货架的暖色卡底。
     * @param disabled 查询、结算或货架未开放时只停用价签，保留物品预览。
     */
    public render(offer: BlackMarketOffer, limitKey: string, warmCard: boolean, disabled: boolean, affordable: boolean,
        describe: () => void, buy: () => void): void {
        const item = this._itemNode?.getComponent(BagItemView);
        if (!item) {
            throw new Error("BlackMarketItemCell.prefab 缺少内嵌物品格");
        }
        this.describe = describe;
        const face = BagItemCatalog.face(offer.itemId, offer.quantity);
        const stars = ProjectConfigStore.instance.getConfig(GlobalConfig.EquipmentType, offer.itemId)?.star ?? 0;
        const soldOut = offer.purchaseLimit > 0 && offer.purchased >= offer.purchaseLimit;
        item.show(offer, false, face, true, false, false, stars);
        for (const target of [item.frame, item.icon, item.shardIcon]) {
            const sprite = target?.getComponent(Sprite);
            if (sprite) {
                sprite.grayscale = soldOut;
            }
        }
        this._warmCard!.active = warmCard;
        this._title!.string = face.title;
        this._limit!.string = offer.purchaseLimit === 0
            ? GlobalI18n.instance.t("blackmarket.unlimited")
            : GlobalI18n.instance.t(limitKey, offer.purchased, offer.purchaseLimit);
        this._promotion!.active = offer.discount > 0 && offer.discount < 100;
        this._purchase!.configure(soldOut ? { kind: "done", textKey: "shop.soldOut" } : {
            kind: "currency", itemId: offer.costItemId, amount: offer.costQuantity,
            amountText: LocalizedNumberUtils.formatCompact(offer.costQuantity), affordable,
            disabled: disabled || !offer.purchasable,
        }, buy);
    }

    /** 物品图标只打开配置说明。 */
    private openDescription(): void {
        this.describe?.();
    }

    /** 子节点可能先于格子销毁，使用公共按钮提供的迟到退订。 */
    protected onDestroy(): void {
        this.stopDescription?.();
        this.describe = null;
    }
}
