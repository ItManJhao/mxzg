/** 战报编排。前台表现和后台时钟共用同一份毫秒表，命中与抢跑不改变服务器事件顺序。 */
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import type { BattleReplayStep, ParsedBattleReplayData } from "../data/BattleUtilityData";

export type ComicAction = "skill1" | "skill3" | "attack" | "passive";

export interface ComicCast {
    readonly id: number;
    readonly source: number;
    readonly action: ComicAction | "dragon" | "goddess";
    readonly start: number;
    readonly hit: number;
    readonly release: number;
    readonly end: number;
    readonly targets: readonly number[];
    readonly nameKey?: number;
}

export interface ComicTimeline {
    readonly times: readonly number[];
    readonly casts: ReadonlyMap<number, ComicCast>;
    readonly duration: number;
}

export class ComicBattleTimelineUtils {
    private constructor() {}

    /** 按冻结场景区分守军和玩家对抗，世界首领本身不算掠夺。 */
    public static versus(scenario: string): boolean {
        return /^(?:arena|guild-war|world-boss-plunder):/.test(scenario);
    }

    /** 技能编号用 herotype 四槽比对，追击、反击和普攻沿用真实攻击类型。 */
    public static action(step: BattleReplayStep, hero?: { skill_1?: number; skill_3?: number; skill_5?: number },
        active?: number): ComicAction {
        if (step.skillType === 2 || hero?.skill_5 === step.configId || active === 2) {
            return "attack";
        }
        if (active === 0 || active === 3) {
            return "passive";
        }
        if (hero?.skill_1 === step.configId) {
            return "skill1";
        }
        if (hero?.skill_3 === step.configId) {
            return "skill3";
        }
        return "passive";
    }

    /** 时间均为 1X 的毫秒数。尾段仅保留退场动效，下一行动不用等它。 */
    public static timing(action: ComicCast["action"], group: boolean) {
        switch (action) {
            // 旧演出在 1 秒吐息，2.4 秒交给下一位。无论是否加载到骨架，战报时钟一致。
            case "dragon": return { hit: 1000, release: 2400, end: 2400 };
            // 公会战原施法为飞入 300ms、停留 800ms、飞出 300ms。
            case "goddess": return { hit: 300, release: 1400, end: 1400 };
            case "skill1": return { hit: 950, release: group ? 1950 : 1650, end: group ? 2800 : 2400 };
            case "skill3": return { hit: 400, release: group ? 1300 : 1150, end: 1700 };
            case "attack": return { hit: 250, release: 500, end: 800 };
            case "passive": return { hit: 0, release: 0, end: 600 };
        }
    }

    /** 服务端已校验起止配对。同一施法的表现并行，多段同目标的数值保留段间距。 */
    public static plan(report: ParsedBattleReplayData): ComicTimeline {
        const store = ProjectConfigStore.instance;
        const skills = store.status(GlobalConfig.HeroSkill).state === "ready" ? store.getConfig(GlobalConfig.HeroSkill) : [];
        const heroes = store.status(GlobalConfig.HeroType).state === "ready";
        const times: number[] = [];
        const casts = new Map<number, ComicCast>();
        const { steps } = report;
        let cursor = 0;
        let end = 0;
        for (let i = 0; i < steps.length; i++) {
            const step = steps[i];
            if (step.kind !== "skill.begin") {
                if (step.kind === "round.ready") {
                    cursor += (step.readySeconds ?? 0.3) * 1000;
                } else if (step.actualHpChange != null || ["damage", "recovery", "revival"].includes(step.kind)) {
                    cursor += 350;
                }
                times.push(cursor);
                continue;
            }
            const actor = report.units.find(row => row.unitId === step.sourceId);
            const hero = heroes && actor ? store.getConfig(GlobalConfig.HeroType, actor.templateId) : undefined;
            const skill = skills.find(row => row.type === step.configId && row.level === step.skillLevel);
            const dragon = report.dragons?.find(row => row.unitId === step.sourceId);
            // 只有经过战报校验的真实女神技能才占用时间，普通场的展示快照不排演出。
            const goddess = report.goddesses?.some(row => row.unitId === step.sourceId);
            const action = dragon ? "dragon" : goddess ? "goddess" : this.action(step, hero, skill?.active_type);
            const damage = new Set<number>();
            const healing = new Set<number>();
            const statuses = new Set<number>();
            const id = i;
            times.push(cursor);
            while (++i < steps.length && steps[i].kind !== "skill.end") {
                const row = steps[i];
                if (row.kind === "damage") {
                    damage.add(row.targetId);
                } else if (row.kind === "recovery" || row.kind === "revival") {
                    healing.add(row.targetId);
                } else if (row.kind === "buff.upsert") {
                    statuses.add(row.targetId);
                }
            }
            // 自增益、吸血和反伤不把单体主动技升级为群攻。
            if (damage.size > 1) {
                damage.delete(step.sourceId);
            }
            // 龙技锚点只决定镜头，可能与真实目标完全不同，甚至只有 Buff 或空施法。
            if (dragon) {
                healing.forEach(id => damage.add(id));
                statuses.forEach(id => damage.add(id));
            }
            const targets = damage.size ? damage : healing.size ? healing : statuses;
            if (!dragon && !targets.size) {
                targets.add(step.targetId);
            }
            const timing = this.timing(action, targets.size > 1);
            const hit = cursor + timing.hit;
            const release = cursor + timing.release;
            const cast: ComicCast = { id, source: step.sourceId, action, start: cursor, hit, release,
                end: cursor + timing.end, targets: Array.from(targets), nameKey: skill?.lan_name };
            casts.set(id, cast);
            const counts = new Map<number, number>();
            let at = hit;
            for (let j = id + 1; j < i; j++) {
                const row = steps[j];
                if (row.actualHpChange != null) {
                    const n = counts.get(row.targetId) ?? 0;
                    counts.set(row.targetId, n + 1);
                    at = Math.max(at, Math.min(release, hit + n * 95));
                }
                times.push(at);
            }
            times.push(release);
            cursor = release;
            end = Math.max(end, cast.end);
        }
        return { times, casts, duration: Math.max(cursor, end) };
    }
}
