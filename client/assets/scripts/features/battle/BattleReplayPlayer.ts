/**
 * 战报播放协调器：技能间顺序执行，同技能不同目标保持并行，Buff按真实实例维护因果顺序。
 * 耗尽移除等待对应命中，格挡等扩展由显示能力显式确认，死亡/重施不被旧回调覆盖；不改业务Model或数值。
 */
import type { BattleReplayPlaybackOptions, IBattleReplayPresentation } from "./data/BattleRuntimeData";
import type { BattleReplayStep, ParsedBattleReplayData } from "./data/BattleUtilityData";
import { BattleReplayUtils } from "./utils/BattleReplayUtils";

export class BattleReplayPlayer {
    /** 仅用于本页动画播放取消；与账号会话/旧协议回包隔离无关。 */
    private generation = 0;
    /** 当前已结束或被取消的标记，初始没有播放。 */
    private active = false;

    /**
     * 注入页面播放能力，不持有服务器业务状态。
     * @param presentation 由View提供动画、定位和取消能力，不负责重新计算战报。
     */
    public constructor(private readonly presentation: IBattleReplayPresentation) {}

    /**
     * 原始字节先校验整包；已由战场解析的报告直接使用同一组步骤。定位时恢复前置状态，再按技能与实例依赖播放。
     * 宿主可在一组动作开始前等待素材；同一技能仍并行，耗尽移除等待对应命中。false 表示播放取消。
     */
    public async play(
        report: Uint8Array | ParsedBattleReplayData,
        focus?: { skillId: number; level: number },
        options?: Pick<BattleReplayPlaybackOptions, "startStepIndex" | "onStepIndex">,
    ): Promise<boolean> {
        const steps = "steps" in report ? report.steps : BattleReplayUtils.decode(report);
        const start = focus ? steps.findIndex(step => step.kind === "skill.begin"
            && step.configId === focus.skillId && step.skillLevel === focus.level) : options?.startStepIndex ?? 0;
        if (start < 0) {
            throw new Error("战报中没有选定技能等级");
        }
        if (start > steps.length) {
            throw new Error("战报续播位置超出范围");
        }
        if (start > 0 && !this.presentation.restore) {
            throw new Error("播放宿主不支持状态定位");
        }
        this.stop();
        const generation = this.generation;
        this.active = true;
        try {
            let insideSkill = false;
            for (let index = 0; index < start; index++) {
                if (generation !== this.generation) {
                    return false;
                }
                const step = steps[index];
                if (step.kind === "skill.begin" || step.kind === "skill.end") {
                    insideSkill = step.kind === "skill.begin";
                }
                this.presentation.restore!(step, index === start - 1);
            }
            if (generation !== this.generation) {
                return false;
            }
            // 并行施法和护盾耗尽可能乱序完成；恢复断点只越过连续完成的步骤。
            let cursor = start;
            const finished = new Set<number>();
            const complete = (index: number) => {
                if (!options?.onStepIndex || generation !== this.generation || !this.active) {
                    return;
                }
                finished.add(index);
                if (index === cursor) {
                    while (finished.delete(cursor)) {
                        cursor++;
                    }
                    options.onStepIndex(cursor);
                }
            };
            options?.onStepIndex?.(start);
            const roundRemovals: number[] = [];
            for (let index = start; index < steps.length; index++) {
                if (generation !== this.generation) {
                    return false;
                }
                const ready = this.presentation.beforeStep?.(index);
                if (ready) {
                    await ready;
                    if (generation !== this.generation) {
                        return false;
                    }
                }
                const step = steps[index];
                if (!insideSkill) {
                    if (this.requiresFollowingHit(step)) {
                        if (!this.hasRoundFollowingHit(steps, index)) {
                            throw new Error("状态耗尽缺少同阶段对应命中");
                        }
                        roundRemovals.push(index);
                        continue;
                    }
                    await this.presentation.play(step);
                    complete(index);
                    if (generation !== this.generation) {
                        return false;
                    }
                    if (step.kind === "damage") {
                        for (let pending = 0; pending < roundRemovals.length;) {
                            const removal = roundRemovals[pending];
                            if (steps[removal].targetId !== step.targetId) {
                                pending++;
                                continue;
                            }
                            roundRemovals.splice(pending, 1);
                            await this.presentation.play(steps[removal]);
                            complete(removal);
                            if (generation !== this.generation) {
                                return false;
                            }
                        }
                    }
                    if (step.kind !== "skill.begin") {
                        continue;
                    }
                    index++;
                }
                // 从技能中间恢复时，只为剩余效果重新配对命中与依赖，避免等待已略过的动作。
                insideSkill = false;
                const first = index;
                while (index < steps.length && steps[index].kind !== "skill.end") {
                    index++;
                }
                await this.playSkill(steps.slice(first, index), generation, offset => complete(first + offset));
                if (generation !== this.generation) {
                    return false;
                }
                await this.presentation.play(steps[index]);
                complete(index);
            }
            if (generation === this.generation && this.presentation.finish) {
                await this.presentation.finish();
            }
            return generation === this.generation;
        } finally {
            if (generation === this.generation) {
                this.active = false;
                this.presentation.stop();
            }
        }
    }

