/**
 * 英雄列表的格子展示类型与默认头像；布局由Prefab的SuperContent保存。
 * HeroRosterUtils 提供当前角色数据；本文件不访问网络、旧名册或本地模拟状态。
 */
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import type { HeroIllustrationEntry } from "../data/HeroUtilityData";
import type { HeroIllustrationCellModel } from "../data/HeroViewData";

/** 动态头像缺失时使用的公共英雄默认图片。 */
export const HERO_FACE_FALLBACK = GameAssetPathUtils.heroAsset("spr-default");

/** 将图鉴模板映射为共用头像格需要的只读字段。 */
export class HeroListPresentation {
    /** 本类只提供无状态投影。 */
    private constructor() {}

    /** 未解锁模板灰显头像但仍可点开，不伪造持有实例、上阵或锁定角标。 */
    public static illustrationCell(entry: HeroIllustrationEntry): HeroIllustrationCellModel {
        return {
            kind: entry.unlocked ? "catalog" : "locked",
            name: entry.name,
            showName: false,
            face: entry.face,
            elem: entry.elem,
            stars: entry.stars,
            level: entry.level,
            locked: false,
            deployed: false,
            illustration: entry,
        };
    }
}
