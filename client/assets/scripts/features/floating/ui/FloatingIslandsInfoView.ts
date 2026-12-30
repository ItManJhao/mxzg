/** 浮空岛奖励、技能与规则。持有当前页签，列表展示同源档位与服务端达标进度。 */
import { _decorator, Button, Node, Sprite } from "cc";
import { FLOATING_ISLANDS_RULES as Rules } from "../../../game/config/FloatingIslandsRules.generated";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { FloatingIslandsDialog } from "./FloatingIslandsDialog";
import { FloatingIslandsInfoCell } from "./FloatingIslandsInfoCell";

const { ccclass, property } = _decorator;

type Section = "damage" | "ranking" | "skills" | "lore" | "rules";

const sections: Section[] = ["damage", "ranking", "skills", "lore", "rules"];
const counts = {
    damage: Rules.damagePrizes.length,
    ranking: Rules.rankPrizes.length,
    skills: Rules.boss.skillIds.length - 1,
    lore: Rules.boss.anecdotes.length - 1,
    rules: 4,
};

@UIRegistry.view({
    id: "floating-info",
    prefab: "bundles/module/floating/prefabs/FloatingIslandsInfoView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("FloatingIslandsInfoView")
export class FloatingIslandsInfoView extends FloatingIslandsDialog<Section> {
    @property([Button]) private tabs: Button[] = [];
    @property(SuperScroll) private scroll!: SuperScroll;
    @property(I18nText) private note!: I18nText;
    @property(I18nText) private eligibility!: I18nText;

    private selected!: Section;

    /** 奖励双签和首领介绍三签互斥，页签与列表均由窗口控制。 */
    public onOpen(tab: Section): void {
        this.selected = tab;
        this.tabs.forEach((button, index) => {
            button.node.active = (index < 2) === (tab === "damage" || tab === "ranking");
            this.onClick(button, () => {
                this.selected = sections[index];
                this.paint();
                this.scroll.scrollToTop();
            });
        });
        this.showPanel(() => this.paint());
    }

    /** 只有达标签展示玩家正伤资格，不能把 500 名分界套用到总伤奖励。 */
    private paint(): void {
        const tab = this.selected;
        const state = this.controller.state;
        this.tabs.forEach((button, index) => {
            button.getComponent(Sprite)!.grayscale = sections[index] !== tab;
        });
        this.note.node.active = tab === "damage" || tab === "ranking";
        this.note.setKey(tab === "damage" ? "floating.damageHelp" : "floating.rankHelp");
        this.eligibility.node.active = tab === "damage";
        this.eligibility.setKey(state?.ownTotalDamage ? "floating.positive" : "floating.needPositive");
        const rows = Array.from({ length: counts[tab] }, (_, index) => index);
        this.scroll.list.setData(rows, (node: Node, index) => {
            node.getComponent(FloatingIslandsInfoCell)!.show(tab, index, state?.serverTotalDamage ?? 0);
        });
    }
}
