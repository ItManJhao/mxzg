/** 祭坛操作、货架、英雄候选和返还预览的数据契约，供 Controller 与界面共用。 */
import type { OwnedHeroData } from "../../hero/data/HeroSnapshotData";
import type { RewardNotice } from "../../reward/data/RewardNoticeData";

export const ALTAR_OPEN_LEVEL = 20;
export const ALTAR_REBORN_LEVEL = 30;
export const ALTAR_MAX_SELECTION = 10;
export const ALTAR_CURRENCY_ITEM_ID = 900801;
export const ALTAR_REBORN_LEAF_ITEM_ID = 901804;

export interface AltarItemData {
    readonly itemId: number;
    readonly quantity: number;
}

export interface AltarCandidateData {
    readonly hero: OwnedHeroData;
    readonly element: number;
    readonly blocked: boolean;
}

export interface AltarSelectionData {
    readonly element: number;
    readonly heroIds: readonly string[];
}

export interface AltarRebornPreviewData {
    readonly cost: readonly AltarItemData[];
    readonly rewards: readonly AltarItemData[];
    /** 主面板两格依次显示该英雄和阵营碎片。 */
    readonly shards: readonly AltarItemData[];
}

export interface AltarShopProductData {
    readonly productId: number;
    readonly itemId: number;
    readonly quantity: number;
    readonly price: number;
    readonly bought: number;
    readonly limit: number;
}

export interface AltarShopState {
    readonly roleId: string;
    readonly shelfVersion: number;
    readonly currencyItemId: number;
    readonly refreshCost: number;
    readonly products: readonly AltarShopProductData[];
    /** 由服务端汇总的主线、竞技场防守或酒馆占用。手动锁定以英雄名册为准。 */
    readonly blockedHeroIds: readonly string[];
}

export interface AltarSacrificeArgs {
    readonly requestId: string;
    readonly heroIds: readonly string[];
}

export interface AltarRebornArgs {
    readonly requestId: string;
    readonly heroId: string;
}

export interface AltarShopRefreshArgs {
    readonly requestId: string;
    readonly shelfVersion: number;
}

export interface AltarShopBuyArgs extends AltarShopRefreshArgs {
    readonly productId: number;
    readonly count: number;
}

export interface AltarRebornReceipt {
    readonly roleId: string;
    readonly requestId: string;
    readonly receiptId: string;
    readonly assetRevision: number;
    readonly rewardNotice: RewardNotice;
}

export interface AltarSacrificeReceipt extends AltarRebornReceipt {
    readonly sacrificedCount: number;
}

export interface AltarShopReceipt {
    readonly roleId: string;
    readonly requestId: string;
    readonly receiptId: string;
    readonly assetRevision: number;
    readonly state: AltarShopState;
    readonly rewardNotice?: RewardNotice;
}

/** 祭坛主窗口默认展示遣散页。 */
export interface AltarViewArgs {
    readonly tab?: "sacrifice" | "reborn";
}

export interface AltarConfirmArgs {
    readonly heroIds: readonly string[];
}

export interface AltarRebornPickerArgs {
    readonly selectedHeroId: string | null;
    readonly onPick: (heroId: string) => void;
}

export interface AltarShopArgs {
    readonly onSacrifice: () => void;
}

export interface AltarSourceGuideArgs {
    readonly itemId: number;
    readonly onNavigate: () => void;
}
