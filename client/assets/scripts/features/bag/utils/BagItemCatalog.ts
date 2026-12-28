/** 背包无状态显示投影：按当前条目直接查询ProjectConfigStore，生成分类、文案与图标。
 * 配置索引只由ProjectConfigStore维护；页面不再创建Catalog或复制整表，不保存角色库存或发起资源加载。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { BagSpiritDetail, BagSpiritSkillDisplay } from "../data/BagUtilityData";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import type { ItemRow } from "../../../game/config/GlobalConfig";
import type { BagTabKind } from "../data/BagTabKind";
import type { BagItemData, BagItemDisplayData, BagListItem, BagSpiritItem, BagTimedItem } from "../data/BagItemData";
import type { GodEquipmentItem } from "../../hero/data/HeroUtilityData";
import { ItemDetailUtils } from "./ItemDetailUtils";

export class BagItemCatalog {
    /** 仅提供静态显示计算，不再创建逐页面配置索引实例。 */
    private constructor() {
    }

    /** 按物品配置定位图标；允许多物品共图，未知格式返回null供页面显示占位。 */
    public static iconSource(row: Pick<ItemRow, "idx" | "icon"> | undefined): string | null {
        if (!row || !Number.isSafeInteger(row.idx) || row.idx <= 0) {
            return null;
        }
        if (typeof row.icon === "string" && row.icon.length > 0) {
            const match = /^(backpack|hero-icon)\/([A-Za-z0-9_-]+)$/.exec(row.icon);
            if (!match) {
                return null;
            }
            return match[1] === "hero-icon" ? GameAssetPathUtils.hero(match[2])
                : GameAssetPathUtils.item(match[2]);
        }
        return GameAssetPathUtils.item(row.idx);
    }


    /**
     * 普通道具按旧 BackpackData.getItemsByPageSign 的 item.sort 降序排列。
     * 只排序副本，不改变服务器库存；同权重保持输入顺序，旧 Lua 未定义次序。
     * 圣物按旧 BackpackData 的星级降序、同星 relic_type 升序，其他页保留原顺序。
     */
    public static sortForTab<T extends BagItemData>(items: readonly T[], tab: BagTabKind,
        config = ProjectConfigStore.instance): readonly T[] {
        if (tab === "relic") {
            return items.map(item => ({ item, star: config.getConfig(GlobalConfig.Item, item.itemId)?.star ?? 0 }))
                .sort((a, b) => b.star - a.star || a.item.itemId - b.item.itemId)
                .map(entry => entry.item);
        }
        if (tab !== "item") {
            return items;
        }
        return items.map((item, index) => ({ item, index, weight: config.getConfig(GlobalConfig.Item, item.itemId)?.sort ?? 0 }))
            .sort((a, b) => b.weight - a.weight || a.index - b.index)
            .map(entry => entry.item);
    }

    /** 收到圣龙状态前，已入库的圣物仍可从独立页签访问。 */
    public static hasRelic(items: readonly BagItemData[], config = ProjectConfigStore.instance): boolean {
        return items.some(item => this.category(config.getConfig(GlobalConfig.Item, item.itemId)) === "relic");
    }

    /** 合并显示投影而非库存：期限与精灵每件一格，精灵只放精灵页，已过期只隐藏不删除Model。 */
    public static list(items: readonly BagItemData[], timedItems: readonly BagTimedItem[], tab: BagTabKind, now: number | null,
        spiritItems: readonly BagSpiritItem[] = [], config = ProjectConfigStore.instance): readonly BagListItem[] {
        const rows: BagListItem[] = items.filter(item => {
            const row = config.getConfig(GlobalConfig.Item, item.itemId);
            return row?.place !== 0 && this.category(row) === tab;
        }).map(item => ({ ...item, key: "stack:" + (item.instanceId || item.itemId) }));
        if (tab === "item" && now !== null) {
            for (const item of timedItems) {
                const rule = config.getConfig(GlobalConfig.TimeLimitItem, item.itemId);
                if (!rule || !Number.isSafeInteger(rule.valid_time) || rule.valid_time <= 0
                    || !config.getConfig(GlobalConfig.Item, item.itemId)) {
                    throw new Error("期限道具缺少有效配置：" + item.itemId);
                }
                if (item.expiresAtSeconds > now) {
                    rows.push({ itemId: item.itemId, instanceId: item.instanceId, quantity: 1,
                        key: "timed:" + item.instanceId, expiresAtSeconds: item.expiresAtSeconds });
                }
            }
        }
        if (tab === "spirit") {
            for (const spirit of spiritItems) {
                rows.push({ itemId: spirit.itemId, instanceId: spirit.instanceId, quantity: 1,
                    key: "spirit:" + spirit.instanceId, spirit });
            }
        }
        return this.sortForTab(rows, tab, config);
    }

    /** 只展示未穿戴神装，沿旧背包的物品排序权重排列，同权重使用持久实例 ID 固定顺序。 */
    public static godEquipmentList(items: readonly GodEquipmentItem[], config = ProjectConfigStore.instance): BagListItem[] {
        return items.filter(item => item.heroId === undefined).map(item => ({
            item,
            sort: config.getConfig(GlobalConfig.Item, item.templateId)?.sort ?? 0,
        })).sort((left, right) => right.sort - left.sort || left.item.instanceId.localeCompare(right.item.instanceId))
            .map(({ item }) => ({
                itemId: item.templateId, quantity: 1, instanceId: item.instanceId,
                key: "god:" + item.instanceId, godEquipment: item,
            }));
    }

    /** 神装与通用物品使用同一个图标配置，品质框取独立实例或预览的品质。 */
    public static godEquipmentFace(item: Pick<GodEquipmentItem, "templateId" | "quality">): BagItemDisplayData {
        return {
            ...this.face(item.templateId, 1),
            category: "godEquip",
            frame: GameAssetPathUtils.qualityFrame(item.quality),
        };
    }

    /** 按服务端给定的全部技能槽生成精灵详情，配置缺失只影响该条显示。 */
    public static spiritDetail(spirit: BagSpiritItem, config = ProjectConfigStore.instance): BagSpiritDetail {
        const face = this.face(spirit.itemId, 1, config);
        const display = config.getConfig(GlobalConfig.SpiritDisplay, spirit.itemId);
        const ability = display?.abilities.find(row => row.id === spirit.abilityId);
        const i18n = GlobalI18n.instance;
        if (!ability) {
            GlobalLog.shared.warnOnce("MODULE", "BagItemCatalog", "SPIRIT_ABILITY:" + spirit.itemId + ":" + spirit.abilityId,
                "精灵特性显示配置缺失：itemId=" + spirit.itemId + "，abilityId=" + spirit.abilityId);
        }
        return {
            face,
            attributeName: (ability && (i18n.text(2150000 + ability.attributeId) ?? ability.name)) || i18n.t("bag.attributeMissing", spirit.abilityId),
            attributeValue: ability ? String(ability.value) : "—",
            attributeIcon: ability ? GameAssetPathUtils.attributeIcon(ability.attributeId) : null,
            skills: spirit.skills.map(assigned => {
                const skill = display?.skills.find(row => row.skillId === assigned.skillId && row.level === assigned.level);
                if (!skill) {
                    GlobalLog.shared.warnOnce("MODULE", "BagItemCatalog", "SPIRIT_SKILL:" + spirit.itemId + ":"
                        + assigned.skillId + ":" + assigned.level, "精灵技能显示配置缺失：itemId=" + spirit.itemId
                        + "，skillId=" + assigned.skillId + "，level=" + assigned.level);
                }
                // 日语沿 heroskill 的真实技能等级取文案；缺词条时使用当前语言的缺失提示。
                const useProjection = !i18n.locale || i18n.locale === "zh-Hans";
                const localized = skill && !useProjection ? config.getConfig(GlobalConfig.HeroSkill)
                    .find(row => row.type === skill.skillId && row.level === skill.level) : undefined;
                const icon = skill && /^skill-icon\/(\d+)$/.exec(skill.icon);
                return {
                    level: assigned.level,
                    name: (useProjection ? skill?.name : localized && i18n.text(localized.lan_name)) || i18n.t("bag.skillMissing"),
                    description: BagItemCatalog.plainText((useProjection ? skill?.description : localized && i18n.text(localized.lan_describe))
                        || i18n.t("bag.noSkillDescription", assigned.skillId, assigned.level)),
                    icon: icon ? GameAssetPathUtils.skill(Number(icon[1])) : null,
                };
            }),
            canCombine: (display?.combineTarget ?? 0) > 0,
        };
    }

    /** 按真实技能等级生成详情标题；技能等级使用双方语言通用的 Lv.。 */
    public static spiritSkillTitle(skill: BagSpiritSkillDisplay): string {
        return skill.name + " Lv." + skill.level;
    }

    /** 为只读文本用途复用同一精灵投影，库存入口由 SpiritInfoView 分区展示。 */
    public static spiritFace(spirit: BagSpiritItem, config = ProjectConfigStore.instance): BagItemDisplayData {
        const detail = this.spiritDetail(spirit, config);
        const trait = GlobalI18n.instance.t("bag.trait", detail.attributeName, detail.attributeValue);
        const skillLines = detail.skills.map(skill => this.spiritSkillTitle(skill) + "  " + skill.description);
        const body = [trait, ...skillLines].join("\n");
        return { ...detail.face, body, richBody: ItemDetailUtils.richText(body) };
    }

    /** 取旧说明的纯文本版本，br和配置转义换行保留；颜色版本由同一ItemDetailUtils转换。 */
    private static plainText(value: string): string {
        return value.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<[^>]+>/g, "").replace(/\\n/g, "\n");
    }

    /** 按place决定分类、按mode附加碎片外观；数量语义由格子所属入口控制，缺图使用已有占位图。 */
    public static face(id: number, quantity: number, config = ProjectConfigStore.instance): BagItemDisplayData {
        const row = config.getConfig(GlobalConfig.Item, id);
        const place = row?.place;
        const category = this.category(row);
        const name = row?.name === undefined ? GlobalI18n.instance.t("bag.unknownItem", id)
            : config.getConfig(GlobalConfig.Language, Number(row.name))?.value || GlobalI18n.instance.t("bag.unknownItem", id);
        const icon = BagItemCatalog.iconSource(row) || GameAssetPathUtils.sharedControl("backpack_spr-default");
        const rare = typeof row?.rare_mark === "number" ? Math.min(6, Math.max(0, row.rare_mark)) : 0;
        const originalDescription = row?.content === undefined ? GlobalI18n.instance.t("bag.noConfiguredDescription")
            : config.getConfig(GlobalConfig.Language, Number(row.content))?.value || GlobalI18n.instance.t("bag.noConfiguredDescription");
        const description = BagItemCatalog.plainText(originalDescription);
        const shard = row ? ItemDetailUtils.piece(row) : null;
        return {
            title: name,
            typeLine: GlobalI18n.instance.t("bag.quantity", quantity),
            body: description,
            richBody: ItemDetailUtils.richText(originalDescription),
            icon,
            fallback: GameAssetPathUtils.sharedControl("backpack_spr-default"),
            frame: GameAssetPathUtils.qualityFrame(rare),
            category,
            hiddenInBag: place === 0,
            ...(category === "relic" ? { relicStars: row?.star } : {}),
            ...(shard ? { shard } : {})
        };
    }

    /** 将旧物品place转成背包页签；未知类型沿用普通道具分类，不创建分类索引。 */
    private static category(row: ItemRow | undefined): BagTabKind {
        const place = row?.place;
        if (place === 7 && row?.mode === 15) {
            return "relic";
        }
        return place === 1 ? "equip" : place === 3 ? "shard" : place === 4 ? "spirit" : "item";
    }
}
