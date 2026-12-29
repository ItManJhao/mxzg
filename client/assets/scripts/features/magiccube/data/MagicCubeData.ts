/** 共鸣魔方的服务端槽位、供奉顺序与冻结回执。英雄实例与余额由统一资产快照提供。 */
export interface MagicCubeSlot {
    readonly slotIndex: number;
    readonly heroId?: string;
    readonly cooldownUntilSeconds: number;
}

export interface MagicCubeState {
    readonly roleId: string;
    readonly assetRevision: number;
    readonly openSlots: number;
    readonly anchorLevel: number;
    readonly anchorStage: number;
    readonly guardians: readonly string[];
    readonly slots: readonly MagicCubeSlot[];
}

export interface MagicCubeReceipt {
    readonly roleId: string;
    readonly assetRevision: number;
    readonly requestId: string;
    readonly operation: string;
    readonly state: MagicCubeState;
}
