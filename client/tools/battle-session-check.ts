/** 用可控时钟和真实会话绑定验证前后台切换。模拟渲染器回调，不等待动画或访问服务。 */
import { strict as assert } from "node:assert";
import { Node } from "cc";
import { BattleSessionManager } from "../assets/scripts/features/battle/BattleSessionManager";
import { BattleSessionStage } from "../assets/scripts/features/battle/ui/BattleSessionStage";
import { ComicBattleStage } from "../assets/scripts/features/battle/ui/ComicBattleStage";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import type { BattleReplayPlaybackOptions } from "../assets/scripts/features/battle/data/BattleRuntimeData";
import type { ParsedBattleReplayData } from "../assets/scripts/features/battle/data/BattleUtilityData";

const bytes = new Uint8Array([1]);
const report = {
    scenario: "chapter:lineup:17", outcome: "ATTACKER_WIN", units: [], goddesses: [],
    steps: Array.from({ length: 12 }, (_, i) => ({ kind: "damage", round: 1 + Math.floor(i / 3) })),
} as unknown as ParsedBattleReplayData;
const main = { battleId: "chapter-one", mission: 17, bytes, pending: [] };
const gold = { bytes, kind: "gold" as const, won: true, rewards: [] };

/** 模拟后台节流与被截断的计时周期，检查小数余量、世代隔离、自然结束与定时器回收。 */
function clockCheck(): void {
    let now = 0;
    const manager = new BattleSessionManager(() => now);
    try {
        const a = manager.start("main", bytes, "主线", main);
        let stopped = 0;
        manager.attach(a, () => { stopped++; });
        manager.progress(a, 3);
        manager.progress(a, 1);
        assert.equal(a.stepIndex, 3);
        assert.equal(manager.hasTimer, false);
        now = 200;
        manager.setSpeed(a, 2);
        manager.detach(a);
        assert.equal(a.elapsedMs, 200);
        assert.equal(stopped, 1);
        assert.equal(manager.hasTimer, true);
        const b = manager.start("gold-dungeon", bytes, "副本", gold);
        manager.attach(b, () => { stopped++; });
        now += 174;
        assert.equal(manager.get("main")!.stepIndex, 3);
        now++;
        assert.equal(manager.get("main")!.stepIndex, 4);
        now += 75;
        manager.setSpeed(a, 1);
        now += 200;
        assert.equal(manager.get("main")!.stepIndex, 5);
        manager.progress(b, 2);
        manager.attach(a, () => { stopped++; });
        assert.equal(stopped, 2);
        assert.equal(a.speed, 1);
        assert.equal(a.stepIndex, 5);
        assert.deepEqual(manager.snapshot().map(s => [s.channel, s.attached]), [["main", true], ["gold-dungeon", false]]);
        now += 30_000;
        assert.equal(manager.get("gold-dungeon")!.finished, true);
        assert.equal(a.stepIndex, 5, "前台只由播放器交付，不被后台时钟赶进度");
        assert.equal(manager.hasTimer, false);
        const second = manager.start("main", bytes, "下一场", { ...main, battleId: "new" });
        assert.ok(second.generation > a.generation);
        manager.clear(a);
        assert.equal(manager.get("main"), second);
        manager.detach(a);
        assert.equal(stopped, 3);
        manager.resetSession();
        assert.deepEqual(manager.snapshot(), []);
        assert.equal(manager.hasTimer, false);
    } finally {
        manager.resetSession();
    }
}

/** 真实挂载、解绑与迟到回调对打。只有新宿主可出声和交付战果。 */
async function stageCheck(): Promise<void> {
    const manager = BattleSessionManager.instance;
    const host = new Node("Field");
    const first = new BattleSessionStage();
    const second = new BattleSessionStage();
    const options: BattleReplayPlaybackOptions[] = [];
    const completions: Array<(won: boolean) => Promise<void>> = [];
    let audible = 0;
    let muted = 0;
    let delivered = 0;
    const complete = (won: boolean) => {
        assert.equal(won, true);
        delivered++;
    };
    const mute = () => { muted++; };
    const original = ComicBattleStage.open;
    const clock = manager["now"];
    let now = 0;
    Reflect.set(manager, "now", () => now);
    ComicBattleStage.open = async (...args) => {
        assert.equal(audible++, 0, "上一个渲染器必须在新场开声前卸载");
        const setting = args[2].playback!;
        options.push(setting);
        completions.push(args[2].complete!);
        let active = true;
        const stop = () => {
            if (active) {
                active = false;
                audible--;
            }
        };
        setting.onDetachReady!(stop);
        return stop;
    };
    try {
        const a = manager.start("main", bytes, "主线", main);
        await first.attach(a, host, complete, undefined, mute);
        options[0].onStepIndex!(3);
        options[0].onSpeed!(2);
        const b = manager.start("gold-dungeon", bytes, "日常", gold);
        await second.attach(b, host, complete, undefined, mute);
        assert.equal(muted, 1);
        options[0].onStepIndex!(11);
        options[0].onSpeed!(3);
        await completions[0](true);
        assert.equal(a.stepIndex, 3);
        assert.equal(a.speed, 2);
        assert.equal(delivered, 0);
        options[1].onStepIndex!(2);
        now += 370;
        const reentered = new BattleSessionStage();
        await reentered.attach(a, host, complete, undefined, mute);
        first.detach();
        assert.equal(options[2].startStepIndex, 5);
        assert.equal(options[2].speed, 2);
        assert.equal(options[2].report, report);
        assert.equal(audible, 1);
        options[2].onSkip!();
        await completions[2](true);
        assert.equal(delivered, 1);
        assert.ok(!manager.snapshot().some(row => row.channel === "main"), "跳过后立即移除播放通道");
        assert.equal(manager.get("main")?.finished, true, "待确认结果不丢失");
        reentered.confirm();
        assert.equal(manager.get("main"), undefined);
        assert.equal(audible, 0);
        now += 60_000;
        const returned = manager.get("gold-dungeon")!;
        assert.equal(returned.finished, true);
        assert.equal(manager.hasTimer, false);
        await second.attach(returned, host, complete);
        assert.equal(options.length, 3, "后台已结束的场次不得重新挂载");
        assert.equal(delivered, 2);
        assert.equal(manager.get("gold-dungeon")!.payload, gold);
        second.confirm();
        assert.deepEqual(manager.snapshot(), []);
        const next = manager.start("main", bytes, "再战", main);
        await first.attach(next, host, complete, undefined, mute);
        manager.start("gold-dungeon", bytes, "副本", gold);
        assert.ok(manager.hasTimer);
        manager.resetSession();
        await completions[3](true);
        options[3].onSkip!();
        assert.equal(delivered, 2);
        assert.equal(audible, 0);
        assert.equal(muted, 4);
        assert.deepEqual(manager.snapshot(), []);
        assert.equal(manager.hasTimer, false);
    } finally {
        manager.resetSession();
        ComicBattleStage.open = original;
        Reflect.set(manager, "now", clock);
    }
}

/** 只替换战报解码，协议与表现还原分别由既有战报和开场专项覆盖。 */
async function run(): Promise<void> {
    const parse = BattleReplayUtils.parse;
    BattleReplayUtils.parse = () => report;
    try {
        clockCheck();
        await stageCheck();
        console.log("战斗会话切页、倍速、并发静音、续播、跳过、后台结算与身份清理通过");
    } finally {
        BattleReplayUtils.parse = parse;
    }
}

void run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
