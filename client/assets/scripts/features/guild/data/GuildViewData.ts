/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { GuildWarChestClaim, GuildWarDuel } from "../../../game/protocol/Protocol";
import type { AccountModel } from "../../account/AccountModel";

/** 打开窗口时捕获公会和当前角色，归属或审批权限变化后关闭。 */
export interface GuildRosterArgs {
    readonly guildId: string;
    readonly roleId: string;
}

/** 确认选择时更新所属创建页的徽章草稿。 */
export interface GuildBadgePickerArgs {
    readonly onSelect: (id: number) => void;
}

/** 打开时由公会大厅提供当前实际所属公会。 */
export interface GuildDonationArgs {
    readonly guildId: string;
}

/** 历史窗口只展示打开时所属的公会。 */
export interface GuildHistoryArgs {
    readonly guildId: string;
}

/** 同一列表格复用为日期标题或一条纯文本历史。 */
export interface GuildHistoryRow {
    readonly date: string;
    readonly text: string;
}

/** 历史中的职位按 0 起算，捐献档位沿用 GuildDonationView 从 1 起算的标题顺序。 */
export const GUILD_POSITION_KEYS = ["guild.member", "guild.deputy", "guild.leader"] as const;
export const GUILD_DONATION_KEYS = ["guild.donateDaily", "guild.donateGenerous", "guild.donateHeroic"] as const;

/** 决定展示权威伤害资料或当前首领奖励，而不是切换公会。 */
export type GuildDungeonRankingMode = "damage" | "rewards";

/** 大厅确认的公会编号，用于退会等成员变更时管理子窗。 */
export interface GuildDungeonViewArgs {
    readonly guildId: string;
}

/** 目录按服务器数据决定是否可以申请加入。 */
export interface GuildCellRow {
    /** 服务器实际公会徽章编号。 */
    readonly badgeId?: number;
    /** 目录等级单列展示。 */
    readonly levelText?: string;
    readonly title: string;
    readonly detail: string;
    readonly actionText?: string;
    readonly action?: () => void;
}

/** 公会大厅传入当次归属和统一角色余额的读取入口。 */
export interface GuildTechnologyArgs {
    readonly guildId: string;
    readonly account: AccountModel;
}

/** 主城导航提供当前角色，用于大厅的会长入口和建会余额。 */
export interface GuildViewArgs {
    readonly account: AccountModel;
}

/** 窗口正在展示的对局以及通用回放宿主。 */
export interface GuildWarBattleInfoArgs {
    /** 战况页选择的冻结对局。 */
    readonly duel: GuildWarDuel;
    /** 用于判断己方固定显示在下半部。 */
    readonly guildId: string;
    /** 将已核验的回放字节交给战场页面。 */
    readonly play: (bytes: Uint8Array) => void;
}

/** 地图传入路号和回放宿主。 */
export interface GuildWarHistoryArgs {
    /** 左、中、右对应 1、2、3。 */
    readonly road: number;
    /** 当前角色所在公会的显示名。 */
    readonly ownName: string;
    /** 对手公会的显示名，缺失时用“对方公会”。 */
    readonly opponentName: string | undefined;
    /** 双方的区服标题，供战况卡片显示。 */
    readonly sides: readonly [string, string];
    /** 仅正在交战的对局进入公会战通道，其余历史战报只读播放。 */
    readonly play: (bytes: Uint8Array, current: boolean) => void;
}

/** 己方队列选中的角色，公会和轮次仍由控制器确认。 */
export interface GuildWarMemberDetailArgs {
    /** 要查询的队友角色编号，字符串保存精度。 */
    readonly roleId: string;
}

/** 展示一个槽位当前的开启结果。 */
export interface GuildWarRewardRow {
    /** 宝箱从 1 开始的原始绝对编号。 */
    readonly position: number;
    /** 未打开时为空，已打开才显示玩家和获得物品。 */
    readonly claim: GuildWarChestClaim | undefined;
}

/** 两个入口提供当前会籍，主城入口返回时切到公会大厅。 */
export interface GuildWarViewArgs {
    /** 发起查询前确认的当前公会编号。 */
    readonly guildId: string;
    /** 从公会大厅打开时省略，关闭后自然露出父页。 */
    readonly backToGuild?: () => void;
}

export type WorldBossDetailsMode = "rewards" | "history" | "plunder";
