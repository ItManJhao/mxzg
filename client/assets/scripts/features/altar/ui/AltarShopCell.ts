/** 祭坛商店货位只展示当前商品、单份报价和限购。选择由虚拟列表交给商店窗口。 */
import { _decorator, Component, Label } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { PriceButton } from "../../common/ui/PriceButton";
import type { AltarShopProductData } from "../data/AltarData";
import { AltarItemCell } from "./AltarItemCell";

const { ccclass, property } = _decorator;

@ccclass("AltarShopCell")
export class AltarShopCell extends Component {
    @property(AltarItemCell) private _item!: AltarItemCell;
    @property(PriceButton) private _price!: PriceButton;
    @property(Label) private _limit!: Label;

    /** 绘制最新货架状态，售罄和提交中的格子临时禁用。 */
    public render(row: AltarShopProductData, currencyItemId: number, balance: number, busy: boolean): void {
        this._item.render(row);
        this._limit.string = GlobalI18n.instance.t("altar.purchaseLimit", row.bought, row.limit);
        this._price.configure(row.bought >= row.limit ? { kind: "done" } : {
            kind: "currency", itemId: currencyItemId, amount: row.price, affordable: balance >= row.price, disabled: busy,
        });
    }
}
