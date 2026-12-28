/** 皮肤权益与商店状态仅由服务端裁定。实例穿戴与物资库存沿用名册和背包快照。 */
export interface HeroFashionEntry {
    fashionId: number;
    templateId: number;
    level: number;
    endTimeSeconds: number;
}

export interface HeroFashionShop {
    open: boolean;
    reason: string;
    blockedFashionIds: readonly number[];
    sandboxEnabled: boolean;
    serverDay: number;
    minimumLevel: number;
    minimumDay: number;
}

export interface HeroFashionState {
    roleId: string;
    assetRevision: number;
    fashions: readonly HeroFashionEntry[];
    shop: HeroFashionShop;
}

export interface HeroFashionReceipt {
    roleId: string;
    assetRevision: number;
    requestId: string;
    operation: string;
    fashionId: number;
    level: number;
    endTimeSeconds: number;
    fragments: number;
}
