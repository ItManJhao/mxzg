/** 日常副本类型、页签顺序与入口约定，由副本控制器、页面与红点共用。 */
import { DAILY_DUNGEON_PROTOCOLS, type DailyDungeonKind } from "../../../game/protocol/Protocol";
import { GameRedDotKey } from "../../common/utils/GameRedDotKey";

export type { DailyDungeonKind } from "../../../game/protocol/Protocol";

/** 已接通的副本类型及原页签顺序。 */
export const DAILY_DUNGEON_KINDS: readonly DailyDungeonKind[] =
    Object.keys(DAILY_DUNGEON_PROTOCOLS) as DailyDungeonKind[];

/** 各副本的入口门槛、协议和对应免费次数红点。 */
export const DAILY_DUNGEON_ENTRIES = {
    gold: {
        gate: "main_mission_gold",
        ...DAILY_DUNGEON_PROTOCOLS.gold,
        reminder: GameRedDotKey.GOLD_DUNGEON,
    },
    experience: {
        gate: "main_mission_exp",
        ...DAILY_DUNGEON_PROTOCOLS.experience,
        reminder: GameRedDotKey.EXPERIENCE_DUNGEON,
    },
    hero: {
        gate: "main_mission_hero",
        ...DAILY_DUNGEON_PROTOCOLS.hero,
        reminder: GameRedDotKey.HERO_DUNGEON,
    },
    fetter: {
        gate: "main_mission_fetter",
        ...DAILY_DUNGEON_PROTOCOLS.fetter,
        reminder: GameRedDotKey.FETTER_DUNGEON,
    },
    spirit: {
        gate: "main_mission_runes",
        ...DAILY_DUNGEON_PROTOCOLS.spirit,
        reminder: GameRedDotKey.SPIRIT_DUNGEON,
    },
} as const;
