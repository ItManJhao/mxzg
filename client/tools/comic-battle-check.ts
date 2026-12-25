/** 在同一时钟坐标验证漫画分格、双模式、抢跑交叠、后台血量轨迹及渲染层级。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import type { BattleReplayStep, ParsedBattleReplayData } from "../assets/scripts/features/battle/data/BattleUtilityData";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { ComicBattleStage } from "../assets/scripts/features/battle/ui/ComicBattleStage";
import { ComicBattleState } from "../assets/scripts/features/battle/ui/ComicBattleState";
import { ComicBattleDimmer } from "../assets/scripts/features/battle/ui/ComicBattleEffects";
import { ComicBattleSlotUtils } from "../assets/scripts/features/battle/utils/ComicBattleSlotUtils";
import { ComicBattleTimelineUtils as U } from "../assets/scripts/features/battle/utils/ComicBattleTimelineUtils";

const step = (kind: string, hp: number, extra = {}): BattleReplayStep => ({
    kind, configId: 18, sourceId: 3, targetId: 1, round: 1, hpByUnit: { 1: hp },
    actualHpChange: null, reportedHpChange: null, buffInstanceId: null, skillLevel: null, skillType: null,
    buffValue: null, removalReason: null, expiresAtRound: null, dead: null, ...extra,
});
const report = {
    scenario: "chapter:lineup:99",
    units: Array.from({ length: 12 }, (_, index) => ({
        unitId: index + 1, faction: index < 6 ? 1 : 2, position: index % 6 + 1,
        initialHp: index === 6 ? 29 : 100, maxHp: 100, templateId: 10101001,
    })),
    steps: [
        step("damage", 30), step("damage", 29), step("recovery", 89),
        step("buff.upsert", 89, { buffInstanceId: "i" }),
        step("buff.upsert", 89, { buffInstanceId: "j" }),
        step("buff.remove", 89, { buffInstanceId: "i" }),
        step("damage", 0), step("revival", 95),
        step("limit", 95, { maxHpAfter: 400 }),
    ],
} as unknown as ParsedBattleReplayData;

const cells = ComicBattleSlotUtils.replay(report, 0);
assert.equal(cells.length, 12);
for (const [i, cell] of cells.entries()) {
    assert.deepEqual([cell.x, cell.y, cell.width, cell.height], [(i % 3 - 1) * 238, [401, 139, -177, -439][Math.floor(i / 3)], 226, 248]);
}
const live = new ComicBattleState(report, 0);
assert.deepEqual([...live.damaged], [7]);
for (const [i, row] of report.steps.entries()) {
    live.apply(row);
    const restored = new ComicBattleState(report, i + 1);
    assert.deepEqual(restored, live);
    assert.equal(live.damaged.has(1), i > 0);
    assert.equal(live.buffs.get(1)!.size, [0, 0, 0, 1, 2, 1, 1, 1, 1][i]);
    assert.equal(ComicBattleSlotUtils.replay(report, i + 1).find(c => c.unit?.unitId === 1)?.state, i === 6 ? "Defeated" : "Occupied");
}
assert.equal(live.maxHp.get(1), 400);
assert.equal(new ComicBattleState(report, 0).damaged.has(1), false);
for (const mode of ["arena", "guild-war", "world-boss-plunder"]) {
    assert.equal(U.versus(mode + ":1"), true);
}
for (const mode of ["chapter", "trial", "guild-dungeon", "dungeon", "shelter", "world-boss", "rainbow"]) {
    assert.equal(U.versus(mode + ":1"), false);
}
const hero = { skill_1: 18, skill_3: 21, skill_5: 7 };
assert.equal(U.action(step("skill.begin", 100), hero, 1), "skill1");
assert.equal(U.action(step("skill.begin", 100, { configId: 21 }), hero, 1), "skill3");
assert.equal(U.action(step("skill.begin", 100, { configId: 21 }), hero, 0), "passive");
assert.equal(U.action(step("skill.begin", 100, { configId: 7 }), hero, 2), "attack");
const attack = [step("skill.begin", 100, { skillType: 2 }), step("damage", 40, { actualHpChange: -60 }), step("skill.end", 40)];
const plan = U.plan({ ...report, steps: attack.concat(attack) });
assert.deepEqual(plan.times, [0, 250, 500, 500, 750, 1000]);
assert.equal(plan.duration, 1300);
const siphon = U.plan({ ...report, steps: [attack[0], attack[1], step("recovery", 40, { targetId: 3 }),
    step("buff.upsert", 40, { targetId: 3 }), attack[2]] });
assert.deepEqual(siphon.casts.get(0)?.targets, [1]);
assert.deepEqual(U.timing("skill1", true), { hit: 950, release: 1950, end: 2800 });
assert.deepEqual(U.timing("skill1", false), { hit: 950, release: 1650, end: 2400 });
assert.deepEqual(U.timing("skill3", false), { hit: 400, release: 1150, end: 1700 });
assert.equal(U.timing("skill3", true).release, 1300);
assert.equal(U.timing("passive", false).release, 0);
const dim = new ComicBattleDimmer();
const core = { id: 0, source: 1, action: "skill1" as const, targets: [2], start: 0, ...U.timing("skill1", false) };
dim.acquire(core);
assert.equal(dim.tick(300, 300), .55);
assert.equal(dim.tick(1100, 150), .3);
dim.acquire({ ...core, id: 2, start: 1650, hit: 2600, release: 3300, end: 4050 });
for (let t = 1650; t < 1900; t += 10) {
    assert.ok(dim.tick(t, 10) >= .30);
}
assert.equal(dim.opacity, .55);
assert.equal(dim.tick(4000, 500), 0);
const prefab = JSON.parse(readFileSync("client/assets/bundles/module/battle/prefabs/ComicBattleStage.prefab", "utf8"));
const names = (parent: string) => prefab.find((obj: { _name: string; __type__: string }) => obj.__type__ === "cc.Node" && obj._name === parent)._children.map((ref: { __id__: number }) => prefab[ref.__id__]._name);
assert.deepEqual(names("ComicBattleStage"), ["Battle_BG", "Battle_Grid_Root"]);
assert.deepEqual(names("Field"), ["Center_Divider", "Panel_Grid_Normal", "Dim_Overlay", "Target_Highlight_Layer", "Active_Caster_Breakout", "Skill_Name_Banner", "VFX_&_Damage_Top", "HUD_&_Controls_Top"]);
assert.equal(prefab.filter((obj: { _name: string }) => obj._name === "Dim_Overlay").length, 1);
assert.deepEqual(names("Panel_Grid_Normal"), ["Row_0", "Row_1", "Row_2", "Row_3", "Boss"]);
console.log("漫画战场 12 格、提层、叠帧压暗、模式、血量轨迹与技能编排通过");

/** 模拟主线挂机图向挑战图异步交接，Web 预览不发编辑器专用 spriteframe-changed。 */
function mapLease(): void {
    const frame = () => ({
        originalSize: { width: 640, height: 1280 }, isValid: true, refs: 1,
        addRef() { this.refs++; return this; },
        decRef() { if (!--this.refs) this.isValid = false; },
    });
    const idle = frame();
    const battle = frame();
    const source = { spriteFrame: idle };
    const sprite = { spriteFrame: frame(), getComponent: () => ({ setContentSize() {} }) };
    const stage = Object.assign(Object.create(ComicBattleStage.prototype), {
        mapSource: () => source, node: { getChildByPath: () => ({ getComponent: () => sprite }) },
    });
    stage.background();
    assert.equal(sprite.spriteFrame, idle);
    source.spriteFrame = battle;
    idle.decRef();
    assert.equal(idle.isValid, true);
    stage.refreshMap();
    assert.equal(sprite.spriteFrame, battle);
    assert.equal(idle.refs, 0);
    stage.refreshMap();
    assert.equal(battle.refs, 2);
    stage.releaseMap();
    stage.releaseMap();
    assert.equal(battle.refs, 1);
}
mapLease();

