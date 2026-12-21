/** 主阵当前总星只用于对照，点亮资格和进度以服务端快照为准。 */
export interface HeroAstrolabeState {
    readonly roleId: string;
    readonly requiredLevel: number;
    readonly maxStar: number;
    readonly currentMainStar: number;
    readonly active: boolean;
    readonly activeElements: readonly number[];
    readonly litNodes: readonly { readonly nodeIndex: number; readonly skillId: number }[];
    readonly canDrawElement: boolean;
    readonly canActivate: boolean;
    readonly canLight: boolean;
}

/** 非重放写回执用于本轮动画，返还物品统一由 reward.granted 显示。 */
export interface HeroAstrolabeReceipt {
    readonly roleId: string;
    readonly requestId: string;
    readonly receiptId: string;
    readonly operation: "DRAW_ELEMENT" | "ACTIVATE" | "LIGHT" | "RESET";
    readonly drawnElement: number;
    readonly nodeIndex: number;
    readonly skillId: number;
    readonly assetRevision: number;
    readonly actual: unknown;
    readonly state: HeroAstrolabeState;
}
