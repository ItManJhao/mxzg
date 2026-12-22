/** 锁队、单挑与用药共用头像格。名册未锁定时展示个人战力，续战时使用回包血量。 */
import { _decorator, Component, Node, Sprite } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { ShelterDisplayUtils as Display } from "../utils/ShelterDisplayUtils";
import type { OwnedHeroData } from "../../hero/data/HeroSnapshotData";
import type { ShelterFighter } from "../data/ShelterData";

const { ccclass, property } = _decorator;

@ccclass("ShelterPortrait")
export class ShelterPortrait extends Component {
    @property(Sprite) private face!: Sprite;
    @property(Sprite) private rim!: Sprite;
    @property(I18nText) private grade!: I18nText;
    @property(I18nText) private detail!: I18nText;
    @property(Node) private chosen!: Node;
    @property(Node) private health!: Node;
    @property(Sprite) private fill!: Sprite;

    /** 头像与数字使用相同冻结槽。复用时同步还原灰态和勾选。 */
    public show(unit: OwnedHeroData | ShelterFighter, selected = false, disabled = false): void {
        const face = HeroCatalog.find(unit.templateId);
        GlobalRes.setSprite(this.face.node, face?.icon);
        GlobalRes.setSprite(this.rim.node, GameAssetPathUtils.qualityFrame(unit.star >= 10 ? 5 : Math.min(4, Math.max(1, unit.star - 1))));
        this.face.grayscale = this.rim.grayscale = disabled;
        this.grade.setKey("shelter.grade", unit.star, unit.level);
        this.chosen.active = selected;
        this.health.active = "hp" in unit;
        if ("hp" in unit) {
            this.fill.fillRange = unit.hpRate / 10000;
            if (!unit.hp) {
                this.detail.setKey("shelter.dead");
            } else {
                this.detail.setKey("shelter.value", Display.percent(unit.hpRate));
            }
        } else {
            this.detail.setKey("shelter.power", LocalizedNumberUtils.formatCompact(unit.panelStats?.power ?? 0));
        }
    }
}
