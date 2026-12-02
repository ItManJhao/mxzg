/** 状态、快照和展示数据，供模块逻辑和装配入口共享。 */
import type { FormationSaveRequest } from "../../hero/data/FormationData";

/** 当前候选对手。机器人使用配置 ID，真人使用持久角色编号。 */
export interface ArenaOpponentData {
    readonly id: number;
    readonly name: string;
    readonly level: number;
    readonly score: number;
    readonly power: number;
    readonly avatarId: number;
    readonly roleId?: string;
    readonly borderId?: number;
}

/** 已结算挑战的冻结历史，点击后按 battleId 请求原战报。 */
export interface ArenaHistoryData {
    readonly battleId: string;
    readonly opponentId: number;
    readonly opponentName: string;
    readonly won: boolean;
    readonly scoreDelta: number;
    readonly settledAtSeconds: number;
    readonly opponentRoleId?: string;
    readonly defense?: boolean;
}

/** 竞技场权威状态。胜场计数只控制新手段，参与次数包含失败。 */
export interface ArenaState {
    readonly score: number;
    readonly freeRemaining: number;
    readonly ticketBalance: number;
    readonly ticketPriceDiamonds: number;
    readonly robotWins: number;
    readonly settledChallenges: number;
    readonly resetAtSeconds: number;
    readonly newcomerActive: boolean;
    readonly opponents: readonly ArenaOpponentData[];
    readonly history: readonly ArenaHistoryData[];
}

/** 本服积分榜公开资料。rank 为 0 时是尚未上榜的本人。 */
export interface ArenaRankingData {
    readonly rank: number;
    readonly roleId: string;
    readonly name: string;
    readonly level: number;
    readonly score: number;
    readonly power: number;
    readonly headId: number;
    readonly borderId: number;
    readonly receivedLikes: number;
    readonly liked: boolean;
}

/** 服务端给定榜单、本人位置和当天的点赞次数。 */
export interface ArenaRankings {
    readonly entries: readonly ArenaRankingData[];
    readonly own: ArenaRankingData;
    readonly likesRemaining: number;
    readonly dailyEndsAt: number;
}

/** 原策划表中的道具及数量，供奖励和兑换预览。 */
export interface ArenaReward {
    readonly itemId: number;
    readonly quantity: number;
}

/** 单个名次区间适用的结算邮件奖励。 */
export interface ArenaRewardTier {
    readonly minRank: number;
    readonly maxRank: number;
    readonly rewards: readonly ArenaReward[];
}

/** 周宝箱的挑战门槛、原图标、奖励和当前领取状态。 */
export interface ArenaChestData {
    readonly id: number;
    readonly requiredChallenges: number;
    readonly boxPic: number;
    readonly rewards: readonly ArenaReward[];
    readonly claimed: boolean;
}

/** 挑战与结算截止秒、周宝箱进度及两类名次奖励。 */
export interface ArenaSeasonData {
    readonly seasonEndsAt: number;
    readonly dailyEndsAt: number;
    readonly challengeEndsAt?: number;
    readonly seasonChallenges: number;
    readonly chests: readonly ArenaChestData[];
    readonly dailyTiers: readonly ArenaRewardTier[];
    readonly seasonTiers: readonly ArenaRewardTier[];
}

/** 赛季专用防守队，未编辑时读取主阵容作为初始草稿。 */
export interface ArenaDefenseData {
    readonly version: number;
    readonly formationId: number;
    readonly slots: FormationSaveRequest["slots"];
    readonly fallback: boolean;
}

/** 当周可购买的竞技商店商品和真实兑换次数。 */
export interface ArenaShopOffer {
    readonly id: number;
    readonly requiredLevel: number;
    readonly purchaseLimit: number;
    readonly purchased: number;
    readonly price: number;
    readonly rewards: readonly ArenaReward[];
}

/** 当前商店目录及上海周一的刷新时刻。 */
export interface ArenaShopState {
    readonly currencyBalance: number;
    readonly refreshAt: number;
    readonly offers: readonly ArenaShopOffer[];
}
