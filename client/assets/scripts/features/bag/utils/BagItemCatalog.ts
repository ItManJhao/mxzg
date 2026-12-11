/** 背包无状态显示投影：按当前条目直接查询ProjectConfigStore，生成分类、文案与图标。
 * 配置索引只由ProjectConfigStore维护；页面不再创建Catalog或复制整表，不保存角色库存或发起资源加载。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { BagSpiritDetail } from "../data/BagUtilityData";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import type { ItemRow } from "../../../game/config/GlobalConfig";
import type { BagTabKind } from "../data/BagTabKind";
import type { BagItemData, BagItemDisplayData, BagListItem, BagSpiritItem, BagTimedItem } from "../data/BagItemData";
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
            return match[1] === "hero-icon" ? "hero/ui/hero-icon_" + match[2]
                : GameAssetPathUtils.item(match[2]);
        }
        return GameAssetPathUtils.item(row.idx);
    }


    /**
     * 普通道具按旧 BackpackData.getItemsByPageSign 的 item.sort 降序排列。
     * 只排序副本，不改变服务器库存；同权重保持输入顺序，旧 Lua 未定义次序。
     * 其他分类需要各自的实例/装备数据，暂保留原顺序，不能套用道具规则。
     */
    public static sortForTab<T extends BagItemData>(items: readonly T[], tab: BagTabKind,
        config = ProjectConfigStore.instance): readonly T[] {
        if (tab !== "item") {
            return items;
        }
        return items.map((item, index) => ({ item, index, weight: config.getConfig(GlobalConfig.Item, item.itemId)?.sort ?? 0 }))
            .sort((a, b) => b.weight - a.weight || a.index - b.index)
            .map(entry => entry.item);
    }

    /** 合并显示投影而非库存：期限与精灵每件一格，精灵只放精灵页，已过期只隐藏不删除Model。 */
    public static list(items: readonly BagItemData[], timedItems: readonly BagTimedItem[], tab: BagTabKind, now: number | null,
        spiritItems: readonly BagSpiritItem[] = [], config = ProjectConfigStore.instance): readonly BagListItem[] {
        const rows: BagListItem[] = items.filter(item => {
            const row = config.getConfig(GlobalConfig.Item, item.itemId);
            return row?.place !== 0 && this.category(row?.place) === tab;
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

    /** 详情显示真实特性和首槽技能，零技能实例的技能区保留空文案。 */
    public static spiritDetail(spirit: BagSpiritItem, config = ProjectConfigStore.instance): BagSpiritDetail {
        const face = this.face(spirit.itemId, 1, config);
        const display = config.getConfig(GlobalConfig.SpiritDisplay, spirit.itemId);
        const ability = display?.abilities.find(row => row.id === spirit.abilityId);
        const assigned = spirit.skills[0];
        const skill = assigned && display?.skills.find(row => row.skillId === assigned.skillId && row.level === assigned.level);
        if (!ability || (assigned && !skill)) {
            GlobalLog.shared.warnOnce("MODULE", "BagItemCatalog", "SPIRIT_DISPLAY_MISSING:" + spirit.itemId + ":"
                + spirit.abilityId + ":" + (assigned?.skillId ?? "") + ":" + (assigned?.level ?? ""),
            "精灵显示配置缺失：itemId=" + spirit.itemId + "，abilityId=" + spirit.abilityId
                + "，skillId=" + (assigned?.skillId ?? "") + "，level=" + (assigned?.level ?? "") + "；保留真实实例，只显示缺失提示");
        }
        const i18n = GlobalI18n.instance;
        // 旧精灵投影只保存简中成品。外语详情沿 heroskill 的真实技能和等级读取语言键。
        const skillText = skill && i18n.locale && i18n.locale !== "zh-Hans"
            ? config.getConfig(GlobalConfig.HeroSkill).find(row => row.type === skill.skillId && row.level === skill.level)
            : undefined;
        const icon = skill && /^skill-icon\/(\d+)$/.exec(skill.icon);
        return {
            face,
            attributeName: (ability && (i18n.text(2150000 + ability.attributeId) ?? ability.name)) || GlobalI18n.instance.t("bag.attributeMissing", spirit.abilityId),
            attributeValue: ability ? String(ability.value) : "—",
            attributeIcon: ability ? GameAssetPathUtils.ui("bag", "backpack-info_spr-attr-" + ability.attributeId) : null,
            skillName: assigned ? (skillText && i18n.text(skillText.lan_name)) || skill?.name || i18n.t("bag.skillMissing") : "",
            skillDescription: skill ? BagItemCatalog.plainText((skillText && i18n.text(skillText.lan_describe)) || skill.description)
                : assigned ? i18n.t("bag.noSkillDescription", assigned.skillId, assigned.level) : "",
            skillIcon: icon ? GameAssetPathUtils.skill(Number(icon[1])) : null,
        };
    }

    /** 为只读文本用途复用同一精灵投影；实际库存入口由SpiritInfoView展示，不另维护技能映射。 */
    public static spiritFace(spirit: BagSpiritItem, config = ProjectConfigStore.instance): BagItemDisplayData {
        const detail = this.spiritDetail(spirit, config);
        const trait = GlobalI18n.instance.t("bag.trait", detail.attributeName, detail.attributeValue);
        const skill = spirit.skills[0];
        const body = skill ? trait + "\n" + detail.skillName + " Lv." + skill.level + "：" + detail.skillDescription : trait;
        return {
            ...detail.face,
            body,
            richBody: ItemDetailUtils.richText(body),
        };
    }

    /** 取旧说明的纯文本版本，br和配置转义换行保留；颜色版本由同一ItemDetailUtils转换。 */
    private static plainText(value: string): string {
        return value.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<[^>]+>/g, "").replace(/\\n/g, "\n");
    }

    /** 按place决定分类、按mode附加碎片外观；数量语义由格子所属入口控制，缺图使用已有占位图。 */
    public static face(id: number, quantity: number, config = ProjectConfigStore.instance): BagItemDisplayData {
        const row = config.getConfig(GlobalConfig.Item, id);
        const place = row?.place;
        const category = this.category(place);
        const name = row?.name === undefined ? GlobalI18n.instance.t("bag.unknownItem", id)
            : config.getConfig(GlobalConfig.Language, Number(row.name))?.value || GlobalI18n.instance.t("bag.unknownItem", id);
        const icon = BagItemCatalog.iconSource(row) || GameAssetPathUtils.ui("common", "backpack_spr-default");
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
            fallback: GameAssetPathUtils.ui("common", "backpack_spr-default"),
            frame: GameAssetPathUtils.qualityFrame(rare),
            category,
            hiddenInBag: place === 0,
            ...(shard ? { shard } : {})
        };
    }

    /** 将旧物品place转成背包页签；未知类型沿用普通道具分类，不创建分类索引。 */
    private static category(place: number | undefined): BagTabKind {
        return place === 1 ? "equip" : place === 3 ? "shard" : place === 4 ? "spirit" : "item";
    }
}
