/** 祭坛英雄格绘制头像、星级、锁定/占用及选择状态，列表和选择槽共用这套表现。 */
import { _decorator, Button, Component, Label, Node, Sprite } from "cc";
import { TavernDispatchHeroCell } from "../../tavern/ui/TavernDispatchHeroCell";
import type { AltarCandidateData } from "../data/AltarData";

const { ccclass, property } = _decorator;

@ccclass("AltarHeroCell")
export class AltarHeroCell extends Component {
    @property(Button) private _button!: Button;
    @property(Sprite) private _frame!: Sprite;
    @property(Sprite) private _portrait!: Sprite;
    @property(Label) private _level!: Label;
    @property(Label) private _stars!: Label;
    @property(Node) private _selected!: Node;
    @property(Node) private _locked!: Node;
    @property(Node) private _occupied!: Node;

    /** 复用头像图片的资源持有逻辑，选择事件由 SuperContent 交给所在页面。 */
    public render(row: AltarCandidateData | null, selected: boolean, enabled: boolean): void {
        const hero = row?.hero ?? null;
        TavernDispatchHeroCell.paintPortrait(this._frame, this._portrait, this._level, this._stars, hero);
        this._selected.active = selected;
        this._locked.active = hero?.locked === true;
        this._occupied.active = !!row?.blocked && !hero?.locked;
        this._button.interactable = enabled && !row?.blocked;
    }
}
