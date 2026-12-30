/** 时空魔塔请求专项。以真实时钟、事件、红点和模型验证布阵、周界、回执与换号隔离。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";
import type { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { BattleSessionManager } from "../assets/scripts/features/battle/BattleSessionManager";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { TimeTowerController } from "../assets/scripts/features/timetower/TimeTowerController";
import { TimeTowerModel } from "../assets/scripts/features/timetower/TimeTowerModel";
import type { TimeTowerChallengeReceipt, TimeTowerState } from "../assets/scripts/features/timetower/data/TimeTowerData";
import { TimeTowerEvent } from "../assets/scripts/features/timetower/utils/TimeTowerEvent";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { ApplicationRedDots } from "../assets/scripts/game/app/ApplicationRedDots";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { installUiLocale } from "./LocalizedUiFixture";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import type { BaseView } from "../assets/scripts/kernel/framework/ui/BaseView";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

const { TIME_TOWER_INFO: info, TIME_TOWER_RANK: rank, TIME_TOWER_CHALLENGE: fight } = Protocol;

/** 可选读取 Java 引擎原战报。验证独立通道拒绝错关或错胜负，跳关结算不生成额外战斗。 */
function checkPlayback(folder: string): void {
    let now = 0;
    const manager = new BattleSessionManager(() => now);
    try {
        for (const mission of [1, 7, 721, 722, 999, 1000]) {
            const bytes = readFileSync(join(folder, mission + ".pb"));
            const battleReport = mxzg.game.BattleReplay.decode(bytes);
            const won = battleReport.outcome === "ATTACKER_WIN";
            const receipt = { mission, won, battleReport } as TimeTowerChallengeReceipt;
            const current = manager.startTimeTower(receipt, String(mission));
            assert.deepEqual(Buffer.from(current.bytes), bytes);
            assert.equal(current.report.maxRounds, 15);
            assert.equal(current.report.scenario, "timetower:" + mission);
            assert.throws(() => manager.startTimeTower({ ...receipt, mission: mission + 1 }, "bad"));
            assert.throws(() => manager.startTimeTower({ ...receipt, won: !won }, "bad"));
            assert.equal(manager.get("timetower"), current);
            manager.attach(current, () => {});
            manager.detach(current);
            now += Math.ceil(current.timeline.duration / 2);
            const resume = manager.get("timetower")!;
            assert(resume.stepIndex > 0 && !resume.finished);
            manager.attach(resume, () => {});
            manager.finish(resume, true);
            manager.detach(resume);
            assert(manager.get("timetower")?.finished);
            const replay = manager.start("timetower", current.bytes, current.title, current.payload);
            manager.clear(current);
            assert.equal(manager.get("timetower"), replay);
            assert.equal(replay.payload, receipt);
            now += replay.timeline.duration + 1;
            assert(manager.get("timetower")?.finished);
            manager.clear(replay);
            assert(!manager.hasTimer && !manager.get("timetower"));
            console.log("PASS timeTower combat + replay", current.report.scenario, current.report.outcome,
                current.report.steps.length, "steps", bytes.length, "bytes");
        }
    } finally {
        manager.resetSession();
    }
}

