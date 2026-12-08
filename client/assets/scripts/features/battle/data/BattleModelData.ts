/** 状态、快照和展示数据，供模块逻辑和装配入口共享。 */
import type { RewardExperienceGainData } from "../../reward/data/RewardData";
import type { MainChapterFirstRewardProgress } from "./MainChapterFirstRewardData";

export interface BattlePreviewResult {
    /** 同源关卡表全局idx；读取时的持久版本仅用于展示来源，不作为通关或开放凭据。 */
    readonly mission: number;
    readonly assetRevision: number;
    readonly lineupVersion: number;
    readonly formationId: number;
    /** 未恢复来源，必须保留，不能把审计结果宣传为完整属性。 */
    readonly pending: readonly string[];
    /** 从强类型消息重新编码的完整战报，供现有播放器使用。 */
    readonly bytes: Uint8Array;
}

/** 服务端权威进度；空待领奖表示没有未领取战报。 */
export interface MainChapterState {
    readonly maxCleared: number;
    readonly pendingBattleId: string | null;
    readonly assetRevision: number;
    /** 服务端当前允许新挑战的最大全局关卡；旧快照缺失为undefined，不默认开放或限制历史恢复。 */
    readonly challengeLimit?: number;
    /** 最新权威已领集合；旧快照缺失为undefined，不能按通关数或历史回执补为0。 */
    readonly milestoneProgress?: MainChapterMilestoneProgress;
    /** 独立通关奖励已领和可领集合；缺扩展仍为未同步。 */
    readonly firstRewardProgress?: MainChapterFirstRewardProgress;
}

/** 服务端读取真实持久集合后交付的里程碑进度，不表示已开放领取。 */
export interface MainChapterMilestoneProgress {
    /** 当前只支持1；损坏或未知格式不能当作明确空集。 */
    readonly schemaVersion: 1;
    /** 已领取的配置ID集合，允许不连续；空数组是服务端确认尚未领取。 */
    readonly claimedIds: readonly number[];
}

/** 成功回执的历史结果，只用于说明，不替代当前快照。 */
export interface MainChapterReceipt {
    readonly action: "BATTLE" | "SETTLED";
    readonly battleId: string;
    readonly state: MainChapterState;
    readonly rewards: readonly { itemId: number; quantity: number }[];
    /** 服务端冻结的发奖前后经验；旧回执缺失，不从当前角色状态反推。 */
    readonly experience?: MainChapterExperienceData;
    /** 新回执的实际发放显示投影；旧记录缺失时不从钱包或当前配置补猜升级附赠。 */
    readonly actual?: MainChapterRewardActualData;
}

/** 原事务真实明细的最小显示投影；不保存历史钱包或用其更新当前资产。 */
export interface MainChapterRewardActualData {
    /** 同次真实经验链；通用升级反馈读取历史值，不依赖最新角色等级。 */
    readonly experience: readonly RewardExperienceGainData[];
    /** 服务端发放归属，应用层在交付通用反馈时与当前角色校验。 */
    readonly roleId: string;
    /** 首通基础实际量及减少原因；零到账仍保留，不能与升级附赠混为同一来源。 */
    readonly items: readonly {
        readonly itemId: number;
        readonly requested: number;
        readonly credited: number;
        readonly ignored: number;
        readonly reason: "NONE" | "ROLE_MAX_LEVEL" | "TAVERN_CAP";
    }[];
    /** 单独记录的升级赠钻；通用反馈按实际数量合并，正常胜利基础格子不混入。 */
    readonly bonuses: readonly {
        readonly source: "ROLE_LEVEL_UP";
        readonly itemId: number;
        readonly quantity: number;
    }[];
}

/** 结算动画的历史快照，不提交到角色资产Model；最高级门槛为0。 */
export interface MainChapterExperienceData {
    /** 发奖事务开始前的角色等级。 */
    readonly beforeLevel: number;
    /** 发奖前等级内经验，不是累计经验。 */
    readonly beforeExp: number;
    /** 发奖前该等级升级门槛；最高级为0。 */
    readonly beforeThreshold: number;
    /** 发奖完成后的角色等级，随历史回执冻结。 */
    readonly afterLevel: number;
    /** 发奖后等级内经验，仅供结算动画。 */
    readonly afterExp: number;
    /** 发奖后该等级升级门槛；最高级为0。 */
    readonly afterThreshold: number;
}

