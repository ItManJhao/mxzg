/** 保存当前账号的权威基金状态，由基金控制器写入。 */
import type { FundState, MonthFundProductId, MonthFundProductState } from "./data/FundData";

export class FundModel {
    public static readonly instance = new FundModel();

    private snapshot?: FundState;

    public get state(): FundState | undefined {
        return this.snapshot;
    }

    public monthProduct(productId: MonthFundProductId): MonthFundProductState | undefined {
        return this.snapshot?.month.products.find(product => product.productId === productId);
    }

    /** 只在同一会话内接纳新状态，避免旧领取回执倒退已读轮次。 */
    public replace(state: FundState): void {
        if (!this.snapshot || this.snapshot.serverTimeMs <= state.serverTimeMs) {
            this.snapshot = state;
        }
    }

    public reset(): void {
        this.snapshot = undefined;
    }
}