async function main(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    if (process.env.MXZG_TIME_TOWER_REPLAYS) {
        checkPlayback(process.env.MXZG_TIME_TOWER_REPLAYS);
    }
    const role = { id: "r1", level: 94 };
    const setWorld = (worldLevel: number) => HeroRosterModel.instance.replace({
        status: "ready", heroes: [], godEquipment: { worldLevel },
    } as any);
    const clock = (seconds: number) => GlobalClock.instance.synchronize(seconds * 1000);
    const seasonWeek = "2026-12-28";
    const monday = Date.parse(seasonWeek + "T00:00:00+08:00") / 1000;
    const nextWeek = monday + 7 * 86400;
    const close = nextWeek - 1800;
    const open: TimeTowerState = {
        roleId: role.id, seasonWeek, stage: 2, stageEndAtSeconds: close, nextStartAtSeconds: nextWeek,
        requiredRoleLevel: 95, requiredWorldLevel: 1, currentLayer: 721, maxLayer: 721, marks: [],
        weekPass: 2, remainingHearts: 3, maxHearts: 3, teamJewelStars: 25, nextRequiredJewelStars: 25, assetRevision: 5,
    };
    const requests: Array<{ name: string; body: any; reply: (value: object) => void; fail: (error: Error) => void }> = [];
    const deliver: AccountOperations["deliver"] = async (name, body, accept, fail) => {
        requests.push({ name, body, fail, reply: value => accept({ name, body: value, kind: "response", ok: true, version: 1 }) });
    };
    const take = (name: string) => {
        const request = requests.shift();
        assert.equal(request?.name, name);
        return request!;
    };
    const events = GlobalEvent.instance;
    const controller = TimeTowerController.instance;
    const model = TimeTowerModel.instance;
    const account = { snapshot: { role } } as AccountModel;
    const manager = BattleSessionManager.instance;
    const start = manager.startTimeTower;
    const played: string[] = [];
    manager.startTimeTower = receipt => {
        played.push(receipt.requestId);
        return {} as ReturnType<typeof start>;
    };
    const dots = new ApplicationRedDots({ snapshot: { role: null } } as AccountModel);
    const red = GlobalRedDot.instance;
    const toast = GlobalUI.instance.toast;
    const messages: string[] = [];
    GlobalUI.instance.toast = message => { messages.push(message); };
    let complete!: (saved: boolean) => void;
    let failures = 0;
    events.on(TimeTowerEvent.Formation, messages, event => { complete = event.complete; });
    events.on(TimeTowerEvent.RankFailed, messages, () => failures++);
    const select = () => controller.selectChallenge({} as BaseView);
    const answerInfo = (state: TimeTowerState) => {
        controller.refresh();
        take(info).reply(state);
    };
    controller.configure({ deliver }, account);
    controller.initialize();
    try {
        clock(monday + 10);
        setWorld(1);
        dots.setReady(true);
        controller.sync(true);
        assert.equal(controller.gateCode, "TIME_TOWER_ROLE_LEVEL");
        role.level = 95;
        setWorld(0);
        controller.sync(true);
        assert.equal(controller.gateCode, "TIME_TOWER_WORLD_LEVEL");
        assert(!controller.reminder && !requests.length);
        setWorld(1);
        BagModel.instance.replaceAll([{ itemId: 902035, quantity: 5000 }]);
        controller.sync(true, false, 5);
        controller.sync(true);
        assert.equal(requests.length, 0, "入城预读不要挤占登录首秒");
        clock(monday + 13);
        controller.tick();
        controller.tick();
        take(info).reply(open);
        assert.equal(controller.tokens, 5000);
        assert(controller.reminder && red.isVisible(GameRedDotKey.TIME_TOWER) && red.isVisible(GameRedDotKey.ANCIENT));
        for (const [patch, code] of [
            [{ currentLayer: 1000 }, "TIME_TOWER_FINISHED"],
            [{ remainingHearts: 0 }, "TIME_TOWER_HEARTS_EXHAUSTED"],
            [{ teamJewelStars: 24 }, "TIME_TOWER_JEWEL_STAR"],
            [{ stage: 3 }, "TIME_TOWER_NOT_OPEN"],
        ] as const) {
            model.reset();
            answerInfo({ ...open, ...patch });
            assert.equal(controller.challengeCode, code);
            assert(!controller.reminder && !red.isVisible(GameRedDotKey.TIME_TOWER));
            select();
            assert(!complete && !requests.length);
        }
        answerInfo(open);
        select();
        assert(!requests.length);
        complete(false);
        assert(!requests.length);
        select();
        controller.sync(true, false, 6);
        assert(!controller.reminder && !red.isVisible(GameRedDotKey.TIME_TOWER));
        complete(true);
        take(info).reply({ ...open, assetRevision: 6, teamJewelStars: 24 });
        assert(!controller.reminder && !requests.length, "换阵后宝石不足不提交挑战");
        controller.sync(true, false, 7);
        clock(monday + 20);
        controller.tick();
        const armed = { ...open, assetRevision: 7 };
        take(info).reply(armed);
        assert(controller.reminder);
        select();
        const day = monday + 86400;
        clock(day);
        assert(!controller.reminder);
        complete(true);
        controller.tick();
        take(info).reply(armed);
        assert(controller.reminder && !requests.length, "跨日旧布阵不能代扣今天的挑战心");
        select();
        complete(true);
        // 预检遇到繁忙再跨日，不能以昨天的确认自动提交今天的挑战。
        take(info).fail(new SocketFailure("BUSY"));
        clock(day + 86400);
        controller.tick();
        take(info).reply(armed);
        assert(!requests.length && !controller.busy, "旧日预检跨日只刷新，不发起挑战");
        select();
        complete(true);
        const formation = take(info);
        complete(true);
        formation.reply(armed);
        const original = take(fight);
        assert.equal(original.body.expectedSeasonWeek, seasonWeek);
        assert.equal(original.body.expectedMission, 722);
        assert(original.body.requestId);
        controller.refresh();
        select();
        assert(!requests.length && controller.busy);
        original.fail(new SocketFailure("DISCONNECTED"));
        controller.sync(true, true, 9);
        const replay = take(fight);
        assert.deepEqual(replay.body, original.body);
        const receipt = { requestId: original.body.requestId, seasonWeek, mission: 722,
            state: { ...armed, currentLayer: 722, assetRevision: 8 } };
        original.reply(receipt);
        assert(!played.length);
        replay.reply(receipt);
        assert.deepEqual(played, [receipt.requestId]);
        assert.equal(controller.state, armed);
        assert(!controller.reminder);
        const current = { ...armed, currentLayer: 726, assetRevision: 9 };
        take(info).reply(current);
        assert(controller.reminder && !model.commit(receipt.state));
        assert(!model.commit({ ...current, currentLayer: 725 }));
        assert(!model.commit({ ...current, roleId: "other" }));
        // 服务端拒绝只补读，不把过期选择替换成下一关或新一周再发。
        for (const locale of ["zh-Hans", "ja"]) {
            await installUiLocale(locale);
            for (const code of ["TIME_TOWER_ROLE_LEVEL", "TIME_TOWER_WORLD_LEVEL", "TIME_TOWER_NOT_OPEN",
                "TIME_TOWER_HEARTS_EXHAUSTED", "TIME_TOWER_FINISHED", "TIME_TOWER_EMPTY_TEAM",
                "TIME_TOWER_JEWEL_STAR", "TIME_TOWER_SESSION_CHANGED", "TIME_TOWER_DAY_CHANGED",
                "TIME_TOWER_SEASON_CHANGED", "TIME_TOWER_MISSION_CHANGED", "TIME_TOWER_REPORT_TOO_LARGE",
                "TIME_TOWER_INVALID", "IDEMPOTENCY_CONFLICT"]) {
                select();
                complete(true);
                take(info).reply(current);
                take(fight).fail(new SocketFailure(code));
                const key = "timetower.failure." + code;
                assert.equal(messages.pop(), GlobalI18n.instance.t(key));
                assert.notEqual(GlobalI18n.instance.t(key), key);
                take(info).reply(current);
                assert(!requests.length && !controller.busy && controller.reminder);
            }
        }
        // 打开的榜单跨周重取。第 51 名独立于前 50 行，旧周晚到不得覆盖。
        controller.loadRank();
        const initialRank = take(rank);
        assert.deepEqual(initialRank.body, { seasonWeek });
        clock(close - 1);
        controller.tick();
        take(info).reply(current);
        const late = take(rank);
        assert.equal(controller.remainingSeconds, 1);
        assert(controller.reminder);
        clock(close);
        controller.tick();
        assert(!controller.reminder && !red.isVisible(GameRedDotKey.TIME_TOWER));
        const display = { ...current, stage: 3, stageEndAtSeconds: nextWeek };
        take(info).reply(display);
        take(rank).reply({ roleId: role.id, seasonWeek, own: { rank: 51 } });
        assert.equal(controller.rank?.own.rank, 51);
        assert(!controller.reminder);
        clock(nextWeek);
        controller.tick();
        const restarted = { ...current, seasonWeek: "2027-01-04", weekPass: 0, stageEndAtSeconds: close + 604800 };
        take(info).reply(restarted);
        late.reply({ roleId: role.id, seasonWeek, own: { rank: 2 } });
        assert.equal(controller.rank, null);
        assert(controller.reminder && !model.commit(display));
        const newRank = take(rank);
        assert.equal(newRank.body.seasonWeek, restarted.seasonWeek);
        newRank.fail(new SocketFailure("BUSY"));
        for (const offset of [2, 4]) {
            clock(nextWeek + offset);
            controller.tick();
            take(rank).fail(new SocketFailure("BUSY"));
        }
        assert.equal(failures, 1);
        controller.loadRank();
        const hidden = take(rank);
        controller.cancelRank();
        hidden.reply({ roleId: role.id, seasonWeek: restarted.seasonWeek, own: { rank: 3 } });
        assert(!controller.rank);
        select();
        complete(true);
        take(info).reply(restarted);
        const pending = take(fight);
        // 首次发送在本地因满载明确被拒，不得跨日自动代扣新一天的心。
        pending.fail(new SocketFailure("BUSY"));
        clock(nextWeek + 86400);
        controller.tick();
        assert(!requests.some(r => r.name === fight));
        take(info).reply(restarted);
        clock(nextWeek + 86402);
        controller.tick();
        take(info).reply(restarted);
        assert(!controller.busy && controller.reminder);
        select();
        complete(true);
        take(info).reply(restarted);
        const lost = take(fight);
        lost.fail(new SocketFailure("DISCONNECTED"));
        controller.sync(true, true);
        // 原单结果未知时，重连再次遇到繁忙只能追同一请求。
        take(fight).fail(new SocketFailure("BUSY"));
        assert(controller.busy);
        clock(nextWeek + 86404);
        controller.tick();
        const retry = take(fight);
        assert.deepEqual(retry.body, lost.body);
        controller.pause();
        controller.resetSession();
        retry.reply({ ...receipt, requestId: pending.body.requestId });
        initialRank.reply({ roleId: role.id, seasonWeek, own: { rank: 5 } });
        controller.tick();
        assert.equal(played.length, 1);
        assert(!controller.state && !controller.rank && !controller.busy && !controller.reminder);
        assert(!red.isVisible(GameRedDotKey.TIME_TOWER) && !requests.length);
    } finally {
        manager.startTimeTower = start;
        dots.dispose();
        red.reset();
        GlobalUI.instance.toast = toast;
        events.offTarget(messages);
        controller.dispose();
        HeroRosterModel.instance.reset();
        BagModel.instance.reset();
        GlobalClock.instance.invalidate();
    }
    console.log("PASS timeTower eligibility, revalidated formation, 722 jewels, Shanghai midnight, 23:30, weekly rank, 14 errors × 2 locales, replay and reset");
}

void main();
