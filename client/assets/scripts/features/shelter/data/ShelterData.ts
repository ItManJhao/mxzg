/** 月神庇护所公开状态与结算投影。Controller 接收协议，页面只读并提交选择。 */
import type { AccountModel } from "../../account/AccountModel";
import type { RankingEntry } from "../../ranking/data/RankingData";
import type { RewardItem } from "../../reward/data/RewardData";

export interface ShelterViewArgs {
    readonly account: AccountModel;
    readonly backToHall: () => void;
}

export const SHELTER_KILL_TIERS = [5, 10, 15, 20, 30] as const;

export interface ShelterFighter {
    readonly slot: number;
    readonly heroId?: string;
    readonly templateId: number;
    readonly star: number;
    readonly level: number;
    readonly hp: number;
    readonly maxHp: number;
    readonly hpRate: number;
    readonly power: number;
}

export interface ShelterGrid {
    readonly gridX: number;
    readonly gridY: number;
    readonly unlocked: boolean;
    readonly flipped: boolean;
    readonly collected: boolean;
    readonly eventId: number;
    readonly gridType: number;
}

export interface ShelterBuff {
    readonly attrId: number;
    readonly value: number;
}

export interface ShelterStock {
    readonly itemId: number;
    readonly quantity: number;
    readonly usedInRound: number;
}

export interface ShelterItem {
    readonly itemId: number;
    readonly quantity: number;
}

export interface ShelterOffer {
    readonly shopIndex: number;
    readonly configId: number;
    readonly reward: ShelterItem;
    readonly cost: number;
    readonly discount: number;
    readonly purchased: boolean;
}

export interface ShelterState {
    readonly roleId: string;
    readonly roundId: number;
    readonly startedAtSeconds: number;
    readonly endsAtSeconds: number;
    readonly maxClearedFloor: number;
    readonly maxClearedAtSeconds: number;
    readonly startFloor: number;
    readonly currentFloor: number;
    readonly revision: number;
    readonly winTimes: number;
    readonly teamLocked: boolean;
    readonly team: readonly ShelterFighter[];
    readonly bosses: readonly ShelterFighter[];
    readonly grids: readonly ShelterGrid[];
    readonly buffs: readonly ShelterBuff[];
    readonly inventory: readonly ShelterStock[];
    readonly shop: readonly ShelterOffer[];
    readonly claimedKillRewards: readonly number[];
    readonly earnings: readonly ShelterItem[];
    readonly mapId: string;
}

export interface ShelterRankState {
    readonly roleId: string;
    readonly entries: readonly RankingEntry[];
    readonly own: RankingEntry;
}

export interface ShelterActionReceipt {
    readonly roleId: string;
    readonly requestId: string;
    readonly receiptId: string;
    readonly operation: "LOCK_TEAM" | "CHALLENGE" | "FLIP_GRID" | "COLLECT_GRID" | "NEXT_FLOOR"
        | "USE_ITEM" | "CLAIM_KILL_REWARD" | "SHOP_BUY";
    readonly assetRevision: number;
    readonly actual?: { readonly roleId: string; readonly items: readonly RewardItem[] };
    readonly battleReport?: { readonly scenario: string; readonly outcome: string };
    readonly specialItem?: ShelterItem;
    readonly buff?: ShelterBuff;
    readonly skipReplay: boolean;
    readonly state: ShelterState;
}
