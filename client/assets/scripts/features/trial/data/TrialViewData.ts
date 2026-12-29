/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import { type I18nKey } from "../../../kernel/config/GlobalI18n";
import type { OwnedHeroData } from "../../hero/data/HeroSnapshotData";

export interface TrialDifficultyArgs {
    /** 还未选难度时关闭，返回副本大厅。 */
    readonly cancel: () => void;
}

export interface TrialStageArgs {
    /** 原地图节点编号，宝箱也占一个编号。 */
    readonly stageId: number;
    /** 当前详情确认出阵后，由父页管理独立阵容窗口。 */
    readonly formation: () => void;
}

/** 由分页窗口汇总的只读助战行，按钮不可用时 action 为空。 */
export interface TrialSupportRow {
    readonly templateId: number;
    readonly level: number;
    /** 未派遣的自有英雄使用实时名册，已冻结的助战行没有共鸣字段。 */
    readonly resonance?: OwnedHeroData["resonance"];
    readonly star: number;
    readonly power: number | null;
    readonly roleName?: string;
    readonly statusKey?: I18nKey;
    readonly exceedsLimit?: boolean;
    readonly buttonKey?: I18nKey;
    readonly action?: () => void;
}

/** 应用拥有导航与商店依赖，地图只交付按钮事件。 */
export interface TrialViewArgs {
    /** 回到原副本大厅。 */
    readonly backToHall: () => void;
    /** 打开已配置的试炼商店。 */
    readonly openShop: () => void;
}
