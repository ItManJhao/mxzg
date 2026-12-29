/** 本服冥域榜行，榜内玩家和本人行共用头像、真实通过层及通关时战力。 */
import { _decorator, Component, Node } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";
import type { HadesRankEntry } from "../data/HadesData";

const { ccclass, property } = _decorator;

@ccclass("HadesRankCell")
export class HadesRankCell extends Component {
    @property(I18nText) private pos!: I18nText;
    @property(Node) private avatar!: Node;
    @property(Node) private frame!: Node;
    @property(I18nText) private nickname!: I18nText;
    @property(I18nText) private power!: I18nText;
    @property(I18nText) private best!: I18nText;

    /** 榜外保留本人实际进度，不将 rank=0 展示成名次。 */
    public show(row: HadesRankEntry): void {
        this.pos.setKey(row.rank ? "hades.value" : "hades.unranked", row.rank);
        RolePortraitUtils.paint(this.avatar, this.frame, row.headId, row.borderId);
        this.nickname.setKey("hades.value", row.name);
        this.power.setKey("hades.power", row.power);
        this.best.setKey("hades.floor", row.floor);
    }
}
