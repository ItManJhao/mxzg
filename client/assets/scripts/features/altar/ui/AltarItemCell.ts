/** 祭坛返还与商店共用的道具格。静态布局由 Prefab 保存，显示数据使用背包目录和统一资源池。 */
import { _decorator, Component, Label, Sprite } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { AltarItemData } from "../data/AltarData";

const { ccclass, property } = _decorator;

@ccclass("AltarItemCell")
export class AltarItemCell extends Component {
    @property(Sprite) private _frame!: Sprite;
    @property(Sprite) private _icon!: Sprite;
    @property(Sprite) private _shard!: Sprite;
    @property(Label) private _quantity!: Label;
    @property(Label) private _title!: Label;

    /** 换格或清空时同时撤销旧图标请求和显示引用。 */
    public render(row: AltarItemData | null): void {
        const face = row ? BagItemCatalog.face(row.itemId, row.quantity) : null;
        this._frame.node.active = !!face;
        this._icon.node.active = !!face;
        this._shard.node.active = !!face?.shard;
        this._quantity.string = row ? String(row.quantity) : "";
        this._title.string = face?.title ?? "";
        GlobalRes.setSprite(this._frame.node, face?.frame ?? null);
        GlobalRes.setSprite(this._icon.node, face ? [face.icon, face.fallback] : null);
    }
}
