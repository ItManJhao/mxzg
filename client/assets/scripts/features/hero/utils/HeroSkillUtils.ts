/**
 * 英雄技能工具：依据服务器星级、强化阶段和进化数据生成四槽只读展示。
 * 由英雄详情及技能窗口调用；不请求网络、不修改资产。缺少展示行时返回明确缺失状态。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { HeroSkillFaceData } from "../data/HeroUtilityData";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import type { OwnedHeroData } from "../data/HeroSnapshotData";


/** 无状态的英雄技能配置读取及文案工具；不持有角色或会话。 */
export class HeroSkillUtils {
    /** 纯工具类不允许创建实例。 */
    private constructor() { }

    /** 读取实例或法阵预览的四个技能槽；展示配置缺失时返回不可打开的占位。 */
    public static present<T extends Pick<OwnedHeroData, "templateId" | "star" | "stage" | "evolution">>(hero: T,
        config: ProjectConfigStore = ProjectConfigStore.instance): readonly HeroSkillFaceData[] {
        const template = config.requireConfig(GlobalConfig.HeroType, hero.templateId);
        const stage = hero.stage === undefined ? null : config.requireConfig(GlobalConfig.HeroUpgrade, hero.stage);
        const star = hero.stage !== undefined && hero.stage < hero.star && hero.star <= 5 ? hero.stage + 1 : hero.star;
        const rank = config.requireConfig(GlobalConfig.HeroStar, star);
        const levels = [rank.skill1, rank.skill2, rank.skill3, rank.skill4];
        const enabled = stage ? [stage.skill1, stage.skill2, stage.skill3, stage.skill4] : null;
        const ids = [template.skill_1, template.skill_2, template.skill_3, template.skill_4];
        return Object.freeze(ids.map((id, slot): HeroSkillFaceData => {
            if (!id) {
                return Object.freeze({ slot, id: 0, available: true, level: 0, unlockStage: null, name: "", description: "", icon: null });
            }
            let level = enabled ? (enabled[slot] === 0 ? 0 : levels[slot]) : null;
            const evolved = hero.evolution?.skill;
            if (level !== null && level > 0 && evolved?.skillId === id) {
                level = Math.max(level, evolved.level);
            }
            const previewLevel = Math.max(1, level ?? 1);
            const row = config.getConfig(GlobalConfig.HeroSkill).find(row => row.type === id && row.level === previewLevel);
            const name = row ? this.skillText(config, row.lan_name) : null;
            const description = row ? this.skillText(config, row.lan_describe) : null;
            const available = name !== null && description !== null;
            if (!available) {
                GlobalLog.shared.warnOnce("MODULE", "HeroSkillUtils", "SKILL_DISPLAY_MISSING:" + id + ":" + previewLevel,
                    "缺少英雄技能展示配置：技能=" + id + "，等级=" + previewLevel + "；已禁用技能说明入口");
            }
            const unlock = config.getConfig(GlobalConfig.HeroUpgrade)
                .filter(row => [row.skill1, row.skill2, row.skill3, row.skill4][slot] > 0)
                .reduce((min, row) => Math.min(min, row.grade), Infinity);
            return Object.freeze({
                slot, id, available, level, unlockStage: Number.isFinite(unlock) ? unlock : null,
                name: name ?? GlobalI18n.instance.t("hero.detail.skillConfigMissing"), description: description ?? GlobalI18n.instance.t("hero.detail.skillDescriptionMissing"), icon: GameAssetPathUtils.skill(id) || null
            });
        }));
    }

    /** 区分配置缺失、尚未同步、锁定以及已解锁等级。 */
    public static status(skill: HeroSkillFaceData): string {
        if (!skill.available) {
            return GlobalI18n.instance.t("hero.detail.skillStatusMissing");
        }
        return skill.level === null ? GlobalI18n.instance.t("hero.detail.pendingSync") : skill.level > 0 ? "Lv." + skill.level
            : skill.unlockStage === null ? GlobalI18n.instance.t("hero.detail.skillLocked") : GlobalI18n.instance.t("hero.detail.skillUnlockStage", skill.unlockStage);
    }

    /** 展示语言允许明确缺失；不伪造有效配置或将 undefined 输出到界面。 */
    private static skillText(config: ProjectConfigStore, id: number): string | null {
        const value = config.getConfig(GlobalConfig.Language, id)?.value;
        return typeof value === "string" && value.trim() ? value : null;
    }
}
