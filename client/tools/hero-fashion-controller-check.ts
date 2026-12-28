/** 皮肤认证通道专项，分别推进业务回执、资产推送、服务端时间与沙盒支付。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { sys } from "cc";
import type { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { CommerceController } from "../assets/scripts/features/commerce/CommerceController";
import { CommerceModel } from "../assets/scripts/features/commerce/CommerceModel";
import { CommerceEvent } from "../assets/scripts/features/commerce/utils/CommerceEvent";
import { HeroFashionController } from "../assets/scripts/features/fashion/HeroFashionController";
import { HeroFashionEvent } from "../assets/scripts/features/fashion/utils/HeroFashionEvent";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";

const { HERO_FASHION_STATE: read, HERO_FASHION_ACTIVATE: activate, HERO_FASHION_EQUIP: equip,
    HERO_FASHION_UPGRADE: upgrade, HERO_FASHION_DECOMPOSE: decompose, COMMERCE_ORDER_CREATE: create,
    COMMERCE_CATALOG: catalog, COMMERCE_SANDBOX_CONFIRM: confirm } = Protocol;

/** 只接收模块登记过的真实消息名，按场景确定回包顺序。 */
function main(): void {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { value: webcrypto });
    }
    const storage = new Map<string, string>();
    const previousStorage = sys.localStorage;
    Object.assign(sys, { localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
        removeItem: (key: string) => storage.delete(key),
    } });
    const previousTimers = { setTimeout, clearTimeout };
    const timers = new Map<number, { milliseconds: number; run: () => void }>();
    let serial = 0;
    Object.assign(globalThis, {
        setTimeout(run: () => void, milliseconds: number) {
            timers.set(++serial, { milliseconds, run });
            return serial;
        },
        clearTimeout: (id: number) => timers.delete(id),
    });
    const tick = (milliseconds: number) => {
        assert.equal(timers.size, 1);
        const [id, timer] = Array.from(timers.entries())[0];
        assert.equal(timer.milliseconds, milliseconds);
        timers.delete(id);
        timer.run();
    };
    const role = { id: "role-a", serverId: "zone-a", level: 24 };
    const account = { snapshot: { role } } as AccountModel;
    const requests: Array<{ name: string; body: any; reply: (value: object) => void; fail: (error: Error) => void }> = [];
    const deliver: AccountOperations["deliver"] = async (name, body, accept, fail) => {
        requests.push({ name, body, reply: value => accept({ name, body: value, kind: "response", ok: true, version: 1 }), fail });
    };
    const take = (name: string) => {
        const request = requests.shift();
        assert.equal(request?.name, name);
        return request!;
    };
    const messages: string[] = [];
    const stopToast = GlobalUI.instance.bindNotice(text => messages.push(text));
    let entitlementChanges = 0;
    let sandboxWindows = 0;
    let popups = 0;
    let snapshots = 0;
    const stopEntitlements = GlobalEvent.instance.on(HeroFashionEvent.ENTITLEMENTS, () => entitlementChanges++);
    const stopSandbox = GlobalEvent.instance.on(CommerceEvent.SandboxReady, () => sandboxWindows++);
    const ctrl = HeroFashionController.instance;
    const commerce = CommerceController.instance;
    const shop = { open: true, reason: "", minimumLevel: 24, minimumDay: 8, sandboxEnabled: true, blockedFashionIds: [] };
    const state = { roleId: role.id, assetRevision: 1, fashions: [], shop };
    const owned = { fashionId: 30201211, templateId: 10205021, level: 0, endTimeSeconds: 0 };
    const receipt = { roleId: role.id, assetRevision: 2, fashionId: owned.fashionId, level: 0, fragments: 0 };
    const quote = { catalogVersion: "v1", products: [], sandboxEnabled: true, totalRecharge: 0 };
    const start = () => {
        ctrl.observeAssets(state.assetRevision);
        ctrl.sync(true);
    };
    ctrl.configure({ deliver, refreshSnapshot: async () => { snapshots++; } }, account);
    commerce.configure({ deliver }, {
        restore: (notice, presented) => { popups++; presented?.(notice.receiptId); },
    }, account);
    ctrl.initialize();
    commerce.initialize();
    try {
        // 开关窗口、迟到查询与双入口双门槛。
        start();
        ctrl.show();
        const closed = take(read);
        ctrl.hide();
        closed.reply(state);
        assert.equal(ctrl.model.state, null);
        let opened = 0;
        const open = () => { opened++; };
        ctrl.checkShop(open);
        const cancelled = take(read);
        ctrl.cancelShop();
        cancelled.reply(state);
        assert.equal(opened, 0);
        for (const [reason, code, args] of [
            ["LEVEL_AND_DAY", 79003, [8, 24]], ["LEVEL", 79004, [24]], ["DAY", 79005, [8]],
        ] as const) {
            ctrl.checkShop(open);
            take(read).reply({ ...state, shop: { ...shop, open: false, reason: "HERO_FASHION_SHOP_" + reason } });
            assert.equal(messages.pop(), GlobalI18n.instance.t(code, ...args));
        }
        ctrl.checkShop(open);
        take(read).reply(state);
        assert.equal(opened, 1);
        ctrl.show();
        ctrl.activate(906231);
        ctrl.activate(906232);
        const first = take(activate);
        assert.equal(first.body.itemId, 906231);
        assert.equal(requests.length, 0);
        ctrl.hide();
        ctrl.pause();
        ctrl.sync(true, true);
        const replay = take(activate);
        assert.deepEqual(replay.body, first.body);
        const result = { ...receipt, operation: activate, requestId: replay.body.requestId };
        first.reply(result);
        assert.equal(messages.length, 0);
        replay.reply(result);
        assert(ctrl.busy);
        tick(1200);
        assert.equal(snapshots, 1);
        ctrl.observeAssets(2);
        take(read).reply({ ...state, assetRevision: 2, fashions: [owned] });
        assert.equal(entitlementChanges, 1);
        assert.equal(ctrl.model.find(owned.fashionId)?.level, 0);

        // 过期回执不降版本，过期状态不回滚属性。明确零值不能因为 falsy 丢失。
        ctrl.show();
        ctrl.upgrade(owned.fashionId, 0);
        const up = take(upgrade);
        assert.equal(up.body.expectedLevel, 0);
        ctrl.observeAssets(4);
        up.reply({ ...receipt, operation: upgrade, requestId: up.body.requestId, assetRevision: 3, level: 1 });
        take(read).reply({ ...state, assetRevision: 3 });
        assert.equal(ctrl.model.state?.assetRevision, 2);
        const active = { ...state, assetRevision: 4, fashions: [{ ...owned, level: 2 }] };
        take(read).reply(active);
        assert.equal(ctrl.model.find(owned.fashionId)?.level, 2);
        assert.equal(entitlementChanges, 1);
        ctrl.equip("9007199254740993", 0);
        const remove = take(equip);
        assert.equal(remove.body.heroId, "9007199254740993");
        assert.equal(remove.body.fashionId, 0);
        remove.fail(new SocketFailure("HERO_FASHION_CHANGED", "refresh"));
        take(read).reply(active);
        ctrl.decompose(906232, 2);
        const refund = take(decompose);
        assert.equal(refund.body.quantity, 2);
        messages.length = 0;
        const refundReceipt = { ...receipt, operation: decompose, requestId: refund.body.requestId, fragments: 20, assetRevision: 4 };
        refund.reply(refundReceipt);
        refund.reply(refundReceipt);
        assert.deepEqual(messages, [GlobalI18n.instance.t("fashion.action.refund", 20)]);
        take(read).reply(active);
        assert.equal(ctrl.model.find(owned.fashionId)?.level, 2);
        ctrl.activate(906232);
        const late = take(activate);
        ctrl.resetSession();
        late.reply({ ...result, requestId: late.body.requestId });
        assert.equal(ctrl.model.state, null);
        assert.equal(requests.length, 0);

        // 没有打开过皮肤窗也会在过期次秒补查，一次性清除到期外观与闹钟。
        start();
        tick(1500);
        take(read).fail(new SocketFailure("BUSY"));
        tick(600);
        GlobalClock.instance.synchronize(1_000_000);
        take(read).reply({ ...state, fashions: [{ ...owned, endTimeSeconds: 1005 }] });
        GlobalClock.instance.synchronize(1_005_000);
        tick(6000);
        assert.equal(requests.length, 0);
        GlobalClock.instance.synchronize(1_006_000);
        tick(1000);
        const expired = { ...state, assetRevision: 2 };
        take(read).reply(expired);
        ctrl.observeAssets(2);
        take(read).reply(expired);
        assert.equal(ctrl.model.find(owned.fashionId), undefined);
        assert.equal(timers.size, 0);
        assert.equal(entitlementChanges, 3);

        // 禁购与禁沙盒行为，待支付不落凭证，父窗关闭后的迟到未付单支持重登找回。
        ctrl.show(true);
        take(catalog).reply(quote);
        ctrl.checkShop(open);
        take(read).reply({ ...expired, shop: { ...shop, sandboxEnabled: false } });
        assert(!ctrl.buy(3303));
        const blocked = { ...expired, shop: { ...shop, blockedFashionIds: [owned.fashionId] } };
        ctrl.checkShop(open);
        take(read).reply(blocked);
        assert(!ctrl.buy(3303));
        ctrl.checkShop(open);
        take(read).reply(expired);
        assert(ctrl.buy(3303));
        assert(!ctrl.buy(3303));
        const order = { orderId: "fashion-1", productId: "3303", status: "PENDING", priceMinor: 4999, currency: "CNY", baseDiamonds: 2880 };
        const created = take(create);
        assert.equal(created.body.catalogVersion, "v1");
        assert.equal(created.body.productId, "3303");
        ctrl.hide(true);
        created.reply({ order, sandboxToken: "private" });
        assert.equal(sandboxWindows, 0);
        assert.equal(CommerceModel.instance.snapshot.sandboxOrder, null);
        assert.deepEqual(Array.from(storage.values()).map(text => JSON.parse(text)),
            [{ catalogVersion: "v1", requestId: created.body.requestId }]);
        take(read).reply(blocked);
        ctrl.resetSession();
        commerce.resetSession();
        role.id = "role-b";
        assert(!ctrl.pending(3303));
        role.id = "role-a";
        role.serverId = "zone-b";
        assert(!ctrl.pending(3303));
        role.serverId = "zone-a";
        assert(ctrl.pending(3303));
        assert(!ctrl.pending(3308));
        ctrl.observeAssets(2);
        ctrl.sync(true);
        ctrl.show(true);
        take(catalog).reply({ ...quote, catalogVersion: "v2" });
        take(read).reply(blocked);
        assert(ctrl.buy(3303));
        const resumed = take(create);
        assert.deepEqual(resumed.body, created.body);
        resumed.reply({ order, sandboxToken: "reissued" });
        assert.equal(sandboxWindows, 1);
        take(read).reply(blocked);
        assert(commerce.confirm("CANCELLED"));
        const cancel = take(confirm);
        assert.equal(cancel.body.sandboxToken, "reissued");
        cancel.reply({ order: { ...order, status: "CANCELLED" } });
        take(read).reply(expired);
        assert(!ctrl.pending(3303));
        assert(ctrl.buy(3303));
        const fresh = take(create);
        assert.notEqual(fresh.body.requestId, created.body.requestId);
        assert.equal(fresh.body.catalogVersion, "v2");
        const next = { ...order, orderId: "fashion-2" };
        fresh.reply({ order: next, sandboxToken: "new" });
        take(read).reply(blocked);
        assert(commerce.confirm("SUCCESS"));
        const paid = take(confirm);
        const purchase = { roleId: role.id, serverId: role.serverId, assetRevision: 3, productId: order.productId,
            category: "HERO_FASHION", orderId: next.orderId, receiptId: "paid", notice: { receiptId: "paid", mode: "POPUP" },
            actualBaseDiamonds: 2880, actualBonusDiamonds: 0, totalRecharge: 4999 };
        messages.length = 0;
        commerce.onNotify(Protocol.COMMERCE_ORDER_FULFILLED, purchase);
        paid.reply({ order: { ...next, status: "FULFILLED" }, receipt: purchase });
        ctrl.observeAssets(3);
        take(read).reply({ ...blocked, assetRevision: 3 });
        assert.equal(popups, 1);
        assert.equal(messages.length, 0);
        assert(!ctrl.pending(3303));
        assert(!ctrl.buy(3303));
        assert.equal(requests.length, 0);
        ctrl.checkShop(open);
        const mismatched = take(read);
        assert.throws(() => mismatched.reply({ ...state, roleId: "foreign" }), SocketFailure);
        assert.equal(ctrl.model.state?.roleId, role.id);
        ctrl.resetSession();
        assert.equal(timers.size, 0);
    } finally {
        ctrl.dispose();
        commerce.dispose();
        stopToast();
        stopEntitlements();
        stopSandbox();
        GlobalClock.instance.invalidate();
        Object.assign(sys, { localStorage: previousStorage });
        Object.assign(globalThis, previousTimers);
    }
    console.log("PASS hero fashion gates, replay, revision isolation, expiry, pending checkout, cancellation and single popup");
}

main();
