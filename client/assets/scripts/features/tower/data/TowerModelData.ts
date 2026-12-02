/** 状态、快照和展示数据，供模块逻辑和装配入口共享。 */
import type { MainFormation } from "../../hero/data/HeroSnapshotData";

/** 物品预览只显示旧配置的数量，实际到账来自原结算回执。 */
export interface TowerReward {
    readonly itemId: number;
    readonly quantity: number;
}

/** 每层的守军和两种奖励均由服务端按旧配置提供。 */
export interface TowerFloorData {
    readonly floor: number;
    readonly recommendedPower: number;
    readonly enemies: readonly {
        position: number;
        templateId: number;
        level: number;
        star: number;
    }[];
    readonly firstRewards: readonly TowerReward[];
    readonly sweepRewards: readonly TowerReward[];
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
    readonly floors: readonly TowerFloorData[];
    /** 本期已开放的里程碑，由服务端按楼层顺序返回。 */
    readonly milestones: readonly TowerMilestone[];
}
