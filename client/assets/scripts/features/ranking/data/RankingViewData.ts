/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { RankingBoardKind } from "./RankingData";

/** 指定从哪张榜首卡片进入详情。 */
export interface RankingDetailOpenArgs {
    /** 服务端登记的榜单类别。 */
    readonly kind: RankingBoardKind;
}
