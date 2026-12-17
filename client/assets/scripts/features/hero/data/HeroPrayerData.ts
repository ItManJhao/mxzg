/** 召唤祈愿的查询、兑换与预览契约。有效期使用区服 Unix 秒。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import type { SummonDetails } from "./FirstSummonData";

export interface HeroPrayerState {
    readonly roleId: string;
    readonly serverTimeSeconds: number;
    readonly active: boolean;
    readonly endsAtSeconds: number;
    readonly points: number;
    readonly cost: number;
    readonly durationDays: number;
    readonly productId: string;
    readonly priceMinor: number;
    readonly currency: string;
    readonly orderPending: boolean;
}

export interface HeroPrayerDrawData {
    readonly requestId: string;
    readonly element: number;
}

export interface HeroPrayerDrawReceipt extends HeroPrayerDrawData {
    readonly roleId: string;
    readonly receiptId: string;
    readonly assetRevision: number;
    readonly actual: unknown;
    readonly state: SummonDetails;
}

export interface HeroPrayerPoolData {
    readonly element: number;
    readonly totalWeight: number;
    readonly entries: readonly { itemId: number; quantity: number; weight: number }[];
}

export interface HeroPrayerViewArgs {
    readonly ensureQuote: () => void;
    readonly canBuy: () => boolean;
    readonly buy: (pending: boolean) => void;
    readonly openSandbox: (owner: BaseView) => void;
}
