/** 庇护所双语和展示契约。使用 V125 生效规则、标准战报和副本大厅的实际资源引用。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Node } from "cc";
import type { BattleDetailArgs } from "../assets/scripts/features/battle/data/BattleViewData";
import { BattleSessionManager } from "../assets/scripts/features/battle/BattleSessionManager";
import { ComicBattleStage } from "../assets/scripts/features/battle/ui/ComicBattleStage";
import { ShelterModel } from "../assets/scripts/features/shelter/ShelterModel";
import { ShelterResultView } from "../assets/scripts/features/shelter/ui/ShelterResultView";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import type { OwnedHeroData } from "../assets/scripts/features/hero/data/HeroSnapshotData";
import { SHELTER_KILL_TIERS, type ShelterActionReceipt, type ShelterFighter, type ShelterState }
    from "../assets/scripts/features/shelter/data/ShelterData";
import { SHELTER_KILL_PRIZES } from "../assets/scripts/features/shelter/data/ShelterPrizes";
import { ShelterBattlePlayback } from "../assets/scripts/features/shelter/ui/ShelterBattlePlayback";
import { ShelterDisplayUtils as Display } from "../assets/scripts/features/shelter/utils/ShelterDisplayUtils";
import { ShelterEvent } from "../assets/scripts/features/shelter/utils/ShelterEvent";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { BaseView } from "../assets/scripts/kernel/framework/ui/BaseView";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { installUiLocale } from "./LocalizedUiFixture";

const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const rules = read("backend/src/main/resources/gameplay/shelter-rules.json");
const config = "client/assets/bundles/resources/config/";
const moduleRoot = "client/assets/bundles/module/";

/** 逐行比较服务端奖励及开放表，防止静态预览与真实领取资格脱节。 */
function configuration(): void {
    assert.equal(rules.killRewards.length, SHELTER_KILL_TIERS.length);
    assert.equal(SHELTER_KILL_PRIZES.length, SHELTER_KILL_TIERS.length);
    SHELTER_KILL_TIERS.forEach((kills, i) => {
        const row = rules.killRewards[i];
        const [stone, gold] = SHELTER_KILL_PRIZES[i];
        assert.equal(kills, row.winTimes);
        assert.deepEqual(row.rewards, [
            { itemId: 901501, quantity: stone }, { itemId: 900001, quantity: gold },
        ]);
    });
    const gate = read(config + "opencondition.json").rows.find(row => row.id === "main_dungeon");
    assert.equal(gate.level, rules.requiredLevel);
    assert.equal(gate.level, 50);
    const preview = read(config + "gamerewardshow.json").rows.find(row => row.game_type === 3 && row.game_id === 1);
    assert.equal(preview.atom, gate.id);
    assert.deepEqual(JSON.parse(preview.reward_show).map(item => item.item_type), [20005000, 901401, 900202]);
    const hall = read(moduleRoot + "dungeon/prefabs/DungeonHallView.prefab").find(entry => entry._openArts);
    const frame = (name: string) => read(moduleRoot + "dungeon/ui/slzm_card-" + name + ".png.meta").subMetas.f9941.uuid;
    assert.equal(hall._openArts.length, 6);
    assert.equal(hall._lockedArts.length, 5);
    assert.equal(hall._openArts[4].__uuid__, frame("shelter"));
    assert.equal(hall._lockedArts[4].__uuid__, frame("shelter"));
    assert.equal(hall._openArts[5].__uuid__, frame("preview"));
}

/** 展示只使用已有数据。残血、满血、阵亡和奇数上限均按服务端的 50% 规则对照。 */
function projection(): void {
    assert.equal(Display.percent(0), "0%");
    assert.equal(Display.percent(1), "0.01%");
    assert.equal(Display.percent(7103), "71.03%");
    assert.equal(Display.percent(10000), "100%");
    assert.equal(Display.countdown(rules.roundDays * 86400, 0), "48:00:00");
    assert.equal(Display.countdown(10000, 6339), "01:01:01");
    assert.equal(Display.countdown(100, 101), "00:00:00");
    const unit = (slot: number, hp: number) => ({ slot, hp, maxHp: 101 } as ShelterFighter);
    assert.equal(Display.healing(unit(1, 0)), 0);
    assert.equal(Display.healing(unit(1, 101)), 0);
    assert.equal(Display.healing(unit(1, 91)), 10);
    assert.equal(Display.healing(unit(1, 1)), Math.floor(101 * rules.healing / 10000));
    const board = (hp: number[]) => ({ bosses: hp.map((value, i) => unit(i + 1, value)) } as ShelterState);
    for (let corner = 0; corner < 4; corner++) {
        const hp = [0, 0, 0, 0, 1];
        hp[corner] = 1;
        assert.equal(Display.centerLocked(board(hp)), true);
    }
    assert.equal(Display.centerLocked(board([0, 0, 0, 0, 1])), false);
    const hero = (id: string, templateId: number, power: number, star = 1, level = 1) =>
        ({ id, templateId, star, level, panelStats: { power } } as OwnedHeroData);
    const roster = [
        hero("a", 1, 200), hero("b", 1, 300), hero("c", 2, 200, 3),
        hero("d", 3, 200, 3, 9), hero("e", 4, 100), hero("f", 5, 90),
        hero("g", 6, 50), hero("h", 7, 10),
    ];
    const sorted = Display.roster(roster);
    assert.equal(roster[0].id, "a");
    assert.deepEqual(sorted.map(row => row.id), ["b", "d", "c", "a", "e", "f", "g", "h"]);
    assert.deepEqual(Display.recommend(sorted).map(row => row.id), ["b", "d", "c", "e", "f", "g"]);
    assert.deepEqual(Display.recommend([]), []);
}

