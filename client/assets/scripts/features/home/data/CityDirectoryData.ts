/** 主城玩法目录的固定顺序、准入表键与原有导航意图。图标槽位对应目录 Prefab，删除一行不会重排其余图标。 */
import { GameRedDotKey } from "../../common/utils/GameRedDotKey";

export interface CityDirectoryEntry {
    readonly id: string;
    readonly gateId: string;
    readonly titleKey: string;
    readonly icon: number;
    readonly redDot?: string;
}

export interface CityDirectoryArgs {
    readonly level: () => number;
    readonly openFeature: (id: string) => void;
}

/** 只关联已由各玩法维护的红点路径，目录不创建新的发奖或提醒状态。 */
export const CITY_DIRECTORY: readonly CityDirectoryEntry[] = [
    { id: "main_summon", gateId: "main_summon", titleKey: "city.directory.summon", icon: 0, redDot: GameRedDotKey.SUMMON },
    { id: "main_hero_make", gateId: "main_hero_make", titleKey: "city.directory.creation", icon: 1, redDot: GameRedDotKey.HERO_CREATION },
    { id: "main_prophet_tree", gateId: "main_prophet_tree", titleKey: "4311", icon: 2 },
    { id: "main_hero_palace", gateId: "main_hero_palace", titleKey: "4327", icon: 3, redDot: GameRedDotKey.HERO_PALACE },
    { id: "main_blessingpool", gateId: "main_blessingpool", titleKey: "city.pool", icon: 4, redDot: GameRedDotKey.BLESSING_POOL },
    { id: "main_altar", gateId: "main_altar", titleKey: "4310", icon: 5 },
    { id: "smith", gateId: "main_smith_shop", titleKey: "4308", icon: 6 },
    { id: "main_shop", gateId: "main_shop", titleKey: "city.market", icon: 7 },
    { id: "main_black_market", gateId: "main_black_market", titleKey: "4322", icon: 8 },
    { id: "main_pub_task", gateId: "main_pub_task", titleKey: "city.tavern", icon: 9 },
    { id: "main_pvp", gateId: "main_pvp", titleKey: "4313", icon: 10 },
    { id: "main_fantasy_tower", gateId: "main_fantasy_tower", titleKey: "4316", icon: 11 },
    { id: "main_rank", gateId: "main_rank", titleKey: "city.ranking", icon: 12, redDot: GameRedDotKey.RANKING },
    { id: "video-hall", gateId: "main_video_studio", titleKey: "video.title", icon: 13 },
    { id: "ancient-battlefield", gateId: "main_ancient", titleKey: "ruins.ancient", icon: 14, redDot: GameRedDotKey.ANCIENT },
    { id: "main_hero_pernute", gateId: "main_hero_pernute", titleKey: "timeTemple.title", icon: 15 },
    { id: "main_magic_cube", gateId: "main_magic_cube", titleKey: "magicCube.title", icon: 16 },
];
