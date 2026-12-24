/** 用受控战报和播放入口验证三种玩法的真实回执、切页、续播及结算归属。 */
import { strict as assert } from "node:assert";
import { AudioSource, Node, sys } from "cc";
import { installUiLocale } from "./LocalizedUiFixture";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { BattleSessionManager } from "../assets/scripts/features/battle/BattleSessionManager";
import { ComicBattleStage } from "../assets/scripts/features/battle/ui/ComicBattleStage";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import { DreamlandController } from "../assets/scripts/features/dreamland/DreamlandController";
import { DreamlandView } from "../assets/scripts/features/dreamland/ui/DreamlandView";
import { TrialController } from "../assets/scripts/features/trial/TrialController";
import { TrialView } from "../assets/scripts/features/trial/ui/TrialView";
import { RainbowController } from "../assets/scripts/features/rainbow/RainbowController";
import { RainbowView } from "../assets/scripts/features/rainbow/ui/RainbowView";

const manager = BattleSessionManager.instance;
const plays: Parameters<typeof ComicBattleStage.open>[] = [];
const windows: { onClosed?: () => void; backToTemple?: () => void; rewards?: unknown[]; seat?: { id: number } }[] = [];

/** 挂接真实业务回调，省去其他无关地图按钮与美术资源。 */
function page<T extends object>(view: T): T {
    return Object.assign(view, {
        opened: true, battleHost: new Node(), battleMusic: new AudioSource(), lobbyMusic: new AudioSource(),
        layout: { node: new Node() }, mapMusic: new AudioSource(), mapState: { setState: () => {} },
        battleBackground: Object.assign(new Node(), { node: new Node() }), battleHud: new Node(),
        panel: { node: new Node() }, buffPanel: new Node(), battleRewardLabel: {}, battleFloorLabel: {},
        battleExitButton: {}, unschedule: () => {}, presentation: { isValid: true, setState: () => {} },
    });
}

/** 试炼回执的真实奖励不能被重开页的只读状态回包覆盖。 */
async function trial(): Promise<void> {
    const battle = { battleId: "trial-1", node: 1, won: true, replay: { scenario: "trial:1:1" } };
    const state = { battle, version: 1, difficulty: 1, resetAtSeconds: 2000000000, nodes: [{ node: 1, type: "battle" }] };
    TrialController.instance.onNotify(Protocol.TRIAL_ACT, {
        action: "fight", state, assetRevision: 1, requestId: "real-reward",
        actual: { roleId: "trial", items: [{ itemId: 901201, credited: 7 }], bonuses: [], heroes: [] },
    });
    const first = page(new TrialView());
    let muted = 0;
    first["battleMusic"]!.stop = () => { muted++; };
    first["paint"]();
    await Promise.resolve();
    const session = manager.get("trial");
    assert(session, "试炼战报进入实战通道");
    plays[0][2].playback!.onStepIndex!(3);
    first.onClose();
    assert.equal(muted, 1, "试炼切页必须同步停止本场 BGM");
    await plays[0][2].complete!(true);
    assert.equal(windows.length, 0);
    TrialController.instance.onNotify(Protocol.TRIAL_STATE, state);
    assert.equal(manager.get("trial"), session);
    const second = page(new TrialView());
    second["paint"]();
    assert.equal(plays[1][2].playback!.startStepIndex, 3);
    await plays[1][2].complete!(false);
    assert.deepEqual(windows[0].rewards, [{ itemId: 901201, quantity: 7 }]);
    second.onClose();
    windows[0].onClosed!();
    assert.equal(manager.get("trial"), session);
    const third = page(new TrialView());
    third["paint"]();
    await Promise.resolve();
    assert.equal(plays.length, 2);
    assert.deepEqual(windows[1].rewards, windows[0].rewards);
    third["paint"] = () => {};
    windows[1].onClosed!();
    third.onClose();
    assert.equal(manager.get("trial"), undefined);
    TrialController.instance.onNotify(Protocol.TRIAL_STATE, state);
    assert.equal(manager.get("trial"), undefined, "已关闭的同场试炼战报不重复弹奖");
}

