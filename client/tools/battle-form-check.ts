/**
 * check-project 变身回归。读取真实动作、投射帧及默认骨架轨道，仅替代 Creator 的异步挂载和完成回调。
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Node, resources, sp } from "cc";
import { BattleSpineService } from "../assets/scripts/features/battle/ui/BattleSpineService";
import { BattleAttackUtils } from "../assets/scripts/features/battle/utils/BattleAttackUtils";

const { resolveBundleFile } = require(process.cwd() + "/tools/bundle-paths.cjs");
type BuffRow = Parameters<typeof BattleAttackUtils.legacyActions>[0];
const rows: BuffRow[] = JSON.parse(readFileSync(resolveBundleFile("config/buff.json"), "utf8")).rows;
const buffs = new Map(rows.map(row => [row.idx, row]));

/** 三个等级的变身都由一段骨架和一段独立特效组成。欧西里斯第 40 帧的投射另起一次骨架动作。 */
function checkPlans(): void {
    for (let level = 1; level <= 3; level++) {
        for (const base of [4186100, 5215100]) {
            const [cast, effect] = BattleAttackUtils.legacyActions(buffs.get(base + level)!);
            const plan = BattleAttackUtils.plan(cast);
            assert.equal(cast.type, 13);
            assert.equal(plan.action, "skill");
            assert.equal(plan.effectOnly, false);
            assert.equal(plan.attackSeconds, 0.6);
            assert.equal(plan.actionSeconds, 1.8);
            assert(BattleAttackUtils.plan(effect).effectOnly);
        }
        const [cast, shot, hit] = BattleAttackUtils.legacyActions(buffs.get(4185100 + level)!);
        assert.equal(BattleAttackUtils.plan(cast).action, "attack2");
        assert.deepEqual([shot.type, shot.delay, hit.type, hit.delay], [5, 40, 7, 80]);
        const plan = BattleAttackUtils.plan(shot);
        assert.equal(plan.action, "attack");
        assert(plan.projectile && plan.effect);
        assert.equal(plan.effect.flightSeconds, (plan.effect.paths.length + 1) * plan.effect.interval);
        assert(plan.effect.paths[0].includes("skill-104050183/"));
    }
}

async function checkForm(stem: string): Promise<void> {
    const panda = stem === "10505021";
    const clips = JSON.parse(readFileSync(resolveBundleFile(`spine/${stem}.json`), "utf8")).animations;
    assert.equal(!!clips.attack_l, panda);
    assert.equal(!!clips.attack3_l, panda);
    const host = new Node("form-check");
    const load = resources.load;
    const spine = sp.Skeleton.prototype;
    const { findAnimation, setAnimation, setCompleteListener, getCurrent } = spine;
    let current = "", looping = false, failures = 0;
    let complete: ((event: { animation: { name: string } }) => void) | null = null;
    const track = (name: string) => ({ animation: { name } });
    const check = (name: string, loop = false) => assert.deepEqual([current, looping], [name, loop]);
    try {
        resources.load = (_path, _type, done) => done(null, new sp.SkeletonData());
        spine.findAnimation = name => clips[name] ? { name } : null;
        spine.setAnimation = (_index, name, loop) => {
            assert(clips[name], stem + " 缺少动作 " + name);
            current = name;
            looping = loop;
        };
        spine.setCompleteListener = handler => { complete = handler; };
        spine.getCurrent = () => track(current);
        const actor = BattleSpineService.instance.mountBattleSpine(host, stem, () => failures++);
        for (let flush = 0; flush < 10; flush++) await Promise.resolve();
        check("stand", true);
        assert(actor.setTransformed(true, true));
        check("skill");
        complete!(track("skill"));
        check("stand_l", true);
        for (const name of ["attack", "attack2", "attack3"]) {
            assert(actor.gesture(name));
            check(panda || name === "attack2" ? name + "_l" : "attack");
            complete!(track(current));
            check("stand_l", true);
        }
        actor.play("hit");
        check("hit_l");
        assert(actor.setTransformed(false, true));
        check("skill_l");
        complete!(track("hit_l"));
        check("skill_l");
        complete!(track("skill_l"));
        check("stand", true);
        actor.setTransformed(true);
        check("stand_l", true);
        actor.play("die");
        actor.play("stand");
        check("stand", true);
        actor.setTransformed(true);
        assert(actor.setTransformed(true, true), "跳至变身技能开头，前置状态已恢复也必须播放过渡");
        check("skill");
        actor.setTransformed(false);
        assert(actor.gesture("attack"));
        check("attack");
        assert.equal(failures, 0);
    } finally {
        host.destroy();
        resources.load = load;
        Object.assign(spine, { findAnimation, setAnimation, setCompleteListener, getCurrent });
    }
}

async function main(): Promise<void> {
    await checkForm("10405018");
    await checkForm("10505021");
    checkPlans();
    console.log("battle-form passed: 6 transitions, 3 projectiles, transformed tracks, fallbacks, death and reset");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
