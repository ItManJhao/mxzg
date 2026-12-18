/** 从战报中已验证的监听、伤害和效果实例恢复追加行动。普通受击队列只在当前阶段有效。 */
import {
    REPLAY_BETRAYAL, REPLAY_COUNTERS, REPLAY_LINKS, REPLAY_NORMAL_ATTACKS,
    REPLAY_PERIODIC, REPLAY_REFLECTION, REPLAY_REVIVAL,
} from "../../../game/config/BattleLegacyActions.generated";
import type { BattleReplayUnitData } from "../data/BattleUtilityData";

type Link = typeof REPLAY_LINKS[number];
type Cast = { sourceId: number; targetId: number; configId: number; skillLevel: number; skillType: number };
type Action = { sourceId: number; targetId: number; link?: Link };

const linkedSkills = new Set(Object.values(REPLAY_LINKS).map(link => link[0]));
const forms = new Map(Object.values(REPLAY_LINKS).filter(link => link[2]).map(link => [link[2], link]));

export class BattleReplayQueue {
    private readonly listeners = new Map<number, { key: string; link: Link; expires: number }>();
    private readonly fallen = new Set<number>();
    private readonly deferred = new Map<number, Link>();
    private readonly pending: Action[] = [];
    private readonly hit = new Set<number>();
    private readonly effects = new Map<string, { source: number; target: number; id: number; round: number; expires: number }>();
    private thresholdKey: string | null = null;
    private round = 0;
    private readonly eligible = new Set<number>();
    private readonly roster: Map<number, BattleReplayUnitData>;
    private phase = 0;
    private changing: { key: string; periodic: boolean } | null = null;

    public constructor(units: readonly BattleReplayUnitData[], private readonly hp: ReadonlyMap<number, number>,
        private readonly scenario: string) {
        this.roster = new Map(units.map(unit => [unit.unitId, unit]));
    }

    /** 回合准备结束后冻结普通行动资格。中途死亡又复活只保留原资格。 */
    public beginPhase(source: number, round: number): void {
        this.phase = source;
        this.round = round;
        this.thresholdKey = null;
        this.pending.length = 0;
        this.hit.clear();
        if (source && (!this.eligible.delete(source) || !this.hp.get(source))) {
            throw new Error("战报出手阶段无效");
        }
    }

    public finishPhase(): void {
        if (this.changing || this.pending.some(action => action.link?.[2] && this.hp.get(action.sourceId))) {
            throw new Error("战报变身队列未结束");
        }
        if (!this.phase) {
            this.eligible.clear();
            this.fallen.clear();
            for (const [id, hp] of this.hp) {
                if (hp > 0) this.eligible.add(id);
                else if (this.scenario.startsWith("chapter:lineup:")) this.fallen.add(id);
            }
        }
    }

    /** 旧主线快照的 154 队友复活能补入当轮未行动名单；不影响竞技场及其他战报。 */
    public revive(id: number, source: number, target: number, caster?: number): void {
        if (source !== target && caster === source && REPLAY_REVIVAL.includes(id) && this.fallen.delete(target)) {
            this.eligible.add(target);
        }
    }

    public endCast(): void {
        if (this.changing) throw new Error("战报变身尚未入队");
        this.thresholdKey = null;
    }

    /** 171 每个原目标仅可反击一次。177 只认本次扣盾后下穿半血的命中。 */
    public damage(source: number, target: number, id: number, caster: number | undefined, reported: number, max: number): void {
        this.thresholdKey = null;
        if (!this.hp.get(target)) {
            this.deferred.delete(target);
            return;
        }
        const armed = this.listeners.get(target);
        const link = armed && armed.expires > this.round ? armed.link : undefined;
        if (armed && link?.[2]) {
            const hp = this.hp.get(target)!;
            if (hp < max / 2 && hp - reported >= max / 2 && this.hitSource(source, target, id, caster)) {
                this.thresholdKey = armed.key;
            }
            return;
        }
        if (this.hit.has(target) || source === target || source !== this.phase || source !== caster) return;
        this.hit.add(target);
        if (!link && !this.scenario.startsWith("audit:lineup:") && !this.hasEffect(target, REPLAY_COUNTERS)) return;
        if (this.roster.get(source)!.faction !== this.roster.get(target)!.faction
            || (link && this.hasEffect(source, REPLAY_BETRAYAL))) {
            this.pending.push({ sourceId: target, targetId: source, link });
        }
    }

