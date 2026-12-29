/** 冥域魔都回包及配置投影。真实层始终按域独立计算，难度页只用于展示。 */
import type { HADES_RULES } from "../../../game/config/HadesRules.generated";

export type HadesFloor = typeof HADES_RULES.floors[number];

export interface HadesReward {
    readonly itemId: number;
    readonly quantity: number;
}

export interface HadesState {
    readonly roleId: string;
    readonly domain1Floor: number;
    readonly domain1Power: number;
    readonly domain1ReachedAt: number;
    readonly domain2Floor: number;
    readonly domain2Power: number;
    readonly domain2ReachedAt: number;
    readonly sweepCount: number;
    readonly maxSweepCount: number;
    readonly requiredRoleLevel: number;
    readonly requiredWorldLevel: number;
    readonly resetAtSeconds: number;
    readonly assetRevision: number;
}

export interface HadesReceipt {
    readonly requestId: string;
    readonly domain: number;
    readonly state: HadesState;
    readonly rewards: readonly HadesReward[];
}

export interface HadesChallengeReceipt extends HadesReceipt {
    readonly floor: number;
    readonly won: boolean;
    readonly firstClear: boolean;
    readonly battleReport: { readonly scenario: string; readonly outcome: string };
}

export interface HadesRankEntry {
    readonly rank: number;
    readonly roleId: string;
    readonly name: string;
    readonly level: number;
    readonly headId: number;
    readonly borderId: number;
    readonly floor: number;
    readonly power: number;
    readonly reachedAt: number;
}

export interface HadesRankState {
    readonly roleId: string;
    readonly domain: number;
    readonly entries: readonly HadesRankEntry[];
    readonly own: HadesRankEntry;
}
