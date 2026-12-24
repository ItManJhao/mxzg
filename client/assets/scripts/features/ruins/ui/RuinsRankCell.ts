/** 遗迹排名行与本人行共用展示，只读取榜单返回的头像及总星数。 */
import { _decorator, Component, Node } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";
import type { RankingEntry } from "../../ranking/data/RankingData";

const { ccclass, property } = _decorator;

@ccclass("RuinsRankCell")
export class RuinsRankCell extends Component {
    @property(I18nText) private pos!: I18nText;
    @property(Node) private avatar!: Node;
    @property(Node) private frame!: Node;
    @property(I18nText) private nickname!: I18nText;
    @property(I18nText) private level!: I18nText;
    @property(I18nText) private best!: I18nText;

    /** 节点复用时同时更新名次、头像与本服累计星数。 */
    public show(row: RankingEntry): void {
        this.pos.setKey(row.rank ? "ruins.value" : "ruins.unranked", row.rank);
        RolePortraitUtils.paint(this.avatar, this.frame, row.headId, row.borderId);
        this.nickname.setKey("ruins.value", row.name);
        this.level.setKey("ruins.level", row.level);
        this.best.setKey("ruins.need", row.score);
    }
}
