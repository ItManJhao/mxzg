/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { QuestTab } from "./QuestState";

/** 从任务入口打开时默认每日页，完成横幅可直接指定成就页。 */
export interface QuestViewArgs {
    /** 显示的初始页签，缺省时显示每日任务。 */
    readonly tab?: QuestTab;
    /** 尝试进入已接通的功能，成功受理时返回 true。 */
    readonly navigate?: (destination: string) => boolean;
    /** 检查当前入口是否可用，未配置时以可用的导航回调和任务目标为准。 */
    readonly canNavigate?: (destination: string) => boolean;
}
