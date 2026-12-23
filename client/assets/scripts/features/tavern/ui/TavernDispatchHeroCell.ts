/**
 * 咖啡馆英雄头像格。只绘制当前英雄和选择勾，选择事件由虚拟列表交给派遣窗。
 * 已选槽位复用相同的头像、品质和星级样式。
 */
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { _decorator, Button, Component, Label, Node, Sprite } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import type { OwnedHeroData } from "../../hero/data/HeroSnapshotData";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { HERO_FACE_FALLBACK } from "../../hero/ui/HeroListPresentation";

const { ccclass, property } = _decorator;

@ccclass("TavernDispatchHeroCell")
export class TavernDispatchHeroCell extends Component {
    /** 交给 SuperContent 分派点击，提交请求期间禁用。 */
    @property(Button) private button: Button | null = null;
    /** 根据当前星级切换品质外框。 */
    @property(Sprite) private frame: Sprite | null = null;
    /** 绑定当前英雄模板头像，资源层处理复用与迟到图。 */
    @property(Sprite) private portrait: Sprite | null = null;
    /** 当前已拥有英雄的真实等级。 */
    @property(Label) private level: Label | null = null;
    /** 横向空间有限时用星标加数字展示真实星级。 */
    @property(Label) private stars: Label | null = null;
    /** 选中时覆盖于英雄卡上的勾选标志。 */
    @property(Node) private check: Node | null = null;

    /** 绘制候选英雄，提交期间只读，选择仍由窗口保存。 */
    public show(hero: OwnedHeroData, selected: boolean, enabled: boolean): void {
        if (!this.button || !this.frame || !this.portrait || !this.level || !this.stars || !this.check) {
            throw new Error("咖啡馆英雄格缺少预制体绑定");
        }
        this.button.interactable = enabled;
        this.check.active = selected;
        TavernDispatchHeroCell.paintPortrait(this.frame, this.portrait, this.level, this.stars, hero);
    }

    /** 候选格和已选槽共享头像样式，清除选择时隐藏相应图层并释放图标引用。 */
    public static paintPortrait(frame: Sprite, portrait: Sprite, level: Label, stars: Label, hero: OwnedHeroData | null): void {
        const visible = hero !== null;
        frame.node.active = visible;
        portrait.node.active = visible;
        level.node.active = visible;
        stars.node.active = visible;
        level.string = hero ? String(hero.level) : "";
        stars.string = hero ? `★${hero.star}` : "";
        if (!hero) {
            GlobalRes.setSprite(frame.node, null);
            GlobalRes.setSprite(portrait.node, null);
            return;
        }
        const rarity = hero.star >= 10 ? 5 : Math.min(4, Math.max(1, hero.star - 1));
        GlobalRes.setSprite(frame.node, GameAssetPathUtils.chrome("other_rare-" + rarity));
        const face = HeroCatalog.find(hero.templateId)?.icon;
        GlobalRes.setSprite(portrait.node, face ? [face, HERO_FACE_FALLBACK] : HERO_FACE_FALLBACK);
    }
}
