/** 时光神殿页面上下文、查询与原单契约。英雄实例 ID 与资产版本分别沿用名册和快照口径。 */
export type TimeTempleTab = "switch" | "rollback";

export interface TimeTempleArgs {
    tab?: TimeTempleTab;
}

interface Authority {
    roleId: string;
    assetRevision: number;
}

export interface TimeTempleOverview extends Authority {
    sources: { heroId: string; switchBlock: string; rollbackBlock: string }[];
    materialIds: string[];
}

export interface TimeTemplePreview extends Authority {
    heroId: string;
    level: number;
    watchCost: number;
    rewards: { itemId: number; quantity: number }[];
}

export interface TimeTempleOrder {
    heroId: string;
    expectedTemplateId: number;
    expectedStar: number;
    expectedEvolutionLevel: number;
    expectedLevel: number;
    targetTemplateId: number;
    materialIds: string[];
    expectedWatchCost: number;
}

export interface TimeTempleReceipt extends Authority {
    requestId: string;
    heroId: string;
}

export interface TimeTempleRow {
    templateId: number;
    id: string;
    star: number;
    level: number;
    blocked: string;
    materialIds?: string[];
}

export interface TimeTemplePickerArgs {
    tab: TimeTempleTab;
    sourceId: string;
    target: number;
    materialIds: string[];
    choose: (row: TimeTempleRow) => void;
}
