/** 推荐英雄三列行，阶段标题只随该阶段首行出现。 */
import { _decorator, Component, Node } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import type { AdviceRowData } from "../data/HeroAdviceData";
import { AdviceHeroCell } from "./AdviceHeroCell";

const { ccclass, property } = _decorator;

@ccclass("AdviceCardRow")
export class AdviceCardRow extends Component {
    @property(Node) private banner!: Node;
    @property(I18nText) private heading!: I18nText;
    @property([AdviceHeroCell]) private heroes: AdviceHeroCell[] = [];

    /** 隐藏不足三人的尾行余格，避免复用上一行头像。 */
    public render(row: AdviceRowData, preview: (id: number) => void): void {
        this.banner.active = !!row.heading;
        this.heading.setKey(row.heading);
        this.heroes.forEach((cell, i) => {
            const card = row.cards[i];
            cell.node.active = !!card;
            if (card) {
                cell.render(card.hero_type, preview, false, card);
            }
        });
    }
}
