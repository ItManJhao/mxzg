/** 殿堂控制器与页面共享的榜单、个人进度和冻结回执。榜号按火、水、木、光、暗、全系排列。 */
export const HERO_PALACE_TYPES = [1, 2, 3, 4, 5, 6] as const;

export interface HeroPalaceSeat {
    readonly rankNo: number;
    readonly roleId: string;
    readonly name: string;
    readonly level: number;
    readonly headId: number;
    readonly borderId: number;
    readonly imageId: number;
    readonly power: number;
}

export interface HeroPalaceBoard {
    readonly palaceType: number;
    readonly seats: readonly HeroPalaceSeat[];
    readonly noticeId: number;
    /** 奖励按名次排列，空席也有对应的预览。 */
    readonly rewards: readonly { readonly itemId: number; readonly quantity: number }[];
}

export interface HeroPalaceServer {
    readonly originServerId: string;
    readonly boards: readonly HeroPalaceBoard[];
}

export interface HeroPalaceState {
    readonly roleId: string;
    readonly originServerId: string;
    readonly requiredLevel: number;
    readonly servers: readonly HeroPalaceServer[];
    readonly claimedTypes: readonly number[];
    readonly worshippedTypes: readonly number[];
    readonly canClaim: boolean;
    readonly canWorship: boolean;
}

/** 只同步本次操作后的榜单。发奖及余额由统一推送处理。 */
export interface HeroPalaceReceipt {
    readonly roleId: string;
    readonly requestId: string;
    readonly receiptId: string;
    readonly originServerId: string;
    readonly palaceType: number;
    readonly rankNo: number;
    readonly assetRevision: number;
    readonly actual: unknown;
    readonly state: HeroPalaceState;
}
