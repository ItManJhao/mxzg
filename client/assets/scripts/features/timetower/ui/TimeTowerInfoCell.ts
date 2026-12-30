/** 时空魔塔虚拟列表格。奖励取同源周榜，规则取当前语言包。 */
import { _decorator, Component, Node } from "cc";
import { TIME_TOWER_RULES } from "../../../game/config/TimeTowerRules.generated";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";

const { ccclass, property } = _decorator;

@ccclass("TimeTowerInfoCell")
export class TimeTowerInfoCell extends Component {
    @property(Node) private prize!: Node;
    @property(I18nText) private tier!: I18nText;
    @property(I18nText) private status!: I18nText;
    @property([Node]) private icons: Node[] = [];
    @property([I18nText]) private amounts: I18nText[] = [];
    @property(I18nText) private story!: I18nText;

    /** 两签共用同一格，复用时显式切换显示分支。 */
    public show(tab: "ranking" | "rules", index: number): void {
        this.prize.active = tab === "ranking";
        this.story.node.active = tab === "rules";
        if (tab === "rules") {
            this.story.setKey("timetower.rule" + (index + 1));
            return;
        }
        const { first, last, rewards } = TIME_TOWER_RULES.ranks[index];
        const participation = index === TIME_TOWER_RULES.ranks.length - 1;
        this.tier.setKey(participation ? "timetower.placeLast" :
            first === last ? "timetower.place" : "timetower.placeRange", first, last);
        this.status.setKey(participation ? "timetower.active" : "timetower.ranked");
        rewards.forEach((item, i) => {
            GlobalRes.setSprite(this.icons[i], GameAssetPathUtils.item(item.itemId));
            this.amounts[i].setKey("timetower.quantity", item.quantity);
        });
    }
}
