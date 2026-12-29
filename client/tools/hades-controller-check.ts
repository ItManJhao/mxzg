/** 冥域两域报价、红点、重连原单与上海日界。仅替换认证出口，不改真实时钟和背包逻辑。 */
import { strict as assert } from "node:assert";
import type { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { HadesController } from "../assets/scripts/features/hades/HadesController";
import { HadesModel } from "../assets/scripts/features/hades/HadesModel";
import type { HadesState } from "../assets/scripts/features/hades/data/HadesData";
import { HadesEvent } from "../assets/scripts/features/hades/utils/HadesEvent";
import { HadesRulesUtils as Rules } from "../assets/scripts/features/hades/utils/HadesRulesUtils";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { ApplicationRedDots } from "../assets/scripts/game/app/ApplicationRedDots";
import { HADES_RULES } from "../assets/scripts/game/config/HadesRules.generated";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { installUiLocale } from "./LocalizedUiFixture";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import type { BaseView } from "../assets/scripts/kernel/framework/ui/BaseView";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

async function main(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    const role = { id: "r1", level: 139 };
    const equipment = { worldLevel: 1 };
    const setWorld = (worldLevel: number) => {
        equipment.worldLevel = worldLevel;
        HeroRosterModel.instance.replace({ status: "ready", heroes: [], godEquipment: equipment } as any);
    };
    const setBag = (first: number, second: number) => {
        BagModel.instance.replaceAll([first, second].map((quantity, i) => ({
            itemId: 901826 + i, quantity,
        })).filter(item => item.quantity));
    };
    const initial: HadesState = {
        roleId: role.id, domain1Floor: 0, domain1Power: 0, domain1ReachedAt: 0,
        domain2Floor: 0, domain2Power: 0, domain2ReachedAt: 0, maxSweepCount: 6,
        sweepCount: 0, requiredRoleLevel: 140, requiredWorldLevel: 1, resetAtSeconds: 1100, assetRevision: 5,
    };
    const requests: Array<{ name: string; body: any; reply: (value: object) => void; fail: (error: unknown) => void }> = [];
    const deliver: AccountOperations["deliver"] = async (name, body, accept, fail) => {
        requests.push({ name, body, fail, reply: value => accept({ name, body: value, kind: "response", ok: true, version: 1 }) });
    };
    const take = (name: string) => {
        const pending = requests.shift()!;
        assert.equal(pending.name, name);
        return pending;
    };
    const controller = HadesController.instance;
    const payouts: string[] = [];
    const actions: string[] = [];
    const closedRanks: number[] = [];
    GlobalEvent.instance.on(HadesEvent.RankFailed, actions, domain => closedRanks.push(domain));
    const dots = new ApplicationRedDots({ snapshot: { role: null } } as AccountModel);
    const red = GlobalRedDot.instance;
    const toast = GlobalUI.instance.toast;
    const messages: string[] = [];
    GlobalUI.instance.toast = message => { messages.push(message); };
    GlobalEvent.instance.on(HadesEvent.Formation, actions, args => args.complete(true));
    GlobalEvent.instance.on(HadesEvent.Guide, actions, arg => actions.push(String(arg)));
    GlobalEvent.instance.on(HadesEvent.STALL, actions, arg => actions.push(String(arg)));
    GlobalClock.instance.synchronize(1_000_000);
    controller.configure({ deliver }, { snapshot: { role } } as AccountModel,
        { restoreItems: id => { payouts.push(id); return "queued"; } });
    controller.initialize();
    try {
        dots.setReady(true);
        setWorld(1);
        setBag(1, 0);
        controller.sync(true);
        assert.equal(controller.gateCode, "HADES_ROLE_LEVEL");
        role.level = 140;
        setWorld(0);
        controller.sync(true);
        assert.equal(controller.gateCode, "HADES_WORLD_LEVEL");
        assert(!controller.reminder && !requests.length);
        setWorld(1);
        controller.sync(true);
        take(Protocol.HADES_INFO).reply(initial);
        assert(controller.reminder && controller.domainDot(1) && !controller.domainDot(2));
        assert(red.isVisible(GameRedDotKey.HADES) && red.isVisible(GameRedDotKey.ANCIENT));
        assert.equal(Rules.floor(1, 7).showFloor, 1);
        assert.equal(Rules.floor(2, 7).cost.quantity, 2);
        const choose = (domain: number, floor: number) => controller.selectChallenge(domain, floor, {} as BaseView);
        choose(1, 7);
        assert.equal(requests.length, 0);
        const state = { ...initial, domain1Floor: 6, domain2Floor: 12, assetRevision: 7 };
        controller.refresh();
        take(Protocol.HADES_INFO).reply(state);
        assert(!controller.reminder);
        setBag(2, 0);
        assert(controller.domainDot(1) && !controller.domainDot(2));
        choose(1, 7);
        choose(1, 7);
        const fight = take(Protocol.HADES_CHALLENGE);
        assert.equal(fight.body.expectedFloor, 7);
        assert.equal(requests.length, 0);
        fight.fail(new SocketFailure("HADES_EMPTY_TEAM"));
        assert.equal(actions.pop(), "formation");
        setBag(1, 1);
        assert(controller.domainDot(1) && controller.domainDot(2));
        assert.equal(Rules.sweepRewards(1, 6).find(item => item.itemId === 1031001)?.quantity, 6);
        assert.equal(Rules.sweepRewards(2, 12).filter(item => item.itemId >= 904101 && item.itemId <= 904112).length, 12);
        controller.loadRank(1);
        const oldRank = take(Protocol.HADES_RANK);
        controller.loadRank(2);
        take(Protocol.HADES_RANK).reply({ roleId: role.id, domain: 2, own: { rank: 0 } });
        oldRank.reply({ roleId: role.id, domain: 1 });
        assert.equal(controller.rank?.domain, 2);
        // 重开同域时隐藏旧名次。重试只挂主城时钟，关闭榜窗或切域就丢弃。
        await installUiLocale("ja");
        controller.loadRank(2);
        assert.equal(controller.rank, null);
        const full = () => take(Protocol.HADES_RANK).fail(new SocketFailure("BUSY", "raw"));
        full();
        controller.tick();
        assert.equal(requests.length, 0);
        for (const seconds of [1010, 1020]) {
            GlobalClock.instance.synchronize(seconds * 1000);
            controller.tick();
            controller.tick();
            assert.equal(requests.length, 1);
            full();
        }
        GlobalClock.instance.synchronize(1030000);
        controller.tick();
        assert(!requests.length);
        assert.deepEqual(closedRanks, [2]);
        assert.equal(messages.pop(), GlobalI18n.instance.t("login.failure.BUSY"));
        controller.loadRank(1);
        take(Protocol.HADES_RANK).fail(new SocketFailure("HADES_INVALID", "raw"));
        assert.deepEqual(closedRanks, [2, 1]);
        assert.equal(messages.pop(), GlobalI18n.instance.t("hades.failure.HADES_INVALID"));
        controller.loadRank(2);
        full();
        controller.cancelRank();
        GlobalClock.instance.synchronize(1040000);
        controller.tick();
        assert(!requests.length);
        controller.loadRank(2);
        const lateRank = take(Protocol.HADES_RANK);
        controller.cancelRank();
        lateRank.fail(new SocketFailure("HADES_INVALID"));
        assert.deepEqual(closedRanks, [2, 1]);
        controller.loadRank(2);
        full();
        GlobalClock.instance.synchronize(1050000);
        controller.tick();
        take(Protocol.HADES_RANK).reply({ roleId: role.id, domain: 2, own: { rank: 1 } });
        assert.equal(controller.rank?.own.rank, 1);
        // 已消耗一次繁忙重试后重连，只剩一次额外补读。
        controller.loadRank(1);
        full();
        controller.pause();
        controller.sync(true, true);
        take(Protocol.HADES_INFO).reply(state);
        full();
        GlobalClock.instance.synchronize(1060000);
        controller.tick();
        full();
        assert.equal(messages.pop(), GlobalI18n.instance.t("login.failure.BUSY"));
        assert.deepEqual(closedRanks, [2, 1, 1]);
        await installUiLocale();
        const confirm = (count: number) => controller.sweep(2, count, 12, initial.resetAtSeconds);
        for (let count = 0; count < HADES_RULES.sweepCosts.length; count++) {
            assert.equal(controller.reminder, count < 3);
            assert.equal(red.isVisible(GameRedDotKey.HADES), count < 3);
            assert.equal(red.isVisible(GameRedDotKey.ANCIENT), count < 3);
            assert.equal(HADES_RULES.sweepCosts[count].some(cost => cost.itemId === 900002), count >= 3);
            confirm(count);
            confirm(count);
            const first = take(Protocol.HADES_SWEEP);
            assert(first.body.requestId && first.body.domain === 2 && first.body.expectedSweepCount === count);
            assert.equal(requests.length, 0);
            const next = { ...state, sweepCount: count + 1, assetRevision: count + 8 };
            const receipt = { ...first.body, state: next, rewards: Rules.sweepRewards(2, 12) };
            if (count === 3) {
                first.fail(new SocketFailure("DISCONNECTED"));
                controller.sync(true, true);
                const retry = take(Protocol.HADES_SWEEP);
                assert.deepEqual(retry.body, first.body);
                first.reply(receipt);
                assert(controller.busy && controller.state?.sweepCount === 3);
                retry.reply(receipt);
                take(Protocol.HADES_INFO).reply(next);
                assert.deepEqual(payouts, [first.body.requestId]);
            } else {
                first.reply(receipt);
            }
            assert.equal(controller.state?.sweepCount, count + 1);
        }
        assert(!controller.reminder);
        GlobalClock.instance.synchronize(1_101_000);
        controller.tick();
        controller.tick();
        const today = { ...state, assetRevision: 13, resetAtSeconds: 87500 };
        take(Protocol.HADES_INFO).reply(today);
        assert(!HadesModel.instance.commit({ ...state, assetRevision: 14, sweepCount: 6 }));
        assert(!HadesModel.instance.commit({ ...today, assetRevision: 12 }));
        assert.equal(controller.state?.sweepCount, 0);
        assert(controller.reminder);
        confirm(0);
        take(Protocol.HADES_INFO).reply(today);
        for (const code of ["HADES_MAX_FLOOR", "HADES_FLOOR_MISMATCH", "HADES_SWEEP_LOCKED",
            "HADES_SWEEP_COUNT_MAX", "HADES_SWEEP_COUNT_MISMATCH", "HADES_TICKET_INSUFFICIENT",
            "NOT_ENOUGH_DIAMONDS", "HADES_INVALID", "IDEMPOTENCY_CONFLICT", "HADES_ROLE_LEVEL", "HADES_WORLD_LEVEL"]) {
            controller.sweep(2, 0, 12, today.resetAtSeconds);
            take(Protocol.HADES_SWEEP).fail(new SocketFailure(code));
            if (["HADES_MAX_FLOOR", "HADES_FLOOR_MISMATCH", "HADES_SWEEP_LOCKED",
                "HADES_SWEEP_COUNT_MAX", "HADES_SWEEP_COUNT_MISMATCH"].includes(code)) {
                take(Protocol.HADES_INFO).reply(today);
            }
            assert(!controller.busy && !requests.length);
        }
        assert.equal(messages.length, 13);
        assert.deepEqual(actions, ["23", "diamonds", "ancient", "ancient"]);
        controller.buyTicket(1);
        controller.buyTicket(2);
        assert.deepEqual(actions.slice(-2), ["22", "23"]);
        // 原单在上海午夜前落库、跨日后重连；仅恢复奖励，等待新报价。
        controller.sweep(2, 0, 12, today.resetAtSeconds);
        const beforeMidnight = take(Protocol.HADES_SWEEP);
        controller.pause();
        GlobalClock.instance.synchronize(87_501_000);
        controller.sync(true, true);
        const replayed = take(Protocol.HADES_SWEEP);
        assert.deepEqual(replayed.body, beforeMidnight.body);
        replayed.reply({ ...replayed.body, rewards: [], state: { ...today, sweepCount: 1, assetRevision: 14 } });
        assert.equal(controller.state?.sweepCount, 0);
        const tomorrow = { ...today, assetRevision: 14, resetAtSeconds: 173900 };
        take(Protocol.HADES_INFO).reply(tomorrow);
        assert.deepEqual(controller.state, tomorrow);
        assert.equal(payouts.length, 2);
        controller.sweep(2, 0, 12, tomorrow.resetAtSeconds);
        const late = take(Protocol.HADES_SWEEP);
        controller.loadRank(2);
        full();
        controller.pause();
        controller.resetSession();
        GlobalClock.instance.synchronize(87_505_000);
        controller.tick();
        late.reply({ state: today });
        assert(!controller.state && !controller.rank && !controller.reminder && !controller.busy);
        assert.equal(requests.length, 0);
    } finally {
        dots.dispose();
        red.reset();
        GlobalUI.instance.toast = toast;
        GlobalEvent.instance.offTarget(actions);
        controller.dispose();
        HeroRosterModel.instance.reset();
        BagModel.instance.reset();
        GlobalClock.instance.invalidate();
    }
    console.log("PASS hades gates, both domains, 6 quotes, retries, rank retry budget/ja/close, midnight, error routing and role cleanup");
}
void main();
