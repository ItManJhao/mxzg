/** 时光神殿专项。覆盖双门槛、选将资格、权威预览、原单重放、快照先后与旧会话隔离。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import type { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import type { TimeTempleOrder, TimeTempleOverview } from "../assets/scripts/features/timetemple/data/TimeTempleData";
import { TimeTempleController } from "../assets/scripts/features/timetemple/TimeTempleController";
import { TimeTempleUtils } from "../assets/scripts/features/timetemple/utils/TimeTempleUtils";
import { TIME_TEMPLE_RULES as rules } from "../assets/scripts/game/config/TimeTempleRules.generated";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";

/** 截取认证通道的出站请求，按实际时间顺序分别回送查询、资产和回执。 */
function main(): void {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { value: webcrypto });
    }
    const role = { id: "hero-a", level: 31 };
    const roster = HeroRosterModel.instance;
    const source = { id: "100001", templateId: rules.templates[0].templateId, star: 10, level: 211 };
    const target = rules.templates[1];
    const materialIds = ["9007199254740992", "9007199254740993", "m3", "m4", "m5"];
    const heroes = [source, { ...source, id: "evolved", level: 222 },
        { ...source, id: "awakened", star: 14 }, { ...source, id: "occupied" },
        ...materialIds.concat("trained").map(id => ({ id, templateId: target.templateId, star: 5, level: 1 }))];
    const overview: TimeTempleOverview = {
        roleId: role.id, assetRevision: 5, materialIds,
        sources: [
            { heroId: source.id, switchBlock: "", rollbackBlock: "" },
            { heroId: "evolved", switchBlock: "TIME_TEMPLE_EVOLVED", rollbackBlock: "" },
            { heroId: "awakened", switchBlock: "TIME_TEMPLE_STAR", rollbackBlock: "TIME_TEMPLE_STAR" },
            { heroId: "occupied", switchBlock: "TIME_TEMPLE_OCCUPIED", rollbackBlock: "TIME_TEMPLE_OCCUPIED" },
        ],
    };
    const candidates = TimeTempleUtils.sources(overview, heroes, "switch");
    assert.deepEqual(candidates.filter(row => !row.blocked).map(row => row.id), [source.id]);
    assert.equal(candidates.find(row => row.id === "awakened")!.blocked, "TIME_TEMPLE_STAR");
    assert.equal(TimeTempleUtils.sources(overview, heroes, "rollback")[0].id, "evolved");
    const targets = TimeTempleUtils.targets(overview, heroes, source);
    assert.deepEqual(targets[0].materialIds, materialIds);
    assert.equal(targets[0].blocked, "");
    assert(targets.slice(1).every(row => row.blocked));
    assert(targets.every(row => row.templateId !== source.templateId));
    for (const rule of rules.switches) {
        const template = rules.templates.find(row => row.element === rule.element)!;
        const original = { ...source, templateId: template.templateId, star: rule.star };
        assert.deepEqual(TimeTempleUtils.recipe(original), rule);
        const elements: readonly number[] = rule.targets;
        const eligible = rules.templates.filter(row => row.templateId !== original.templateId && elements.includes(row.element));
        assert.equal(TimeTempleUtils.targets(overview, heroes, original).length, eligible.length);
    }

    const requests: Array<{ name: string; body: any; reply: (value: object) => void; fail: (error: Error) => void }> = [];
    const deliver: AccountOperations["deliver"] = async (name, body, accept, fail) => {
        requests.push({ name, body, reply: value => accept({ name, body: value, kind: "response", ok: true, version: 1 }), fail });
    };
    const take = (name: string) => {
        assert.equal(requests.length, 1);
        const pending = requests.shift()!;
        assert.equal(pending.name, name);
        return pending;
    };
    const hints: string[] = [];
    const originalToast = GlobalUI.instance.toast;
    GlobalUI.instance.toast = text => { hints.push(text); };
    const controller = TimeTempleController.instance;
    controller.configure({ deliver, refreshSnapshot: async () => {} }, { snapshot: { role } } as AccountModel);
    controller.initialize();
    try {
        const godEquipment = { worldLevel: 0 };
        roster.replace({ status: "ready", heroes, godEquipment } as any);
        controller.observeAssets(5);
        controller.sync(true);
        assert(!controller.open);
        role.level = 32;
        assert(!controller.open);
        godEquipment.worldLevel = 1;
        assert(controller.open);
        controller.setVisible(true);
        const first = take(Protocol.TIME_TEMPLE_OVERVIEW);
        controller.setVisible(false);
        first.reply(overview);
        assert.equal(controller.model.overview, null);
        controller.setVisible(true);
        take(Protocol.TIME_TEMPLE_OVERVIEW).reply(overview);
        controller.requestPreview("evolved");
        const stale = take(Protocol.TIME_TEMPLE_ROLLBACK_PREVIEW);
        controller.requestPreview(source.id);
        stale.reply({ ...overview, heroId: "evolved" });
        assert.equal(controller.model.preview, null);
        const quote = take(Protocol.TIME_TEMPLE_ROLLBACK_PREVIEW);
        assert.equal(quote.body.heroId, source.id);
        const rewards = [{ itemId: 901809, quantity: 4 }, { itemId: 900001, quantity: 1200000 }];
        quote.reply({ ...overview, heroId: source.id, level: 200, watchCost: 10, rewards });
        assert.deepEqual(controller.model.preview?.rewards, rewards);
        const order: TimeTempleOrder = {
            heroId: source.id, expectedTemplateId: source.templateId, expectedLevel: source.level,
            expectedStar: source.star, expectedEvolutionLevel: 0, expectedWatchCost: 10,
            targetTemplateId: 0, materialIds: [],
        };
        controller.submit(order);
        controller.submit(order);
        const original = take(Protocol.TIME_TEMPLE_ROLLBACK);
        controller.pause();
        controller.sync(true, true);
        const replay = take(Protocol.TIME_TEMPLE_ROLLBACK);
        assert.deepEqual(replay.body, original.body);
        const receipt = { ...replay.body, roleId: role.id, assetRevision: 6 };
        original.reply(receipt);
        assert(controller.busy);
        replay.reply(receipt);
        assert(controller.busy);
        assert.equal(hints.length, 0, "回退结果仅通用奖励弹窗展示");
        controller.observeAssets(6);
        take(Protocol.TIME_TEMPLE_OVERVIEW).reply({ ...overview, assetRevision: 6 });
        assert(!controller.busy);
        const change = { ...order, targetTemplateId: target.templateId, materialIds };
        controller.submit(change);
        const exchange = take(Protocol.TIME_TEMPLE_SWITCH);
        assert.deepEqual(exchange.body.materialIds, materialIds);
        controller.observeAssets(7);
        exchange.reply({ ...exchange.body, roleId: role.id, assetRevision: 7 });
        assert.equal(hints.length, 1);
        take(Protocol.TIME_TEMPLE_OVERVIEW).reply({ ...overview, assetRevision: 7 });
        controller.submit(change);
        take(Protocol.TIME_TEMPLE_SWITCH).fail(new SocketFailure("TIME_TEMPLE_CHANGED", "updated"));
        assert.equal(hints.length, 2);
        take(Protocol.TIME_TEMPLE_OVERVIEW).reply({ ...overview, assetRevision: 7 });
        controller.submit(change);
        const late = take(Protocol.TIME_TEMPLE_SWITCH);
        controller.resetSession();
        role.id = "hero-b";
        late.reply({ ...late.body, roleId: "hero-a", assetRevision: 9 });
        assert.equal(controller.model.overview, null);
        assert(!controller.busy);
        assert.equal(hints.length, 2);
        assert.equal(requests.length, 0);
    } finally {
        controller.dispose();
        roster.reset();
        GlobalUI.instance.toast = originalToast;
    }
    console.log("PASS time temple gates, 20 recipes, selectors, preview races, asset order, replay and identity reset");
}
main();
