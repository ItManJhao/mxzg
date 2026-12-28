/** 圣龙解锁、鉴定秒值、材料红点、断线重放与换号。仅截获认证通道出口。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import type { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { DragonController } from "../assets/scripts/features/dragon/DragonController";
import type { DragonState } from "../assets/scripts/features/dragon/data/DragonData";
import { DragonRelicUtils } from "../assets/scripts/features/dragon/utils/DragonRelicUtils";
import { DragonRulesUtils } from "../assets/scripts/features/dragon/utils/DragonRulesUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

async function main(): Promise<void> {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { value: webcrypto });
    }
    await ConfigFixtureUtils.installReal();
    const gallery = [1, 2, 3, 4, 5].flatMap(star => {
        const entries = DragonRelicUtils.gallery(star);
        assert.equal(entries.length, 15);
        assert.equal(entries[0], 2010001 + star * 1000);
        return entries;
    });
    assert.equal(new Set(gallery).size, 75);
    assert.deepEqual([1, 2, 3, 4].map(slot => DragonRelicUtils.rounds(slot)),
        ["1/5/9/13", "2/6/10/14", "3/7/11/15", "4/8/12"]);
    const worn = [2011001, 2012002, 0, 0];
    const owned = (id: number) => [2011001, 2012001, 2013002, 2011004].includes(id) ? 1 : 0;
    assert.deepEqual(DragonRelicUtils.choices(worn, 1, owned), [2012001, 2011004]);
    assert.deepEqual(DragonRelicUtils.choices(worn, 3, owned), [2011004]);
    assert.deepEqual(worn, [2011001, 2012002, 0, 0]);
    assert.equal(DragonRelicUtils.icon(2015001), DragonRelicUtils.icon(2011001));

    GlobalClock.instance.synchronize(1_000_000);

    const role = { id: "dragon-a", level: 84, gold: 0 };
    const roster = HeroRosterModel.instance;
    const equipment = { worldLevel: 1 };
    roster.replace({ status: "ready", heroes: [], godEquipment: equipment } as any);
    const initial: DragonState = {
        roleId: role.id, assetRevision: 5, serverTimeSeconds: 1000, open: true,
        levelIndex: 1, relicUnlock: 1, roomLevel: 1, roomSpeed: 10, relicIds: [0, 0, 0, 0],
        slots: [], collection: [], pity: [0, 0, 0], shopPurchased: 0, shopPrice: 1800000, shopLimit: 12,
        privilegeEndsAtSeconds: 0, secondSlotActive: false, totalRecharge: 0, shopResetAtSeconds: 1600, power: 0,
    };
    const slot = { slot: 1, startedAtSeconds: 994, speedPoints: 10, targetPoints: 71, remainsId: 902021 };
    assert.equal(DragonRulesUtils.remaining(slot, 10, 1000), 1);
    assert.equal(DragonRulesUtils.remaining(slot, 10, 1001), 0);
    assert.equal(DragonRulesUtils.quote(902011, 2, 1), 20);
    assert.equal(DragonRulesUtils.quote(902013, 1, 1), 0);
    const stock = new Map<number, number>([[902001, 10], [900001, 100000], [2011001, 1]]);
    const count = (id: number) => stock.get(id) ?? 0;
    const dots = () => DragonRulesUtils.reminders(initial, count);
    assert.deepEqual(dots(), { level: true, equip: true, upgrade: false });
    stock.set(2011001, 2);
    assert(dots().upgrade);
    assert.equal(DragonRulesUtils.reminders({ ...initial, relicUnlock: 2, relicIds: [2011001, 0, 0, 0] }, count).equip, false);
    assert(DragonRulesUtils.canUpgrade(2011001, true, count));
    const requests: Array<{ name: string; body: any; reply: (value: object) => void }> = [];
    const deliver: AccountOperations["deliver"] = async (name, body, accept) => {
        requests.push({ name, body, reply: value => accept({ name, body: value, kind: "response", ok: true, version: 1 }) });
    };
    const take = (name: string) => {
        assert.equal(requests.length, 1);
        const pending = requests.shift()!;
        assert.equal(pending.name, name);
        return pending;
    };
    const controller = DragonController.instance;
    controller.configure({ deliver }, { snapshot: { role } } as AccountModel);
    controller.initialize();
    try {
        controller.sync(true);
        assert.equal(requests.length, 0);

        role.level = 85;
        controller.sync(true);
        take(Protocol.DRAGON_STATUS).reply({ ...initial, slots: [slot, { ...slot, slot: 2 }] });
        assert(!GlobalRedDot.instance.isVisible(GameRedDotKey.HERO_DRAGON));
        GlobalClock.instance.synchronize(1_002_000);
        controller.tick();
        assert(GlobalRedDot.instance.isVisible(GameRedDotKey.HERO_DRAGON));
        controller.finish();
        controller.finish();
        const original = take(Protocol.DRAGON_IDENTIFY_FINISH);
        controller.pause();
        controller.sync(true, true);
        const replay = take(Protocol.DRAGON_IDENTIFY_FINISH);
        assert.deepEqual(replay.body, original.body);
        const receipt = { ...original.body, roleId: role.id, state: { ...initial, assetRevision: 9 } };
        original.reply(receipt);
        assert.equal(controller.model.assetRevision, 5);
        replay.reply(receipt);
        take(Protocol.DRAGON_STATUS).reply(initial);
        assert.equal(controller.model.assetRevision, 9);
        assert(!GlobalRedDot.instance.isVisible(GameRedDotKey.HERO_DRAGON));
        const submitted = controller.room(["material-1"]);
        const room = take(Protocol.DRAGON_ROOM_UPGRADE);
        void controller.refresh();
        const advanced = { ...initial, assetRevision: 10, roomLevel: 2, roomSpeed: 12 };
        room.reply({ ...receipt, requestId: room.body.requestId, state: advanced });
        assert(await submitted, "回前台补读不能将已经成功的升室回执判为失败");
        take(Protocol.DRAGON_STATUS).reply(advanced);
        assert.equal(controller.state?.roomLevel, 2);
        controller.speed(1, 902011, 1, false, 0);
        const speed = take(Protocol.DRAGON_IDENTIFY_SPEED);
        assert.equal(speed.body.expectedCostDiamonds, 0);
        controller.resetSession();
        speed.reply({ ...receipt, requestId: speed.body.requestId });
        assert.equal(controller.state, null);
        assert.equal(controller.model.assetRevision, 0);
    } finally {
        controller.dispose();
        roster.reset();
        GlobalRedDot.instance.reset();
    }
    console.log("PASS dragon state, unlock, red dots, merged settlement, quotes, replay and session reset");
}
void main();
