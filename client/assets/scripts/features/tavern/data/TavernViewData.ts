/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { BagItemDisplayData } from "../../bag/data/BagItemData";

/** 单张委托卡片的显示数据与点击回调；委托资格由列表和 Controller 核对。 */
export interface TavernDispatchCellFaceData {
    readonly taskId: string;
    readonly title: string;
    readonly stars: number;
    readonly duration: string;
    readonly deadline: number;
    readonly cost: string;
    readonly action: string;
    readonly state: "ready" | "running" | "claimable";
    readonly reward: BagItemDisplayData | null;
    readonly rewardItem?: { readonly itemId: number; readonly quantity: number };
    readonly available: boolean;
    readonly onAction?: () => void;
    readonly onReward?: () => void;
}
