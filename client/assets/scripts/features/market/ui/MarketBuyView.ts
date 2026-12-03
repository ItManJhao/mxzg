/** 商店购买确认窗。显示原报价、钱包允许的所选次数，确认后只将购买意图交还来源页面的控制器。 */
import type { MarketOffer } from "../data/MarketModelData";
import { _decorator, Button, Label, Slider, Sprite, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { type EventPayloads } from "../../../kernel/framework/GlobalEvent";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { AccountModel } from "../../account/AccountModel";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { BagEvent } from "../../bag/utils/BagEvent";

/** 玩家打开的报价与同一货架周期内的最新可购买情况。 */
interface MarketBuyArgs {
    readonly offer: MarketOffer;
    /** 使用角色钱包时监听统一账号快照，口袋货币继续走背包更新事件。 */
    readonly account?: AccountModel;
    /** 来源货架已换期时返回空，旧确认窗口随即关闭。 */
    readonly read: () => { readonly offer: MarketOffer; readonly maximum: number; readonly busy: boolean } | null;
    /** 来源货架的状态事件，例如普通市场更新或统一名册更新。 */
    readonly refreshOn: readonly (keyof EventPayloads)[];
    /** 确认次数后交给当前来源控制器，实际扣费只由服务器写入。 */
    readonly buy: (quantity: number) => void;
}

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "market-buy",
    prefab: "bundles/module/market/prefabs/MarketBuyView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("MarketBuyView")
export class MarketBuyView extends BaseView<MarketBuyArgs> {
    /** 购买窗口固定构图，随视口等比缩放。 */
    @property(UITransform) private _panel: UITransform | null = null;
    /** 商品配置图标。 */
    @property(Sprite) private _icon: Sprite | null = null;
    /** 商品品质底图。 */
    @property(Sprite) private _frame: Sprite | null = null;
    /** 本次确认的商品名称。 */
    @property(Label) private _nameLabel: Label | null = null;
    /** 玩家已选择的购买次数，初始为一。 */
    @property(Label) private _quantityLabel: Label | null = null;
    /** 单次报价使用的货币图标。 */
    @property(Sprite) private _unitCostIcon: Sprite | null = null;
    /** 服务端单次报价。 */
    @property(Label) private _unitCostLabel: Label | null = null;
    /** 总消耗使用的货币图标。 */
    @property(Sprite) private _costIcon: Sprite | null = null;
    /** 次数乘以单次价格的展示结果，真实扣费由服务端完成。 */
    @property(Label) private _costLabel: Label | null = null;
    /** 当前货架已购和限购次数。 */
    @property(Label) private _limitLabel: Label | null = null;
    /** 在一次到可买上限之间选择次数。 */
    @property(Slider) private _slider: Slider | null = null;
    /** 选择比例对应的填充条。 */
    @property(Sprite) private _sliderFill: Sprite | null = null;
    /** 购买次数减一。 */
    @property(Button) private _minusButton: Button | null = null;
    /** 购买次数加一。 */
    @property(Button) private _plusButton: Button | null = null;
    /** 将选择设为当前可买上限。 */
    @property(Button) private _maxButton: Button | null = null;
    /** 确认当前选择并关窗。 */
    @property(Button) private _confirmButton: Button | null = null;
    /** 取消还未发送的买入选择。 */
    @property(Button) private _cancelButton: Button | null = null;
    /** 右上关闭按钮，与取消等价。 */
    @property(Button) private _closeButton: Button | null = null;
    /** 当前未确认的购买次数，打开后初始为一。 */
    private quantity = 1;
    /** 当前同步余额和货架共同允许的购买上限，重绘时更新。 */
    private maximum = 0;

    /** 装入本次报价；绑定窗口交互、钱包或背包余额和货架变化。 */
    public onOpen(args?: MarketBuyArgs): void {
        if (!args) {
            throw new Error("市场确认窗口缺少商品报价");
        }
        this.args = args;
        this.quantity = 1;
        const face = BagItemCatalog.face(args.offer.itemId, args.offer.quantity);
        this._nameLabel!.string = `${face.title} ×${args.offer.quantity}`;
        this._unitCostLabel!.string = LocalizedNumberUtils.formatCompact(args.offer.costQuantity);
        const currency = GameAssetPathUtils.item(args.offer.costItemId);
        GlobalRes.setSprite(this._icon!.node, [face.icon, face.fallback]);
        GlobalRes.setSprite(this._frame!.node, face.frame);
        GlobalRes.setSprite(this._unitCostIcon!.node, currency);
        GlobalRes.setSprite(this._costIcon!.node, currency);
        this.onClick(this._closeButton!, () => this.close());
        this.onClick(this._cancelButton!, () => this.close());
        this.onClick(this._minusButton!, () => this.select(this.quantity - 1));
        this.onClick(this._plusButton!, () => this.select(this.quantity + 1));
        this.onClick(this._maxButton!, () => this.select(this.maximum));
        this.onClick(this._confirmButton!, this.confirm);
        const slider = this._slider!.node;
        slider.on("slide", this.slide, this);
        this.ownListener(() => {
            if (slider.isValid) {
                slider.off("slide", this.slide, this);
            }
        });
        this.onEvent(BagEvent.BagUpdate, this.render);
        if (args.account) {
            this.ownListener(args.account.subscribe(() => this.render()));
        }
        for (const event of args.refreshOn) {
            this.onEvent(event, this.render);
        }
        this.bindPanelScale(this._panel!, 0.95, 0.9);
        this.render();
    }

    /** 滑杆按旧版取整，统一经过次数范围限制。 */
    private slide(slider: Slider): void {
        this.select(1 + Math.floor(slider.progress * (this.maximum - 1)));
    }

    /** 更新未提交次数，重新显示总价和滑杆。 */
    private select(quantity: number): void {
        this.quantity = quantity;
        this.render();
    }

    /** 使用最新货架及余额限制选择；刷新了货架则关闭失效的确认窗。 */
    private render(): void {
        const quote = this.args?.read();
        if (!quote) {
            this.close();
            return;
        }
        const current = quote.offer;
        this.maximum = Math.max(0, quote.maximum);
        this.quantity = this.maximum ? Math.min(this.maximum, Math.max(1, this.quantity)) : 0;
        const fraction = this.maximum > 1 ? (this.quantity - 1) / (this.maximum - 1) : this.maximum;
        this._slider!.progress = fraction;
        this._slider!.enabled = this.maximum > 1;
        this._sliderFill!.fillRange = fraction;
        this._quantityLabel!.string = String(this.quantity);
        this._costLabel!.string = LocalizedNumberUtils.formatCompact(this.quantity * current.costQuantity);
        this._limitLabel!.string = current.purchaseLimit
            ? GlobalI18n.instance.t("shop.quantity.bought", current.purchased, current.purchaseLimit) : "";
        this._minusButton!.interactable = this.quantity > 1;
        this._plusButton!.interactable = this.quantity < this.maximum;
        this._maxButton!.interactable = this.quantity < this.maximum;
        this._confirmButton!.interactable = this.quantity > 0 && !quote.busy;
    }

    /** 关窗后提交一次当前报价，购买结果由统一服务器通知更新。 */
    private confirm(): void {
        const { read, buy } = this.args!;
        const quote = read();
        const quantity = this.quantity;
        this.close();
        if (quote && !quote.busy && quantity > 0 && quantity <= quote.maximum) {
            buy(quantity);
        }
    }
}
