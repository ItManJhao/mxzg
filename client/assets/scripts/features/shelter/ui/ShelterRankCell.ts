/** 庇护所榜单行。本人行与前五十名共用角色头像及历史最高通关层投影。 */
import { _decorator, Component, Node } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";
import type { RankingEntry } from "../../ranking/data/RankingData";

const { ccclass, property } = _decorator;

@ccclass("ShelterRankCell")
export class ShelterRankCell extends Component {
    @property(I18nText) private pos!: I18nText;
    @property(Node) private avatar!: Node;
    @property(Node) private frame!: Node;
    @property(I18nText) private nickname!: I18nText;
    @property(I18nText) private level!: I18nText;
    @property(I18nText) private best!: I18nText;

    public show(row: RankingEntry): void {
        this.pos.setKey(row.rank ? "shelter.value" : "shelter.unranked", row.rank);
        RolePortraitUtils.paint(this.avatar, this.frame, row.headId, row.borderId);
        this.nickname.setKey("shelter.value", row.name);
        this.level.setKey("shelter.level", row.level);
        this.best.setKey("shelter.floor", row.score);
    }
}
