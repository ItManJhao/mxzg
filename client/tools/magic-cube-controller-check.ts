/** 魔方专项。认证请求按出站顺序回送，验证原单重试、跨页生命周期、名册候选和服务器秒边界。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import type { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { ItemDetailUtils } from "../assets/scripts/features/bag/utils/ItemDetailUtils";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import type { MagicCubeState } from "../assets/scripts/features/magiccube/data/MagicCubeData";
import { MagicCubeController } from "../assets/scripts/features/magiccube/MagicCubeController";
import { MagicCubeEvent } from "../assets/scripts/features/magiccube/utils/MagicCubeEvent";
import { MagicCubeUtils } from "../assets/scripts/features/magiccube/utils/MagicCubeUtils";
import { TrialViewUtils } from "../assets/scripts/features/trial/utils/TrialViewUtils";
import { MAGIC_CUBE_RULES as rules } from "../assets/scripts/game/config/MagicCubeRules.generated";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { ProtocolRouter } from "../assets/scripts/game/protocol/ProtocolRouter";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";

const { MAGIC_CUBE_STATE: state, MAGIC_CUBE_PLACE: place, MAGIC_CUBE_UNLOCK: unlock,
    MAGIC_CUBE_REMOVE: remove, MAGIC_CUBE_CLEAR_COOLDOWN: clear } = Protocol;

const role = { id: "cube-a", level: 109, diamonds: 200 };
const guardians = ["a", "b", "c", "d", "e", "f"];
const board: MagicCubeState = {
    roleId: role.id, assetRevision: 1, anchorLevel: 250, anchorStage: 0, guardians, openSlots: 1,
    slots: [{ slotIndex: 1, cooldownUntilSeconds: 0 }],
};
const hero = { id: "high", templateId: 10105001, star: 5, level: 40 };
const heroes = guardians.map(id => ({ ...hero, id, level: 250 })).concat(
    hero, { ...hero, id: "pending" }, { ...hero, id: "same", level: 1 },
    { ...hero, id: "9007199254740993", level: 1 }, { ...hero, id: "9007199254740992", level: 1 },
    { ...hero, id: "larger", level: 1, templateId: hero.templateId + 1 }, { ...hero, id: "star", level: 1, star: 6 });

function boundaries(): void {
    assert(MagicCubeUtils.active(board), "榜尾阶段可为零");
    assert(!MagicCubeUtils.active({ ...board, anchorLevel: 0 }));
    assert(!MagicCubeUtils.active({ ...board, guardians: guardians.slice(1) }));
    assert.deepEqual(MagicCubeUtils.candidates(board, heroes as any, "pending").map(h => h.id),
        ["high", "star", "larger", "9007199254740992", "9007199254740993", "same"]);
    assert.deepEqual([rules.unlockCosts[1], rules.unlockCosts[29], rules.clearCost], [50, 1450, 100]);
    const cooling = { slotIndex: 1, cooldownUntilSeconds: 90000 };
    assert.equal(MagicCubeUtils.kind(undefined, 0), "locked");
    assert.equal(MagicCubeUtils.kind({ ...cooling, heroId: "x" }, 0), "occupied");
    for (const [now, label] of [[3600, "24:00:00"], [89999, "00:00:01"], [90000, "00:00:00"], [90001, "00:00:00"]] as const) {
        assert.equal(MagicCubeUtils.countdown(MagicCubeUtils.remaining(cooling, now)), label);
        assert.equal(MagicCubeUtils.kind(cooling, now), now < 90000 ? "cooldown" : "empty");
    }
    const crystal = { idx: 902047, source: '[{"source":87}]' };
    assert(ItemDetailUtils.fromItemStall(crystal as any));
    assert(!ItemDetailUtils.fromItemStall({ ...crystal, source: '[{"source":86}]' } as any));
    for (const rawLevel of [39, 40]) {
        const projected = { ...hero, level: 250, resonance: { rawLevel, rawStage: 0 } };
        assert.equal(TrialViewUtils.qualified(projected as any), rawLevel === 40);
    }
}

/** 假通道只投递协议帧，实际控制器、请求门、事件、协议注册和模型均按应用生命周期运行。 */
function session(): void {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { value: webcrypto });
    }
    const sent: Array<{ name: string; body: any; answer: (payload: object) => void; fail: (e: Error) => void }> = [];
    const deliver: AccountOperations["deliver"] = async (name, body, accept, fail) => {
        sent.push({ name, body, answer: payload => accept({ name, body: payload, kind: "response", ok: true, version: 1 }), fail });
    };
    const take = (name: string) => {
        assert.equal(sent.length, 1, "重复点击或连续资产变动不应产生并发请求");
        const next = sent.shift()!;
        assert.equal(next.name, name);
        return next;
    };
    const receipt = (request: typeof sent[number], selected: MagicCubeState) => ({
        requestId: request.body.requestId, operation: request.name, state: selected,
        roleId: selected.roleId, assetRevision: selected.assetRevision,
    });
    const settled: string[] = [];
    const hints: string[] = [];
    const oldToast = GlobalUI.instance.toast;
    GlobalUI.instance.toast = text => { hints.push(text); };
    const stop = GlobalEvent.instance.on(MagicCubeEvent.SETTLED, settled, op => { settled.push(op); });
    const controller = MagicCubeController.instance;
    const roster = HeroRosterModel.instance;
    const world = { worldLevel: 0 };
    controller.configure({ deliver, refreshSnapshot: async () => {} }, { snapshot: { role } } as AccountModel);
    controller.initialize();
    try {
        roster.replace({ status: "ready", heroes, godEquipment: world } as any);
        controller.observeAssets(1);
        controller.sync(true);
        assert(!controller.open);
        role.level = 110;
        assert(!controller.open);
        world.worldLevel = 1;
        assert(controller.open);
        assert.equal(controller.diamonds, 200);
        assert.equal(sent.length, 0);
        controller.setVisible(true);
        const first = take(state);
        assert.deepEqual(first.body, {}, "只读不请求建档或预扣");
        controller.setVisible(false);
        first.answer(board);
        assert(!controller.model.state);

        controller.setVisible(true);
        take(state).answer({ ...board, guardians: guardians.slice(1), anchorLevel: 0 });
        assert(!controller.candidates().length && !sent.length);
        controller.observeAssets(2);
        controller.observeAssets(3);
        take(state).answer({ ...board, assetRevision: 2 });
        const fresh = { ...board, assetRevision: 3 };
        take(state).answer(fresh);
        assert.deepEqual(controller.candidates(), [], "冷启动未同步先知源时不能开放选将");
        take(Protocol.PROPHET_STATE).answer({ roleId: role.id, pending: { sourceInstanceId: "pending" } });
        assert(!controller.busy);
        assert.equal(controller.model.state, fresh);
        assert.equal(controller.candidates().length, 6);
        assert(!controller.candidates().some(row => row.id === "pending"));

        controller.place(1, hero.id);
        controller.place(1, "same");
        const original = take(place);
        assert.equal(original.body.slotIndex, 1);
        assert.equal(original.body.heroId, hero.id);
        original.fail(new SocketFailure("TIMEOUT"));
        controller.pause();
        controller.sync(true, true);
        const replay = take(place);
        assert.deepEqual(replay.body, original.body);
        const occupied = { ...board, assetRevision: 4, slots: [{ ...board.slots[0], heroId: hero.id }] };
        original.answer(receipt(original, occupied));
        assert(controller.busy && !settled.length);
        replay.answer(receipt(replay, occupied));
        assert(controller.busy, "回执先到，延迟到资产落位再显示");
        controller.observeAssets(4);
        take(Protocol.PROPHET_STATE).answer({ roleId: role.id });
        assert.equal(controller.model.state, occupied);
        assert(!controller.candidates().some(h => h.id === hero.id));
        assert.deepEqual(settled, [place]);

        controller.unlock(1);
        controller.unlock(1);
        const expansion = take(unlock);
        assert.equal(expansion.body.expectedOpenCount, 1);
        controller.pause();
        controller.sync(true, true);
        const repeated = take(unlock);
        assert.deepEqual(repeated.body, expansion.body);
        const two = { ...occupied, assetRevision: 5, openSlots: 2, slots: occupied.slots.concat({
            slotIndex: 2, cooldownUntilSeconds: 0,
        }) };
        controller.observeAssets(6);
        repeated.answer(receipt(repeated, two));
        assert.notEqual(controller.model.state, two, "重放旧版本只确认，不倒灌名册");
        take(state).answer({ ...two, assetRevision: 6 });
        take(Protocol.PROPHET_STATE).answer({ roleId: role.id });
        assert(!controller.busy);

        controller.remove(1);
        const removal = take(remove);
        controller.observeAssets(7);
        const cooling = { ...two, assetRevision: 7, slots: [
            { slotIndex: 1, cooldownUntilSeconds: 90000 }, two.slots[1],
        ] };
        removal.answer(receipt(removal, cooling));
        assert.equal(controller.model.state, cooling);
        controller.clearCooldown(1);
        const paid = take(clear);
        assert.deepEqual(Object.keys(paid.body).sort(), ["requestId", "slotIndex"]);
        assert.equal(new Set([original, expansion, removal, paid].map(req => req.body.requestId)).size, 4);
        const empty = { ...two, assetRevision: 8, slots: [board.slots[0], two.slots[1]] };
        paid.answer(receipt(paid, empty));
        role.diamonds -= 100;
        controller.observeAssets(8);
        assert.equal(controller.diamonds, 100);
        assert.equal(controller.model.state, empty);
        assert.deepEqual(settled, [place, unlock, remove, clear]);
        stop();
        controller.place(1, "same");
        take(place).fail(new SocketFailure("MAGIC_CUBE_CHANGED", "changed"));
        assert.deepEqual(hints, ["changed"]);
        take(state).answer(empty);
        take(Protocol.PROPHET_STATE).answer({ roleId: role.id });
        controller.pause();
        controller.sync(true, true);
        const late = take(state);
        controller.resetSession();
        role.id = "cube-b";
        late.answer(empty);
        assert(!controller.busy && !controller.open && !controller.model.state && !sent.length);
        controller.sync(true);
        controller.observeAssets(1);
        controller.setVisible(true);
        take(state).answer({ ...board, roleId: role.id });
        take(Protocol.PROPHET_STATE).answer({ roleId: role.id });
        controller.place(1, hero.id);
        const abandoned = take(place);
        controller.resetSession();
        abandoned.answer(receipt(abandoned, occupied));
        assert(!controller.busy && !controller.model.state);
        assert.equal(settled.length, 4);
    } finally {
        stop();
        controller.dispose();
        roster.reset();
        GlobalUI.instance.toast = oldToast;
    }
    assert.throws(() => ProtocolRouter.instance.dispatch(controller, {
        name: state, body: board, kind: "response", ok: true, version: 1,
    }), "销毁后解除协议路由");
}

boundaries();
session();
console.log("magic-cube-controller passed: cold guards, replay, charges, versions, clock, filtering, trial and logout");
