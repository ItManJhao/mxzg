/** 祭坛英雄格绘制头像、星级、锁定/占用及选择状态，列表和选择槽共用这套表现。 */
import { _decorator, Button, Component, Label, Sprite } from "cc";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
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
    @property(UIStateSwitch) private _appearance!: UIStateSwitch;

    /** 复用头像图片的资源持有逻辑，选择事件由 SuperContent 交给所在页面。 */
    public render(row: AltarCandidateData | null, selected: boolean, enabled: boolean): void {
        const hero = row?.hero ?? null;
        TavernDispatchHeroCell.paintPortrait(this._frame, this._portrait, this._level, this._stars, hero);
        this._appearance.setState(hero?.locked ? "locked" : row?.blocked ? "occupied" : selected ? "selected" : "normal");
        this._button.interactable = enabled && !row?.blocked;
    }
}
