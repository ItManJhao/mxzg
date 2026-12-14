/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { TowerFloorData } from "./TowerModelData";

/** 每层与当前进度的关系，由窗口按服务器层数计算。 */
export type TowerFloorStatus = "locked" | "passed" | "sweep" | "current";

/** 楼层详情由塔主页提供楼层和继续出阵的操作。 */
export interface TowerFloorDetailArgs {
    /** 本次打开对应的楼层，后续从 Model 读取当前进度。 */
    readonly floor: TowerFloorData;
    /** 主页判断本层仍可挑战，点击出阵前再次核对。 */
    readonly canChallenge: () => boolean;
    /** 关闭详情后转给主页打开塔专用布阵。 */
    readonly challenge: () => void;
    /** 最高已通关层由主页按当前报价确认扫荡。 */
    readonly sweep: () => void;
}

/** 收起奖励窗后由宿主定位当前可挑战层。 */
export interface TowerMilestoneViewArgs {
    /** 参数为服务端确认的下一层；未提供宿主操作时禁用前往。 */
    readonly jump?: (floor: number) => void;
}
