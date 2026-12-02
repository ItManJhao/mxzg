/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { HeroGrantItem } from "./RewardData";

/** 原通用队列的一次英雄展示，不携带召唤操作、凭证或当前名册。 */
export interface HeroRewardArgs {
    /** 本次真实事务的原UUID，与后续物品反馈共用。 */
    readonly receiptId: string;
    /** 本次真实创建并冻结的一个英雄实例；同回执多个英雄由原队列顺序打开。 */
    readonly hero: HeroGrantItem;
    /** 实际关闭并清理后单次通知，不能把打开排队当作已展示。 */
    readonly onClosed?: () => void;
}