/** 后台打完的梦境在回到本页后才请求 NEXT，等待中的状态查询先完成。 */
async function dreamland(): Promise<void> {
    const controller = DreamlandController.instance;
    const state = { version: 1, phase: "RESULT", currentFloor: 1, pendingRewards: [],
        battle: { battleId: "dream-2", floor: 2, replay: { scenario: "dreamland:2" } } };
    controller.onNotify(Protocol.DREAMLAND_STATE, state);
    const first = page(new DreamlandView());
    first["render"]();
    await Promise.resolve();
    const session = manager.get("dreamland")!;
    first.onClose();
    manager.finish(session);
    const actions: string[] = [];
    const act = controller.act;
    controller.act = action => { actions.push(action); };
    try {
        controller["requests"].begin();
        const second = page(new DreamlandView());
        second["render"]();
        await Promise.resolve();
        assert.deepEqual(actions, []);
        controller.onNotify(Protocol.DREAMLAND_STATE, state);
        second["render"]();
        await Promise.resolve();
        assert.deepEqual(actions, ["NEXT"]);
        assert.equal(plays.length, 3);
        second.onClose();
        controller.onNotify(Protocol.DREAMLAND_STATE, { ...state, version: 2, phase: "NEXT_BATTLE", battle: undefined });
        assert.equal(manager.get("dreamland"), undefined);
    } finally {
        controller.act = act;
    }
}

/** 已结算夺位使用原神位快照；历史回放走独立入口，不登记挑战。 */
async function rainbow(): Promise<void> {
    const controller = RainbowController.instance;
    const body = { requestId: "rainbow-1", seatId: 1, evolution: 10, expectedLineupVersion: 1 };
    controller["requests"].enqueue({ name: Protocol.RAINBOW_CHALLENGE, body });
    const seats = Array.from({ length: 6 }, (_, index) => ({
        id: index + 1, type: index === 0 ? 1 : index < 3 ? 2 : 3, heroTypeId: 1, heroStar: 1, evolution: 10,
    }));
    controller.onNotify(Protocol.RAINBOW_CHALLENGE, { ...body, battleId: "seat", won: true,
        replay: { scenario: "rainbow:1:10", outcome: "ATTACKER_WIN" },
        state: { seats, lineup: { formationId: 1, slots: [], version: 1 }, arenaRank: 5, serverTime: 100, cooldownUntil: 0 },
    });
    const first = page(new RainbowView());
    first["paint"]();
    await Promise.resolve();
    first.onClose();
    const session = manager.get("rainbow")!;
    manager.finish(session);
    const second = page(new RainbowView());
    second["paint"]();
    await Promise.resolve();
    assert.equal(plays.length, 4);
    assert.equal(windows[2].seat, seats[0]);
    windows[2].backToTemple!();
    assert.equal(manager.get("rainbow"), undefined);
    second["playHistory"]("history", new Uint8Array([5]));
    assert.equal(plays[4][2].playback, undefined);
    await plays[4][2].complete!(true);
    assert.equal(manager.get("rainbow"), undefined);
    assert.equal(windows.length, 3);
    second.onClose();
}

/** 只替换网络战报解码、播放器和弹窗边界，退出前清理真实后台时钟。 */
async function main(): Promise<void> {
    await installUiLocale();
    const originals = { parse: BattleReplayUtils.parse, encode: BattleReplayUtils.encodeVerified,
        open: ComicBattleStage.open, child: GlobalUI.instance.openChild, storage: sys.localStorage };
    try {
        Object.assign(sys, { localStorage: { getItem: () => null } });
        BattleReplayUtils.encodeVerified = () => new Uint8Array([1]);
        BattleReplayUtils.parse = () => ({
            scenario: "fixture", units: [], names: { attacker: null, defender: null }, maxRounds: 15, goddesses: [],
            steps: Array(12).fill({ round: 1, kind: "round.ready", readySeconds: 10 }), outcome: "ATTACKER_WIN",
        });
        ComicBattleStage.open = async (...args) => { plays.push(args); return () => {}; };
        GlobalUI.instance.openChild = (async (_page, _ctor, args) => { windows.push(args); }) as typeof GlobalUI.instance.openChild;
        await trial();
        await dreamland();
        await rainbow();
        console.log("PASS 试炼奖励保留、梦境回页推进、彩虹圣殿战果恢复和历史战报独立");
    } finally {
        manager.resetSession();
        BattleReplayUtils.parse = originals.parse;
        BattleReplayUtils.encodeVerified = originals.encode;
        ComicBattleStage.open = originals.open;
        GlobalUI.instance.openChild = originals.child;
        Object.assign(sys, { localStorage: originals.storage });
    }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