/** 真实战报进入独立结果窗，验证先关窗、跳过、播完、资源失败、换轮与切页。 */
async function playback(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    const data = gunzipSync(readFileSync("client/tools/fixtures/shelter-replays.pb.gz"));
    const first = 4 + data.readUInt32LE();
    const victory = mxzg.game.BattleReplay.decode(data.subarray(4, first));
    const defeat = mxzg.game.BattleReplay.decode(data.subarray(first + 4, first + 4 + data.readUInt32LE(first)));
    const page = new BaseView();
    const layout = new Node();
    const background = new Node();
    const host = new Node();
    background.active = host.active = false;
    const original = {
        open: ComicBattleStage.open, child: GlobalUI.instance.openChild,
        close: GlobalUI.instance.closeChildren, sprite: GlobalRes.setSprite,
    };
    const plays: Parameters<typeof ComicBattleStage.open>[] = [];
    const windows: { ctor: Function; args: BattleDetailArgs & { onClosed(): void } }[] = [];
    let duel = false;
    let closed = 0;
    let stopped = 0;
    const state = { roleId: "player", roundId: 1, revision: 1, currentFloor: 1 } as ShelterState;
    ShelterModel.instance.commit(state);
    const emit = (skipReplay: boolean, battleReport = victory) => GlobalEvent.instance.emit(ShelterEvent.Settled,
        { operation: "CHALLENGE", battleReport, skipReplay, state } as ShelterActionReceipt);
    GlobalUI.instance.closeChildren = () => { closed++; return true; };
    GlobalUI.instance.openChild = (async (_owner, ctor, args) => {
        windows.push({ ctor, args });
        return page;
    }) as typeof GlobalUI.instance.openChild;
    ComicBattleStage.open = async (...args) => {
        plays.push(args);
        return () => { stopped++; };
    };
    const playback = new ShelterBattlePlayback(page, layout, background, host, () => duel);
    try {
        emit(false);
        assert.equal(plays.length, 0);
        duel = true;
        emit(false);
        await Promise.resolve();
        assert.deepEqual([layout.active, background.active, host.active], [false, true, true]);
        assert.equal(BattleReplayUtils.parse(plays[0][1]).scenario, "shelter:1:1");
        assert.ok(plays[0][2].playback);
        await plays[0][2].complete!(false);
        assert.equal(windows[0].ctor, ShelterResultView);
        assert.equal(windows[0].args.won, true, "忽略播放器的布尔值，按校验过的胜负结算");
        windows[0].args.onClosed();
        assert.equal(stopped, 1);
        assert.deepEqual([layout.active, background.active, host.active], [true, false, false]);

        emit(true, defeat);
        await Promise.resolve();
        assert.equal(plays.length, 1, "跳过时不启动战场");
        assert.equal(windows[1].ctor, ShelterResultView);
        const result = windows[1].args;
        assert.equal(result.won, false);
        const health: unknown[][] = [];
        const faces: unknown[] = [];
        let report: (() => void) | undefined;
        const view = new ShelterResultView();
        const label = { setKey: () => {} };
        const button = {};
        const notice = { ...label, node: new Node() };
        const statistics: unknown[][] = [];
        let caption = "";
        const stats = [0, 1].map(i => ({
            node: new Node(), setKey: (...values: unknown[]) => { statistics[i] = values; },
        }));
        Object.assign(view, {
            args: result, result: label, notice, stats, report: button,
            reportLabel: { setKey: (key: string) => { caption = key; } },
            names: [label, label], faces: [new Node(), new Node()],
            health: [0, 1].map(index => ({ setKey: (...values: unknown[]) => { health[index] = values; } })),
            bindPanelScale: () => {}, onClick(target: object, fn: () => void) {
                if (target === button) {
                    report = fn;
                }
            },
        });
        GlobalRes.setSprite = (_node, source) => { faces.push(source); };
        view.onOpen();
        assert.ok(faces.length === 2 && faces.every(Boolean));
        assert.deepEqual(health, [
            ["shelter.resultHp", 12390, 1230, 12446],
            ["shelter.resultHp", 13000, 9710, 13000],
        ]);
        assert.equal(notice.node.active, true);
        assert.equal(caption, "shelter.report");
        assert.ok(stats.every(row => !row.node.active));
        report!();
        assert.equal(windows.length, 2, "统计在战果窗原位展示");
        assert.equal(notice.node.active, false);
        assert.equal(caption, "shelter.backResult");
        assert.ok(stats.every(row => row.node.active));
        assert.deepEqual(statistics, result.units.map(unit => [
            "shelter.stats", unit.totalDamage ?? "—", unit.totalTakenDamage ?? "—", unit.totalRecovery ?? "—",
        ]));
        report!();
        assert.equal(notice.node.active, true);
        assert.equal(caption, "shelter.report");
        assert.ok(stats.every(row => !row.node.active));
        view.onClose();
        view.runDispose();

        emit(false);
        plays[1][2].fail!(new Error("专项受控战场加载失败"));
        await plays[1][2].complete!(true);
        assert.equal(windows.length, 3, "播放失败和迟到回调只交付一次结果");
        assert.equal(windows[2].ctor, ShelterResultView);
        windows[2].args.onClosed();
        emit(false);
        ShelterModel.instance.commit({ ...state, roundId: 2 });
        GlobalEvent.instance.emit(ShelterEvent.Updated, undefined);
        assert.equal(plays[2][2].stale!(), true);
        await plays[2][2].complete!(true);
        assert.equal(windows.length, 3, "换轮后旧战报不得弹窗");
        assert.deepEqual([layout.active, background.active, host.active], [true, false, false]);
        playback.close();
        emit(true);
        assert.equal(closed, 4);
        assert.equal(stopped, 3, "旧战场异步挂点必须全部回收");
        assert.equal(windows.length, 3);
        const manager = BattleSessionManager.instance;
        assert.equal(manager.get("shelter"), undefined, "换轮清理旧战报");
        const next = new ShelterBattlePlayback(page, layout, background, host, () => true);
        GlobalEvent.instance.emit(ShelterEvent.Settled, { operation: "CHALLENGE", battleReport: victory,
            skipReplay: false, state: ShelterModel.instance.state } as ShelterActionReceipt);
        await Promise.resolve();
        plays[3][2].playback!.onStepIndex!(2);
        next.close();
        const session = manager.get("shelter")!;
        assert.ok(session.stepIndex >= 2);
        assert.equal(manager.hasTimer, true);
        await plays[3][2].complete!(true);
        assert.equal(windows.length, 3);
        manager.finish(session);
        const again = new ShelterBattlePlayback(page, layout, background, host, () => false);
        await Promise.resolve();
        assert.equal(plays.length, 4, "已完成的后台战报无需重播");
        assert.equal(windows.length, 4);
        again.close();
        windows[3].args.onClosed();
        assert.equal(manager.get("shelter"), session, "随父页关闭的结果不算主动确认");
        const last = new ShelterBattlePlayback(page, layout, background, host, () => false);
        await Promise.resolve();
        windows[4].args.onClosed();
        assert.equal(manager.get("shelter"), undefined);
        last.close();
    } finally {
        BattleSessionManager.instance.resetSession();
        playback.close();
        ShelterModel.instance.reset();
        GlobalUI.instance.closeChildren = original.close;
        GlobalUI.instance.openChild = original.child;
        ComicBattleStage.open = original.open;
        GlobalRes.setSprite = original.sprite;
    }
}

