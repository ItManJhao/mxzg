/** 月度基金宿主、详情跳转与报酬预览窗口的显示契约。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import type { MonthFundProductId } from "./FundData";

export interface MonthFundItemInfoArgs {
    readonly openItemInfo: (owner: BaseView, itemId: number, quantity: number) => void;
}

export interface MonthFundViewArgs extends MonthFundItemInfoArgs {
    readonly owner: BaseView;
    readonly onGoSupreme: () => void;
}

export interface MonthFundPreviewArgs extends MonthFundItemInfoArgs {
    readonly productId: MonthFundProductId;
}
