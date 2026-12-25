/** 状态、快照和展示数据，供模块逻辑和装配入口共享。 */
import type { MainFormation } from "../../hero/data/HeroSnapshotData";

/** 物品预览只显示旧配置的数量，实际到账来自原结算回执。 */
export interface TowerReward {
    readonly itemId: number;
    readonly quantity: number;
}

/** 守军与通关阵容缩略图共用的站位和英雄信息。 */
interface TowerHeroData {
    readonly position: number;
    readonly templateId: number;
    readonly level: number;
    readonly star: number;
}

/** 楼层预览由服务端焦点窗口或客户端同源目录提供。 */
export interface TowerFloorData {
    readonly floor: number;
    readonly recommendedPower: number;
    readonly enemies: readonly TowerHeroData[];
    readonly firstRewards: readonly TowerReward[];
    readonly sweepRewards: readonly TowerReward[];
}

/** 只读战报摘要，头像、战力和出战阵容均来自该场记录。 */
export interface TowerReportSummary {
    readonly slot: "LOWEST_POWER" | "SELF_RECENT";
    readonly reportId: string;
    readonly roleName: string;
    readonly avatarId: number;
    readonly avatarFrameId: number;
    readonly combatPower: number;
    readonly heroes: readonly TowerHeroData[];
}

/** 仅保留当前弹窗所选楼层的战报，顺序由服务端决定。 */
export interface TowerReportListState {
    readonly floor: number;
    readonly entries: readonly TowerReportSummary[];
}

/** 每个通关档位独立标记是否领取，奖励仍以真实结算为准。 */
export interface TowerMilestone {
    readonly id: number;
    readonly floor: number;
    readonly claimed: boolean;
    readonly rewards: readonly TowerReward[];
}

/** 单次塔状态回包，时间字段以服务器 Unix 秒为准。 */
export interface TowerState {
    readonly minimumLevel: number;
    readonly highestCleared: number;
    readonly maxFloor: number;
    readonly energy: number;
    readonly maxEnergy: number;
    readonly nextEnergyAtSeconds: number;
    readonly rechargeSeconds: number;
    readonly sweeps: number;
    readonly sweepLimit: number;
    readonly nextSweepCostDiamonds: number;
    readonly sweepResetAtSeconds: number;
    readonly formationVersion: number;
    readonly formationId: number;
    readonly slots: MainFormation["slots"];
    /** 只含当前焦点附近的预览，整塔浏览走 TowerModel.floorPreview。 */
    readonly floors: readonly TowerFloorData[];
    /** 全部里程碑由服务端按实际档位顺序返回，部分十层整数档没有奖励。 */
    readonly milestones: readonly TowerMilestone[];
}
