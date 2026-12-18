/**
 * 技能演示目录：从唯一ProjectConfigStore列出英雄技能，从真实战报的出手事件识别精确等级。
 * 由开发技能窗使用，不维护人工完成清单；可解析演示不代表玩法或视觉已经验收。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { SkillAuditEntry, SkillAuditEvidenceData } from "../data/BattleUtilityData";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { BattleAttackUtils } from "./BattleAttackUtils";
import { BattleReplayUtils } from "./BattleReplayUtils";

/** 当前播放器消费的同源Buff字段，不另存配置映射。 */
interface AuditBuffRow {
    /** 原Buff配置主键。 */
    readonly idx: number;
    /** 原动作或数值效果类型。 */
    readonly type: number;
    /** 原动作参数JSON。 */
    readonly ani_base: string;
    /** 原序列帧声明JSON。 */
    readonly file: string;
    /** 原音效声明JSON。 */
    readonly sound: string;
    /** 原60帧制延迟。 */
    readonly delay: number;
    /** 原暗屏标记。 */
    readonly dimly: number;
}

export class SkillAuditUtils {
    /** 同一份只读配置在批量预检中共用索引，切换配置后旧表可随引用释放。 */
    private static readonly buffIndexes = new WeakMap<readonly AuditBuffRow[], Map<number, AuditBuffRow>>();

    /** 无状态配置与战报查询工具禁止实例化。 */
    private constructor() {}

    /**
     * 完整校验真实战报及本场动作，再提取实际出手的英雄/技能/等级。
     * 战报步骤和单位身份取自同一次校验，并按旧类型核对自体重生与队友复活配置。存在不支持的动作时由开发目录记录失败。
     */
    public static inspectReplay(fixture: string, bytes: Uint8Array,
        config = ProjectConfigStore.instance): readonly SkillAuditEvidenceData[] {
        if (!/^[a-z0-9-]+\.pb$/.test(fixture)) {
            throw new Error("演示战报文件名无效");
        }
        const { steps, units, goddesses } = BattleReplayUtils.parse(bytes);
        const rows = (config.getFileByPath("config/buff") as { rows: readonly AuditBuffRow[] }).rows;
        let buffs = this.buffIndexes.get(rows);
        if (!buffs) {
            buffs = new Map(rows.map(row => [row.idx, row]));
            this.buffIndexes.set(rows, buffs);
        }
        for (const step of steps) {
            if (!["presentation", "buff.upsert", "damage", "recovery", "revival"].includes(step.kind)) {
                continue;
            }
            const row = buffs.get(step.configId);
            if (!row) {
                throw new Error("演示缺少战斗配置：" + step.configId);
            }
            if (step.kind === "revival" && row.type !== (BattleReplayUtils.isSelfRebirthBuff(step.configId) ? 150 : 154)) {
                throw new Error("演示复活类型不符：" + step.configId);
            }
            if (step.kind === "presentation") {
                for (const action of BattleAttackUtils.legacyActions(row)) {
                    BattleAttackUtils.plan(action);
                }
            } else if (step.kind === "damage" && row.type === 100) {
                BattleAttackUtils.damageSounds(row);
            }
        }
        const evidence = new Map<string, SkillAuditEvidenceData>();
        for (const step of steps) {
            if (step.kind !== "skill.begin" || goddesses.some(goddess => goddess.unitId === step.sourceId)) {
                continue;
            }
            const heroId = units.find(unit => unit.unitId === step.sourceId)!.templateId;
            const level = step.skillLevel!;
            const entry = { heroId, skillId: step.configId, level, fixture };
            evidence.set(heroId + ":" + step.configId + ":" + level, entry);
        }
        return Array.from(evidence.values());
    }

    /**
     * 从已安装配置列出英雄全部技能等级，按真实出手证据自动匹配演示。
     * 未出现的被动只说明需要触发场景，不从资源存在或其他等级推定完成。
     */
    public static skills(heroId: number, evidence: readonly SkillAuditEvidenceData[] = [],
        config = ProjectConfigStore.instance): readonly SkillAuditEntry[] {
        const hero = config.requireConfig(GlobalConfig.HeroType, heroId);
        const ids = [hero.skill_5, hero.skill_1, hero.skill_2, hero.skill_3, hero.skill_4];
        const rows = config.getConfig(GlobalConfig.HeroSkill);
        const text = (id: number) => String(config.getConfig(GlobalConfig.Language, id)?.value || "");
        const demos = evidence.filter(value => value.heroId === heroId);
        return ids.filter((id): id is number => id !== undefined && id > 0)
            .reduce<SkillAuditEntry[]>((result, id) => result.concat(rows.filter(row => row.type === id)
                .sort((a, b) => a.level - b.level).map(row => {
                    const demo = demos.find(value => value.skillId === id && value.level === row.level);
                    const passive = row.active_type !== 1 && row.active_type !== 2;
                    return {
                        id,
                        level: row.level,
                        activeType: row.active_type ?? 0,
                        name: text(row.lan_name).replace(/<[^>]*>/g, "") || (row.active_type === 2 ? GlobalI18n.instance.t("battle.normalAttack") : String(id)),
                        description: text(row.lan_describe).replace(/<[^>]*>/g, ""),
                        status: demo ? GlobalI18n.instance.t("battle.auditHasDemo") : passive ? GlobalI18n.instance.t("battle.auditNeedsScene") : GlobalI18n.instance.t("battle.auditNoDemo"),
                        reason: demo ? GlobalI18n.instance.t("battle.auditRecorded")
                            : passive ? GlobalI18n.instance.t("battle.auditPassive")
                                : GlobalI18n.instance.t("battle.auditNotRecorded"),
                        fixture: demo?.fixture || null,
                    };
                })), []);
    }
}
