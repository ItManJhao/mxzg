/** 圣物虚拟列表复用行。图鉴未点亮时只灰显图标，穿戴入口显示库存，换位入口保留空槽。 */
import { _decorator, Component, Sprite } from "cc";
import { DRAGON_RULES } from "../../../game/config/DragonRules.generated";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { DragonRelicUtils } from "../utils/DragonRelicUtils";

const { ccclass, property } = _decorator;

@ccclass("DragonRelicCell")
export class DragonRelicCell extends Component {
    @property(Sprite) private frame!: Sprite;
    @property(Sprite) private icon!: Sprite;
    @property(I18nText) private stars!: I18nText;
    @property(I18nText) private title!: I18nText;
    @property(I18nText) private subtitle!: I18nText;
    @property(I18nText) private action!: I18nText;
    @property(Sprite) private highlight!: Sprite;

    /** 每次复用覆盖标题、特性、亮暗与选中态。 */
    private show(id: number, dim: boolean, selected: boolean): void {
        this.highlight.node.active = selected;
        this.frame.node.active = this.icon.node.active = this.stars.node.active = !!id;
        if (!id) {
            return;
        }
        const face = BagItemCatalog.face(id, 1);
        this.frame.grayscale = this.icon.grayscale = dim;
        GlobalRes.setSprite(this.frame.node, face.frame);
        GlobalRes.setSprite(this.icon.node, face.icon);
        const rule = DRAGON_RULES.relics[id];
        this.stars.setKey("dragon.relic.value", "★".repeat(rule.star));
        this.title.setKey("dragon.relic.value", face.title);
        this.subtitle.setKey("dragon.relic.value", GlobalI18n.instance.text(rule.featureKey) ?? "");
    }

    /** 槽次及对应触发回合始终固定，只有圣物跟随草稿交换。 */
    public order(slot: number, id: number, locked: boolean, selected: boolean): void {
        this.show(id, locked, selected);
        const name = id ? DragonRelicUtils.title(id) : GlobalI18n.instance.t("dragon.relic.emptySlot");
        this.title.setKey("dragon.relic.position", slot, name);
        this.subtitle.setKey("dragon.relic.rounds", DragonRelicUtils.rounds(slot));
        this.action.setKey(locked ? "dragon.relic.locked" : selected ? "dragon.relic.selected" : "dragon.relic.swap");
    }

    /** 图鉴只标记点亮状态，选择穿戴时提示库存。 */
    public entry(id: number, quantity: number, discovered: boolean): void {
        this.show(id, !discovered, false);
        if (quantity > 0) {
            this.action.setKey("dragon.relic.equipCount", quantity);
        } else {
            this.action.setKey(discovered ? "dragon.relic.discovered" : "dragon.relic.unknown");
        }
    }
}
