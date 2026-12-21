/** 技能星点五选一。已点亮时只回看快照中的原选择。 */
import { _decorator, Button, Sprite, SpriteFrame } from "cc";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { HeroAstrolabeDisplayUtils as Display } from "../utils/HeroAstrolabeDisplayUtils";
import { ASTROLABE } from "../data/HeroAstrolabeTable";
import { BagModel } from "../../bag/BagModel";
import { BaseAstrolabePointView } from "./BaseAstrolabePointView";
import type { HeroAstrolabeState } from "../data/HeroAstrolabeData";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "heroAstrolabeSkill",
    prefab: "bundles/module/astrolabe/prefabs/HeroAstrolabeSkillView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroAstrolabeSkillView")
export class HeroAstrolabeSkillView extends BaseAstrolabePointView {
    @property([Button]) private choices: Button[] = [];
    @property([SpriteFrame]) private skillIcons: SpriteFrame[] = [];
    @property(I18nText) private material!: I18nText;

    public onBind(): void {
        super.onBind();
        this.choices.forEach((button, i) => this.onClick(button, () => {
            this.skillId = this.point.skillIds[i];
            this.render();
        }));
    }

    protected renderBenefit(state: HeroAstrolabeState): void {
        const { nodeIndex, skillIds, cost } = this.point;
        const selected = state.litNodes[nodeIndex - 1];
        this.choices.forEach((button, i) => {
            const id = skillIds[i];
            const [stat] = ASTROLABE.skills[id - 1].attributes;
            const node = button.node;
            button.interactable = !selected && !this.controller.busy;
            node.getChildByName("Icon")!.getComponent(Sprite)!.spriteFrame = this.skillIcons[id - 1];
            node.getChildByName("Selection")!.active = this.skillId === id;
            node.getChildByName("Effect")!.getComponent(I18nText)!.setKey("astrolabe.choice",
                GlobalI18n.instance.t(`astrolabe.element${stat.element}`), Display.attribute(stat.type, stat.value));
        });
        const { itemId, quantity } = cost!;
        this.material.setKey("astrolabe.material", BagItemCatalog.face(itemId, 1).title,
            BagModel.instance.quantity(itemId), quantity);
    }
}
