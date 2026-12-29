/** 幻化协议投影。服务端保存永久任务与外观，背包余额和战力归统一资产快照。 */
export interface GoddessFashionTask {
    readonly taskId: number;
    readonly progress: number;
    readonly target: number;
    readonly claimed: boolean;
}

export interface GoddessFashionState {
    readonly roleId: string;
    readonly assetRevision: number;
    readonly activeTypes: readonly number[];
    readonly equippedType: number;
    readonly tasks: readonly GoddessFashionTask[];
    readonly allGoddessesUnlocked: boolean;
}

/** 领奖另由通用 POPUP 展示，幻化模块只消费操作标识和状态。 */
export interface GoddessFashionReceipt {
    readonly roleId: string;
    readonly assetRevision: number;
    readonly requestId: string;
    readonly operation: string;
    readonly state: GoddessFashionState;
}
