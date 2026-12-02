/** 游戏图标与界面图片的包内路径，供玩法和展示工具取图。图片是否存在由加载时确定。 */
export class GameAssetPathUtils {
    private constructor() { }

    /** 模块 Bundle 的界面图片沿用原始文件名。 */
    public static ui(module: string, name: string): string {
        return module + "/ui/" + name;
    }

    /** 品质 0 至 6 对应公共品质框，非法品质回退到 0。 */
    public static qualityFrame(quality: number): string {
        const value = Number.isInteger(quality) && quality >= 0 && quality <= 6 ? quality : 0;
        return GameAssetPathUtils.ui("common", "other_rare-" + value);
    }

    /** 按物品配置图标后缀生成路径，允许配置共图。 */
    public static item(id: number | string): string | null {
        if (typeof id === "number" && (!Number.isSafeInteger(id) || id <= 0)) {
            return null;
        }
        const suffix = String(id);
        return /^[A-Za-z0-9_-]+$/.test(suffix) ? "icons/item/backpack_" + suffix : null;
    }

    /** 英雄基础头像使用配置的 item_id。 */
    public static hero(id: number): string | null {
        return Number.isSafeInteger(id) && id >= 1 ? "hero/ui/hero-icon_" + id : null;
    }

    /** 战报头像使用冻结的 portraitIconId。 */
    public static portrait(id: number): string | null {
        return GameAssetPathUtils.hero(id);
    }

    /** 角色头像 ID 从 0 开始，0 为默认头像。 */
    public static head(id: number): string | null {
        return Number.isSafeInteger(id) && id >= 0 ? "hero/ui/head-icon_" + id : null;
    }

    /** 技能图使用策划配置的技能图标 ID。 */
    public static skill(id: number): string | null {
        return Number.isSafeInteger(id) && id >= 1 ? "hero/ui/skill-icon_" + id : null;
    }

    /** 装备图沿用物品图标命名。 */
    public static equipment(id: number): string | null {
        return Number.isSafeInteger(id) && id >= 1 ? "icons/item/backpack_" + id : null;
    }

    /** 0 为默认头像框，其余沿用旧编号偏移。 */
    public static border(id: number): string | null {
        if (!Number.isSafeInteger(id) || id < 0 || !Number.isSafeInteger(id + 1005000)) {
            return null;
        }
        return id === 0 ? "bag/ui/backpack_border-default" : "icons/item/backpack_" + (1005000 + id);
    }
}
