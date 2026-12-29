/** 鉴定室五星消耗候选，共鸣占用置灰并保留点击说明。选择记录归属升级窗。 */
import { _decorator, Component, Node, Sprite } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import type { OwnedHeroData } from "../../hero/data/HeroSnapshotData";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";

const { ccclass, property } = _decorator;

@ccclass("DragonHeroCell")
export class DragonHeroCell extends Component {
    @property(Node) private face!: Node;
    @property(Node) private marked!: Node;
    @property(I18nText) private hero!: I18nText;

    public show(hero: OwnedHeroData, selected: boolean): void {
        const row = HeroCatalog.find(hero.templateId);
        GlobalRes.setSprite(this.face, row?.icon);
        this.face.getComponent(Sprite)!.grayscale = hero.resonance !== undefined;
        if (hero.resonance !== undefined) {
            this.hero.setKey("magicCube.level", hero.level);
        } else {
            this.hero.setKey("dragon.hero", row?.name ?? "", hero.level);
        }
        this.marked.active = selected;
    }
}
