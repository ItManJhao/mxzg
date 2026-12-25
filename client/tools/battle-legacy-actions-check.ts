/**
 * 从正式模板的技能、动作和 Buff 反向核对整表，防止导出器与播放器同时漏掉同一支。
 * 无需开发机 Lua 路径，直接检查发布资源与现仓战报规划入口。
 */
import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import { BattleAttackUtils as Attack } from "../assets/scripts/features/battle/utils/BattleAttackUtils";
import { TOWER_REPLAY_ROSTERS } from "../assets/scripts/game/config/TowerReplayRoster.generated";
import {
    BATTLE_BUFF_ACTION_IDS, BATTLE_LEGACY_ACTIONS, BATTLE_MISSING_FORMAT,
    BATTLE_MISSING_SOUNDS, BATTLE_SKILL_FRAMES,
} from "../assets/scripts/game/config/BattleLegacyActions.generated";

const { resolveBundleFile } = require(process.cwd() + "/tools/bundle-paths.cjs");
type Buff = Parameters<typeof Attack.legacyActions>[0] & { art_list: string; value: string };
function table<T>(name: string): T[] {
    return JSON.parse(readFileSync(resolveBundleFile("config/" + name + ".json"), "utf8")).rows;
}

const templates = new Set(table<{ kind: number; type: number }>("herotype").filter(r => r.kind === 1).map(r => r.type));
const arts = new Map(table<{ idx: number; buff_list: string }>("buffart").map(r => [r.idx, r]));
const buffs = new Map(table<Buff>("buff").map(r => [r.idx, r]));
const byHero = new Map<number, Set<number>>();

/** 221 的两个分支在 value 中。创世的三个悬空引用只登记，不产生虚构动作。 */
function visit(id: number, seen: Set<number>, ids: Set<number>): void {
    if (seen.has(id)) return;
    seen.add(id);
    const art = arts.get(id);
    if (!art) {
        assert([4151701, 4151702, 4151703].includes(id), "缺动作配置 " + id);
        return;
    }
    for (const buffId of JSON.parse(art.buff_list)) {
        const buff = buffs.get(buffId)!;
        if (buff.type > 0 && buff.type < 100) ids.add(buffId);
        if (buff.type === 221) {
            for (const value of buff.value.split("|").slice(1, 3)) {
                visit(Number(value), seen, ids);
            }
        }
        for (const next of JSON.parse(buff.art_list)) {
            visit(next, seen, ids);
        }
    }
}

for (const skill of table<{ type: number; art_list: string }>("heroskill")) {
    const template = Math.floor(skill.type / 10);
    if (templates.has(template)) {
        const actions = byHero.get(template) ?? new Set<number>();
        const seen = new Set<number>();
        for (const id of JSON.parse(skill.art_list)) {
            visit(id, seen, actions);
        }
        byHero.set(template, actions);
    }
}
const ids = new Set([...byHero.values()].flatMap(actions => [...actions]));
assert.equal(templates.size, 109);
assert.equal(ids.size, 787);
assert.equal(BATTLE_BUFF_ACTION_IDS.length, 29);
assert.equal(Object.keys(BATTLE_LEGACY_ACTIONS).length, 758);
assert.deepEqual(ids, new Set(Object.keys(BATTLE_LEGACY_ACTIONS).map(Number).concat(BATTLE_BUFF_ACTION_IDS)));

