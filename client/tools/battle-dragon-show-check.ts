/** 独立圣龙演出。基础集跑真实编解码，传入拆单一的 replays 目录时逐帧重放全部 79 份战报。 */
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { assetManager, Node, sp, SpriteFrame } from "cc";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";
import { ResourceAssetsUtils } from "../assets/scripts/kernel/framework/assets/ResourceAssetsUtils";
import { BattleSpineService } from "../assets/scripts/features/battle/ui/BattleSpineService";
import { ComicBattleStage } from "../assets/scripts/features/battle/ui/ComicBattleStage";
import type { RuinsChallengeReceipt } from "../assets/scripts/features/ruins/data/RuinsData";
import { BattleSessionManager } from "../assets/scripts/features/battle/BattleSessionManager";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import { ComicBattleSlotUtils } from "../assets/scripts/features/battle/utils/ComicBattleSlotUtils";
import { ComicBattleTimelineUtils } from "../assets/scripts/features/battle/utils/ComicBattleTimelineUtils";
import { ComicBattleState } from "../assets/scripts/features/battle/ui/ComicBattleState";

/** 先手终结。后手龙有同槽技能，权威战报没有为它生成补刀。 */
function firstKill(): Uint8Array {
    const skill = { sourceId: 21, targetId: 10, configId: 400020001, skillLevel: 5, skillType: 1 };
    const dragons = [1, 2].map(faction => ({
        faction, unitId: 20 + faction, levelIndex: 217, stage: 7, relicUnlock: 4,
        slotSkills: [skill.configId, 0, 0, 0], slotSkillLevels: [5, 0, 0, 0],
    }));
    const units = [1, 2].map(faction => ({
        faction, unitId: 2 + (faction - 1) * 8, position: 2, templateId: 10101001, level: 80,
        initialHp: 1, maxHp: 1, finalHp: faction === 1 ? 1 : 0,
    }));
    const events = [
        { ...skill, kind: "skill.begin", dragonNextRound: 4 },
        { kind: "damage", sourceId: 21, targetId: 10, configId: 11002205, actualHpChange: -1, reportedHpChange: -221127, dead: true },
        { ...skill, kind: "skill.end" },
    ];
    return BattleReplayUtils.encodeVerified({
        schemaVersion: 1, scenario: "guild-war:00000000-0000-4000-8000-000000000001",
        outcome: "ATTACKER_WIN", rounds: 1, units, dragons, phases: [{ round: 1, sourceId: 0, events }],
    });
}

/** 两波都带同一冻结龙技。空施法只有镜头锚点，不能误报伤害。 */
function waves(): void {
    const dragon = BattleReplayUtils.parse(firstKill()).dragons![0];
    const battleReports = [1, 2].map(wave => {
        const report = mxzg.game.BattleReplay.decode(readFileSync("client/tools/fixtures/ruins-10-" + wave + ".pb"));
        const skill = { sourceId: 21, targetId: 10, skillLevel: 5, skillType: 1, configId: 400020001 };
        report.dragons = [dragon];
        report.phases[0].events!.push({ ...skill, kind: "skill.begin", dragonNextRound: 4 }, { ...skill, kind: "skill.end" });
        return report;
    });
    const manager = new BattleSessionManager(() => 0);
    try {
        const receipt = { missionId: 10, battleReports } as unknown as RuinsChallengeReceipt;
        const session = manager.startRuins(receipt, String);
        const first = session.report.dragons![0];
        for (const wave of [1, 2]) {
            assert.equal(session.title, String(wave));
            assert.equal(session.report.dragons![0].unitId, 21);
            assert.equal(first === session.report.dragons![0], wave === 1);
            const cast = Array.from(session.timeline.casts.values()).find(c => c.action === "dragon")!;
            assert.deepEqual(cast.targets, []);
            manager.finish(session);
        }
        assert.equal(session.finished, true);
    } finally {
        manager.resetSession();
    }
}

