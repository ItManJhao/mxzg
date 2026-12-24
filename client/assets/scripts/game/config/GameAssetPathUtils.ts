/** 游戏图标、界面图片与特效的资源路径，供玩法和展示工具取图。图片是否存在由加载时确定。 */
export class GameAssetPathUtils {
    private constructor() { }

    /** 模块 Bundle 的界面图片沿用原始文件名。 */
    public static ui(module: string, name: string): string {
        return module + "/ui/" + name;
    }

    /** 背景按原模块或 common 独立加载，不参与 UI 小图集。 */
    public static bg(module: string, name: string): string {
        return module + "/bg/" + name;
    }

    /** 多个玩法共用的控件与启动页图集分开存放。 */
    public static sharedControl(name: string): string {
        return GameAssetPathUtils.ui("common", "shared-controls/" + name);
    }

    /** 公共面板、星级和品质标识使用常驻窗口图集。 */
    public static chrome(name: string): string {
        return GameAssetPathUtils.ui("common", "chrome/" + name);
    }

    /** 神装、圣器和符文使用独立装备图集。 */
    public static gear(name: string): string {
        return GameAssetPathUtils.ui("common", "gear/" + name);
    }

    /** 装备详情和物品提示共用同组属性图。 */
    public static attributeIcon(id: number): string {
        return GameAssetPathUtils.sharedControl("backpack-info_spr-attr-" + id);
    }

    /** 高星数字 1 至 3 为公共控件，4、5 仍在背包。 */
    public static starNumber(digit: number): string {
        const name = "backpack_lbl-star-" + digit;
        return digit <= 3 ? GameAssetPathUtils.sharedControl(name) : GameAssetPathUtils.ui("bag", name);
    }

    /** 神器框只有 0、1、3 三档被其他窗口复用。 */
    public static artifactFrame(rarity: number): string {
        const name = "backpack_rare-" + rarity;
        return rarity === 0 || rarity === 1 || rarity === 3
            ? GameAssetPathUtils.sharedControl(name) : GameAssetPathUtils.ui("bag", name);
    }

    /** 第一套阵型图标与公会战共用，其余保留英雄包归属。 */
    public static formationIcon(id: number): string {
        const name = "hero-select_spr-matrix-2-" + id;
        return id === 1 ? GameAssetPathUtils.sharedControl(name) : GameAssetPathUtils.ui("hero", name);
    }

    /** 主城建筑、活动和升级预告按实际文件名寻址，候选图各自决定归属。 */
    public static cityIcon(name: string): string {
        switch (name) {
            case "main-city_btn-friend-1":
            case "main-city_btn-login-8":
            case "main-city_btn-task-1":
            case "main-city_icon-main_altar":
            case "main-city_up-main_smith_shop":
            case "main-city_up-main_summon":
                return GameAssetPathUtils.sharedControl(name);
            default:
                return GameAssetPathUtils.ui("home", name);
        }
    }

    /** 特效入口只给出逻辑地址。直接使用 loadPath 加载图片时再补一次 /spriteFrame。 */
    public static effectShader(name: string): string {
        return "effects/shader/" + name;
    }

    /** 跨玩法共用的特效按独立序列归档。 */
    public static effectCommon(effect: string, name: string): string {
        return `effects/common/${effect}/${name}`;
    }

    /** 发奖、英雄获得和非主线胜利共用同一组彩带。 */
    public static rewardBurst(index: number): string {
        return GameAssetPathUtils.effectCommon("reward-burst", "item-reward-effect-2_effect-bomb-" + index);
    }

    /** 玩法界面特效按领域和序列分目录。 */
    public static effectUi(domain: string, effect: string, name: string): string {
        return `effects/ui/${domain}/${effect}/${name}`;
    }

    /** 主城配置保留帧的对应前缀，资源专项据此检查原图，单屏主城不预载。 */
    public static cityEffectStem(name: string): string {
        return GameAssetPathUtils.effectUi("city", name, "main-city-effect_" + name);
    }

    /** 战斗出场和结算演出。 */
    public static effectBattleStage(effect: string, name: string): string {
        return `effects/battle/stage/${effect}/${name}`;
    }

    /** 持续状态与复活特效保留原始帧名。 */
    public static effectBattleStatus(effect: string, name: string): string {
        return `effects/battle/status/${effect}/${name}`;
    }

    /** 技能主序列与箭头序列共用技能目录，各自从 0 计数。 */
    public static effectBattleSkill(file: string, index: number, arrow: boolean): string {
        return `effects/battle/skill/${file}/${file}_${arrow ? "arrow-" : ""}${index}`;
    }

    /** 品质 0 至 6 对应公共品质框，非法品质回退到 0。 */
    public static qualityFrame(quality: number): string {
        const value = Number.isInteger(quality) && quality >= 0 && quality <= 6 ? quality : 0;
        return GameAssetPathUtils.chrome("other_rare-" + value);
    }

    /** 按物品配置图标后缀生成路径，允许配置共图。 */
    public static item(id: number | string): string | null {
        return GameAssetPathUtils.validSuffix(id) ? "icons/item/backpack_" + id : null;
    }

    /** 英雄头像取模板 item_id，碎片等配置也可使用原图标别名。 */
    public static hero(id: number | string): string | null {
        return GameAssetPathUtils.validSuffix(id) ? GameAssetPathUtils.heroAsset(String(id)) : null;
    }

    /** 英雄默认头像、问号及其他固定辅助图共用英雄图标前缀。 */
    public static heroAsset(name: string): string {
        return "icons/hero/hero-icon_" + name;
    }

    /** 元素图包含普通元素和布阵的组合编号。 */
    public static heroElement(element: number | string): string {
        return GameAssetPathUtils.heroAsset("elem-" + element);
    }

    /** 漫画骨骼单独归档，角色目录内固定 role，同名图集与贴图随骨架交付。 */
    public static comicRole(templateId: number): string {
        return "spine/comic/" + templateId + "/role";
    }

    /** 战报头像使用冻结的 portraitIconId。 */
    public static portrait(id: number): string | null {
        return GameAssetPathUtils.hero(id);
    }

    /** 角色头像 ID 从 0 开始，0 为默认头像。 */
    public static head(id: number): string | null {
        return Number.isSafeInteger(id) && id >= 0 ? "icons/head/head-icon_" + id : null;
    }

    /** 技能图使用策划配置的技能图标 ID。 */
    public static skill(id: number): string | null {
        return Number.isSafeInteger(id) && id >= 1 ? "icons/skill/skill-icon_" + id : null;
    }

    /** 女神羁绊图沿用独立原稿，与同编号的英雄技能图分开寻址。 */
    public static goddessSkill(id: number): string {
        return "icons/skill/fetters_skill_" + id;
    }

    /** 装备图沿用物品图标命名。 */
    public static equipment(id: number): string | null {
        return GameAssetPathUtils.item(id);
    }

    /** 0 使用独立默认框，其他框复用对应框券的物品图。 */
    public static border(id: number): string | null {
        if (!Number.isSafeInteger(id) || id < 0) {
            return null;
        }
        return id === 0 ? "icons/border/backpack_border-default" : GameAssetPathUtils.item(1005000 + id);
    }

    /** 数字 ID 取正整数，表中字符串别名按原名保留，不能包含路径段。 */
    private static validSuffix(id: number | string): boolean {
        return typeof id === "string" ? /^[A-Za-z0-9_-]+$/.test(id) : Number.isSafeInteger(id) && id > 0;
    }
}
