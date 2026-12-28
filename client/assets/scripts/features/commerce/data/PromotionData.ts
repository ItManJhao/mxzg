/** 商业化壳的组、页签和装配契约。路由与布局数据独立于 Creator 节点。 */
import type { MonthFundProductId } from "./FundData";
import type { PackPeriodType } from "./CommercePacksData";
import type { AccountModel } from "../../account/AccountModel";
import { GameRedDotKey } from "../../common/utils/GameRedDotKey";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";

export type PromotionGroup = "recharge" | "welfare" | "month-fund" | "activity" | "trigger-gift";
export type PromotionPage = "recharge" | "privilege" | "month-card" | "growth-fund" | "month-fund"
    | "growth-gift" | "secret-shop" | "retention-sign-in" | "retention-recharge"
    | "packs-daily" | "packs-weekly" | "packs-monthly" | "trigger-gift";

export interface PromotionTabData {
    readonly id: string;
    readonly page: PromotionPage;
    readonly order: number;
    readonly label: string;
    readonly redDot?: string;
    readonly cardType?: 1 | 2;
    readonly fundProductId?: MonthFundProductId;
    readonly periodType?: PackPeriodType;
    readonly triggerTabGroup?: number;
    readonly retention?: "monthlySignIn" | "rechargeDaysLow" | "rechargeDaysHigh";
}

export interface PromotionShellArgs {
    readonly group: PromotionGroup;
    readonly tabId?: string;
    /** 特权入口可按商品号定位，排序仍由当前目录决定。 */
    readonly privilegeGiftId?: number;
    readonly account: AccountModel;
    /** 主城底栏在当前视口中的高度，单位与引擎可见区域一致。 */
    readonly bottomNavigationHeight: () => number;
    readonly openItemInfo: (owner: BaseView, itemId: number, quantity: number) => void;
}

export const PROMOTION_TABS: Readonly<Record<PromotionGroup, readonly PromotionTabData[]>> = {
    recharge: [
        { id: "privilege-shop", page: "privilege", order: 101, label: "commerce.privilege.tab", redDot: GameRedDotKey.PRIVILEGE_SHOP },
        { id: "growth-gift", page: "growth-gift", order: 102, label: "commerce.growthGift.tab", redDot: GameRedDotKey.GROWTH_GIFT },
        { id: "recharge-shop", page: "recharge", order: 103, label: "commerce.title" },
        { id: "packs-daily", page: "packs-daily", order: 105, periodType: "DAILY", label: "commerce.packs.dailyTitle",
            redDot: GameRedDotKey.DAILY_PACK },
    ],
    welfare: [
        { id: "retention-sign-in", page: "retention-sign-in", order: 1, label: "commerce.retention.signIn",
            retention: "monthlySignIn", redDot: GameRedDotKey.RETENTION_SIGN_IN },
        { id: "month-card-honor", page: "month-card", order: 2, cardType: 1, label: "commerce.monthCard.honor",
            redDot: GameRedDotKey.MONTH_CARD_HONOR },
        { id: "month-card-supreme", page: "month-card", order: 3, cardType: 2, label: "commerce.monthCard.supreme",
            redDot: GameRedDotKey.MONTH_CARD_SUPREME },
        { id: "secret-shop", page: "secret-shop", order: 4, label: "commerce.secretShop.title" },
        { id: "packs-weekly", page: "packs-weekly", order: 5, periodType: "WEEKLY", label: "commerce.packs.weeklyTitle" },
        { id: "packs-monthly", page: "packs-monthly", order: 6, periodType: "MONTHLY", label: "commerce.packs.monthlyTitle" },
        { id: "growth-fund", page: "growth-fund", order: 7, label: "commerce.fund.growth.title",
            redDot: GameRedDotKey.GROWTH_FUND },
        { id: "retention-recharge-low", page: "retention-recharge", order: 8, label: "commerce.retention.low",
            retention: "rechargeDaysLow", redDot: GameRedDotKey.RECHARGE_DAYS_LOW },
        { id: "retention-recharge-high", page: "retention-recharge", order: 9, label: "commerce.retention.high",
            retention: "rechargeDaysHigh", redDot: GameRedDotKey.RECHARGE_DAYS_HIGH },
    ],
    "month-fund": [
        { id: "month-fund-standard", page: "month-fund", order: 21, fundProductId: "month_fund_21",
            label: "commerce.fund.month.standard", redDot: GameRedDotKey.MONTH_FUND_STANDARD },
        { id: "month-fund-premium", page: "month-fund", order: 22, fundProductId: "month_fund_22",
            label: "commerce.fund.month.premium", redDot: GameRedDotKey.MONTH_FUND_PREMIUM },
    ],
    activity: [],
    "trigger-gift": [],
};
