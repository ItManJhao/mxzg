/** 浮空岛说明格。旧版 501 名后的档位只作预览，达标奖和名次奖分开标注。 */
import { _decorator, Component, Node } from "cc";
import { FLOATING_ISLANDS_RULES as Rules } from "../../../game/config/FloatingIslandsRules.generated";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import type { FloatingIslandsReward } from "../data/FloatingIslandsData";

const { ccclass, property } = _decorator;

@ccclass("FloatingIslandsInfoCell")
export class FloatingIslandsInfoCell extends Component {
    @property(Node) private prize!: Node;
    @property(I18nText) private tier!: I18nText;
    @property(I18nText) private status!: I18nText;
    @property([Node]) private icons: Node[] = [];
    @property([I18nText]) private amounts: I18nText[] = [];
    @property(Node) private skill!: Node;
    @property(I18nText) private skillText!: I18nText;
    @property(I18nText) private story!: I18nText;

    /** 三类内容共用虚拟格。先重置分支，避免滚动复用时残留图标。 */
    public show(tab: string, index: number, total: number): void {
        this.prize.active = tab === "damage" || tab === "ranking";
        this.skill.active = tab === "skills";
        this.skillText.node.active = tab === "skills";
        this.story.node.active = tab === "lore" || tab === "rules";
        if (tab === "damage") {
            const { minimum, rewards } = Rules.damagePrizes[index];
            this.tier.setKey("floating.unit", minimum / 100000000);
            this.status.setKey(total >= minimum ? "floating.targetReached" : "floating.targetBelow");
            this.showItems(rewards);
        } else if (tab === "ranking") {
            const { first, last, rewards, payable } = Rules.rankPrizes[index];
            const key = first === last ? "floating.place" :
                index === Rules.rankPrizes.length - 1 ? "floating.placeLast" : "floating.placeRange";
            this.tier.setKey(key, first, last);
            this.status.setKey(payable ? "floating.rankPaid" : "floating.rankExample");
            this.showItems(rewards);
        } else if (tab === "skills") {
            const skill = Rules.boss.skillIds[index + 1];
            GlobalRes.setSprite(this.skill, GameAssetPathUtils.skill(skill));
            this.skillText.setKey("floating.skill" + skill);
        } else if (tab === "lore") {
            this.story.setKey(String(Rules.boss.anecdotes[index + 1]));
        } else {
            const args = [
                [Rules.startHour, Rules.endHour, Rules.freeAttempts, Rules.buyPrices.length],
                [Rules.roundLimit, Rules.challengeRewards[0].quantity],
                [], [],
            ];
            this.story.setKey("floating.rule" + (index + 1), ...args[index]);
        }
    }

    private showItems(items: readonly FloatingIslandsReward[]): void {
        items.forEach((item, index) => {
            GlobalRes.setSprite(this.icons[index], GameAssetPathUtils.item(item.itemId));
            this.amounts[index].setKey("floating.value", item.quantity);
        });
    }
}
