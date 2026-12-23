/**
 * check-project 的先知五英雄动作专项。逐个展开真实 Buff，按旧 actions.lua 核对时点、朝向、帧图和音效。
 * 本文件只持有检查结果。后端五人原包由 battle-opening 的真实播放入口另行验证。
 */
import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import type { BattleAttackPlan } from "../assets/scripts/features/battle/data/BattleUtilityData";
import { BattleAttackUtils } from "../assets/scripts/features/battle/utils/BattleAttackUtils";

const { resolveBundleFile } = require(process.cwd() + "/tools/bundle-paths.cjs");
type BuffRow = Parameters<typeof BattleAttackUtils.legacyActions>[0];
const rows: BuffRow[] = JSON.parse(readFileSync(resolveBundleFile("config/buff.json"), "utf8")).rows;
const buffs = new Map(rows.map(row => [row.idx, row]));
const planned = new Set<number>();
const frames = new Set<string>();
const sounds = new Set<string>();

/** 每个可达编号只计一次，表内单动作和旧脚本多层动作都走正式规划入口。 */
function plans(id: number, expected: [type: number, delay: number, dimly?: number][]): BattleAttackPlan[] {
    const row = buffs.get(id);
    assert(row && BattleAttackUtils.isActionType(row.type), "缺少动作 Buff " + id);
    const actions = BattleAttackUtils.legacyActions(row);
    assert.deepEqual(actions.map(action => [action.type, action.delay, action.dimly]),
        expected.map(([type, delay, dimly = 0]) => [type, delay, dimly]), "动作分层 " + id);
    planned.add(id);
    return actions.map(action => {
        const plan = BattleAttackUtils.plan(action);
        assert.equal(plan.effectOnly, [1, 6, 7, 9].includes(action.type));
        assert.equal(plan.onSource, [6, 9].includes(action.type));
        assert.deepEqual(plan.battlefieldOffset, action.type === 9 ? [0.8, 0.3] : null);
        if (!plan.effect) {
            assert.deepEqual(plan.sounds, []);
        }
        return plan;
    });
}

/** 核定图集里的每一帧和声音。旧版没有原声的层保持空轨，借用音效按其真实名称匹配。 */
function effect(plan: BattleAttackPlan, key: string, count: number, interval: number, sound = key) {
    const value = plan.effect;
    assert(value, "特效缺失 " + key);
    assert.equal(value.interval, interval);
    assert.equal(value.paths.length, count);
    value.paths.forEach((path, index) => {
        assert.equal(path, `effects/battle/skill/skill-${key}/skill-${key}_${index}/spriteFrame`);
        frames.add(path);
    });
    assert.deepEqual(plan.sounds, sound ? ["skill-" + sound] : []);
    for (const name of plan.sounds) {
        sounds.add(name);
    }
    return value;
}

/** 施法和普攻骨骼的动作时间以秒计，特效延迟单独按旧表帧号核对。 */
function cast(plan: BattleAttackPlan, action: string, attack: number, duration: number): void {
    assert.deepEqual([plan.action, plan.attackSeconds, plan.actionSeconds], [action, attack, duration]);
}

/** 樱、卡卡和芭芭拉近战的往返共用同一组时长，目标层各自独立。 */
function melee(id: number, delay: number): BattleAttackPlan {
    const [move, target] = plans(id, [[2, 0], [7, delay]]);
    assert(move.melee && !move.effect);
    assert.deepEqual([move.action, move.moveSeconds, move.attackDelaySeconds, move.beforeReturnSeconds],
        ["attack", 0.1, 0.3, 1]);
    return target;
}

/** 死亡操控六级均应同时规划两套十四帧，只有第 60 帧的源端特效播放复用音效。 */
function kaka(): void {
    effect(melee(5150100, 40), "105050150-1", 14, 0.1, "");
    for (let level = 1; level <= 6; level++) {
        const [attack, source] = plans(5151100 + level, [[3, 0], [6, 60]]);
        cast(attack, "attack2", 1, 1.7);
        effect(attack, "105050151-1", 14, 0.1, "");
        effect(source, "105050151-2", 14, 0.025, "104050071");
    }
    for (const level of [1, 2, 3]) {
        const [attack, target] = plans(5153100 + level, [[3, 0], [7, 60]]);
        cast(attack, "attack3", 1, 1.5);
        effect(target, "105050143", 13, 0.05);
    }
}

