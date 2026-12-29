/** 供奉、槽员和候选共用的英雄头像，套用名册品质框、外观和共鸣等级色。 */
import { _decorator, Component, Label, Node } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import type { OwnedHeroData } from "../../hero/data/HeroSnapshotData";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { HeroPortraitDisplayUtils as Portrait } from "../../hero/utils/HeroPortraitDisplayUtils";

const { ccclass, property } = _decorator;

@ccclass("MagicCubePortrait")
export class MagicCubePortrait extends Component {
    @property(Node) private frame!: Node;
    @property(Node) private face!: Node;
    @property(Label) private level!: Label;
    @property(Label) private stars!: Label;

    /** 供奉取未投影的真实培养值，空位不留下上一名英雄的头像。 */
    public show(hero?: OwnedHeroData): void {
        this.node.active = !!hero;
        if (!hero) {
            return;
        }
        GlobalRes.setSprite(this.frame, GameAssetPathUtils.chrome("other_rare-" + Portrait.qualityIndex(hero.star)));
        GlobalRes.setSprite(this.face, Portrait.faces(hero.fashionId, HeroCatalog.find(hero.templateId)?.icon));
        Portrait.paintLevel(this.level, hero.level, hero.resonance !== undefined);
        this.stars.string = String(hero.star);
    }
}
