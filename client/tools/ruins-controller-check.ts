/** 真实配置、角色门槛、跨日补读与断线重放。仅截获认证通道出口。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import type { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { RuinsController } from "../assets/scripts/features/ruins/RuinsController";
import type { RuinsState } from "../assets/scripts/features/ruins/data/RuinsData";
import { RuinsRulesUtils } from "../assets/scripts/features/ruins/utils/RuinsRulesUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

async function main(): Promise<void> {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { value: webcrypto });
    }
    await ConfigFixtureUtils.installReal();
    GlobalClock.instance.synchronize(1_000_000);
    const rules = RuinsRulesUtils.read();
    assert.deepEqual([rules.missions.length, rules.chests.length, rules.targets.length], [360, 108, 34]);
    assert.equal(rules.missions.filter(m => m.guards.length === 12).length, 36);
    assert.equal(rules.missions.flatMap(m => m.guards).length, 2376);
    assert.equal(new Set(rules.missions.flatMap(m => m.targets)).size, 19);
    assert.deepEqual([rules.freeCount, rules.buyLimit, rules.buyPrice, rules.unlockStars[3], rules.unlockStars[35]], [2, 2, 100, 60, 700]);
    const role = { id: "ruins-a", level: 69 };
    const roster = HeroRosterModel.instance;
    const equipment = { requiredRoleLevel: 70, requiredWorldLevel: 1, worldLevel: 1 };
    roster.replace({ status: "ready", heroes: [], godEquipment: equipment } as any);
    const initial: RuinsState = {
        roleId: role.id, maxChapter: 1, maxLevel: 0, sumStar: 0, levels: [], claimedRewardIds: [],
        assetRevision: 5, canChallengeCount: 2, resetAtSeconds: 1050, buyCount: 0, buyLimit: 2,
        buyPrice: 100, requiredRoleLevel: 70, requiredWorldLevel: 1,
    };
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
    const controller = RuinsController.instance;
    controller.configure({ deliver }, { snapshot: { role } } as AccountModel);
    controller.initialize();
    try {
        controller.sync(true);
        assert.equal(requests.length, 0);
        role.level = 70;
        controller.sync(true);
        take(Protocol.RUINS_STATE).reply(initial);
        assert(controller.hasDot && GlobalRedDot.instance.isVisible(GameRedDotKey.ANCIENT));
        controller.challenge(10);
        controller.challenge(10);
        const original = take(Protocol.RUINS_CHALLENGE);
        assert(original.body.requestId);
        controller.pause();
        controller.sync(true, true);
        const replay = take(Protocol.RUINS_CHALLENGE);
        assert.deepEqual(replay.body, original.body);
        original.reply({});
        assert(controller.busy);
        controller.pause();
        controller.resetSession();
        replay.reply({});
        assert.equal(controller.state, null);
        assert.equal(controller.hasDot, false);
        const levels = rules.missions.slice(0, 4).map(m => ({ missionId: m.missionId, bestTargets: m.targets }));
        const earned = { ...initial, canChallengeCount: 0, levels, maxLevel: 4, sumStar: 12 };
        controller.sync(true, true);
        take(Protocol.RUINS_STATE).reply(earned);
        assert(controller.hasDot);
        const rewardId = rules.chests[0].rewardId;
        controller.claim(rewardId);
        controller.claim(rewardId);
        const first = take(Protocol.RUINS_CLAIM_STAR_REWARD);
        controller.pause();
        controller.sync(true, true);
        const second = take(Protocol.RUINS_CLAIM_STAR_REWARD);
        assert.deepEqual(second.body, first.body);
        const claimed = { ...earned, assetRevision: 6, claimedRewardIds: [rewardId] };
        second.reply({ ...second.body, state: claimed, roleId: role.id, assetRevision: 6 });
        take(Protocol.RUINS_STATE).reply(claimed);
        assert.equal(controller.hasDot, false);
        GlobalClock.instance.synchronize(1_100_000);
        controller.tick();
        controller.tick();
        take(Protocol.RUINS_STATE).reply({ ...claimed, canChallengeCount: 2, resetAtSeconds: 87450 });
        assert(controller.hasDot);
        controller.loadRank();
        const rank = take(Protocol.RUINS_RANK);
        controller.resetSession();
        rank.reply({ roleId: role.id });
        assert.equal(controller.rank, null);
    } finally {
        controller.dispose();
        roster.reset();
        GlobalRedDot.instance.reset();
    }
    console.log("PASS ruins config, eligibility, dot, replay, daily reset and session isolation");
}
void main();