/** 樱普攻保留反向缩放。两个进化技能在原动作表没有覆盖，沿用 Buff 的空参数。 */
function sakura(): void {
    const mirror = effect(melee(4160100, 30), "104050160", 11, 0.05);
    assert.deepEqual([mirror.scaleX, mirror.scaleY, mirror.anchorX], [-3, 3, 0.65]);
    for (const level of [1, 2, 3]) {
        const [attack, target, source] = plans(4161100 + level, [[3, 0], [7, 50, 1], [6, 35]]);
        cast(attack, "attack2", 0.6, 1.8);
        effect(target, "104050161", 19, 0.06);
        effect(source, "104050161-1", 10, 0.05, "");
        const [blade, field] = plans(4163100 + level, [[3, 0], [9, 50, 1]]);
        cast(blade, "attack3", 0.6, 1.8);
        effect(field, "104050163", 20, 0.06);
    }
    for (const id of [4161104, 4161105, 4161106, 4163104, 4163105, 4163106]) {
        const [fallback] = plans(id, [[3, 0]]);
        cast(fallback, "attack", 0, 0);
        assert.equal(fallback.effect, null);
    }
}

/** 芭芭拉的两个暗屏覆盖范围不同，双重诅咒第三级提前命中。 */
function barbara(): void {
    effect(melee(5160100, 25), "105050160", 13, 0.06);
    for (const level of [1, 2, 3]) {
        const [attack, field] = plans(5161100 + level, [[3, 0], [9, 80, 1]]);
        cast(attack, "attack2", level === 3 ? 0.65 : 1.22, 1.8);
        const curse = effect(field, "105050161", 20, 0.06);
        assert.deepEqual([curse.scaleX, curse.scaleY], [3.5, 7]);
        const [flood, screen, source] = plans(5163100 + level, [[3, 0], [9, 80, 1], [6, 50]]);
        cast(flood, "attack3", 0.6, 1.8);
        const torrent = effect(screen, "105050163", 19, 0.06);
        assert.deepEqual([torrent.scaleX, torrent.scaleY], [2.5, 5]);
        effect(source, "105050161-1", 14, 0.05, "");
    }
}

/** 御灵火狐只有 attack 骨骼，两条投射配置分别检查，不能用同号技能替换动作。 */
function fox(): void {
    const [empty, first] = plans(4130100, [[1, 0], [5, 0]]);
    assert.equal(empty.action, "");
    const [second] = plans(4130200, [[5, 0]]);
    for (const shot of [first, second]) {
        assert(shot.projectile);
        cast(shot, "attack", 0.3, 0.3);
        effect(shot, "104040020", 9, 0.03);
        assert.equal(BattleAttackUtils.impactSeconds(shot), 0.6);
    }
    for (const level of [1, 2, 3]) {
        const [fire] = plans(4131200 + level, [[3, 0, 1]]);
        cast(fire, "attack", 0.3, 1);
        effect(fire, "104040021", 9, 0.06);
    }
}

/** 创世普通与强化普攻共用目标层。基因封印第三级的纵锚点比前两级低 0.1。 */
function genesis(): void {
    for (const id of [4150100, 4155101, 4155102, 4155103]) {
        const [attack, target] = plans(id, [[3, 0], [7, 20]]);
        cast(attack, "attack", 0.2, 1.2);
        effect(target, "104050150-1", 8, 0.05, "");
    }
    for (const level of [1, 2, 3]) {
        const [attack, source] = plans(4151100 + level, [[3, 0], [6, 95]]);
        cast(attack, "attack2", 1.6, 1.7);
        effect(attack, "104050151-1", 24, 0.1, "");
        effect(source, "104050151-2", 9, 0.03, "");
        const [seal, target] = plans(4153100 + level, [[3, 0], [7, 100]]);
        cast(seal, "attack3", 0.2, 1.5);
        const mark = effect(target, "104050153", 21, 0.05);
        assert.equal(mark.anchorY, (level === 3 ? 0.4 : 0.5) - 0.07);
    }
}

/** 检查对应 Bundle 的连续帧、Creator 元数据及真实音效，伤害音轨与动作音轨分开。 */
function resources(): void {
    for (const id of [4151201, 4151202, 4151203, 5150300]) {
        const names = BattleAttackUtils.damageSounds(buffs.get(id)!);
        assert.deepEqual(names, [id === 5150300 ? "skill-104050060" : "skill-104050040"]);
        sounds.add(names[0]);
    }
    assert.equal(frames.size, 261);
    assert.equal(sounds.size, 13);
    for (const path of frames) {
        const file = resolveBundleFile(path.replace("/spriteFrame", ".png"));
        assert(existsSync(file) && existsSync(file + ".meta"), path);
    }
    for (const name of sounds) {
        assert(existsSync(resolveBundleFile("audio/" + name + ".mp3")), name);
    }
}

kaka();
sakura();
barbara();
fox();
genesis();
assert.equal(planned.size, 45);
resources();
console.log("PASS 先知五英雄 45/45 动作、261 帧与 13 个音效");
