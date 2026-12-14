/** 排行榜渲染辅助，统一卡片、榜单项和前三领奖台的头像与文案。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { Node } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { GuildBadgeUtils } from "../../guild/utils/GuildBadgeUtils";
import type { RankingBoardKind, RankingEntry } from "../data/RankingData";

/** 将服务端排行资料转换成视图展示，不计算或修改名次。 */
export class RankingDisplayUtils {
    /** 只提供静态显示计算。 */
    private constructor() {}

    /** 公会榜使用徽章和会长资料。 */
    public static isGuild(kind: RankingBoardKind): boolean {
        return kind === "GUILD" || kind === "CROSS_GUILD";
    }

    /** 本服和跨服各用自己的榜单数据。 */
    public static isCross(kind: RankingBoardKind): boolean {
        return kind === "CROSS_GUILD" || kind === "CROSS_POWER";
    }

    /** 按实际区服编号显示前缀，保留有自定义名字的区服。 */
    public static serverTag(serverId: string): string {
        return /^\d+$/.test(serverId) ? `[S${serverId}]` : `[${serverId}]`;
    }

    /** 详情标题由当前榜类型决定。 */
    public static title(kind: RankingBoardKind): string {
        switch (kind) {
            case "CHAPTER": return GlobalI18n.instance.t("ranking.chapterTitle");
            case "TOWER": return GlobalI18n.instance.t("ranking.towerTitle");
            case "GUILD": return GlobalI18n.instance.t("ranking.guildTitle");
            case "ARENA": return GlobalI18n.instance.t("ranking.arenaTitle");
            case "POWER": return GlobalI18n.instance.t("ranking.powerTitle");
            case "CROSS_GUILD": return GlobalI18n.instance.t("ranking.crossGuildTitle");
            case "CROSS_POWER": return GlobalI18n.instance.t("ranking.crossPowerTitle");
        }
    }

    /** 榜首卡和详情列头使用相同的计分单位。 */
    public static scoreHeading(kind: RankingBoardKind): string {
        switch (kind) {
            case "CHAPTER": return GlobalI18n.instance.t("ranking.stage");
            case "TOWER": return GlobalI18n.instance.t("ranking.floors");
            case "ARENA": return GlobalI18n.instance.t("ranking.points");
            default: return GlobalI18n.instance.t("ranking.power");
        }
    }

    /** 仅战力使用地区化缩写，通关数、塔层与竞技积分保留精确整数。 */
    public static formatScore(kind: RankingBoardKind, score: number): string {
        return kind === "CHAPTER" || kind === "TOWER" || kind === "ARENA"
            ? String(score) : LocalizedNumberUtils.formatCompact(score);
    }

    /** 应用服务端的角色头像或公会徽章，空项释放图片持有。 */
    public static paintPortrait(face: Node, border: Node, kind: RankingBoardKind, entry?: RankingEntry): void {
        if (!entry) {
            GlobalRes.setSprite(face, null);
            GlobalRes.setSprite(border, null);
            face.active = false;
            border.active = false;
            return;
        }
        if (this.isGuild(kind)) {
            face.active = true;
            border.active = false;
            GlobalRes.setSprite(face, GuildBadgeUtils.source(entry.badgeId));
            GlobalRes.setSprite(border, null);
            return;
        }
        RolePortraitUtils.paint(face, border, entry.headId, entry.borderId);
    }
}
