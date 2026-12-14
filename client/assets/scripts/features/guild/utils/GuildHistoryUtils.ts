/** 公会历史窗口按当前语言生成日期行和事件正文，原始事件始终由 GuildModel 持有。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { GuildHistoryEntry } from "../data/GuildModelData";
import { GUILD_DONATION_KEYS, GUILD_POSITION_KEYS, type GuildHistoryRow } from "../data/GuildViewData";

export class GuildHistoryUtils {
    private constructor() {}

    /** 用上海自然日分组，同日按公会序号倒序。副本排序不改动模型，日期沿用旧版月-日。 */
    public static rows(entries: readonly GuildHistoryEntry[]): GuildHistoryRow[] {
        const dated = entries.map(entry => ({
            entry,
            day: Math.floor((entry.occurredAtSeconds + 8 * 3600) / 86400),
        }));
        dated.sort((a, b) => b.day - a.day || b.entry.seq - a.entry.seq);
        const rows: GuildHistoryRow[] = [];
        let previousDay: number | undefined;
        for (const { day, entry } of dated) {
            if (day !== previousDay) {
                const date = new Date(day * 86400000);
                rows.push({ date: (date.getUTCMonth() + 1) + "-" + date.getUTCDate(), text: "" });
                previousDay = day;
            }
            rows.push({ date: "", text: this.describe(entry) });
        }
        return rows;
    }

    /** 首领名以英雄模板 ID 为语言键，捐献名与捐献窗口共用对应档位标题。 */
    private static describe(entry: GuildHistoryEntry): string {
        const i18n = GlobalI18n.instance;
        const position = i18n.t(GUILD_POSITION_KEYS[entry.actorPosition]);
        const actor = this.nickname(entry.actorName);
        switch (entry.eventKind) {
            case "APPROVE_JOIN":
                return i18n.t("guild.history.approveJoin", position, actor, this.nickname(entry.targetName));
            case "LEAVE":
                return i18n.t("guild.history.leave", position, actor);
            case "PROMOTE_DEPUTY":
                return i18n.t("guild.history.promoteDeputy", position, actor, this.nickname(entry.targetName));
            case "DEMOTE_DEPUTY":
                return i18n.t("guild.history.demoteDeputy", position, actor, this.nickname(entry.targetName));
            case "DUNGEON_KILL": {
                const boss = i18n.text(entry.referenceId) ?? i18n.t("guild.bossNumber", entry.referenceId);
                return i18n.t("guild.history.dungeonKill", position, actor, boss);
            }
            case "DONATE":
                return i18n.t("guild.history.donate", position, actor, i18n.t(GUILD_DONATION_KEYS[entry.referenceId - 1]));
        }
    }

    /** 普通 Label 不解析标签，占位符只插值一次。转义会改变行与文字方向的控制符，保留其余昵称原文。 */
    private static nickname(value: string): string {
        return value.replace(/[\r\n\u2028-\u202e\u2066-\u2069]/g, ch => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
    }
}
