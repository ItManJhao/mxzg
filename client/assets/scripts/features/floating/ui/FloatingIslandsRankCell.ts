/** 浮空岛榜内条目与本人的固定栏共用。名次为零时只标未上榜。 */
import { _decorator, Component, Node } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";
import type { FloatingIslandsRankEntry } from "../data/FloatingIslandsData";

const { ccclass, property } = _decorator;

@ccclass("FloatingIslandsRankCell")
export class FloatingIslandsRankCell extends Component {
    @property(I18nText) private pos!: I18nText;
    @property(Node) private avatar!: Node;
    @property(Node) private frame!: Node;
    @property(I18nText) private nickname!: I18nText;
    @property(I18nText) private total!: I18nText;
    @property(I18nText) private best!: I18nText;

    /** 复用单元时同时刷新头像框、名次和两项独立数值。 */
    public show(row: FloatingIslandsRankEntry): void {
        this.pos.setKey(row.rank ? "floating.value" : "floating.unranked", row.rank);
        RolePortraitUtils.paint(this.avatar, this.frame, row.headId, row.borderId);
        this.nickname.setKey("floating.value", row.name);
        this.total.setKey("floating.rankDamage", row.totalDamage);
        this.best.setKey("floating.rankBest", row.bestDamage);
    }
}
