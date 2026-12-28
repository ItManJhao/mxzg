/** 圣龙状态、鉴定与装备窗口参数。秒值与资产版本均由服务端下发。 */
export interface DragonSlot {
    slot: number;
    remainsId: number;
    startedAtSeconds: number;
    speedPoints: number;
    targetPoints: number;
}

export interface DragonState {
    roleId: string;
    assetRevision: number;
    open: boolean;
    serverTimeSeconds: number;
    levelIndex: number;
    relicUnlock: number;
    roomLevel: number;
    roomSpeed: number;
    relicIds: number[];
    slots: DragonSlot[];
    pity: number[];
    collection: number[];
    secondSlotActive: boolean;
    privilegeEndsAtSeconds: number;
    shopPurchased: number;
    shopLimit: number;
    shopPrice: number;
    shopResetAtSeconds: number;
    totalRecharge: number;
    power: number;
}

export interface DragonReceipt {
    requestId: string;
    roleId: string;
    state: DragonState;
}

export interface DragonArgs {
    tab: "identify" | "info" | "shop";
}

export interface DragonDetailArgs {
    slot: number;
    relicId: number;
    preview?: boolean;
}