    private hasEffect(target: number, ids: readonly number[]): boolean {
        for (const effect of this.effects.values()) {
            if (effect.target === target && effect.expires > this.round && ids.includes(effect.id)) return true;
        }
        return false;
    }

    /** 232 引用原伤害，236 引用反弹实例本身。无施法上下文仅允许回合准备的原持续伤害。 */
    private hitSource(source: number, target: number, id: number, caster?: number): boolean {
        if (source === caster) return true;
        for (const effect of this.effects.values()) {
            if (!caster && !this.phase && effect.round < this.round && this.round <= effect.expires
                && effect.source === source
                && effect.target === target && effect.id === id && REPLAY_PERIODIC.includes(id)) return true;
            if (target === caster && effect.target === source && this.round < effect.expires
                && (REPLAY_REFLECTION[effect.id] === 232
                || (REPLAY_REFLECTION[effect.id] === 236 && id === effect.id))) return true;
        }
        return false;
    }

    /** 变身先装 1451，随后 177 达到触发上限被移除，只有二者相符才允许施法。 */
    public install(key: string, id: number, source: number, target: number, casting: boolean, expires: number): void {
        const link = REPLAY_LINKS[id];
        if (link) {
            if (source !== target || this.roster.get(target)!.templateId !== Math.trunc(link[0] / 10)) {
                throw new Error("战报受击监听归属无效");
            }
            this.thresholdKey = null;
            this.listeners.set(target, { key, link, expires });
        } else if (REPLAY_PERIODIC.includes(id) || REPLAY_REFLECTION[id]
            || REPLAY_BETRAYAL.includes(id) || REPLAY_COUNTERS.includes(id)) {
            this.effects.set(key, { id, source, target, round: this.round, expires });
        } else if (forms.has(id)) {
            const armed = this.listeners.get(target);
            if (this.changing || source !== target || armed?.link[2] !== id
                || armed.key !== this.thresholdKey || expires !== this.round + 4) {
                throw new Error("战报变身缺少受击来源");
            }
            this.thresholdKey = null;
            this.changing = { key: armed.key, periodic: !this.phase && !casting };
        }
    }

    /** 回合准备的持续伤害与到期恢复都等本人的下一次行动，女神或普通攻击触发则在阶段内出队。 */
    public remove(key: string, id: number, source: number, target: number, reason: string, expires: number, casting: boolean): void {
        this.effects.delete(key);
        const listener = this.listeners.get(target);
        if (listener?.key === key) {
            if (source !== target) throw new Error("战报受击监听移除来源无效");
            this.listeners.delete(target);
            if (reason === "trigger-limit" && this.changing?.key === key) {
                if (this.changing.periodic) {
                    this.deferred.set(target, listener.link);
                } else {
                    this.pending.push({ sourceId: target, targetId: target, link: listener.link });
                }
                this.changing = null;
            }
        } else if (forms.has(id) && reason === "expire" && this.hp.get(target)) {
            if (this.phase || casting || source !== target || expires !== this.round) {
                throw new Error("战报变身恢复时点无效");
            }
            this.deferred.set(target, forms.get(id)!);
        }
    }

    /** 控制或死亡可能取消普通反击，变身则必须按实际入队顺序消费。 */
    public consume(cast: Cast): boolean {
        const { sourceId, targetId, configId, skillType, skillLevel } = cast;
        if (sourceId === this.phase) {
            const next = this.deferred.get(sourceId);
            this.deferred.delete(sourceId);
            if (next) {
                return sourceId === targetId && next[0] === configId && next[1] === skillLevel && skillType === 1;
            }
            // 反击、反弹可能令当前阶段行动者自己入队变身，仍需逐项匹配。
            if (!linkedSkills.has(configId)) return true;
        }
        if (!this.hp.get(sourceId) || !this.hp.get(targetId)) return false;
        while (this.pending.length) {
            const action = this.pending.shift()!;
            const link = action.link;
            if (action.sourceId === sourceId && action.targetId === targetId) {
                return link ? link[0] === configId && link[1] === skillLevel && skillType === (link[2] ? 1 : 2)
                    : skillType === 2 && skillLevel === 0 && REPLAY_NORMAL_ATTACKS.includes(configId)
                        && (this.scenario.startsWith("audit:lineup:") || this.roster.get(sourceId)!.templateId * 10 === configId);
            }
            if (link?.[2] && this.hp.get(action.sourceId)) return false;
        }
        return false;
    }
}
