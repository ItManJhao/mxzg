/** 单场的显示状态，由已提交战报步骤顺序归并。无计时器和资源引用，续播可直接重建。 */
import type { BattleReplayStep, ParsedBattleReplayData } from "../data/BattleUtilityData";

export class ComicBattleState {
    public readonly damaged = new Set<number>();
    public readonly buffs = new Map<number, Map<string, number>>();
    public readonly maxHp = new Map<number, number>();
    public readonly hp = new Map<number, number>();

    /** 按初始残血以及每次变动判断，复活、治疗、上限回调都不撤销战损。 */
    public constructor(report: ParsedBattleReplayData, index: number) {
        for (const unit of report.units) {
            this.maxHp.set(unit.unitId, unit.maxHp);
            this.buffs.set(unit.unitId, new Map());
            this.health(unit.unitId, unit.initialHp);
        }
        for (let i = 0; i < index; i++) {
            this.apply(report.steps[i]);
        }
    }

    /** 仅用冻结血量，飘字数值可能包含溢出。返回首触发战损的单位供白闪使用。 */
    public apply(step: BattleReplayStep): number[] {
        const { targetId, buffInstanceId } = step;
        if (step.maxHpAfter !== undefined) {
            this.maxHp.set(targetId, step.maxHpAfter);
        }
        if (buffInstanceId !== null) {
            if (step.kind === "buff.upsert") {
                this.buffs.get(targetId)?.set(buffInstanceId, step.configId);
            } else if (step.kind === "buff.remove") {
                this.buffs.get(targetId)?.delete(buffInstanceId);
            }
        }
        const changed: number[] = [];
        for (const id of this.hp.keys()) {
            const value = step.hpByUnit[id];
            if (value !== undefined && this.health(id, value)) {
                changed.push(id);
            }
        }
        return changed;
    }

    private health(id: number, value: number): boolean {
        this.hp.set(id, value);
        if (value * 10 < this.maxHp.get(id)! * 3 && !this.damaged.has(id)) {
            this.damaged.add(id);
            return true;
        }
        return false;
    }
}