/** 宿主先销毁、播放会话随后解绑、最后组件析构，同一批演员只能撤销一次。 */
function detachOnce(): void {
    let count = 0;
    const stage = Object.assign(Object.create(ComicBattleStage.prototype), {
        cards: new Map([["P_Front_C", { dispose() { count++; } }]]),
        node: { destroy() { assert.fail("已销毁宿主不能再次销毁"); } },
    });
    stage.cleanup();
    stage.release();
    stage.onDestroy();
    assert.equal(count, 1);
}
detachOnce();

/** 固定守军按配置键重译，真人历史记录保留冻结昵称。 */
function opponentNames(): void {
    const config = ProjectConfigStore.instance;
    const original = { row: config.getConfig, file: config.getFileByPath };
    try {
        Reflect.set(config, "getConfig", (_table: string, key: number) => ({ value: "K" + key }));
        Reflect.set(config, "getFileByPath", () => ({ rows: [{ idx: 99, chapter_id: 7, name: 43108 }, { idx: 850, chapter_id: 12 }] }));
        const show = (scenario: string, defenderKey?: number) => Object.assign(Object.create(ComicBattleStage.prototype), {
            report: { scenario, names: { defender: "Rival" } }, options: { defenderKey }, pvp: U.versus(scenario),
        }).defenderName("Guardian");
        assert.equal(show("chapter:lineup:99"), "K4310799");
        assert.equal(show("chapter:lineup:850"), "K43112850");
        assert.equal(show("chapter:lineup:851"), "Rival");
        assert.equal(show("dungeon:gold:1", 2951), "K2951");
        assert.equal(show("arena:15"), "K970000015");
        assert.equal(show("shelter:1:1"), "Guardian");
        for (const k of ["arena:pvp:test", "guild-war:test", "world-boss-plunder:1"]) {
            assert.equal(show(k), "Rival");
        }
    } finally {
        config.getConfig = original.row;
        config.getFileByPath = original.file;
    }
}
opponentNames();
