/* 先知之树协议投影。待确认结果随角色永久保存，精华只在发起时扣除。 */
export interface ProphetPendingSwap {
    readonly beginRequestId: string;
    readonly sourceInstanceId: string;
    readonly sourceTemplateId: number;
    readonly sourceStar: number;
    readonly targetTemplateId: number;
    readonly paidCount: number;
}

export interface ProphetState {
    readonly roleId: string;
    readonly revision: number;
    readonly totalDraws: number;
    readonly firstDrawAvailable: boolean;
    /** 按火、水、木、光暗四池排列。 */
    readonly poolMiss: readonly number[];
    readonly pending?: ProphetPendingSwap;
}

export interface ProphetReceipt {
    readonly requestId: string;
    readonly state: ProphetState;
    readonly assetRevision: number;
    /** 仅召唤返回实际到账明细，原样交给通用发奖队列。 */
    readonly actual?: unknown;
}
