/** 漫画格映射回归，核对全部开放阵型和合法站位子集，复现助阵替换、复活及单挑。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ComicBattleSlotUtils } from "../assets/scripts/features/battle/utils/ComicBattleSlotUtils";
import type { BattleReplayStep, BattleReplayUnitData } from "../assets/scripts/features/battle/data/BattleUtilityData";

const roster = (positions: number[], faction = 1): BattleReplayUnitData[] => positions.map(position => ({
    faction, position, templateId: 10101001, level: 50, initialHp: 100, maxHp: 100, finalHp: 100,
    unitId: position === 9 ? 16 + faction : position + (faction === 1 ? 0 : 8),
}));

/** 按画面左中右顺序读回原阵位；两排各自优先正中，第四人只能使用另一排的剩余位。 */
function checkFormations(): void {
    const table = JSON.parse(readFileSync("client/assets/bundles/resources/config/battlematrixaddition.json", "utf8"));
    const open = new Map<number, number[]>();
    for (const row of table.rows) {
        if (row.is_open) {
            const entries = open.get(row.type) ?? [];
            entries.push(row.position);
            open.set(row.type, entries);
        }
    }
    assert.equal(open.size, 8);
    const positions = (input: number[]) => ComicBattleSlotUtils.mapSide("P", roster(input))
        .map(cell => cell.unit?.position ?? 0);
    for (const [type, slots] of open) {
        assert.equal(slots.length, 7);
        assert(slots.includes(9));
        const expected = [
            [3, 2, 8, 6, 5, 7], [2, 1, 3, 7, 6, 4],
            [4, 1, 8, 6, 5, 7], [2, 1, 3, 8, 5, 4],
        ][(type - 1) % 4];
        assert.deepEqual(positions(slots.reverse()), expected);
    }
    assert.deepEqual(positions([1, 3, 4, 5, 7, 8]), [3, 1, 4, 7, 5, 8]);
    assert.deepEqual(positions([7]), [0, 0, 0, 0, 7, 0]);
    for (let mask = 0; mask < 256; mask++) {
        const selected = [1, 2, 3, 4, 5, 6, 7, 8].filter(p => mask & (1 << (p - 1)));
        if (selected.length > 6) {
            continue;
        }
        const values = positions(selected);
        assert.deepEqual(values.filter(Boolean).sort(), selected);
        assert.deepEqual(positions([...selected].reverse()), values);
    }
    assert.throws(() => positions([1, 2, 3, 4, 5, 6, 7]), /6/);
}

/** 检查正式设计坐标与双方满编，1v1 只在庇护所无视原排位。 */
function checkBoard(): void {
    const report = { scenario: "chapter:lineup:1", steps: [],
        units: [...roster([1, 2, 3, 4, 6, 7]), ...roster([2, 3, 5, 6, 7, 8], 2)] };
    const board = ComicBattleSlotUtils.replay(report, 0);
    assert.equal(board.length, 12);
    assert.equal(new Set(board.map(cell => cell.unit?.unitId)).size, 12);
    const rows = ["E_Back", "E_Front", "P_Front", "P_Back"];
    board.forEach((cell, index) => {
        const row = Math.floor(index / 3);
        assert.equal(cell.id, rows[row] + "_" + ["L", "C", "R"][index % 3]);
        assert.equal(cell.row, "Row_" + row);
        assert.deepEqual([cell.x, cell.y, cell.width, cell.height],
            [[-238, 0, 238][index % 3], [401, 139, -177, -439][row], 226, 248]);
        assert.equal(cell.unit?.faction, row < 2 ? 2 : 1);
    });
    const duel = ComicBattleSlotUtils.replay({ scenario: "shelter:5:2", steps: [],
        units: [...roster([6]), ...roster([8], 2)] }, 0);
    assert.deepEqual(duel.filter(cell => cell.unit).map(cell => cell.id), ["E_Front_C", "P_Front_C"]);
    assert.equal(duel.filter(cell => cell.state === "Empty").length, 10);
}

/** 先后阵亡时以真实 helper-enter 指向的首个原阵位为准，不能抢占普通空格或串到敌方。 */
function checkHelper(): void {
    const units = [...roster([2, 3, 7, 9]), ...roster([1, 9], 2)];
    const steps = [
        { kind: "damage", sourceId: 9, targetId: 7, hpByUnit: { 7: 0 } },
        { kind: "damage", sourceId: 9, targetId: 2, hpByUnit: { 7: 0, 2: 0 } },
        { kind: "helper-enter", sourceId: 17, targetId: 2, hpByUnit: { 7: 0, 2: 0 } },
        { kind: "rebirth", sourceId: 7, targetId: 7, hpByUnit: { 7: 30, 2: 0 } },
        { kind: "damage", sourceId: 3, targetId: 9, hpByUnit: { 7: 30, 2: 0, 9: 0 } },
        { kind: "helper-enter", sourceId: 18, targetId: 9, hpByUnit: { 7: 30, 2: 0, 9: 0 } },
    ] as BattleReplayStep[];
    const report = { scenario: "guild-war:00000000-0000-0000-0000-000000000001", units, steps };
    const cell = (index: number, id: string) => ComicBattleSlotUtils.replay(report, index).find(row => row.id === id)!;
    assert.equal(cell(0, "P_Front_C").unit?.unitId, 2);
    assert.equal(cell(1, "P_Back_C").state, "Defeated");
    assert.equal(cell(2, "P_Front_C").state, "Defeated");
    assert.equal(cell(3, "P_Front_C").unit?.unitId, 17);
    assert.equal(cell(3, "P_Front_C").replaced?.unitId, 2);
    assert.equal(cell(3, "P_Back_C").state, "Defeated");
    assert.equal(cell(4, "P_Back_C").state, "Occupied");
    assert.equal(cell(5, "E_Front_C").state, "Defeated");
    assert.equal(cell(6, "E_Front_C").unit?.unitId, 18);
    assert.equal(cell(6, "E_Front_C").replaced?.unitId, 9);
    assert.equal(cell(6, "P_Front_C").unit?.unitId, 17);
    assert.equal(cell(1, "P_Front_C").unit?.unitId, 2);
    assert.equal(units[3].position, 9);
}

checkFormations();
checkBoard();
checkHelper();
console.log("PASS comic slots: 8 formations, all 0–6 subsets, 12 cells, duel, reserve and revival");
