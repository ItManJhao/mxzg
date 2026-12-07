/** 超值首充的权威状态及弹窗参数；天数和解锁时间由服务端计算。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";

export interface FirstRechargeState {
    readonly roleId: string;
    readonly serverId: string;
    readonly unlocked: boolean;
    readonly completed: boolean;
    readonly totalRecharge: number;
    readonly nextUnlockAtMs: number;
    readonly tiers: readonly FirstRechargeTierData[];
}

export interface FirstRechargeTierData {
    readonly tierId: number;
    readonly requiredRecharge: number;
    readonly qualified: boolean;
    readonly qualifiedOn: string;
    readonly hasClaimable: boolean;
    readonly days: readonly FirstRechargeDayData[];
}

export interface FirstRechargeDayData {
    readonly day: number;
    readonly status: "LOCKED" | "CLAIMABLE" | "CLAIMED";
    readonly rewards: readonly { readonly itemId: number; readonly quantity: number }[];
}

export interface FirstRechargeViewArgs {
    readonly openRechargeShop: () => void;
    readonly openItemInfo: (owner: BaseView, itemId: number, quantity: number) => void;
}
