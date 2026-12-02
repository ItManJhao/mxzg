import type { MarketState } from "./data/MarketModelData";
/** 模块唯一的货架数据，角色离开时清空，钱包仍由统一角色状态持有。 */
export class MarketModel {
    /** 应用内共用的普通市场货架。 */
    public static readonly instance = new MarketModel();

    /** 最近一次服务端确认的货架，当前角色尚未查过时为 null。 */
    private state: MarketState | null = null;

    /** 读取当前货架供页面渲染及提交订单。 */
    public get snapshot(): MarketState | null {
        return this.state;
    }

    /** 整体提交经过协议校验的货架，或在角色离开时将其清空。 */
    public replace(state: MarketState | null): void {
        this.state = state;
    }
}
