/**
 * 女神展示资料：从同源语言表、技能表和资源路径读取头像及说明。
 * 培养状态由服务器交付，本工具不读取网络、不推算可用技能等级或扣费。
 */
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";

export class GoddessPresentationUtils {
    /** 每位女神的原版突破外观编号只有三个连续档。 */
    public static readonly appearanceCount = 3;

    /** 无状态展示工具不需要实例。 */
    private constructor() { }

    /** 返回原版女神名称，旧语言行缺失时保留可识别的编号。 */
    public static displayName(type: number): string {
        return ProjectConfigStore.instance.getConfig(GlobalConfig.Language, 3000000 + type)?.value ?? `女神 ${type}`;
    }

    /** 旧资源文件以女神类型加突破外观序号减一命名。 */
    public static skinType(type: number, appearance: number): number {
        return type + appearance - 1;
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
        return { name: name ?? "技能说明", description: description?.replace(/<[^>]*>/g, "") ?? "技能说明暂不可用" };
    }

    /** 返回以原编号登记的布阵横幅。 */
    public static banner(type: number): string {
        return GameAssetPathUtils.ui("goddess", `fetters-lang_${type}`);
    }

    /** 返回旧版独立女神技能图标，同一技能各等级沿用首图。 */
    public static skillIcon(skillId: number): string {
        return GameAssetPathUtils.ui("vip", `fetters_skill_${skillId}`);
    }
}