/** 已验证的持久战报，仅保留当前展示所需字节。 */
export interface MainChapterReplayData {
    readonly battleId: string;
    /** 同源关卡表的全局idx，不是章节内mission_id；历史字段名保留协议兼容。 */
    readonly mission: number;
    readonly pending: readonly string[];
    readonly bytes: Uint8Array;
}

/** 同一次应用内的主线结算过程；不保存第二份资产或跨重启记录。 */
export interface MainChapterSettlementData {
    /** 演出结束或原挑战已结算后固定的服务器战斗编号，恢复时不生成新编号。 */
    readonly battleId: string;
    /** pending待恢复，confirming正在确认，confirmed表示回执及统一快照均已确认。 */
    readonly phase: "pending" | "confirming" | "confirmed";
    /** 在异步确认前固定展示归属；battle走正常胜利页，reward只走通用恢复奖励窗。 */
    readonly presentation: "battle" | "reward";
    /** 已到通用反馈时点且尚未实际打开：正常胜利页关闭后或冷恢复开始时为true，换号随结算清空。 */
    readonly feedbackReady: boolean;
    /** 恢复全部奖励或正常结算后的升级附赠已交给通用队列；失败仅重试显示，不代表弹窗已打开。 */
    readonly feedbackQueued: boolean;
    /** 主展示已实际打开：battle指胜利页，reward指恢复奖励窗；正常附赠是否交队列另由feedbackQueued记录。 */
    readonly presented: boolean;
}

/** 已知格式的挂机消费能力投影；恢复命令读取版本，当前仍没有玩家按钮入口。 */
export interface MainChapterIdleClaimState {
    /** 当前已验证的协议格式，未来未知格式保持只读，不猜测其字段含义。 */
    readonly schemaVersion: 1;
    /** 仅成功消费或明确修正时递增的持久正版本，不等同于统一资产版本。 */
    readonly operationVersion: number;
    /** READ_ONLY表示服务端入口关闭；ENABLED不保证本次权益及最低周期已满足。 */
    readonly requestMode: "READ_ONLY" | "ENABLED";
}

/** 服务端挂机时钟及每个收益周期的配置；不表示已经领取。 */
export interface MainChapterIdleState {
    readonly serverTime: number;
    readonly startedAt: number;
    readonly maxSeconds: number;
    readonly frequency: number;
    readonly rewardStage: number;
    readonly rates: readonly { itemId: number; quantity: number }[];
    /** 服务端从当前主线阵容选出的最多三名英雄，保留原站位。 */
    readonly slots?: readonly { heroId: string; position: number }[];
    /** 选人依据的持久阵容版本；旧后端缺失时不自行代选。 */
    readonly lineupVersion?: number;
    /** 已验证的可选消费状态；缺失或未知格式时为undefined，不据此开放当前按钮。 */
    readonly claimState?: MainChapterIdleClaimState;
}

/** 快速战斗的当前日报价及酒馆状态，由服务器提供。 */
export interface MainChapterQuickBattleState {
    /** 角色是否达到快速战斗等级。 */
    readonly unlocked: boolean;
    /** 今日已成功次数及当前权益的每日上限。 */
    readonly usedCount: number;
    readonly maxCount: number;
    /** 下次费用，次数用完时为 0。 */
    readonly costDiamonds: number;
    /** 本报价有效至上海零点，单位为 Unix 秒。 */
    readonly resetAt: number;
    /** true 时确认提示包含冒险点满额。 */
    readonly tavernFull: boolean;
}

/** 玩家已确认的原次报价，重试时保持请求键和报价不变。 */
export interface MainChapterQuickBattleRequest {
    readonly requestId: string;
    readonly resetAt: number;
    readonly usedCount: number;
    readonly maxDiamondCost: number;
}