    /**
     * 启动单技能的表现依赖：同目标的生命与上限按事件顺序，不同目标保持并行。
     * 护盾和显示能力明确声明的格挡耗尽在damage前记录，等待后续同目标命中；其他Buff等此前命中。
     * 普通死亡清理在技能结束执行。同技能还有复活的目标先完成受击和该次死亡清理，再显示复活。
     * 依赖和Promise只活在本技能中，取消后不再启动迟到任务，也不另存一份战斗状态。
     */
    private async playSkill(
        effects: readonly BattleReplayStep[], generation: number, complete: (offset: number) => void,
    ): Promise<void> {
        this.presentation.prepareSkill?.(effects);
        const groups: BattleReplayStep[][] = [];
        const groupOffsets: number[][] = [];
        const deathRemovals: number[] = [];
        const lastRevival = new Map<number, number>();
        for (const [index, effect] of effects.entries()) {
            if (effect.kind === "revival") {
                lastRevival.set(effect.targetId, index);
            }
        }
        for (const [index, effect] of effects.entries()) {
            if (effect.kind === "buff.remove" && effect.removalReason === "death"
                && (lastRevival.get(effect.targetId) ?? -1) <= index) {
                deathRemovals.push(index);
                continue;
            }
            const previous = groups[groups.length - 1];
            if (effect.kind === "presentation" && previous && previous[0].kind === "presentation"
                && previous[0].configId === effect.configId && previous[0].sourceId === effect.sourceId) {
                previous.push(effect);
                groupOffsets[groupOffsets.length - 1].push(index);
            } else {
                groups.push([effect]);
                groupOffsets.push([index]);
            }
        }
        const dependencies = groups.map(() => new Set<number>());
        const lastBuff = new Map<string, number>();
        const lastHit = new Map<number, number>();
        const lastDeathRemoval = new Map<number, number>();
        let lethalHit: number | undefined;
        let deathBonus: number | undefined;
        for (let index = 0; index < groups.length; index++) {
            const effect = groups[index][0];
            const previousHit = lastHit.get(effect.targetId);
            if (effect.kind === "damage" || effect.kind === "recovery" || effect.kind === "revival"
                || effect.kind === "max-hp") {
                if (previousHit !== undefined) {
                    dependencies[index].add(previousHit);
                }
                lastHit.set(effect.targetId, index);
            }
            const previousDeathRemoval = lastDeathRemoval.get(effect.targetId);
            if (effect.kind === "revival" && previousDeathRemoval !== undefined) {
                dependencies[index].add(previousDeathRemoval);
            }
            if (effect.kind === "buff.upsert" || effect.kind === "buff.remove") {
                const key = effect.targetId + ":" + effect.buffInstanceId;
                const previousBuff = lastBuff.get(key);
                if (previousBuff !== undefined) {
                    dependencies[index].add(previousBuff);
                }
                lastBuff.set(key, index);
                if (this.requiresFollowingHit(effect)) {
                    const hit = groups.findIndex((group, next) => next > index
                        && group[0].kind === "damage" && group[0].targetId === effect.targetId);
                    // 整包解析已校验此关联；若调用链破坏它也必须停止，而非把耗尽当普通驱散。
                    if (hit < 0) {
                        throw new Error(effect.removalReason === "shield-depleted"
                            ? "护盾耗尽缺少对应命中" : "状态耗尽缺少对应命中");
                    }
                    dependencies[index].add(hit);
                } else if (previousHit !== undefined) {
                    dependencies[index].add(previousHit);
                }
                if (effect.kind === "buff.remove" && effect.removalReason === "death") {
                    if (previousDeathRemoval !== undefined) {
                        dependencies[index].add(previousDeathRemoval);
                    }
                    lastDeathRemoval.set(effect.targetId, index);
                }
                // 保留恶魔魅影的致死增益顺序；该因果属于前一个致死目标，不一定是增益目标。
                if (lethalHit !== undefined && effect.kind === "buff.upsert"
                    && effect.configId >= 1113201 && effect.configId <= 1113203) {
                    dependencies[index].add(lethalHit);
                    if (deathBonus !== undefined) {
                        dependencies[index].add(deathBonus);
                    }
                    deathBonus = index;
                }
            }
            if (effect.kind === "damage" && effect.dead) {
                lethalHit = index;
            }
        }
        const tasks = new Map<number, Promise<void>>();
        /** 惰性启动合法依赖；耗尽允许指向后续damage，其他依赖均指向已出现的事件。 */
        const playGroup = (index: number): Promise<void> => {
            const existing = tasks.get(index);
            if (existing) {
                return existing;
            }
            const ready = Array.from(dependencies[index], dependency => playGroup(dependency));
            const task = Promise.all(ready).then(async () => {
                if (generation === this.generation && this.active) {
                    await this.presentation.play(groups[index][0], groups[index]);
                    for (const offset of groupOffsets[index]) {
                        complete(offset);
                    }
                }
            });
            tasks.set(index, task);
            return task;
        };
        await Promise.all(groups.map((_, index) => playGroup(index)));
        for (const removal of deathRemovals) {
            if (generation !== this.generation || !this.active) {
                return;
            }
            await this.presentation.play(effects[removal]);
            complete(removal);
        }
    }

    /** 护盾耗尽沿原规则；其他状态仅由已核实的显示能力明确提供，未知原因不在这里放行协议。 */
    private requiresFollowingHit(step: BattleReplayStep): boolean {
        return step.kind === "buff.remove" && (step.removalReason === "shield-depleted"
            || this.presentation.waitForFollowingHit?.(step) === true);
    }

    /** 技能外耗尽也必须在当前回合阶段找到后续同目标damage，不跨回合或技能边界借命中。 */
    private hasRoundFollowingHit(steps: readonly BattleReplayStep[], start: number): boolean {
        for (let index = start + 1; index < steps.length; index++) {
            const step = steps[index];
            if (step.round !== steps[start].round || step.kind === "round.ready"
                || step.kind === "skill.begin" || step.kind === "skill.end") return false;
            if (step.kind === "damage" && step.targetId === steps[start].targetId) return true;
        }
        return false;
    }

    /** 关页或切换播放时取消后续步骤；页面stop负责取消当前动画并结束等待。 */
    public stop(): void {
        this.generation++;
        if (this.active) {
            this.active = false;
            this.presentation.stop();
        }
    }
}
