/**
 * 英雄详情的培养页签、符文入口和星级表现。
 * 按目前名册和集中配置读取连续可达星级，详情顶部与升星面板共用原版星级图案。
 */
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import type { OwnedHeroData } from "../data/HeroSnapshotData";
import { HeroStarUtils } from "./HeroStarUtils";

/** 两个符文门槛为 null 时不显示对应格。 */
interface HeroGrowthDisplay {
    readonly tabs: readonly boolean[];
    readonly awaken: boolean;
    readonly runeLevels: readonly (number | null)[];
}

/** 原版星级的普通星数量、翼徽和星差数字绘制资源。 */
interface HeroStarAppearance {
    readonly count: number;
    readonly frame: string | null;
    readonly badge: string | null;
    readonly number: string | null;
    readonly awakened: boolean;
    readonly badgeDigit: number;
}

export class HeroGrowthDisplayUtils {
    /** 配置读取不持有游戏状态。 */
    private constructor() {}

    /** 前五星用金星，六至九星用紫星，十星起用翼徽并在觉醒星级换图。 */
    public static starAppearance(star: number): HeroStarAppearance {
        if (star < 10) {
            const purple = star > 5;
            return {
                count: purple ? star - 5 : star,
                frame: GameAssetPathUtils.chrome(purple ? "other_star-1" : "other_star-0"),
                badge: null,
                number: null,
                awakened: false,
                badgeDigit: 0,
            };
        }
        const awakened = star === 14;
        const badgeDigit = star >= 11 && star <= 13 ? star - 10 : 0;
        return {
            count: 0,
            frame: null,
            badge: GameAssetPathUtils.sharedControl(awakened ? "backpack_spr-star-bg-4" : "backpack_spr-star-bg-2"),
            number: badgeDigit ? GameAssetPathUtils.starNumber(badgeDigit) : null,
            awakened,
            badgeDigit,
        };
    }

    /** 升星需要连续下一星配方，宝石和符文入口按英雄可达上限显示。 */
    public static forHero(hero: OwnedHeroData, config = ProjectConfigStore.instance): HeroGrowthDisplay {
        const highestStar = HeroStarUtils.highestStar(hero, config);
        const awaken = HeroStarUtils.canAwaken(hero);
        const levelLimit = config.getConfig(GlobalConfig.HeroStar, highestStar)?.level_limit;
        const system = config.getFileByPath("config/system") as { rows?: readonly { key: string; value: unknown }[] } | null;
        const runeLevel = system?.rows?.find(row => row.key === "elf_1_unlock_level")?.value;
        const runeStar = system?.rows?.find(row => row.key === "elf_2_unlock_star")?.value;
        return {
            awaken,
            tabs: [true, awaken || highestStar > hero.star, highestStar > 6, true, hero.star >= 6],
            runeLevels: [
                typeof runeLevel === "number" && levelLimit !== undefined && levelLimit >= runeLevel ? runeLevel : null,
                typeof runeStar === "number" && highestStar >= runeStar ? runeStar : null,
            ],
        };
    }
}
