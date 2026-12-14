/** 先知之树离线回归，交错交付读写响应，核对重放、奖励版本及换号隔离。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { ProphetController } from "../assets/scripts/features/prophet/ProphetController";
import { ProphetModel } from "../assets/scripts/features/prophet/ProphetModel";
import type { ProphetState } from "../assets/scripts/features/prophet/data/ProphetData";
import { ProphetEvent } from "../assets/scripts/features/prophet/utils/ProphetEvent";
import { RewardBinding } from "../assets/scripts/features/reward/RewardBinding";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { installUiLocale } from "./LocalizedUiFixture";

const roleId = "owner";
const initial: ProphetState = {
    roleId, revision: 0, totalDraws: 0, firstDrawAvailable: true, poolMiss: [0, 0, 0, 0],
};
const drawn: ProphetState = {
    roleId, revision: 1, totalDraws: 1, firstDrawAvailable: false, poolMiss: [1, 0, 0, 0],
};
const hero = { id: "9007199254740993", templateId: 10104004, star: 4 };

class Rewards extends RewardBinding {
    public get progress() {
        return this.model.snapshot;
    }
}

interface Delivery {
    name: string;
    body: { requestId: string };
    reply(body: unknown): void;
    fail(error: Error): void;
}

/** 用真实控制器和奖励队列，只替换网络连接，保留回包和拒绝的交付方式。 */
function checkSession(): void {
    const model = ProphetModel.instance;
    const controller = new ProphetController();
    const account = new AccountModel();
    const deliveries: Delivery[] = [];
    let revision = 10;
    const operations: Pick<AccountOperations, "deliver" | "refreshSnapshot"> = {
        async refreshSnapshot() { assert.fail("及时到达的资产快照不应触发补读"); },
        async deliver(name, body, receive, fail) {
            deliveries.push({ name, body: body as Delivery["body"], fail,
                reply: data => {
                    try {
                        receive({ name, kind: "response", version: 1, ok: true, body: data });
                    } catch (error) {
                        fail(error);
                    }
                },
            });
        },
    };
    const next = (expected: string): Delivery => {
        const delivery = deliveries.shift();
        assert.equal(delivery?.name, expected);
        return delivery!;
    };
    const login = (id: string) => account.replace({ busy: false, error: "",
        role: { id, nickname: "prophet", level: 30, gold: 0, diamonds: 0 } });
    const rewards = new Rewards({
        get currentRole() { return account.snapshot.role; },
        requireRoleOwner(id) { assert.equal(id, account.snapshot.role?.id); },
    });
    const toast = GlobalUI.instance.toast;
    const tips: string[] = [];
    GlobalUI.instance.toast = message => { tips.push(message); };
    const changes: boolean[] = [];
    const stop = GlobalEvent.instance.on(ProphetEvent.Updated, () => changes.push(controller.busy));
    try {
        login(roleId);
        controller.configure(operations, account, rewards, () => revision);
        controller.initialize();
        controller.setVisible(true);
        assert.equal(controller.draw(1), false);
        next(Protocol.PROPHET_STATE).reply(initial);
        assert.deepEqual(changes, [true, false]);
        assert.equal(model.snapshot, initial);

        assert.equal(controller.draw(1), true);
        assert.equal(controller.draw(1), false);
        const draw = next(Protocol.PROPHET_DRAW);
        assert.deepEqual(draw.body, { requestId: draw.body.requestId, pool: 1 });
        draw.fail(new SocketFailure("DISCONNECTED"));
        controller.setVisible(false);
        controller.reloadVisible();
        const retry = next(Protocol.PROPHET_DRAW);
        assert.equal(retry.body, draw.body);
        const items = [20105006, 900602, 900603].map((itemId, i) => ({ itemId, credited: [50, 30, 1][i] }));
        const receipt = { requestId: draw.body.requestId, state: drawn, assetRevision: 9,
            actual: { roleId, items, bonuses: [] } };
        retry.reply(receipt);
        retry.reply(receipt);
        assert.equal(rewards.progress.acceptedCount, 1);
        assert.deepEqual(rewards.progress.pending[0].items, items);
        assert.equal(rewards.progress.pending[0].assetRevision, 9);
        assert.equal(rewards.progress.pending[0].mode, "POPUP");
        next(Protocol.PROPHET_STATE).reply(initial);
        assert.equal(model.snapshot, drawn);
        assert.equal(model.replace({ ...drawn, roleId: "foreign", revision: 99 }, roleId), false);
        assert.equal(model.snapshot, drawn);

        controller.setVisible(true);
        next(Protocol.PROPHET_STATE).reply(drawn);
        assert.equal(controller.swapBegin(hero), true);
        const begin = next(Protocol.PROPHET_SWAP_BEGIN);
        const beginRequestId = begin.body.requestId;
        assert.deepEqual(begin.body, { requestId: beginRequestId, heroId: hero.id,
            expectedTemplateId: hero.templateId, expectedStar: hero.star });
        const pending = { beginRequestId, sourceInstanceId: hero.id, sourceTemplateId: hero.templateId,
            sourceStar: 4, targetTemplateId: 10104005, paidCount: 20 };
        const staged = { ...drawn, revision: 2, pending };
        begin.reply({ requestId: beginRequestId, state: staged, assetRevision: 10 });
        controller.setVisible(false);
        assert.equal(deliveries.length, 0);
        controller.setVisible(true);
        next(Protocol.PROPHET_STATE).reply(staged);
        assert.deepEqual(model.snapshot?.pending, pending);
        assert.equal(controller.swapBegin(hero), false);
        assert.equal(controller.swapResolve("stale", "ACCEPT"), false);
        assert.equal(controller.swapResolve(beginRequestId, "DISCARD"), true);
        const discard = next(Protocol.PROPHET_SWAP_RESOLVE);
        assert.deepEqual(discard.body, { requestId: discard.body.requestId, beginRequestId, decision: 2 });
        discard.fail(new SocketFailure("PROPHET_SWAP_MISMATCH", "mismatch"));
        assert.equal(tips.pop(), "mismatch");
        next(Protocol.PROPHET_STATE).reply(staged);
        assert.equal(controller.swapResolve(beginRequestId, "ACCEPT"), true);
        const accept = next(Protocol.PROPHET_SWAP_RESOLVE);
        assert.deepEqual(accept.body, { requestId: accept.body.requestId, beginRequestId, decision: 1 });
        const resolved = { ...drawn, revision: 3 };
        accept.reply({ requestId: "wrong", state: resolved, assetRevision: 11 });
        assert.equal(model.snapshot, staged);
        assert.equal(controller.busy, true);
        controller.reloadVisible();
        const replay = next(Protocol.PROPHET_SWAP_RESOLVE);
        assert.equal(replay.body, accept.body);
        replay.reply({ requestId: accept.body.requestId, state: resolved, assetRevision: 11 });
        controller.observeAssets(revision);
        assert.equal(controller.busy, true);
        assert.equal(model.snapshot?.pending, pending, "旧名册未替换前保留双光台");
        assert.equal(controller.swapBegin(hero), false);
        assert.equal(controller.draw(4), false);
        assert.equal(deliveries.length, 0);
        revision = 11;
        controller.observeAssets(revision);
        next(Protocol.PROPHET_STATE).reply(resolved);
        assert.equal(model.snapshot?.pending, undefined);
        assert.equal(rewards.progress.acceptedCount, 1);

        controller.draw(4);
        const old = next(Protocol.PROPHET_DRAW);
        controller.resetSession();
        rewards.resetSession();
        login("new-role");
        controller.setVisible(true);
        old.reply({ ...receipt, requestId: old.body.requestId });
        assert.equal(model.snapshot, null);
        assert.equal(controller.busy, true);
        next(Protocol.PROPHET_STATE).reply({ ...initial, roleId: "new-role" });
        assert.equal(model.snapshot?.roleId, "new-role");
        assert.equal(controller.busy, false);
        assert.equal(rewards.progress.acceptedCount, 0);
        assert.equal(deliveries.length, 0);
    } finally {
        stop();
        controller.dispose();
        rewards.dispose();
        GlobalUI.instance.toast = toast;
    }
}

/** 检查实际装入的两份语言包均能解析业务拒绝码。 */
async function checkFailureText(): Promise<void> {
    const codes = ["LEVEL", "INVALID_POOL", "INSUFFICIENT_ORBS", "INSUFFICIENT_ESSENCE", "HERO_CHANGED",
        "HERO_LOCKED", "HERO_OCCUPIED", "HERO_UNSUPPORTED", "SWAP_PENDING", "SWAP_MISMATCH",
        "SWAP_NOT_FOUND", "INVALID_DECISION"].map(code => "PROPHET_" + code);
    codes.push("HERO_PROPHET_SWAP_PENDING");
    for (const locale of ["zh-Hans", "ja"]) {
        await installUiLocale(locale);
        for (const code of codes) {
            const text = MainSocketOptionsUtils.formatFailure(code);
            assert.ok(text && text !== code && !text.includes("socket.failure."), locale + " " + code);
        }
    }
}

async function main(): Promise<void> {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { configurable: true, value: webcrypto });
    }
    await installUiLocale();
    checkSession();
    await checkFailureText();
    console.log("先知之树：角色与版本隔离、断线重放与补读、实际奖励去重、挂起与两种决策、13 个双语拒绝码通过。");
}

void main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
