/** 英雄实例持有已学槽位，候选展示与弹窗参数只在当前页面使用。 */
export interface HeroTalentSlot {
    readonly slot: number;
    readonly skillType: number;
    readonly level: number;
}

export interface HeroTalentData {
    readonly skillType: number;
    readonly level: number;
    readonly stoneItemId: number;
    readonly stoneCount: number;
    readonly manaCost: number;
    readonly diamondCost: number;
    readonly manaRefund: number;
    readonly nameKey: number;
    readonly descriptionKey: number;
}

export interface HeroTalentCandidate extends HeroTalentData {
    readonly recommended: boolean;
    readonly owned: number;
    readonly learned: boolean;
}

export interface HeroTalentArgs {
    readonly heroId: string;
    readonly slot: number;
    readonly openShop: () => void;
}

export interface HeroTalentReceipt {
    readonly requestId: string;
    readonly assetRevision: number;
    readonly heroId: string;
    readonly slot: number;
    readonly operation: "LEARN" | "UPGRADE" | "FORGET";
}