/** 两个正式语种都必须覆盖事件、元素、增益与前五十排行入口。 */
async function localized(): Promise<void> {
    const i18n = GlobalI18n.instance;
    const messages = read("config/i18n/ui-strings.json");
    for (const locale of ["zh-Hans", "ja"]) {
        await installUiLocale(locale);
        assert.equal(i18n.t("shelter.title"), locale === "ja" ? "月神のシェルター" : "月神庇护所");
        for (const [key, texts] of Object.entries(messages)) {
            if (key.startsWith("shelter.") || key.startsWith("socket.failure.SHELTER_")) {
                assert.equal(i18n.text(key), texts[locale], locale + "/" + key);
            }
        }
        assert.equal(rules.events.length, 16);
        const events = new Set(rules.events.map(({ eventId }) => i18n.text(Display.eventKey(eventId))));
        assert.ok(!events.has(undefined));
        assert.equal(events.size, 16);
        for (const { attr, value } of rules.buffs) {
            assert.ok(i18n.t("shelter.attr" + attr, Display.percent(value)).includes("+0.5%"));
        }
        const elements = [1, 2, 3, 4, 5].map(id => i18n.t("shelter.elem" + id));
        assert.deepEqual(elements, locale === "ja" ? ["火", "水", "木", "光", "闇"] : ["火", "水", "木", "光", "暗"]);
        assert.equal(i18n.t("shelter.floor", 200), locale === "ja" ? "200階" : "第 200 层");
    }
}

configuration();
projection();
void playback().then(localized).then(() => console.log("庇护所展示通过双语事件与增益、五档击杀奖、名册、残血、中心锁、大厅入口及真实回执播放与跳过"))
    .catch(error => { console.error(error); process.exitCode = 1; });
