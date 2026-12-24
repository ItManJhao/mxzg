/** 漫画战场纯映射。挂机用权威阵容，战报用冻结名册与已播事件，不改阵型和单位编号。 */
import type { ComicBattleSide, ComicBattleSlotData } from "../data/ComicBattleSlotData";
import type { BattleReplayUnitData, ParsedBattleReplayData } from "../data/BattleUtilityData";

export class ComicBattleSlotUtils {
    private constructor() {}

    /** 返回单侧六格，显示顺序为从上到下、从左到右。两排各自先占中、左、右，再互补空位。 */
    public static mapSide<T extends { readonly position: number }>(
        side: ComicBattleSide, roster: readonly T[], duel = false,
    ): readonly ComicBattleSlotData<T>[] {
        const units = roster.filter(unit => unit.position !== 9).sort((a, b) => a.position - b.position);
        if (units.length > 6) {
            throw new Error("漫画战场单侧最多 6 个普通阵位");
        }
        const front = units.filter(unit => duel || unit.position <= 4);
        const back = units.filter(unit => !duel && unit.position > 4);
        const rows = side === "P" ? [2, 3] as const : [0, 1] as const;
        const slots: ComicBattleSlotData<T>[] = [];
        for (const row of rows) {
            const isFront = row === 1 || row === 2;
            const ordered = isFront ? front.concat(back.slice(3)) : back.concat(front.slice(3));
            for (const [index, column] of (["L", "C", "R"] as const).entries()) {
                const unit = ordered[[1, 0, 2][index]] ?? null;
                slots.push({
                    id: `${side}_${isFront ? "Front" : "Back"}_${column}`,
                    row: `Row_${row}`,
                    x: (index - 1) * 238,
                    y: [401, 139, -177, -439][row],
                    width: 226, height: 248,
                    state: unit ? "Occupied" : "Empty", unit, replaced: null,
                });
            }
        }
        return slots;
    }

    /**
     * stepIndex 是已完成的步骤数，0 表示开场。血量按最后一步的真实快照还原，复活后原格恢复。
     * 已校验的 helper-enter 指向本方原阵位号最小的阵亡者，不能按屏幕顺序或初始空格代选。
     */
    public static replay(
        report: Pick<ParsedBattleReplayData, "scenario" | "units" | "steps">, stepIndex: number,
    ): readonly ComicBattleSlotData<BattleReplayUnitData>[] {
        const duel = report.scenario.startsWith("shelter:");
        const slots = [
            ...this.mapSide("E", report.units.filter(unit => unit.faction === 2), duel),
            ...this.mapSide("P", report.units.filter(unit => unit.faction === 1), duel),
        ];
        const hp = report.steps[stepIndex - 1]?.hpByUnit;
        const replacements = new Map<number, BattleReplayUnitData>();
        if (report.scenario.startsWith("guild-war:")) {
            for (const step of report.steps.slice(0, stepIndex)) {
                if (step.kind === "helper-enter") {
                    const helper = report.units.find(unit => unit.unitId === step.sourceId)!;
                    replacements.set(step.targetId, helper);
                }
            }
        }
        return slots.map(slot => {
            if (!slot.unit) {
                return slot;
            }
            const helper = replacements.get(slot.unit.unitId);
            const unit = helper ?? slot.unit;
            const defeated = (hp?.[unit.unitId] ?? unit.initialHp) === 0;
            return { ...slot, unit, replaced: helper ? slot.unit : null, state: defeated ? "Defeated" : "Occupied" };
        });
    }
}
