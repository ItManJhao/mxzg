/** 天赋图鉴的复用格。等级和技能由列表提供，点击事件由图鉴统一接收。 */
import { _decorator, Component, Label, Node } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import type { HeroTalentData } from "../data/HeroTalentData";
import { HeroTalentUtils } from "../utils/HeroTalentUtils";

const { ccclass, property } = _decorator;

@ccclass("HeroTalentCatalogCell")
export class HeroTalentCatalogCell extends Component {
    @property(Node) private skillIcon!: Node;
    @property(Label) private skillName!: Label;

    /** 回收格切换等级时一并更换名称和图标。 */
    public show(row: HeroTalentData): void {
        this.skillName.string = HeroTalentUtils.skillName(row);
        GlobalRes.setSprite(this.skillIcon, GameAssetPathUtils.skill(row.skillType + row.level - 1));
    }
}
