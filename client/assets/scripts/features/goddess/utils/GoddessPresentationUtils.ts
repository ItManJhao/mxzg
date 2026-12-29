/**
 * 女神展示资料：从同源语言表、技能表和资源路径读取头像及说明。
 * 培养状态由服务器交付，本工具不读取网络、不推算可用技能等级或扣费。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import type { GoddessAttribute, GuildWarGoddess } from "../../../game/protocol/Protocol";
import { HeroGodEquipmentUtils } from "../../hero/utils/HeroGodEquipmentUtils";

export class GoddessPresentationUtils {
    /** 洗炼与神装共用属性名及数值模板，速度为整数，百分比按万分比换算。 */
    public static washText(attribute: GoddessAttribute): string {
        return HeroGodEquipmentUtils.attributeText({ attributes: [{ type: attribute.attrId, value: attribute.value }] });
    }

    /** 每位女神的原版突破外观编号只有三个连续档。 */
    public static readonly appearanceCount = 3;

    /** 无状态展示工具不需要实例。 */
    private constructor() { }

    /** 返回原版女神名称，旧语言行缺失时保留可识别的编号。 */
    public static displayName(type: number): string {
        return ProjectConfigStore.instance.getConfig(GlobalConfig.Language, 3000000 + type)?.value ?? GlobalI18n.instance.t("goddess.unknown", type);
    }

    /** 只解析调用方交付的外观。没有穿戴时按原女神突破档寻址，绝不向当前角色借历史穿戴。 */
    public static skinType(type: number, appearance: number, fashionId?: number): number {
        return fashionId || type + appearance - 1;
    }

    /** 三张幻化方头像跟随女神包，未穿戴仍用同一突破档的原头像。 */
    public static portrait(type: number, appearance: number, fashionId?: number): string | null {
        return fashionId ? GameAssetPathUtils.ui("goddess", "fashion-" + fashionId)
            : GameAssetPathUtils.portrait(this.skinType(type, appearance));
    }

    /** 公会战预取和施法共用报名时冻结的骨架编号。 */
    public static frozenStem(goddess: GuildWarGoddess): string {
        return String(this.skinType(goddess.type, goddess.skin, goddess.fashionId));
    }

    /** 读取当前技能等级的名称和说明；未拥有时预览实际第一级。 */
    public static skill(skillId: number, level: number): Readonly<{ name: string; description: string }> {
        const config = ProjectConfigStore.instance;
        const row = config.getConfig(GlobalConfig.HeroSkill).find(skill => skill.type === skillId
            && skill.level === Math.max(1, level));
        const name = row ? config.getConfig(GlobalConfig.Language, row.lan_name)?.value : null;
        const description = row ? config.getConfig(GlobalConfig.Language, row.lan_describe)?.value : null;
        if (!name || !description) {
            GlobalLog.shared.warnOnce("MODULE", "GoddessPresentationUtils", `SKILL_DISPLAY_MISSING:${skillId}:${level}`,
                `缺少女神技能展示配置：技能=${skillId}，等级=${level}`);
        }
        return {
            name: name ?? GlobalI18n.instance.t("goddess.skillInfo"),
            description: description?.replace(/<[^>]*>/g, "") ?? GlobalI18n.instance.t("goddess.skillUnavailable"),
        };
    }

    /** 返回培养页与 VIP 共用的独立女神名牌。 */
    public static nameplate(type: number): string {
        return GameAssetPathUtils.ui("vip", `fetters-lang_fetter-${type}`);
    }

    /** 返回以原编号登记的布阵横幅。 */
    public static banner(type: number): string {
        return GameAssetPathUtils.ui("goddess", `fetters-lang_${type}`);
    }

    /** 返回旧版独立女神技能图标，同一技能各等级沿用首图。 */
    public static skillIcon(skillId: number): string {
        return GameAssetPathUtils.goddessSkill(skillId);
    }
}
