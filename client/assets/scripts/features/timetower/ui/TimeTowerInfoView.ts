/** 时空魔塔周榜奖励和规则。持有当前页签，列表展示同源奖励档位。 */
import { _decorator, Button, Node, Sprite } from "cc";
import { TIME_TOWER_RULES as Rules } from "../../../game/config/TimeTowerRules.generated";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { TimeTowerDialog } from "./TimeTowerDialog";
import { TimeTowerInfoCell } from "./TimeTowerInfoCell";

const { ccclass, property } = _decorator;

type Section = "ranking" | "rules";
const sections: Section[] = ["ranking", "rules"];
const counts = { ranking: Rules.ranks.length, rules: 6 };

@UIRegistry.view({
    id: "timetower-info",
    prefab: "bundles/module/timetower/prefabs/TimeTowerInfoView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("TimeTowerInfoView")
export class TimeTowerInfoView extends TimeTowerDialog<Section> {
    @property([Button]) private tabs: Button[] = [];
    @property(SuperScroll) private scroll!: SuperScroll;
    @property(I18nText) private note!: I18nText;
    @property(I18nText) private eligibility!: I18nText;

    private selected!: Section;

    /** 切换时重置虚拟列表滚动位置。 */
    public onOpen(tab: Section): void {
        this.selected = tab;
        this.tabs.forEach((button, index) => {
            this.onClick(button, () => {
                this.selected = sections[index];
                this.paint();
                this.scroll.scrollToTop();
            });
        });
        this.showPanel();
        this.paint();
    }

    private paint(): void {
        const tab = this.selected;
        this.tabs.forEach((button, index) => {
            button.getComponent(Sprite)!.grayscale = sections[index] !== tab;
        });
        this.note.setKey(tab === "ranking" ? "timetower.rankHelp" : "timetower.ruleHelp");
        this.eligibility.setKey("timetower.mail");
        const rows = Array.from({ length: counts[tab] }, (_, index) => index);
        this.scroll.list.setData(rows, (node: Node, index) => {
            node.getComponent(TimeTowerInfoCell)!.show(tab, index);
        });
    }
}
