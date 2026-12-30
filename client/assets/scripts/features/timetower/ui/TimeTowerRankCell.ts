/** 时空魔塔榜内条目与本人的固定栏共用。名次为零时只标未上榜。 */
import { _decorator, Component, Node } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";
import type { TimeTowerRankEntry } from "../data/TimeTowerData";

const { ccclass, property } = _decorator;

@ccclass("TimeTowerRankCell")
export class TimeTowerRankCell extends Component {
    @property(I18nText) private pos!: I18nText;
    @property(Node) private avatar!: Node;
    @property(Node) private frame!: Node;
    @property(I18nText) private nickname!: I18nText;
    @property(I18nText) private layer!: I18nText;
    @property(I18nText) private power!: I18nText;

    /** 复用单元时同时刷新头像框、名次和两项独立数值。 */
    public show(row: TimeTowerRankEntry): void {
        this.pos.setKey(row.rank ? "timetower.value" : "timetower.unranked", row.rank);
        RolePortraitUtils.paint(this.avatar, this.frame, row.headId, row.borderId);
        this.nickname.setKey("timetower.value", row.name);
        this.layer.setKey("timetower.rankLayer", row.currentLayer);
        this.power.setKey("timetower.rankPower", row.power);
    }
}
