/** 召唤祈愿的权威状态、断线重放、到期及三池公示回归。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import type { HeroPrayerState } from "../assets/scripts/features/hero/data/HeroPrayerData";
import { HeroPrayerController } from "../assets/scripts/features/hero/HeroPrayerController";
import { HeroPrayerUtils } from "../assets/scripts/features/hero/utils/HeroPrayerUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";

const controller = new HeroPrayerController();
const requests: { name: string; body: unknown; reply(value: unknown): void; fail(error: Error): void }[] = [];
const operations: Pick<AccountOperations, "deliver"> = {
    async deliver(name, body, receive, fail) {
        requests.push({ name, body, fail, reply: value => receive({ name, version: 1, kind: "response", ok: true, body: value }) });
    },
};
const status: HeroPrayerState = { roleId: "hero", serverTimeSeconds: 100, active: true, endsAtSeconds: 110,
    cost: 30, points: 40, priceMinor: 3200, durationDays: 30, currency: "CNY", orderPending: false, productId: "hero_prayer_30d" };

function take(name = Protocol.HERO_PRAYER_STATUS as string) {
    const next = requests.shift();
    assert(next);
    assert.equal(next.name, name);
    return next;
}

function checkSession() {
    controller.configure(operations);
    controller.initialize();
    controller.sync();
    assert.equal(requests.length, 0);
    controller.enter();
    const slow = take();
    controller.leave();
    slow.reply(status);
    assert.equal(controller.model.state, null);
    controller.enter();
    take().reply({ ...status, active: false, endsAtSeconds: 0 });
    assert(!controller.model.ready);
    assert(!controller.draw(1));
    controller.status();
    take().reply({ ...status, points: 29 });
    assert(!controller.model.ready);
    assert(!controller.draw(1));
    controller.status();
    take().reply(status);
    assert(controller.model.ready);
    assert(controller.draw(2));
    assert(!controller.draw(1));
    const first = take(Protocol.HERO_PRAYER_DRAW);
    assert.deepEqual(Object.keys(first.body as object).sort(), ["element", "requestId"]);
    first.fail(new SocketFailure("DISCONNECTED"));
    controller.sync();
    const retry = take(Protocol.HERO_PRAYER_DRAW);
    assert.deepEqual(first.body, retry.body);
    first.reply({ state: { prayerEndsAtSeconds: 1 } });
    assert.equal(requests.length, 0);
    retry.fail(new SocketFailure("BUSY"));
    assert(!controller.draw(3));
    controller.tick();
    const replay = take(Protocol.HERO_PRAYER_DRAW);
    assert.deepEqual(replay.body, first.body);
    replay.fail(new SocketFailure("BUSY"));
    controller.leave();
    controller.enter();
    const restored = take(Protocol.HERO_PRAYER_DRAW);
    assert.deepEqual(restored.body, first.body);
    restored.reply({ state: { prayerEndsAtSeconds: 1 }, actual: { items: [] } });
    const stale = take();
    controller.closeWindow();
    stale.reply(status);
    assert.equal(controller.model.state, null);
    take().reply({ ...status, points: 10 });
    assert(!controller.model.ready);
    controller.status();
    take().reply(status);
    assert(controller.draw(2));
    take(Protocol.HERO_PRAYER_DRAW).reply({ state: { prayerEndsAtSeconds: 1 } });
    assert.equal(controller.model.state?.endsAtSeconds, 110);
    take().reply({ ...status, points: 10 });
    assert(!controller.model.ready);
    controller.status();
    take().reply({ ...status, points: 30 });
    GlobalClock.instance.synchronize(110000);
    controller.tick();
    assert(controller.model.ready);
    assert.equal(requests.length, 0);
    GlobalClock.instance.synchronize(111000);
    controller.tick();
    controller.tick();
    assert(!controller.model.ready);
    take().reply({ ...status, serverTimeSeconds: 111, active: false, endsAtSeconds: 0 });
    assert.equal(controller.model.state?.points, 40);
    assert(!controller.model.ready);
    controller.status();
    const previous = take();
    controller.resetSession();
    previous.reply(status);
    assert.equal(controller.model.state, null);
    assert.equal(requests.length, 0);
    controller.dispose();
}

function checkPools() {
    const raw = JSON.parse(readFileSync("client/assets/bundles/resources/config/heroprayer.json", "utf8"));
    const pools = raw.rows.map(HeroPrayerUtils.probabilities);
    assert.deepEqual(pools.map((p: unknown[]) => p.length), [8, 7, 9]);
    for (const rows of pools) {
        assert.equal(rows.reduce((sum: number, row: { units: number }) => sum + row.units, 0), 10000);
    }
    assert(!pools[1].some((row: { itemId: number }) => row.itemId === 20205014));
    assert.equal(pools[1].find((row: { itemId: number }) => row.itemId === 20205010).weight, 51);
}

GlobalClock.instance.synchronize(100000);
checkSession();
checkPools();
console.log("PASS hero prayer lifecycle, late replies, replay, expiry and 24 weighted entries");
