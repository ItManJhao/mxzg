/** 精灵图鉴的只读技能说明。由图鉴持有子窗，显示所点档位的技能效果与冷却，关窗释放赋图。 */
import type { SmithSpiritSkillFaceData } from "../data/SmithUtilityData";
import { _decorator, Button, Label, Sprite, UITransform } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "smith-spirit-skill-detail",
    prefab: "bundles/module/smith/prefabs/SmithSpiritSkillDetailView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("SmithSpiritSkillDetailView")
export class SmithSpiritSkillDetailView extends BaseView<SmithSpiritSkillFaceData> {
    /** 深色技能说明框的固定布局根，用于适配不同大小的可见区。 */
    @property(UITransform) private panel: UITransform | null = null;

    /** 详情左上角的技能图标，以所选等级加载。 */
    @property(Sprite) private icon: Sprite | null = null;

    /** 技能名称与 Lv. 等级。 */
    @property(Label) private title: Label | null = null;

    /** 展示技能的主动或被动类型文案。 */
    @property(Label) private skillType: Label | null = null;

    /** 当前等级的完整技能效果。 */
    @property(Label) private effect: Label | null = null;

    /** 按配置回合渲染冷却规则。 */
    @property(Label) private cooldown: Label | null = null;

    /** 仅关闭技能详情并露出原图鉴的按钮。 */
    @property(Button) private closeButton: Button | null = null;

    /** 应用只读技能展示，关闭前按钮和视口更新都归窗口显示期。 */
    public onOpen(skill?: SmithSpiritSkillFaceData): void {
        if (!skill || !this.panel || !this.icon || !this.title || !this.skillType || !this.effect || !this.cooldown
                || !this.closeButton) {
            throw new Error("精灵技能说明缺少技能或预制体绑定");
        }
        super.onOpen(skill);
        this.title.string = `${skill.name} Lv.${skill.level}`;
        this.skillType.string = skill.type;
        this.effect.string = skill.description;
        this.cooldown.string = skill.cooldown;
        GlobalRes.setSprite(this.icon.node, skill.icon);
        const button = this.closeButton.node;
        this.onClick(button, this.close);
        this.bindPanelScale(this.panel!, 0.9, 0.8);
    }

    /** 清理所点技能投影和图标，迟到资源不会影响后续窗口。 */
    public onClose(): void {
        GlobalRes.setSprite(this.icon?.node ?? null, null);
        this.args = undefined;
    }
}
