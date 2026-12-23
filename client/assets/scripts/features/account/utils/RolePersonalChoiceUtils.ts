/** 个人空间五类装饰的展示投影，由装饰窗组合共享配置和服务端资格。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { OwnedRoleTitleData, RoleDecorationsData } from "../data/AccountControllerData";
import type {
    RoleHonorChoice,
    RoleImageChoice,
    RolePortraitChoice,
    RoleTitleChoice,
} from "../data/AccountUtilityData";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { HERO_FACE_FALLBACK } from "../../hero/ui/HeroListPresentation";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";

interface SkinRow {
    readonly type: number;
    readonly handbook: string;
    readonly star_limit: string;
    readonly skin: string;
}

export class RolePersonalChoiceUtils {
    /** 原称号的分组名，语言行缺失时按同源的排名条件回退。 */
    private static readonly TITLE_SOURCES: Readonly<Record<string, string>> = {
        main_champion_like: "account.decor.championship",
        main_ladder_war: "account.decor.ladder",
        main_team_arena: "account.decor.teamArena",
        main_super_stage: "account.decor.supreme",
    };

    /** 工具只读取原表，不单独维护角色解锁状态。 */
    private constructor() {}

    /** 旧头像先显示使用项，再按已解锁优先和原 ID 排序。 */
    public static heads(current: number, ownership: RoleDecorationsData | null): readonly RolePortraitChoice[] {
        const unlocked = new Set(ownership?.headIds);
        return ProjectConfigStore.instance.getConfig(GlobalConfig.HeadUnlock).map(row => ({
            id: row.icon,
            name: "",
            icon: GameAssetPathUtils.head(row.icon)!,
            hint: RolePersonalChoiceUtils.lang(row.tips_lang, GlobalI18n.instance.t("account.decor.headLocked")).replace(/<[^>]+>/g, ""),
            available: unlocked.has(row.icon),
            canActivate: false,
        })).sort((a, b) => RolePersonalChoiceUtils.portraitOrder(a, b, current));
    }

    /** 按旧排序显示当前框和有效持有框；可激活状态只用于预览，实际扣费由服务端决定。 */
    public static borders(
        current: number,
        ownership: RoleDecorationsData | null,
        now: number | null,
        quantity: (id: number) => number,
    ): readonly RolePortraitChoice[] {
        const expiration = new Map(ownership?.borders.map(row => [row.id, row.expiresAtSeconds]));
        return ProjectConfigStore.instance.getConfig(GlobalConfig.RoleBorder).map(row => {
            const ends = expiration.get(row.icon);
            const available = ends === -1 || (ends !== undefined && now !== null && ends >= now);
            const cost = RolePersonalChoiceUtils.array<{ item_type: number; item_num: number }>(row.condition);
            return {
                id: row.icon,
                name: RolePersonalChoiceUtils.lang(row.name_lang, GlobalI18n.instance.t("account.decor.frameId", row.icon)),
                icon: GameAssetPathUtils.border(row.icon)!,
                hint: RolePersonalChoiceUtils.lang(row.tips_lang, GlobalI18n.instance.t("account.decor.frameLocked")).replace(/<[^>]+>/g, ""),
                available,
                canActivate: !!ownership && !available && row.active_type === 2 && !!cost.length
                    && cost.every(item => quantity(item.item_type) >= item.item_num),
            };
        }).sort((a, b) => RolePersonalChoiceUtils.portraitOrder(a, b, current));
    }

    /** 复用原装饰顺序，当前使用项在先，已解锁在未解锁之前。 */
    private static portraitOrder(a: RolePortraitChoice, b: RolePortraitChoice, current: number): number {
        return Number(b.id === current) - Number(a.id === current)
            || Number(b.available) - Number(a.available) || a.id - b.id;
    }

    /** 日服累计充值门槛和展示单位沿原表，资格由服务端提供的累计值决定。 */
    public static honors(ownership: RoleDecorationsData | null): readonly RoleHonorChoice[] {
        return ProjectConfigStore.instance.getConfig(GlobalConfig.RolePeerage).map(row => {
            const unlocked = ownership !== null && ownership.totalRecharge >= row.recharge;
            const bonus = RolePersonalChoiceUtils.array<Readonly<Record<string, number>>>(row.ability)
                .map(entry => Object.entries(entry).map(([key, value]) => {
                    const template = RolePersonalChoiceUtils.lang(2140000 + Number(key), GlobalI18n.instance.t("account.decor.stat", key) + ":##p##%");
                    return template.replace("##p##", String(value / 100));
                }).join(" ")).join("  ");
            const progress = ownership === null ? GlobalI18n.instance.t("account.decor.rechargeSync")
                : GlobalI18n.instance.t("account.decor.recharge", ownership.totalRecharge / 100, row.recharge / 100);
            return {
                id: row.level,
                name: GlobalI18n.instance.text("account.decor.honorName." + row.level) ?? row.nick,
                icon: GameAssetPathUtils.ui("role", "setting-identification_spr-" + row.level + "-da"),
                bonus,
                progress,
                unlocked,
            };
        }).sort((a, b) => a.id - b.id);
    }

    /** 形象和英雄展示复用旧英雄格的星级品质色。 */
    public static heroFrame(star: number): string {
        const quality = star >= 10 ? 5 : star >= 5 ? 4 : star >= 4 ? 3 : star >= 3 ? 2 : star > 0 ? 1 : 0;
        return GameAssetPathUtils.ui("common", "other_rare-" + quality);
    }

    /** 根据原英雄格星段选择金星、进阶星和高星徽章。 */
    public static heroStarMarkers(star: number): { count: number; icon: string } {
        if (star >= 10) {
            return { count: 1, icon: GameAssetPathUtils.sharedControl("backpack_spr-star-bg-2") };
        }
        return {
            count: star <= 5 ? star : star - 5,
            icon: GameAssetPathUtils.ui("common", "other_star-" + (star > 5 ? 1 : 0)),
        };
    }

    /** 旧形象编码用一亿作为星级分界，皮肤 ID 原样保存。 */
    public static imageTab(imageId: number): number {
        const star = Math.floor(imageId / 100_000_000);
        return star >= 10 ? 2 : star >= 6 ? 1 : imageId && !star ? 3 : 0;
    }

    /** 读取旧皮肤图鉴的星段，按星级及模板号倒序，当前形象放到本页首格。 */
    public static images(tab: number, currentId: number): readonly RoleImageChoice[] {
        const config = ProjectConfigStore.instance;
        if (tab === 3) {
            return config.getConfig(GlobalConfig.HeroFashion).map(row => {
                const face = HeroCatalog.find(row.hero_type);
                const name = RolePersonalChoiceUtils.lang(row.fashion_name, row.hero_name || face?.name || String(row.fashion_id));
                return {
                    id: row.fashion_id, name, star: 0, modelId: row.fashion_id,
                    icon: [GameAssetPathUtils.portrait(row.fashion_id), face?.icon, HERO_FACE_FALLBACK]
                        .filter((source): source is string => !!source),
                    condition: GlobalI18n.instance.t("account.decor.ownSkin", name), bonus: "",
                };
            }).sort((a, b) => Number(b.id === currentId) - Number(a.id === currentId) || a.id - b.id);
        }
        const choices: RoleImageChoice[] = [];
        for (const row of RolePersonalChoiceUtils.rows<SkinRow>("skin")) {
            if (config.getConfig(GlobalConfig.HeroType, row.type)?.kind !== 1) {
                continue;
            }
            const limits = RolePersonalChoiceUtils.array<number>(row.star_limit);
            const skins = RolePersonalChoiceUtils.array<number>(row.skin);
            const face = HeroCatalog.find(row.type);
            for (const star of RolePersonalChoiceUtils.array<number>(row.handbook)) {
                const id = star * 100_000_000 + row.type;
                if (RolePersonalChoiceUtils.imageTab(id) !== tab) {
                    continue;
                }
                // 旧资源表以星级上界分段，超过最后一段时仍用最后一个造型。
                const firstLimit = limits.findIndex(limit => star <= limit);
                const index = firstLimit === -1 ? limits.length - 1 : firstLimit;
                const modelId = skins[index] || row.type;
                choices.push({
                    id, name: GlobalI18n.instance.text(config.getConfig(GlobalConfig.Item, row.type)?.name ?? row.type)
                        ?? face?.name ?? String(row.type), star, modelId,
                    icon: [modelId === row.type ? null : GameAssetPathUtils.hero(modelId + 10_000_000), face?.icon, HERO_FACE_FALLBACK]
                        .filter((source): source is string => !!source),
                    condition: GlobalI18n.instance.t("account.decor.unlockStars", star),
                    bonus: RolePersonalChoiceUtils.lang(41273, GlobalI18n.instance.t("account.decor.noStats")),
                });
            }
        }
        return choices.sort((a, b) => Number(b.id === currentId) - Number(a.id === currentId) || b.id - a.id);
    }

    /** 以权威期限覆盖称号目录，永久置顶，其后是有效限时称号。 */
    public static titles(states: readonly OwnedRoleTitleData[] | null, now: number | null): readonly RoleTitleChoice[] {
        const expires = new Map(states?.map(state => [state.idx, state.endTimeSeconds]));
        return ProjectConfigStore.instance.getConfig(GlobalConfig.RoleTitle).map(row => {
            const end = expires.get(row.idx);
            const status = states === null ? "unknown" : end === -1 ? "permanent" : end === undefined ? "locked"
                : end === 0 ? "expired" : now === null ? "unknown" : now <= end ? "active" : "expired";
            const availability = status === "permanent" ? GlobalI18n.instance.t("account.decor.permanent") : status === "active" && now !== null && end !== undefined
                ? GlobalI18n.instance.t("account.decor.remaining", RolePersonalChoiceUtils.duration(end - now)) : status === "expired" ? GlobalI18n.instance.t("account.decor.expired")
                : status === "locked" ? (row.time > 0 ? GlobalI18n.instance.t("account.decor.missingTimed") : GlobalI18n.instance.t("account.decor.missingPermanent")) : GlobalI18n.instance.t("account.decor.waitStatus");
            return {
                id: row.idx, name: GlobalI18n.instance.text("account.decor.titleName." + row.idx) ?? row.name, status, availability,
                tag: row.time > 0 ? GlobalI18n.instance.t("account.decor.timed") : GlobalI18n.instance.t("account.decor.permanent"),
                icon: GameAssetPathUtils.ui("role", "role-title_title" + row.resources_id),
                condition: RolePersonalChoiceUtils.lang(row.remark,
                    RolePersonalChoiceUtils.titleCondition(row.idx, row.jump, row.condition)),
                bonus: RolePersonalChoiceUtils.attributes(row.ability),
                priority: status === "permanent" ? 2 : status === "active" ? 1 : 0,
            } as const;
        }).sort((a, b) => b.priority - a.priority || a.id - b.id);
    }

    /** 旧称号条件为起止名次，来源由旧跳转参数确定；至尊组后半为巅峰决赛。 */
    private static titleCondition(id: number, jump: string, rank: string): string {
        const target = (JSON.parse(jump) as { readonly event_arg: string }).event_arg;
        const source = target === "main_super_stage" && id > 12 ? "account.decor.finals" : RolePersonalChoiceUtils.TITLE_SOURCES[target];
        if (!source) {
            return GlobalI18n.instance.t("account.decor.missingCondition");
        }
        const [first, last] = rank.split("_");
        return GlobalI18n.instance.t("account.decor.rank", GlobalI18n.instance.t(source), first === last || !last ? first : first + "–" + last);
    }

    /** 使用当前语言表读取旧称号和形象的原文案。 */
    private static lang(key: number, fallback: string): string {
        const text = GlobalI18n.instance.text(key);
        return text || fallback;
    }

    /** 根据旧类型编号拼接原属性名称和数值。 */
    private static attributes(value: string): string {
        const rows = RolePersonalChoiceUtils.array<Readonly<Record<string, number>>>(value);
        const attributes: string[] = [];
        for (const row of rows) {
            for (const [key, amount] of Object.entries(row)) {
                const label = RolePersonalChoiceUtils.lang(122000 + Number(key), GlobalI18n.instance.t("account.decor.stat", key));
                attributes.push(label + " +" + amount);
            }
        }
        return attributes.join("  ");
    }

    /** 把服务器剩余秒数转换为称号行显示的天、时、分、秒。 */
    private static duration(seconds: number): string {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor(seconds % 3600 / 60);
        const remainder = seconds % 60;
        return hours >= 24 ? GlobalI18n.instance.t("account.decor.daysHours", Math.floor(hours / 24), hours % 24)
            : hours ? GlobalI18n.instance.t("account.decor.hoursMinutes", hours, minutes) : minutes ? GlobalI18n.instance.t("account.decor.minutesSeconds", minutes, remainder) : GlobalI18n.instance.t("account.decor.seconds", remainder);
    }

    /** 旧导出的数组单元格可能保留 JSON 文本，统一读取不保存副本。 */
    private static array<T>(value: string | readonly T[]): readonly T[] {
        return typeof value === "string" ? JSON.parse(value) as readonly T[] : value;
    }

    /** 读取整包内旧表数据；内容不随窗口重复请求。 */
    private static rows<T>(name: string): readonly T[] {
        return (ProjectConfigStore.instance.getFileByPath("config/" + name) as { readonly rows: readonly T[] }).rows;
    }

}
