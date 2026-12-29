/** 祭坛英雄格绘制头像、星级、锁定/占用及选择状态，列表和选择槽共用这套表现。 */
import { _decorator, Button, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { HERO_FACE_FALLBACK } from "../../hero/ui/HeroListPresentation";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { HeroPortraitDisplayUtils } from "../../hero/utils/HeroPortraitDisplayUtils";
import type { AltarCandidateData } from "../data/AltarData";

const { ccclass, property } = _decorator;

@ccclass("AltarHeroCell")
export class AltarHeroCell extends Component {
    @property(Button) private _button!: Button;
    @property(Sprite) rosterFrame!: Sprite;
    @property([SpriteFrame]) rosterFrames: SpriteFrame[] = [];
    @property([SpriteFrame]) rosterStarFrames: SpriteFrame[] = [];
    @property([Node]) stars: Node[] = [];
    @property(Node) rosterStarBadge!: Node;
    @property(Node) rosterStarBadgeNumber!: Node;
    @property(Sprite) private _portrait!: Sprite;
    @property(Label) private _level!: Label;
    @property(UIStateSwitch) private _appearance!: UIStateSwitch;

    /** 祭坛与先知共用禁选行。保留共鸣格的点击反馈，不能把英雄带入消耗草稿。 */
    public static canSelect(row: AltarCandidateData): boolean {
        if (row.hero.resonance !== undefined) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("magicCube.inSlot"));
            return false;
        }
        return !row.blocked;
    }

    /** 按名册样式绘制等级与星级，空槽只保留祭坛底板。 */
    public render(row: AltarCandidateData | null, selected: boolean, enabled: boolean): void {
        const hero = row?.hero ?? null;
        const face = hero && HeroCatalog.find(hero.templateId)?.icon;
        this.rosterFrame.node.active = this._portrait.node.active = !!hero;
        GlobalRes.setSprite(this._portrait.node, face ? [face, HERO_FACE_FALLBACK] : hero && HERO_FACE_FALLBACK);
        HeroPortraitDisplayUtils.paintLevel(this._level, hero?.level ?? null, hero?.resonance !== undefined);
        HeroPortraitDisplayUtils.paintRank(this, hero?.star ?? 0);
        this._appearance.setState(hero?.locked ? "locked" : row?.blocked ? "occupied" : selected ? "selected" : "normal");
        this._button.interactable = enabled && (!row?.blocked || hero?.resonance !== undefined);
    }
}