/** 只替换底层资源与轨道，走真实舞台的挂载、命中、恢复与退场。 */
function stageCheck(): void {
    const report = BattleReplayUtils.parse(firstKill());
    const plan = ComicBattleTimelineUtils.plan(report);
    const cast = plan.casts.get(0)!;
    const field = new Node("Field");
    for (const name of ["Panel_Grid_Normal", "Target_Highlight_Layer", "VFX_&_Damage_Top", "Active_Caster_Breakout"]) {
        new Node(name).parent = field;
    }
    const grid = field.getChildByName("Panel_Grid_Normal")!;
    const target = new Node("Enemy");
    target.parent = grid;
    target.setPosition(238, 139);
    const sounds: number[] = [];
    const impacts: number[] = [];
    const samples: number[] = [];
    const clips: string[] = [];
    const stage = new ComicBattleStage() as any;
    Object.assign(stage, {
        report, plan, field, state: new ComicBattleState(report, 0),
        effects: { cast() {}, flash() {}, hit(_target: Node, _now: number, value: number) { impacts.push(value); } },
        audio: { dragon(id = 0) { sounds.push(id); }, speak() {} },
    });
    stage.units.set(10, { root: target, hit() {} });
    const mounts = BattleSpineService.instance;
    const original = { mount: mounts.mountNamedSpine, load: ResourceAssetsUtils.loadForNode, bundle: assetManager.getBundle };
    try {
        mounts.mountNamedSpine = (root, stem, clip, play) => {
            assert.equal(stem, "Dragon-4");
            clips.push(clip);
            const view = root.addComponent(sp.Skeleton);
            view.updateAnimation = t => samples.push(t);
            play!.onReady!();
        };
        assetManager.getBundle = () => ({ getDirWithPath: () => [1, 2] }) as any;
        ResourceAssetsUtils.loadForNode = (root, path, kind, done) => {
            assert.match(path, /^effects\/battle\/skill\/skill-400020001\/skill-400020001_[01]\/spriteFrame$/);
            const frame = new SpriteFrame();
            frame.originalSize = { width: 128, height: 128 };
            done(null, frame as any);
        };
        stage.cast(cast, false);
        stage.time = 200;
        stage.updateDragon(0);
        stage.time = cast.hit;
        stage.updateDragon(200);
        stage.consume(report.steps[1]);
        stage.updateDragon(cast.hit);
        assert.deepEqual(impacts, [-221127]);
        assert.deepEqual(sounds, [0, 400020001]);
        assert.equal(stage.dragon.bursts.size, 1);
        assert.ok(grid.position.x < 0);
        assert.equal(samples.length, 2);
        const elapsed = samples[0] + samples[1];
        stage.time = cast.release;
        stage.updateDragon(cast.hit);
        assert.equal(stage.dragon, undefined);
        assert.equal(grid.scale.x, 1);
        assert.equal(Math.abs(grid.position.x), 0);
        stage.time = cast.hit;
        stage.cast(cast, true);
        stage.updateDragon(cast.hit);
        assert.equal(stage.dragon.bursts.size, 0);
        assert.equal(samples.length, 3);
        assert.ok(Math.abs(samples[2] - elapsed) < 1e-6);
        assert.deepEqual(clips, ["attack", "attack"]);
        assert.deepEqual(sounds, [0, 400020001]);
        stage.dragon.dispose();
    } finally {
        mounts.mountNamedSpine = original.mount;
        ResourceAssetsUtils.loadForNode = original.load;
        assetManager.getBundle = original.bundle;
        field.destroy();
    }
}

const pairs = new Set<string>();
const sources = new Set<number>();
let total = 0;

/** 用同一份步骤表对照前台消费、切页重建和 2X 后台进度，包含无龙老录像。 */
function check(bytes: Uint8Array): void {
    const report = BattleReplayUtils.parse(bytes);
    const plan = ComicBattleTimelineUtils.plan(report);
    const state = new ComicBattleState(report, 0);
    const slots = ComicBattleSlotUtils.replay(report, 0);
    assert.equal(slots.length, 12);
    assert.ok(slots.every(slot => !slot.unit || slot.unit.unitId < 21));
    assert.equal(plan.times.length, report.steps.length);
    let now = 0;
    const manager = new BattleSessionManager(() => now);
    try {
        const session = manager.start("guild-war", bytes, "", { guildId: "00000000-0000-4000-8000-000000000001" });
        manager.setSpeed(session, 2);
        for (const [i, step] of report.steps.entries()) {
            assert.ok(plan.times[i] >= (plan.times[i - 1] ?? 0));
            const cast = plan.casts.get(i);
            const dragon = report.dragons?.find(d => d.unitId === step.sourceId);
            assert.equal(cast?.action === "dragon", !!dragon && step.kind === "skill.begin");
            state.apply(step);
            if (!dragon || !cast) {
                continue;
            }
            total++;
            pairs.add(step.configId + ":" + step.skillLevel);
            sources.add(cast.source);
            assert.equal(cast.hit - cast.start, 1000);
            assert.equal(cast.release - cast.start, 2400);
            assert.equal(plan.times[i], cast.start);
            assert.ok(!state.hp.has(dragon.unitId));
            now = (cast.start + 500) / 2;
            assert.equal(manager.get(session.channel)?.stepIndex, i + 1);
            assert.equal(session.logicalMs, cast.start + 500);
            manager.attach(session, () => {});
            assert.deepEqual(new ComicBattleState(report, session.stepIndex), state);
            manager.detach(session);
            assert.ok(cast.targets.every(id => state.hp.has(id)));
        }
        now = plan.duration + 1;
        assert.equal(manager.get(session.channel)?.finished, true);
        assert.deepEqual(new ComicBattleState(report, report.steps.length), state);
        assert.ok(!state.hp.has(21) && !state.hp.has(22));
    } finally {
        manager.resetSession();
    }
}

waves();
stageCheck();
check(firstKill());
assert.deepEqual([...sources], [21]);
const folder = process.env.MXZG_DRAGON_REPLAYS;
if (folder) {
    const files = readdirSync(folder).filter(name => name.endsWith(".pb"));
    assert.equal(files.length, 79);
    for (const file of files) {
        check(readFileSync(join(folder, file)));
    }
    assert.equal(pairs.size, 75);
    assert.ok(sources.has(22));
    console.log("PASS", files.length, "archived replays,", pairs.size, "skills");
}
console.log("PASS", total, "independent dragon casts, restore, 2X and first strike");
