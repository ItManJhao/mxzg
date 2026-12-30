/** 浮空岛权威阶段、付费确认和重连原单。模拟认证传输，保留实际 Model、时钟、红点和双语资源。 */
import { strict as assert } from "node:assert";
import type { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { BattleSessionManager } from "../assets/scripts/features/battle/BattleSessionManager";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { FloatingIslandsController } from "../assets/scripts/features/floating/FloatingIslandsController";
import { FloatingIslandsModel } from "../assets/scripts/features/floating/FloatingIslandsModel";
import type { FloatingIslandsState } from "../assets/scripts/features/floating/data/FloatingIslandsData";
import { FloatingIslandsEvent } from "../assets/scripts/features/floating/utils/FloatingIslandsEvent";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { ApplicationRedDots } from "../assets/scripts/game/app/ApplicationRedDots";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import type { BaseView } from "../assets/scripts/kernel/framework/ui/BaseView";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { installUiLocale } from "./LocalizedUiFixture";

const { FLOATING_INFO: info, FLOATING_RANK: rank, FLOATING_CHALLENGE: fight, FLOATING_BUY_COUNT: buy } = Protocol;

async function main(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    const role = { id: "r1", level: 84 };
    const setWorld = (worldLevel: number) => HeroRosterModel.instance.replace({
        status: "ready", heroes: [], godEquipment: { worldLevel },
    } as any);
    const clock = (seconds: number) => GlobalClock.instance.synchronize(seconds * 1000);
    const closed: FloatingIslandsState = {
        roleId: role.id, sessionDay: "2026-12-26", stage: 1, stageEndAtSeconds: 1100,
        requiredRoleLevel: 85, requiredWorldLevel: 1, serverTotalDamage: 0, ownTotalDamage: 0, ownBestDamage: 0,
        topThree: [], remainingAttempts: 0, boughtCount: 0, maxBuyCount: 10, nextBuyPrice: 0, assetRevision: 5,
    };
    const open = { ...closed, sessionDay: "2026-12-29", stage: 2, stageEndAtSeconds: 2000,
        remainingAttempts: 3, nextBuyPrice: 100 };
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
    const controller = FloatingIslandsController.instance;
    const model = FloatingIslandsModel.instance;
    const account = { snapshot: { role } } as AccountModel;
    const manager = BattleSessionManager.instance;
    const start = manager.startFloating;
    const played: string[] = [];
    manager.startFloating = receipt => {
        played.push(receipt.sessionDay);
        return {} as ReturnType<typeof start>;
    };
    const dots = new ApplicationRedDots({ snapshot: { role: null } } as AccountModel);
    const red = GlobalRedDot.instance;
    const toast = GlobalUI.instance.toast;
    const messages: string[] = [];
    GlobalUI.instance.toast = message => { messages.push(message); };
    let complete!: (saved: boolean) => void;
    let failures = 0;
    events.on(FloatingIslandsEvent.Formation, messages, event => { complete = event.complete; });
    events.on(FloatingIslandsEvent.RankFailed, messages, () => failures++);
    const select = () => controller.selectChallenge({} as BaseView);
    const answerInfo = (state: FloatingIslandsState) => {
        controller.refresh();
        take(info).reply(state);
    };
    controller.configure({ deliver }, account);
    controller.initialize();
    try {
        clock(1000);
        setWorld(1);
        dots.setReady(true);
        controller.sync(true);
        assert.equal(controller.gateCode, "FLOATING_ROLE_LEVEL");
        role.level = 85;
        setWorld(0);
        controller.sync(true);
        assert.equal(controller.gateCode, "FLOATING_WORLD_LEVEL");
        assert(!requests.length && !controller.reminder);
        setWorld(1);
        BagModel.instance.replaceAll([{ itemId: 902034, quantity: 5000 }]);
        controller.sync(true);
        controller.sync(true);
        take(info).reply(closed);
        assert.equal(controller.tokens, 5000);
        assert(!controller.active && !controller.reminder);
        select();
        assert(!complete && !requests.length);
        controller.loadRank();
        const old = take(rank);
        assert.equal(old.body.sessionDay, closed.sessionDay);
        clock(1100);
        controller.tick();
        controller.tick();
        assert.equal(controller.remainingSeconds, 0);
        take(info).reply(open);
        assert(controller.active && controller.reminder);
        assert(red.isVisible(GameRedDotKey.FLOATING) && red.isVisible(GameRedDotKey.ANCIENT));
        old.reply({ ...old.body, roleId: role.id, own: { rank: 1 } });
        assert.equal(controller.rank, null);
        const current = take(rank);
        assert.equal(current.body.sessionDay, open.sessionDay);
        const leader = { rank: 1, name: "A" };
        current.reply({ ...current.body, roleId: role.id, own: { rank: 0 }, entries: [leader],
            serverTotalDamage: 5000000001 });
        assert.equal(controller.state?.serverTotalDamage, 5000000001);
        assert.equal(controller.state?.topThree[0].name, "A");
        assert.equal(controller.rank?.own.rank, 0);
        controller.cancelRank();

        select();
        complete(false);
        assert(!requests.length);
        select();
        complete(true);
        complete(true);
        const rejected = take(fight);
        assert.equal(rejected.body.expectedSessionDay, open.sessionDay);
        assert(!requests.length);
        rejected.fail(new SocketFailure("FLOATING_EMPTY_TEAM"));
        assert.equal(controller.state?.serverTotalDamage, 5000000001);
        let state = { ...controller.state!, remainingAttempts: 0, assetRevision: 8 };
        answerInfo(state);
        assert(!controller.reminder && !red.isVisible(GameRedDotKey.ANCIENT));
        assert(state.nextBuyPrice);
        for (let i = 0; i < 6; i++) {
            const quote = state;
            controller.buyCount(quote);
            controller.buyCount(quote);
            const order = take(buy);
            assert(!requests.length);
            assert.deepEqual(order.body, { requestId: order.body.requestId, expectedSessionDay: open.sessionDay,
                expectedBoughtCount: i, expectedPrice: i < 5 ? 100 : 200 });
            assert(order.body.requestId);
            state = { ...state, remainingAttempts: i + 1, boughtCount: i + 1,
                assetRevision: state.assetRevision + 1, nextBuyPrice: i < 4 ? 100 : 200 };
            const receipt = { ...order.body, sessionDay: open.sessionDay, state };
            if (i === 4) {
                order.fail(new SocketFailure("DISCONNECTED"));
                assert(controller.busy);
                controller.sync(true, true);
                const retry = take(buy);
                assert.deepEqual(order.body, retry.body);
                order.reply(receipt);
                assert.equal(controller.state?.boughtCount, 4);
                retry.reply(receipt);
                take(info).reply(state);
                controller.buyCount(quote);
                take(info).reply(state);
            } else {
                order.reply(receipt);
            }
            assert.equal(controller.state?.boughtCount, i + 1);
            assert(controller.reminder);
        }
        assert(!model.commit({ ...state, assetRevision: 8 }));
        assert(!model.commit({ ...closed, assetRevision: 50 }));
        assert.equal(controller.state, state);

        // 重连重放被拒仍须补读，保证当前场与中断期间打开的排行榜恢复。
        controller.buyCount(state);
        const interrupted = take(buy);
        interrupted.fail(new SocketFailure("DISCONNECTED"));
        controller.sync(true, true);
        const replayed = take(buy);
        assert.deepEqual(replayed.body, interrupted.body);
        replayed.fail(new SocketFailure("NOT_ENOUGH_DIAMONDS"));
        take(info).reply(state);
        assert(!controller.busy && !requests.length);

        for (const lang of ["zh-Hans", "ja"]) {
            await installUiLocale(lang);
            for (const code of ["FLOATING_ROLE_LEVEL", "FLOATING_WORLD_LEVEL", "FLOATING_NOT_OPEN", "FLOATING_SESSION_CHANGED",
                "FLOATING_EMPTY_TEAM", "FLOATING_ATTEMPTS_EXHAUSTED", "FLOATING_BUY_LIMIT", "FLOATING_PRICE_CHANGED",
                "NOT_ENOUGH_DIAMONDS", "FLOATING_INVALID", "IDEMPOTENCY_CONFLICT", "FLOATING_REPORT_TOO_LARGE",
                "FLOATING_DAMAGE_OVERFLOW"]) {
                controller.buyCount(state);
                take(buy).fail(new SocketFailure(code));
                const key = "floating.failure." + code;
                assert.equal(messages.pop(), GlobalI18n.instance.t(key));
                assert.notEqual(GlobalI18n.instance.t(key), key);
                if (code === "FLOATING_PRICE_CHANGED") {
                    assert.equal(requests[0]?.name, info);
                }
                if (requests.length) {
                    take(info).reply(state);
                }
                assert(!controller.busy && !requests.length);
            }
        }
        controller.loadRank();
        for (const sec of [1200, 1210, 1220]) {
            take(rank).fail(new SocketFailure("BUSY"));
            clock(sec);
            controller.tick();
        }
        assert.equal(failures, 1);
        assert(!requests.length);
        controller.loadRank();
        const gone = take(rank);
        controller.cancelRank();
        gone.fail(new SocketFailure("FLOATING_INVALID"));
        assert.equal(failures, 1);
        select();
        clock(2000);
        complete(true);
        assert(!controller.reminder && !controller.active);
        controller.tick();
        const display = { ...state, stage: 3, stageEndAtSeconds: 2200, remainingAttempts: 0, nextBuyPrice: 0 };
        take(info).reply(display);
        assert.equal(controller.state?.stage, 3);
        assert(!requests.length);
        clock(2200);
        controller.tick();
        take(info).fail(new SocketFailure("BUSY"));
        controller.tick();
        assert(!requests.length);
        const rest = { ...display, stage: 1, stageEndAtSeconds: 3000 };
        clock(2210);
        controller.tick();
        take(info).reply(rest);
        assert.equal(controller.state?.stage, 1);
        assert(!model.commit(display));
        clock(3000);
        controller.tick();
        const next = { ...open, sessionDay: "2026-12-31", stageEndAtSeconds: 4000, assetRevision: 21 };
        take(info).reply(next);
        controller.buyCount(next);
        const pending = take(buy);
        controller.pause();
        controller.sync(true, true, 27);
        const retry = take(buy);
        retry.reply({ ...pending.body, state: { ...next, boughtCount: 1, assetRevision: 22 } });
        assert.equal(controller.state?.assetRevision, 21);
        take(info).reply({ ...next, assetRevision: 27, boughtCount: 3 });
        // 前一晚的挑战在展示期重连。仍播原战报，不能恢复挑战按钮或覆盖展示期总伤。
        select();
        complete(true);
        const saved = take(fight);
        const receipt = { requestId: saved.body.requestId, sessionDay: next.sessionDay,
            state: { ...next, remainingAttempts: 2, assetRevision: 28 } };
        controller.pause();
        clock(4001);
        controller.sync(true, true, 28);
        const restored = take(fight);
        assert.deepEqual(restored.body, saved.body);
        saved.reply(receipt);
        assert(!played.length);
        restored.reply(receipt);
        assert.deepEqual(played, [next.sessionDay]);
        assert.equal(controller.state?.remainingAttempts, 3);
        assert(!controller.active);
        take(info).reply({ ...next, stage: 3, stageEndAtSeconds: 4400, assetRevision: 28, remainingAttempts: 0 });
        assert.equal(controller.state?.stage, 3);
        assert(!controller.reminder && !requests.length);
        controller.loadRank();
        const lateRank = take(rank);
        controller.refresh();
        const lateRead = take(info);
        controller.resetSession();
        lateRank.reply({ roleId: role.id, sessionDay: next.sessionDay, own: { rank: 7 } });
        lateRead.reply(next);
        controller.tick();
        assert(!controller.state && !controller.rank && !controller.busy && !controller.reminder);
        assert(!red.isVisible(GameRedDotKey.FLOATING) && !requests.length);
    } finally {
        manager.startFloating = start;
        dots.dispose();
        red.reset();
        GlobalUI.instance.toast = toast;
        events.offTarget(messages);
        controller.dispose();
        HeroRosterModel.instance.reset();
        BagModel.instance.reset();
        GlobalClock.instance.invalidate();
    }
    console.log("PASS floating gates, 3 phases, stale days, 6 quotes, reconnect replay, serial refresh, bounded ranking, 13 errors × 2 locales and reset");
}

void main();