const paths = new Set<string>();
const clips = new Set<string>();
const formats = new Set<string>();
const planned = new Set<number>();
let count = 0;
let transforms = 0;
const layers = (id: number) => Attack.legacyActions(buffs.get(id)!);
for (const id of ids) {
    const actions = layers(id);
    assert(actions.length > 0);
    actions.forEach((row, index) => {
        const sameId = BATTLE_BUFF_ACTION_IDS.includes(id) || [2010100, 2020100, 2030100, 2040100].includes(id);
        assert.equal(row.idx, sameId ? id : id * 10 + index);
        const plan = Attack.plan(row);
        planned.add(id);
        count++;
        assert.equal(Attack.delaySeconds(row), row.delay / 60);
        if (row.type === 13) {
            transforms++;
            assert.deepEqual([plan.action, plan.effectOnly, plan.attackSeconds, plan.actionSeconds], ["skill", false, 0.6, 1.8]);
        }
        if (plan.effect) {
            const format = JSON.parse(row.ani_base).format;
            formats.add(format);
            assert.equal(plan.effect.paths.length, BATTLE_SKILL_FRAMES[format]);
            assert.equal(plan.effect.flightSeconds, (plan.effect.paths.length + 1) * plan.effect.interval);
            for (const frame of plan.effect.paths) paths.add(frame);
        }
        for (const sound of plan.sounds) clips.add(sound);
    });
}
assert.deepEqual([count, transforms, paths.size, formats.size, clips.size], [1720, 6, 4765, 285, 199]);
assert.deepEqual(formats, new Set(Object.keys(BATTLE_SKILL_FRAMES)));
for (const path of paths) assert(existsSync(resolveBundleFile(path.replace("/spriteFrame", ".png"))), path);
for (const name of clips) assert(existsSync(resolveBundleFile("audio/" + name + ".mp3")), name);
assert.equal(new Set(BATTLE_MISSING_SOUNDS).size, 21);
for (const name of BATTLE_MISSING_SOUNDS) assert(!clips.has(name), name);

// 以整塔守军投影反查每个模板的动作闭包，同一动作共享上面的规划与素材验证。
const guards = Object.values(TOWER_REPLAY_ROSTERS).flat();
const towerHeroes = new Set(guards.map(([, template]) => template));
assert.equal(guards.length, 7800);
assert.equal(towerHeroes.size, 60);
const towerIds = new Set<number>();
for (const template of towerHeroes) {
    const actions = byHero.get(template);
    assert(actions?.size, "塔守军无动作 " + template);
    for (const id of actions) {
        assert(planned.has(id), "塔守军动作未规划 " + id);
        towerIds.add(id);
    }
}
console.log("PASS Tower", guards.length, "guards,", towerHeroes.size, "templates,", towerIds.size, "BattleAttackUtils actions");

for (const id of [1086101, 1086102, 1086103, 5105101, 5152301, 5152302, 5152303]) {
    assert.equal(layers(id)[0], buffs.get(id));
}
for (const id of BATTLE_BUFF_ACTION_IDS) assert.equal(layers(id)[0], buffs.get(id));
assert.equal(layers(1010100)[1].delay, 25);
assert.equal(Attack.plan(layers(1010100)[1]).effect, null);
assert.equal(Attack.plan(layers(3211101)[0]).effect, null);
assert.equal(Attack.plan(layers(3211101)[0]).action, "attack2");
assert.deepEqual(["102040041", "102050081", "105050091-2"].map(name =>
    BATTLE_SKILL_FRAMES["skill-" + name + "/%d.png"]), [8, 17, 3]);
assert.equal(Attack.plan(layers(2121301)[0]).effect!.paths.length, 5);
const [hit, missing] = layers(5170100);
assert(Attack.plan(hit).melee);
assert.deepEqual(layers(5170100).flatMap(row => Attack.plan(row).sounds), ["skill-105050170"]);
assert.deepEqual([missing.type, missing.delay, JSON.parse(missing.ani_base).format], [7, 30, BATTLE_MISSING_FORMAT]);
assert.equal(Attack.plan(missing).effect, null);
assert.throws(() => Attack.plan({ ...missing, file: '["skill-unknown"]' }));
assert.throws(() => Attack.plan({ ...missing, type: 6 }));
assert.throws(() => Attack.plan({ ...missing, idx: hit.idx }));
assert.throws(() => Attack.plan({ ...layers(4186101)[0], type: 2 }));
assert.throws(() => Attack.plan({ ...layers(4186101)[0], ani_base: "{}" }));
assert.throws(() => Attack.plan({ ...hit, type: 12 }));
console.log("PASS 109 heroes / 787 actions / 1720 layers / 6 transforms / 285 formats / 4765 frames / 199 clips");
