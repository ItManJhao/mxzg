/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { ArenaHistoryData, ArenaOpponentData } from "./ArenaModelData";

/** 新手页签的真实对手或冻结的挑战历史。 */
export type ArenaEntry = ArenaOpponentData | ArenaHistoryData;
