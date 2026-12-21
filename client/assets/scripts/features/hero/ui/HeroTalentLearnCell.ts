/** 领悟列表候选行，按本次英雄和背包的展示数据覆盖选中、推荐及已学标记。 */
import { _decorator, Component, Label, Node } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { HeroTalentCandidate } from "../data/HeroTalentData";
import { HeroTalentUtils } from "../utils/HeroTalentUtils";

const { ccclass, property } = _decorator;

@ccclass("HeroTalentLearnCell")
export class HeroTalentLearnCell extends Component {
    @property(UIButton) private choice!: UIButton;
    @property(Node) private skillIcon!: Node;
    @property(Label) private skillName!: Label;
    @property(Label) private description!: Label;
    @property(Node) private selection!: Node;
    @property(Node) private recommended!: Node;
    @property(Node) private learned!: Node;
    @property(Node) private stoneIcon!: Node;
    @property(I18nText) private amount!: I18nText;

    /** 同一英雄已学的技能仍可浏览效果，禁用该行的领悟选择。 */
    public show(row: HeroTalentCandidate, selected: boolean): void {
        this.skillName.string = HeroTalentUtils.skillName(row);
        this.description.string = HeroTalentUtils.description(row);
        GlobalRes.setSprite(this.skillIcon, GameAssetPathUtils.skill(row.skillType));
        GlobalRes.setSprite(this.stoneIcon, GameAssetPathUtils.item(row.stoneItemId));
        this.amount.setKey("heroTalent.dialog.amount", row.owned, row.stoneCount);
        this.selection.active = selected;
        this.recommended.active = row.recommended;
        this.learned.active = row.learned;
        this.choice.setDisabled(row.learned);
    }
}
