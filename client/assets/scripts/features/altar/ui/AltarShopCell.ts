/** 祭坛商店货位只展示当前商品、单份报价和限购。选择由虚拟列表交给商店窗口。 */
import { _decorator, Button, Component, Label, Node } from "cc";
import type { AltarShopProductData } from "../data/AltarData";
import { AltarItemCell } from "./AltarItemCell";

const { ccclass, property } = _decorator;

@ccclass("AltarShopCell")
export class AltarShopCell extends Component {
    @property(AltarItemCell) private _item!: AltarItemCell;
    @property(Label) private _price!: Label;
    @property(Label) private _limit!: Label;
    @property(Button) private _purchase!: Button;
    @property(Node) private _soldOut!: Node;

    /** 绘制最新货架状态，售罄和提交中的格子临时禁用。 */
    public render(row: AltarShopProductData, busy: boolean): void {
        this._item.render(row);
        this._price.string = String(row.price);
        this._limit.string = "限购 " + row.bought + "/" + row.limit;
        this._soldOut.active = row.bought >= row.limit;
        this._purchase.interactable = !busy && !this._soldOut.active;
    }
}
