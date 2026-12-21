/** 验证字段 13 双槽投影、真实三档技能表、背包提醒和断线时的写命令身份。 */
import { strict as assert } from "node:assert";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { HeroTalentController } from "../assets/scripts/features/hero/HeroTalentController";
import { HeroSnapshotUtils } from "../assets/scripts/features/hero/utils/HeroSnapshotUtils";
import { HeroTalentUtils as Talent } from "../assets/scripts/features/hero/utils/HeroTalentUtils";
import { HeroTalentEvent } from "../assets/scripts/features/hero/utils/HeroTalentEvent";
import { HeroGrowthDisplayUtils } from "../assets/scripts/features/hero/utils/HeroGrowthDisplayUtils";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { installUiLocale } from "./LocalizedUiFixture";

async function check(): Promise<void> {
    await installUiLocale();
    await ConfigFixtureUtils.installReal();
    const hero = { id: "ab908317-01ee-414b-bdc0-fd976506739d", level: 1, templateId: 10105007, star: 11 };
    const slot2 = { slot: 2, skillType: 150020001, level: 1 };
    const learned = HeroSnapshotUtils.readOwnedHero({ ...hero, talents: { slots: [slot2] } });
    assert.deepEqual(Talent.slot(learned, 2), slot2);
    assert.equal(Talent.slot(learned, 1), undefined);
    assert.equal(HeroGrowthDisplayUtils.forHero({ ...learned, star: 5 }).tabs[4], false);
    assert.equal(HeroGrowthDisplayUtils.forHero({ ...hero, star: 6 }).tabs[4], true);
    for (const level of [1, 2, 3]) {
        const rows = Talent.catalog(level);
        assert.equal(new Set(rows.map(x => x.skillType)).size, 49);
        for (const row of rows) {
            assert.ok(Talent.skillName(row) && Talent.description(row));
            assert.deepEqual([row.diamondCost, row.manaRefund], [[100, 1375], [200, 10500], [500, 28500]][level - 1]);
        }
    }
    assert.equal(Talent.catalog(4).length, 0);
    const inventory = new Map([[920002, 3]]);
    const bag = BagModel.instance;
    bag.quantity = id => inventory.get(id) ?? 0;
    assert.deepEqual(Talent.reminderSlots({ ...hero, star: 5 }, bag), []);
    assert.deepEqual(Talent.reminderSlots({ ...hero, star: 6 }, bag), [1]);
    assert.deepEqual(Talent.reminderSlots(hero, bag), [1, 2]);
    assert.deepEqual(Talent.reminderSlots(learned, bag), [], "不能重复领悟，魔力不足也不提醒升级");
    inventory.set(Talent.MANA, 10000);
    assert.deepEqual(Talent.reminderSlots(learned, bag), [2]);
    inventory.set(920049, 1);
    const picks = Talent.candidates(learned, bag);
    assert.equal(picks.length, 49);
    assert.equal(picks[0].learned, true);
    assert.equal(picks[0].recommended, true);
    assert.equal(picks[1].stoneItemId, 920049);
    assert.ok(picks.slice(2).every(x => !x.owned));
    for (let i = 0; i < picks.length; i++) {
        const row = picks[i];
        const prev = picks[i - 1];
        if (prev && !!prev.owned === !!row.owned) {
            assert.ok(prev.recommended === row.recommended ? prev.skillType < row.skillType : prev.recommended);
        }
    }
    assert.deepEqual(Talent.reminderSlots({ ...hero, talents: { slots: [{ ...slot2, level: 3 }] } }, bag), [1]);

    const controller = HeroTalentController.instance;
    const calls: Parameters<AccountOperations["deliver"]>[] = [];
    controller.configure({ deliver: async (...args) => { calls.push(args); }, refreshSnapshot: async () => {} }, () => 7);
    controller.initialize();
    const received: string[] = [];
    const stop = GlobalEvent.instance.on(HeroTalentEvent.Completed, controller, result => received.push(result.operation));
    const reply = (index: number, operation: string) => {
        const [name, body, accept] = calls[index];
        accept({ version: 1, name, kind: "response", ok: true, body: { ...body as object, operation, assetRevision: 8 } });
    };
    controller.learn(hero.id, 2, slot2.skillType);
    controller.learn(hero.id, 1, slot2.skillType);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], Protocol.HERO_TALENT_LEARN);
    calls[0][3](new SocketFailure("TIMEOUT"));
    assert.ok(controller.busy);
    controller.resume();
    assert.equal(calls[0][1], calls[1][1]);
    calls[1][3](new SocketFailure("BUSY"));
    assert.ok(controller.busy);
    controller.resume();
    assert.equal(calls[0][1], calls[2][1]);
    reply(2, "LEARN");
    controller.observeAssets(7);
    controller.upgrade(hero.id, 2);
    assert.equal(calls.length, 3, "旧资产快照下禁止继续写入");
    controller.observeAssets(8);
    controller.upgrade(hero.id, 2);
    assert.equal(calls[3][0], Protocol.HERO_TALENT_UPGRADE);
    controller.resetSession();
    assert.equal(controller.busy, false);
    controller.forget(hero.id, 2);
    assert.equal(calls[4][0], Protocol.HERO_TALENT_FORGET);
    reply(3, "UPGRADE");
    assert.ok(controller.busy);
    stop();
    reply(4, "FORGET");
    controller.observeAssets(9);
    assert.deepEqual(received, ["LEARN"]);
    controller.dispose();
    console.log("Hero talents: snapshot, two slots, 147 rows, costs, recommendations, reconnect and session reset passed");
}

void check();
