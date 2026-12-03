/** 精灵图鉴中的虚拟格子。绑定当前技能图案、名称和旧图鉴的品质绶带，不保存点击数据。 */
import type { SmithSpiritSkillFaceData } from "../data/SmithUtilityData";
import { _decorator, Component, Label, Sprite } from "cc";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";

const { ccclass, property } = _decorator;

@ccclass("SmithSpiritSkillCell")
export class SmithSpiritSkillCell extends Component {
    /** 圆框内展示技能等级图标，格子复用时清除旧显示。 */
    @property(Sprite) private icon: Sprite | null = null;

    /** 展示原语言表中的技能简称。 */
    @property(Label) private title: Label | null = null;

    /** 互斥显示旧目录的品质角标。 */
    @property(UIStateSwitch) private ribbonState!: UIStateSwitch;

    /** 更新当前虚拟行，点击由滚动宿主交给图鉴窗口。 */
    public show(skill: SmithSpiritSkillFaceData): void {
        if (!this.icon || !this.title || !this.ribbonState) {
            throw new Error("精灵技能格缺少图标或品质角标绑定");
        }
        this.title.string = skill.name;
        this.ribbonState.setState(skill.tag === 1 ? "rare" : skill.tag === 2 ? "epic" : "normal");
        this.icon.spriteFrame = null;
        GlobalRes.setSprite(this.icon.node, skill.icon);
    }
}
