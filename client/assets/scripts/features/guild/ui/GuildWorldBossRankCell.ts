/**
 * 世界首领双榜的固定三列行，滚动排行和固定个人行共用文本格式。
 * 行组件只渲染当前传入的排名数据。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { _decorator, Component, Label } from "cc";
import type { GuildWorldBossRankEntry } from "../../../game/protocol/Protocol";

const { ccclass, property } = _decorator;

@ccclass("GuildWorldBossRankCell")
export class GuildWorldBossRankCell extends Component {
    /** 未被排名时显示榜外，空回包时隐藏整行。 */
    @property(Label) private rankLabel: Label | null = null;
    /** 由服务端交付的跨服昵称或公会名称。 */
    @property(Label) private nameLabel: Label | null = null;
    /** 当前赛程累计积分。 */
    @property(Label) private pointsLabel: Label | null = null;

    /** 榜单行显示区服前缀，固定本人行只显示本人或公会名称。 */
    public paint(row?: GuildWorldBossRankEntry, pinned = false): void {
        this.node.active = !!row;
        if (!row) {
            return;
        }
        this.rankLabel!.string = row.rank ? String(row.rank) : GlobalI18n.instance.t("guild.unranked");
        this.nameLabel!.string = row.serverId && !pinned ? "[" + row.serverId + "] " + row.name : row.name;
        this.pointsLabel!.string = LocalizedNumberUtils.formatCompact(row.points);
    }
}
