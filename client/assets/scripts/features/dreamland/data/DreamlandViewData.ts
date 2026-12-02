/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { DreamlandRankEntryData, DreamlandRewardAmount } from "../../../game/protocol/Protocol";

/** 由窗口根据页签准备的一行内容。 */
export interface DreamlandSocialRow {
    readonly title: string;
    readonly detail?: string;
    readonly portrait?: DreamlandRankEntryData;
    readonly icon?: string | null;
    readonly marker?: string;
    readonly rewards?: readonly DreamlandRewardAmount[];
    readonly button?: string;
    readonly action?: () => void;
}

/** 共用选中卡和候选行；战力为空时明确隐藏数值，不把未同步当成零。 */
export interface DreamlandSupportRow {
    readonly templateId: number;
    readonly level: number;
    readonly star: number;
    readonly power: number | null;
    readonly friendName?: string;
    readonly state?: "selected" | "over-limit";
    readonly button?: string;
    readonly action?: () => void;
}

/** 回到保留常驻顶栏和底栏的副本大厅。 */
export interface DreamlandViewArgs {
    readonly backToHall: () => void;
}
