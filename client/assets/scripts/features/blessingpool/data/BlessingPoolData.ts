/** 祈福池和四叶草商店的展示契约；服务端维护盘面、幸运档及已确认的操作结果。 */
import type { RewardNotice } from "../../reward/data/RewardNoticeData";

export const BLESSING_NORMAL_POOL = 1;
export const BLESSING_ADVANCED_POOL = 2;
export const BLESSING_OPEN_LEVEL = 10;
export const BLESSING_ADVANCED_LEVEL = 30;
export const BLESSING_NORMAL_TEN_VIP = 3;
export const BLESSING_NORMAL_COIN = 900701;
export const BLESSING_ADVANCED_COIN = 900702;
export const BLESSING_CLOVER = 900703;
export const BLESSING_REFRESH_DIAMONDS = 30;
export const BLESSING_LUCKY_CYCLE = 1000;

export type BlessingPoolType = typeof BLESSING_NORMAL_POOL | typeof BLESSING_ADVANCED_POOL;
export type BlessingDrawCount = 1 | 10;

export interface BlessingItemData {
    readonly itemId: number;
    readonly quantity: number;
}

export interface BlessingSlotData extends BlessingItemData {
    readonly slotIndex: number;
    readonly rowIdx: number;
    readonly weight: number;
    readonly gainLimit: number;
    readonly drawnCount: number;
    readonly rare: boolean;
}

export interface BlessingLuckyRewardData {
    readonly rewardId: number;
    readonly threshold: number;
    readonly items: readonly BlessingItemData[];
}

export interface BlessingPoolState {
    readonly poolType: BlessingPoolType;
    readonly poolVersion: number;
    /** 免费刷新恢复的服务器 Unix 秒。0 表示可用。 */
    readonly nextFreeAt: number;
    readonly luckyValue: number;
    readonly claimedLuckyIds: readonly number[];
    readonly slots: readonly BlessingSlotData[];
    readonly luckyRewards: readonly BlessingLuckyRewardData[];
}

export interface BlessingState {
    readonly roleId: string;
    readonly pools: readonly BlessingPoolState[];
}

export interface BlessingShopProduct extends BlessingItemData {
    readonly productId: number;
    readonly price: number;
    readonly bought: number;
    readonly limit: number;
}

export interface BlessingShopState {
    readonly roleId: string;
    readonly shelfVersion: number;
    /** 次日货架重置的服务器 Unix 秒。 */
    readonly nextRefreshAt: number;
    readonly currencyItemId: number;
    readonly refreshCost: number;
    readonly products: readonly BlessingShopProduct[];
}

export interface BlessingWriteReceipt {
    readonly roleId: string;
    readonly requestId: string;
    readonly assetRevision: number;
    readonly rewardNotice?: RewardNotice;
}

export interface BlessingPoolReceipt extends BlessingWriteReceipt {
    readonly pool: BlessingPoolState;
}

export interface BlessingDrawReceipt extends BlessingPoolReceipt {
    readonly firstHitSlot: number;
    readonly drawCount: BlessingDrawCount;
    readonly rewardNotice: RewardNotice;
}

export interface BlessingShopReceipt extends BlessingWriteReceipt {
    readonly state: BlessingShopState;
}