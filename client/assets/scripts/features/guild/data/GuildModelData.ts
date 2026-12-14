/** 状态、快照和展示数据，供模块逻辑和装配入口共享。 */
import type { GuildDungeonReceipt, GuildWorldBossReceipt } from "../../../game/protocol/Protocol";

/** 已校验的原战报与实际结算，可在关闭前被页面领取一次。 */
export interface GuildDungeonPlaybackData {
    /** 当次挑战的原结算及实际奖品。 */
    readonly receipt: GuildDungeonReceipt;
    /** 通过战斗回放校验的序列化数据。 */
    readonly bytes: Uint8Array;
}

/** 服务端给出的公会列表或当前公会资料。 */
export interface GuildSummary {
    /** 区服内公会的持久 ID。 */
    readonly id: string;
    /** 公会显示名。 */
    readonly name: string;
    /** 实际已加入的成员数与容量。 */
    readonly memberCount: number;
    readonly capacity: number;
    /** 会长在创建时填写的说明。 */
    readonly description?: string;
    /** 公会选定的原徽章编号。旧资料未同步时缺失。 */
    readonly badgeId?: number;
    /** 服务端当前公会等级，旧回包可能尚未同步。 */
    readonly level?: number;
    /** 当前等级累计的公会经验，零为真实初始值。 */
    readonly experience?: number;
    /** 旧公会等级表中本级经验门槛；和已累计经验一起显示。 */
    readonly nextLevelExperience?: number;
}

/** 成员与待审批申请人共用的角色公开资料。 */
export interface GuildMemberData {
    /** 审批与成员行使用的服务器角色 ID。 */
    readonly id: string;
    readonly nickname: string;
    readonly level: number;
    readonly leader: boolean;
    /** 现任副会长。旧回包缺字段时没有已确认的副会长身份。 */
    readonly deputy?: boolean;
    /** 角色当前头像与佩戴框，旧回包可能尚未同步。 */
    readonly headId?: number;
    readonly borderId?: number;
    /** 当前已保存主阵容的权威战力，缺失时不显示假数。 */
    readonly power?: number;
}

/** 当前玩家能读取的公会数据，未加入时提供目录与本人待审批的申请。 */
export interface GuildState {
    readonly levelRequired: number;
    readonly createCostDiamonds: number;
    readonly nameLimit: number;
    readonly guild?: GuildSummary;
    readonly members: readonly GuildMemberData[];
    readonly applications: readonly GuildMemberData[];
    readonly guilds: readonly GuildSummary[];
    readonly page: number;
    readonly hasMore: boolean;
    readonly appliedGuildIds: readonly string[];
    /** 冷却截止时间为 Unix 秒，0 表示没有冷却。 */
    readonly rejoinAtSeconds: number;
}

/** 公会历史使用事件发生时的昵称与职位，引用编号分别指向首领模板或捐献档位。 */
export type GuildHistoryEntry = {
    readonly seq: number;
    readonly occurredAtSeconds: number;
    readonly actorName: string;
    readonly actorPosition: 0 | 1 | 2;
} & (
    | { readonly eventKind: "APPROVE_JOIN" | "PROMOTE_DEPUTY" | "DEMOTE_DEPUTY"; readonly targetName: string }
    | { readonly eventKind: "LEAVE" }
    | { readonly eventKind: "DUNGEON_KILL" | "DONATE"; readonly referenceId: number }
);

/** 服务端按公会内部序号倒序返回的最近 30 条事件。 */
export interface GuildHistoryState {
    readonly entries: readonly GuildHistoryEntry[];
}

/** 周货架中的单个报价，cost 为一次兑换所需的公会勋章。 */
export interface GuildShopProduct {
    readonly productId: number;
    readonly itemId: number;
    readonly quantity: number;
    readonly cost: number;
    readonly limit: number;
    readonly purchased: number;
    readonly purchasable: boolean;
}

/** 当前公会周货架，余额继续读背包，由统一快照同步。 */
export interface GuildShopState {
    readonly requestId?: string;
    readonly guildId: string;
    readonly resetAtSeconds: number;
    readonly products: readonly GuildShopProduct[];
}

/** 单档捐献的实际扣除与个人勋章、公会经验。 */
export interface GuildDonationTier {
    readonly id: number;
    readonly costItemId: number;
    readonly costAmount: number;
    readonly medals: number;
    readonly experience: number;
}

/** 一档全会宝箱的门槛、个人领取状态和只读奖励预览。 */
export interface GuildDonationChestData {
    readonly id: number;
    readonly points: number;
    readonly claimed: boolean;
    readonly rewards: readonly { readonly itemId: number; readonly quantity: number }[];
}

/** 今日捐献及公会等级状态；resetAt 为服务器 Unix 秒，0 档表示本人尚未捐献。 */
export interface GuildDonationState {
    readonly requestId?: string;
    readonly guildId: string;
    readonly resetAt: number;
    readonly level: number;
    readonly experience: number;
    readonly nextLevelExperience: number;
    readonly nextCapacity: number;
    readonly dailyPoints: number;
    readonly donatedTier: number;
    readonly tiers: readonly GuildDonationTier[];
    readonly chests: readonly GuildDonationChestData[];
}

export interface GuildWorldBossPlaybackData {
    /** 已核验的战报，客户端播放时不再结算。 */
    readonly bytes: Uint8Array;
    /** 当次发起或主动读取最近战报时才携带结算值。 */
    readonly receipt?: GuildWorldBossReceipt;
}
