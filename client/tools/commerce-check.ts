/** 验证商城商品展示、报价与回执，以及战令的周期和任务入口。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Button, Label, Node, ProgressBar, Sprite, SpriteFrame, sys, UITransform } from "cc";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import { CommerceController } from "../assets/scripts/features/commerce/CommerceController";
import { CommercePacksController } from "../assets/scripts/features/commerce/CommercePacksController";
import type { DailyPurchaseState, PacksState } from "../assets/scripts/features/commerce/data/CommercePacksData";
import { HERO_PASS_PREMIUM_PRODUCT, type HeroPassState, type HeroPassTaskData } from "../assets/scripts/features/commerce/data/HeroPassData";
import type { GoldDungeonArgs } from "../assets/scripts/features/dungeon/data/DungeonViewData";
import type { RewardNotice } from "../assets/scripts/features/reward/data/RewardNoticeData";
import { CommerceModel } from "../assets/scripts/features/commerce/CommerceModel";
import { HeroPassController } from "../assets/scripts/features/commerce/HeroPassController";
import type {
    CommerceCatalogData,
    CommerceOrderData,
    CommerceProductData,
    CommerceReceipt,
} from "../assets/scripts/features/commerce/data/CommerceData";
import { RechargeShopView } from "../assets/scripts/features/commerce/ui/RechargeShopView";
import { RechargeProductCell } from "../assets/scripts/features/commerce/ui/RechargeProductCell";
import { CommerceSandboxView } from "../assets/scripts/features/commerce/ui/CommerceSandboxView";
import { HeroPassView } from "../assets/scripts/features/commerce/ui/HeroPassView";
import { HeroPassBuyLevelsView } from "../assets/scripts/features/commerce/ui/HeroPassBuyLevelsView";
import { HeroPassPremiumView } from "../assets/scripts/features/commerce/ui/HeroPassPremiumView";
import { RewardView } from "../assets/scripts/features/reward/ui/RewardView";
import { CommerceDisplayUtils } from "../assets/scripts/features/commerce/utils/CommerceDisplayUtils";
import { CommerceEvent } from "../assets/scripts/features/commerce/utils/CommerceEvent";
import { HomeFeatureNavigation } from "../assets/scripts/game/app/HomeFeatureNavigation";
import { Protocol, type AuthenticatedGameProtocol } from "../assets/scripts/game/protocol/Protocol";
import { ProtocolRouter } from "../assets/scripts/game/protocol/ProtocolRouter";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../assets/scripts/kernel/framework/ui/UIRegistry";
import { UILayer } from "../assets/scripts/kernel/framework/ui/UILayer";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { installUiLocale } from "./LocalizedUiFixture";

type Delivery = {
    name: AuthenticatedGameProtocol;
    fields: unknown;
    reply: (body: unknown) => void;
    fail: (reason: Error) => void;
};

/** 验证七档原画静态随 Prefab 装载，格子连续换绑时立即更新美术、首购态和点击目标。 */
async function verifyProductArtwork(product: CommerceProductData): Promise<void> {
    const root = "client/assets/bundles/module/commerce/";
    const expectedFrames = Array.from({ length: 7 }, (_, index) => {
        const path = root + `ui/recharge-pile-${index + 1}.png.meta`;
        return JSON.parse(readFileSync(path, "utf8")).subMetas.f9941.uuid;
    });
    const rows = JSON.parse(readFileSync(root + "prefabs/RechargeProductCell.prefab", "utf8"));
    const binding = rows.find((row: { diamondPileFrames?: unknown }) => row.diamondPileFrames);
    assert(binding, "充值格子须绑定原画引用");
    const productRoot = rows[rows[0].data.__id__];
    const productBounds = productRoot._components.map((ref: { __id__: number }) => rows[ref.__id__])
        .find((component: { __type__: string }) => component.__type__ === "cc.UITransform");
    assert.equal(productBounds._contentSize.width, 182);
    assert.equal(productBounds._contentSize.height, 232);
    assert.equal(new Set(expectedFrames).size, 7);
    assert.deepEqual(binding.diamondPileFrames.map((frame: { __uuid__: string }) => frame.__uuid__), expectedFrames);
    assert.equal(rows[binding.diamondPile.__id__].__type__, "cc.Sprite");
    assert(rows.some((row: { langKey?: string; shrink?: boolean }) => row.langKey === "commerce.firstDouble" && row.shrink));

    const cell = new Node("RechargeProductCell").addComponent(RechargeProductCell);
    const diamondPile = new Node("DiamondPile").addComponent(Sprite);
    const diamondPileFrames = expectedFrames.map(() => new SpriteFrame());
    const bonusBadge = new Node("FirstBonusBadge");
    const bonusText = new Node("BonusDiamondAmount").addComponent(Label);
    let checkout: (() => void) | undefined;
    let selected: string | undefined;
    Object.assign(cell, {
        diamondPile, diamondPileFrames, bonusBadge, bonusText,
        diamondText: new Node("DiamondAmount").addComponent(Label),
        priceButton: { getComponent: () => ({ configure: (_data: unknown, click: () => void) => { checkout = click; } }) },
    });

    for (const index of [6, 0, 4, 1, 5, 2, 3]) {
        const productId = `recharge_gem_${index + 1}`;
        cell.render({ ...product, productId }, false, () => { selected = productId; });
        assert.equal(diamondPile.spriteFrame, diamondPileFrames[index]);
        assert.equal(bonusBadge.active, true);
        checkout?.();
        assert.equal(selected, productId);
    }
    assert.equal(bonusText.string, "赠钻 +60");
    await installUiLocale("ja");
    cell.render(product, false, () => {});
    assert.equal(bonusText.string, "おまけ +60");
    cell.render({ ...product, productId: "unmapped-product", firstBonusAvailable: false }, false, () => {});
    assert.equal(diamondPile.spriteFrame, diamondPileFrames[0]);
    assert.equal(bonusBadge.active, false);
    await installUiLocale();
}

/** 嵌入页只摆放钻石七档，隐藏时仍接收本角色已确认的累充变化。 */
function verifyRechargePage(product: CommerceProductData): void {
    const path = "client/assets/bundles/module/commerce/prefabs/RechargeShopView.prefab";
    const rows = JSON.parse(readFileSync(path, "utf8"));
    const grid = rows.find((row: { cellPrefab?: unknown; columns?: number }) => row.cellPrefab && row.columns);
    assert.equal(grid.columns, 3);
    assert.equal(grid.centerShortLine, false);
    assert.equal(grid.columns * grid.explicitCellSize.width + 2 * grid.spacingX + grid.paddingLeft + grid.paddingRight, 616);
    const endOfLastRow = 138 + grid.paddingTop + 3 * grid.explicitCellSize.height + 2 * grid.spacingY;
    assert.equal(993 - endOfLastRow, 107, "430×932 视口下七档完整可见，末排与底栏间距约 72 像素");
    assert.equal(rows[rows[0].data.__id__]._children.length, 2);

    const root = new Node("RechargeShopView");
    const size = root.addComponent(UITransform);
    const view = root.addComponent(RechargeShopView);
    const progressText = new Node("ProgressText").addComponent(Label);
    const progressBar = new Node("ProgressBar").addComponent(ProgressBar);
    const model = CommerceModel.instance;
    const products = Array.from({ length: 7 }, (_, index) => ({ ...product, productId: "recharge_gem_" + (index + 1) }));
    const privilege = { ...product, productId: "privilege-100610", category: "PRIVILEGE_CASH" } as const;
    const catalog = { catalogVersion: "stage0-cn-1", sandboxEnabled: true, totalRecharge: 0,
        products: [products[0], privilege, ...products.slice(1)] };
    let shown: readonly CommerceProductData[] = [];
    Object.assign(view, {
        progressBar, progressText, productScroll: { list: { node: new Node("Content"), setData: (data: readonly CommerceProductData[]) => {
            shown = data;
        } } },
    });
    try {
        model.replaceCatalog(catalog);
        view.setContentSize(640, 870);
        view.runOpen();
        assert.deepEqual(size.contentSize, { width: 640, height: 870 });
        assert.deepEqual(shown, products);
        assert.match(progressText.string, /0.*61000/);
        root.active = false;
        model.replaceCatalog({ ...catalog, totalRecharge: 600 });
        GlobalEvent.instance.emit(CommerceEvent.Updated, undefined);
        root.active = true;
        assert.match(progressText.string, /6.*61000/);
        assert.equal(progressBar.progress, 6 / 61000);
    } finally {
        view.runDispose();
        model.reset();
    }
}

/** 两个权威周期共用认证通道，断线保留原领取编号并回到当前状态。 */
function verifyPackSession(): void {
    const controller = new CommercePacksController();
    const requests: Delivery[] = [];
    const restored: string[] = [];
    controller.configure({
        async deliver(name, fields, receive, fail) {
            requests.push({ name, fields, reply: body => receive({ version: 1, kind: "response", name, body, ok: true }), fail });
        },
    }, { restore: notice => { restored.push(notice.receiptId); } });
    const take = (name: AuthenticatedGameProtocol) => {
        const sent = requests.shift();
        assert.equal(sent?.name, name);
        return sent!;
    };
    GlobalClock.instance.synchronize(Date.now());
    const end = Date.now() + 90_000;
    const daily: DailyPurchaseState = { roleId: "packs", unlocked: true, unlockLevel: 10, periodKey: "today", turnIndex: 1,
        periodEndsAtMs: end, currency: "CNY", accruedMinor: 600, completed: false, hasClaimable: true,
        tiers: [{ tierId: 1, requiredMinor: 600, rewards: [], claimable: true, claimed: false }] };
    const packs: PacksState = { roleId: "packs", periods: [{ periodType: "DAILY", periodKey: "today", turnIndex: 1,
        periodEndsAtMs: end, offers: [], freeGift: { available: true, claimed: false, rewards: [] } }] };
    const notice: RewardNotice = { schemaVersion: 1, receiptId: "pack-test", roleId: "packs", assetRevision: 2,
        mode: "POPUP", items: [] };
    controller.initialize();
    try {
        controller.sync();
        take(Protocol.COMMERCE_DAILY_PURCHASE_STATUS).reply(daily);
        take(Protocol.COMMERCE_PACKS_STATUS).reply(packs);
        assert.equal(controller.model.entryVisible, true);
        assert.equal(controller.model.nextTransitionMs, end);

        assert.equal(controller.claimDaily(1), true);
        assert.equal(controller.claimFree(), false);
        const claim = take(Protocol.COMMERCE_DAILY_PURCHASE_CLAIM);
        claim.fail(new SocketFailure("DISCONNECTED"));
        controller.sync();
        const replay = take(Protocol.COMMERCE_DAILY_PURCHASE_CLAIM);
        assert.deepEqual(replay.fields, claim.fields);
        replay.reply({ roleId: "packs", receiptId: notice.receiptId, notice, status: daily });
        const next = { ...daily, periodKey: "tomorrow", periodEndsAtMs: end + 86_400_000, completed: true };
        take(Protocol.COMMERCE_DAILY_PURCHASE_STATUS).reply(next);
        take(Protocol.COMMERCE_PACKS_STATUS).reply(packs);
        controller.model.replaceDaily(daily);
        assert.equal(controller.model.daily?.periodKey, "tomorrow");
        assert.equal(controller.model.entryVisible, false);
        assert.deepEqual(restored, ["pack-test"]);

        assert.equal(controller.claimFree(), true);
        take(Protocol.COMMERCE_PACKS_CLAIM_FREE).reply({ roleId: "packs", receiptId: "free-test",
            notice: { ...notice, receiptId: "free-test" }, status: { ...packs, periods: [{ ...packs.periods[0],
                freeGift: { available: false, claimed: true, rewards: [] } }] } });
        assert.equal(controller.claimFree(), false);
        assert.deepEqual(restored, ["pack-test", "free-test"]);

        // 同一期的晚到推送不得把已领状态改回可领，并且必须在在途读完成后再查一次。
        controller.onNotify(Protocol.COMMERCE_PACKS_CHANGED, { roleId: packs.roleId, status: packs });
        controller.onNotify(Protocol.COMMERCE_PACKS_CHANGED, { roleId: packs.roleId, status: packs });
        assert.equal(controller.model.period("DAILY")?.freeGift?.available, false);
        const claimedPacks = controller.model.packs;
        take(Protocol.COMMERCE_PACKS_STATUS).reply(claimedPacks);
        take(Protocol.COMMERCE_PACKS_STATUS).reply(claimedPacks);
        assert.equal(controller.model.period("DAILY")?.freeGift?.available, false);
        controller.resetSession();
        assert.equal(controller.model.entryVisible, false);
        assert.equal(controller.model.nextTransitionMs, Infinity);
    } finally {
        controller.dispose();
        GlobalClock.instance.invalidate();
    }
}

/** 已展示的现金礼包回执写入本机角色范围，清会话后仍只恢复未展示回执。 */
function verifyPackReceiptRecovery(): void {
    const controller = new CommerceController();
    const replies: Delivery[] = [];
    const shown: string[] = [];
    const storage = new Map<string, string>();
    const previousStorage = sys.localStorage;
    Object.assign(sys, { localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
    } });
    controller.configure({
        async deliver(name, fields, receive, fail) {
            replies.push({ name, fields, reply: body => receive({ version: 1, kind: "response", name, body, ok: true }), fail });
        },
    }, { restore: (notice, presented) => {
        shown.push(notice.receiptId);
        presented?.(notice.receiptId);
    } });
    const receipt: CommerceReceipt = {
        orderId: "order-packs-33", receiptId: "receipt-packs-33", productId: "limited_pack_33", roleId: "packs-owner", serverId: "dev-hao",
        category: "LIMITED_PACK", actualBaseDiamonds: 0, actualBonusDiamonds: 0, rechargeCredit: 1200,
        totalRecharge: 1200, assetRevision: 5,
        notice: { schemaVersion: 1, roleId: "packs-owner", receiptId: "receipt-packs-33", assetRevision: 5, mode: "POPUP",
            items: [{ itemId: 905211, credited: 1 }] },
    };
    const rejoin = (body: CommerceReceipt) => {
        controller.sync(5);
        const result = replies.shift()!;
        assert.equal(result.name, Protocol.COMMERCE_ORDER_SYNC);
        result.reply({ orders: [], receipts: [body], totalRecharge: 1200 });
    };
    controller.initialize();
    try {
        rejoin(receipt);
        controller.resetSession();
        rejoin(receipt);
        assert.deepEqual(shown, [receipt.receiptId]);
        controller.resetSession();
        rejoin({ ...receipt, roleId: "other-owner", notice: { ...receipt.notice!, roleId: "other-owner" } });
        assert.deepEqual(shown, [receipt.receiptId, receipt.receiptId]);
    } finally {
        controller.dispose();
        Object.assign(sys, { localStorage: previousStorage });
    }
}

/** 祈愿只用原参恢复未付款订单；取消释放预占，补发与主动确认都只提示一次权益。 */
async function verifyPrayerCheckout(): Promise<void> {
    const controller = CommerceController.instance;
    const account = new AccountModel();
    const orders: Delivery[] = [];
    const toasts: string[] = [];
    const stopToast = GlobalUI.instance.bindNotice(message => toasts.push(message));
    let changed = 0;
    const stopChanged = GlobalEvent.instance.on(CommerceEvent.HeroPrayerChanged, () => { changed++; });
    const storage = new Map<string, string>();
    const previousStorage = sys.localStorage;
    Object.assign(sys, { localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
        removeItem: (key: string) => storage.delete(key),
    } });
    controller.configure({
        async deliver(name, fields, receive, fail) {
            orders.push({ name, fields, reply: body => receive({ version: 1, kind: "response", name, body, ok: true }), fail });
        },
    }, undefined, account);
    const take = (protocol: AuthenticatedGameProtocol) => {
        const request = orders.shift();
        assert.equal(request?.name, protocol);
        return request!;
    };
    const productId = "hero_prayer_30d";
    const order: CommerceOrderData = {
        orderId: "prayer-one", productId, currency: "CNY", priceMinor: 3000, baseDiamonds: 0, status: "PENDING",
    };
    const quote = { catalogVersion: "v2", sandboxEnabled: true, totalRecharge: 0, products: [] };
    const login = (id: string, catalogVersion = "v2") => {
        controller.resetSession();
        account.replace({ busy: false, error: "", role: { id, serverId: "test", nickname: "祈愿", gold: 0, diamonds: 0, level: 1 } });
        controller.sync(4);
        take(Protocol.COMMERCE_ORDER_SYNC).reply({ orders: [], receipts: [], totalRecharge: 0 });
        controller.ensureQuote();
        take(Protocol.COMMERCE_CATALOG).reply({ ...quote, catalogVersion });
    };
    const receipt: CommerceReceipt = {
        roleId: "one", serverId: "test", receiptId: "prayer-receipt", orderId: "prayer-two", productId,
        actualBaseDiamonds: 0, actualBonusDiamonds: 0, rechargeCredit: 3000, totalRecharge: 3000, assetRevision: 5,
    };
    controller.initialize();
    try {
        login("one", "v1");
        assert.equal(controller.buyHeroPrayer(false), true);
        assert.equal(controller.buyHeroPrayer(false), false);
        const create = take(Protocol.COMMERCE_ORDER_CREATE);
        const requestId = (create.fields as { requestId: string }).requestId;
        assert.ok(requestId);
        assert.deepEqual(create.fields, { productId, catalogVersion: "v1", requestId });
        assert.deepEqual(Array.from(storage.values()).map(raw => JSON.parse(raw)), [create.fields]);
        controller.dismissHeroPrayer();
        create.reply({ order, sandboxToken: "one-private-token" });
        assert.equal(changed, 1);
        assert.deepEqual(Array.from(storage.values()).map(raw => JSON.parse(raw)), [create.fields]);
        assert.equal(CommerceModel.instance.snapshot.sandboxOrder, null, "祈愿页已关，迟到的凭证不能占用商城");
        assert.equal(controller.create("recharge_gem_1"), true);
        const gem = { ...order, orderId: "gem", productId: "recharge_gem_1", baseDiamonds: 60, priceMinor: 600 };
        take(Protocol.COMMERCE_ORDER_CREATE).reply({ order: gem, sandboxToken: "gem-private-token" });
        controller.dismissHeroPrayer();
        assert.equal(CommerceModel.instance.snapshot.sandboxOrder, gem, "祈愿关窗不撤销普通充值");
        controller.dismissSandbox();
        assert.equal(controller.buyHeroPrayer(true), true);
        const reopen = take(Protocol.COMMERCE_ORDER_CREATE);
        assert.deepEqual(reopen.fields, create.fields);
        reopen.reply({ order, sandboxToken: "reopen-private-token" });
        controller.dismissHeroPrayer();
        assert.equal(CommerceModel.instance.snapshot.sandboxOrder, null);
        assert.equal(controller.confirm("SUCCESS"), false);

        const savedOrder = Array.from(storage.entries())[0];
        storage.clear();
        login("one");
        assert.equal(controller.buyHeroPrayer(true), false, "异地登录无原参不创建新单");
        assert.match(toasts.pop()!, /刷新.*同步/);
        take(Protocol.COMMERCE_ORDER_SYNC).reply({ orders: [order], receipts: [], totalRecharge: 0 });
        storage.set(savedOrder[0], savedOrder[1]);

        login("two");
        assert.equal(controller.buyHeroPrayer(true), false, "另一角色不能借用原单，也不能新建订单");
        assert.match(toasts.pop()!, /刷新.*同步/);
        take(Protocol.COMMERCE_ORDER_SYNC).reply({ orders: [], receipts: [], totalRecharge: 0 });
        login("one");
        assert.equal(controller.buyHeroPrayer(true), true);
        const busy = take(Protocol.COMMERCE_ORDER_CREATE);
        assert.deepEqual(busy.fields, create.fields);
        busy.fail(new SocketFailure("BUSY"));
        assert.equal(storage.get(savedOrder[0]), savedOrder[1], "续付遇到 BUSY 仍须保留原参");
        assert.equal(controller.buyHeroPrayer(true), true);
        const resumed = take(Protocol.COMMERCE_ORDER_CREATE);
        assert.deepEqual(resumed.fields, create.fields, "目录升级和 BUSY 重试不改原请求");
        busy.reply({ order: { ...order, status: "CANCELLED" } });
        assert.equal(storage.get(savedOrder[0]), savedOrder[1], "迟到的旧回包不能清除重试原参");
        resumed.reply({ order, sandboxToken: "renewed-private-token" });
        const sandbox = new Node("PrayerSandbox").addComponent(CommerceSandboxView);
        const diamondsText = new Node("Product").addComponent(Label);
        Object.assign(sandbox, {
            panel: new Node("Panel").addComponent(UITransform), diamondsText,
            priceText: new Node("Price").addComponent(Label), orderText: new Node("Order").addComponent(Label),
            closeButton: new Node("Close").addComponent(Button), successButton: new Node("Success").addComponent(Button),
            failureButton: new Node("Fail").addComponent(Button), cancelButton: new Node("Cancel").addComponent(Button),
        });
        try {
            sandbox.runOpen({ order });
            assert.match(diamondsText.string, /祈愿.*30/);
            assert.doesNotMatch(diamondsText.string, /钻/);
        } finally {
            sandbox.runDispose();
        }
        const beforeCancel = changed;
        assert.equal(controller.confirm("CANCELLED"), true);
        const cancel = take(Protocol.COMMERCE_SANDBOX_CONFIRM);
        assert.deepEqual(cancel.fields, { orderId: order.orderId, sandboxToken: "renewed-private-token", outcome: "CANCELLED" });
        cancel.reply({ order: { ...order, status: "CANCELLED" } });
        assert.equal(changed, beforeCancel + 1);
        assert.equal(storage.size, 0);
        assert.equal(controller.buyHeroPrayer(false), true);
        const second = take(Protocol.COMMERCE_ORDER_CREATE);
        assert.notEqual((second.fields as { requestId: string }).requestId, requestId);
        const secondOrder = { ...order, orderId: receipt.orderId };
        second.reply({ order: secondOrder, sandboxToken: "second-private-token" });
        const beforePaid = changed;
        toasts.length = 0;
        assert.equal(controller.confirm("SUCCESS"), true);
        const paid = take(Protocol.COMMERCE_SANDBOX_CONFIRM);
        controller.onNotify(Protocol.COMMERCE_ORDER_FULFILLED, receipt);
        paid.reply({ order: { ...secondOrder, status: "FULFILLED" }, receipt });
        take(Protocol.COMMERCE_CATALOG).reply(quote);
        assert.equal(CommerceModel.instance.snapshot.totalRecharge, 3000);
        assert.equal(storage.size, 0);
        assert.equal(changed, beforePaid + 1);
        assert.equal(toasts.length, 1);
        assert.match(toasts[0], /祈愿.*激活.*30/);
        assert.doesNotMatch(toasts[0], /钻/);

        await installUiLocale("ja");
        login("three");
        assert.equal(controller.buyHeroPrayer(false), true);
        take(Protocol.COMMERCE_ORDER_CREATE).fail(new SocketFailure("HERO_PRAYER_ORDER_PENDING"));
        assert.match(toasts.pop()!, /更新.*同期/);
        assert.equal(storage.size, 0);
        take(Protocol.COMMERCE_ORDER_SYNC).reply({ orders: [{ ...order, status: "PAID" }], receipts: [], totalRecharge: 0 });
        assert.equal(controller.buyHeroPrayer(false), false, "已验付时仅续办发货");
        take(Protocol.COMMERCE_ORDER_SYNC).reply({ orders: [{ ...order, status: "FULFILLED" }],
            receipts: [{ ...receipt, roleId: "three", orderId: order.orderId, category: "HERO_PRAYER" }], totalRecharge: 3000 });
        assert.equal(toasts.pop(), "祈願特典を解放（30日間）");
        take(Protocol.COMMERCE_CATALOG).reply(quote);

        login("four");
        assert.equal(controller.buyHeroPrayer(false), true);
        const interrupted = take(Protocol.COMMERCE_ORDER_CREATE);
        interrupted.fail(new SocketFailure("DISCONNECTED"));
        controller.sync(4);
        const retry = take(Protocol.COMMERCE_ORDER_CREATE);
        assert.deepEqual(retry.fields, interrupted.fields);
        retry.reply({ order: { ...order, status: "PAID" }, sandboxToken: "already-paid" });
        assert.equal(CommerceModel.instance.snapshot.sandboxOrder, null, "验付订单重放不能重新展示确认窗");
        assert.equal(storage.size, 0);
        take(Protocol.COMMERCE_ORDER_SYNC).fail(new SocketFailure("BUSY"));
        take(Protocol.COMMERCE_CATALOG).reply(quote);
        assert.equal(controller.buyHeroPrayer(false), false, "补单失败仍记住已验付状态");
        take(Protocol.COMMERCE_ORDER_SYNC).reply({ orders: [{ ...order, status: "FULFILLED" }],
            receipts: [{ ...receipt, roleId: "four", orderId: order.orderId, category: "HERO_PRAYER" }], totalRecharge: 3000 });
        take(Protocol.COMMERCE_CATALOG).reply(quote);
        assert.equal(orders.length, 0);
    } finally {
        controller.dispose();
        stopToast();
        stopChanged();
        Object.assign(sys, { localStorage: previousStorage });
        await installUiLocale();
    }
}

/** 截止时立即收起旧任务，补到下一轮后只允许提交新周期领取。 */
function verifyHeroPassExpiry(): void {
    const pass = new HeroPassController();
    const requests: Delivery[] = [];
    const clock = GlobalClock.instance;
    const startsAt = Math.floor(Date.now() / 1000) * 1000;
    const dailyEndsAt = startsAt + 3_000;
    const weeklyEndsAt = startsAt + 5_000;
    const seasonEndsAt = startsAt + 7_000;
    const daily: HeroPassTaskData = { taskId: 1, periodKey: "day-1", kind: "LOGIN",
        target: 0, goal: 1, progress: 1, xp: 100, claimed: false };
    const weekly: HeroPassTaskData = { ...daily, taskId: 55, periodKey: "week-1", kind: "TOWER_CHALLENGE",
        goal: 15, progress: 15, xp: 700 };
    const season: HeroPassTaskData = { ...weekly, taskId: 78, periodKey: "season-1", goal: 200, xp: 2000 };
    const state: HeroPassState = {
        roleId: "hero-pass-role", active: true, unlocked: true, unlockLevel: 10, seasonId: 1, turnIndex: 1,
        startsAtMs: startsAt, dailyEndsAtMs: dailyEndsAt, weeklyEndsAtMs: weeklyEndsAt, endsAtMs: seasonEndsAt,
        premiumUnlocked: false, premiumProductId: HERO_PASS_PREMIUM_PRODUCT, premiumPriceMinor: 19_800,
        premiumCurrency: "CNY", premiumBonusXp: 3_000, premiumImmediateRewards: [], premiumPreviewRewards: [],
        level: 0, maxLevel: 40, xp: 0, xpPerLevel: 1000, diamondPerLevel: 600, dailyBonusXp: 100,
        hasClaimableReward: false, hasClaimableTask: true, tiers: [],
        dailyTasks: [daily], weeklyTasks: [weekly], seasonTasks: [season],
    };
    pass.configure({
        async deliver(name, fields, receive, fail) {
            requests.push({ name, fields, reply: body => receive({ version: 1, kind: "response", name, body, ok: true }), fail });
        },
    }, { restore: () => {} });
    pass.initialize();
    try {
        clock.synchronize(startsAt + 2_000);
        pass.sync();
        const status = requests.shift();
        assert(status);
        assert.equal(status.name, Protocol.COMMERCE_HERO_PASS_STATUS);
        status.reply(state);
        assert.deepEqual(pass.model.tasksAt("daily", pass.nowMs), [daily]);

        clock.synchronize(dailyEndsAt);
        assert.deepEqual(pass.model.tasksAt("daily", pass.nowMs), []);
        assert.deepEqual(pass.model.tasksAt("weekly", pass.nowMs), [weekly]);
        assert.equal(pass.model.hasClaimableTaskAt(pass.nowMs), true);
        assert.equal(pass.claimTask(daily), false);

        clock.synchronize(weeklyEndsAt);
        assert.deepEqual(pass.model.tasksAt("weekly", pass.nowMs), []);
        assert.deepEqual(pass.model.tasksAt("season", pass.nowMs), [season]);
        assert.equal(pass.model.hasClaimableTaskAt(pass.nowMs), false);
        assert.equal(pass.claimTask(weekly), false);
        assert.deepEqual(requests, []);

        clock.synchronize(seasonEndsAt);
        assert.equal(pass.model.availableAt(pass.nowMs), undefined);
        assert.deepEqual(pass.model.tasksAt("season", pass.nowMs), []);
        const dailyNext = { ...daily, taskId: 85, periodKey: "day-31" };
        const next: HeroPassState = { ...state, seasonId: 2, turnIndex: 2, startsAtMs: seasonEndsAt, endsAtMs: seasonEndsAt + 6_000,
            dailyEndsAtMs: seasonEndsAt + 2_000, weeklyEndsAtMs: seasonEndsAt + 4_000,
            dailyTasks: [dailyNext], weeklyTasks: [], seasonTasks: [] };
        pass.onNotify(Protocol.COMMERCE_HERO_PASS_CHANGED, { roleId: next.roleId, status: next });
        assert.equal(pass.model.availableAt(pass.nowMs)?.turnIndex, 2);
        assert.equal(pass.model.hasClaimableTaskAt(pass.nowMs), true);
        assert.equal(pass.claimTask({ ...dailyNext, periodKey: daily.periodKey }), false);
        assert.equal(pass.claimTask(dailyNext), true);
        assert.equal(requests.length, 1);
        assert.equal(requests[0].name, Protocol.COMMERCE_HERO_PASS_CLAIM_TASK);
        const { seasonId, taskId, periodKey } = requests[0].fields as { seasonId: number; taskId: number; periodKey: string };
        assert.deepEqual({ seasonId, taskId, periodKey }, { seasonId: 2, taskId: 85, periodKey: "day-31" });
        pass.resetSession();
        assert.equal(pass.model.snapshot, undefined);
    } finally {
        pass.dispose();
        clock.invalidate();
    }
}

/** 战令跳转失败保留原页，只能打开已解锁的副本类型。 */
function verifyHeroPassNavigation(): void {
    const account = new AccountModel();
    const role = { id: "hero-pass-role", nickname: "战令测试", gold: 0, diamonds: 0, level: 10 };
    const opens: { id: string; args: unknown }[] = [];
    const notices: string[] = [];
    const stopNotice = GlobalUI.instance.bindNotice(text => notices.push(text));
    const nav = new HomeFeatureNavigation({
        keepOnly: () => {},
        back: () => true,
        async openById(id, args) { opens.push({ id, args }); },
    }, {
        account, current: () => "remake-home", authorized: () => true, notice: text => notices.push(text),
    });
    try {
        account.replace({ busy: false, error: "", role });
        assert.equal(nav.open("tower", {}), false);
        assert.equal(nav.open("tower"), true, "主城已有入口继续报告已处理的拦截");
        assert.deepEqual(opens, []);

        account.replace({ busy: false, error: "", role: { ...role, level: 16 } });
        assert.equal(nav.open("gold-dungeon", { initialDungeon: "experience" }), false);
        assert.deepEqual(opens, []);
        assert.match(notices.at(-1) ?? "", /17/);
        assert.equal(nav.open("gold-dungeon", { initialDungeon: "gold" }), true);
        assert.equal(opens[0].id, "gold-dungeon");
        assert.equal((opens[0].args as GoldDungeonArgs).initialKind, "gold");

        account.replace({ busy: false, error: "", role: { ...role, level: 17 } });
        assert.equal(nav.open("gold-dungeon", { initialDungeon: "experience" }), true);
        assert.equal(opens.length, 2);
        assert.equal(opens[1].id, "gold-dungeon");
        assert.equal((opens[1].args as GoldDungeonArgs).initialKind, "experience");
    } finally {
        nav.dispose();
        stopNotice();
    }
}

async function run(): Promise<void> {
    const rewardModal = UIRegistry.viewSpecOf(RewardView)!;
    // 战令在城市场景上层；随后打开的通用到账窗口还须覆盖战令子窗。
    for (const view of [HeroPassView, HeroPassBuyLevelsView, HeroPassPremiumView]) {
        const spec = UIRegistry.viewSpecOf(view)!;
        assert.equal(spec.hostId, rewardModal.hostId);
        assert.equal(spec.layer, rewardModal.layer);
    }
    // 现金确认窗和战令同宿主，Dialog 层先收输入，关闭后让到账窗继续显示。
    const sandbox = UIRegistry.viewSpecOf(CommerceSandboxView)!;
    assert.equal(sandbox.hostId, rewardModal.hostId);
    assert.equal(sandbox.layer, UILayer.Dialog);
    await installUiLocale();
    await ConfigFixtureUtils.installReal();
    verifyPackSession();
    verifyPackReceiptRecovery();
    await verifyPrayerCheckout();
    verifyHeroPassExpiry();
    verifyHeroPassNavigation();
    assert.equal(CommerceDisplayUtils.formatPrice("CNY", 600, "zh-Hans").normalize("NFKC"), "¥6");
    assert.equal(CommerceDisplayUtils.formatPrice("CNY", 64800, "zh-Hans").normalize("NFKC"), "¥648");
    assert.equal(CommerceDisplayUtils.formatPrice("CNY", 650, "zh-Hans").normalize("NFKC"), "¥6.5");
    assert.equal(CommerceDisplayUtils.formatPrice("JPY", 160, "ja").normalize("NFKC"), "¥160");
    assert.equal(CommerceDisplayUtils.peerageProgress(600).current, 6);
    assert.equal(CommerceDisplayUtils.peerageProgress(600).next, 61000);
    assert.equal(CommerceDisplayUtils.peerageProgress(184000000).fraction, 1);
    assert.equal(CommerceDisplayUtils.peerageProgress(184000000).next, null);

    const controller = new CommerceController();
    const model = CommerceModel.instance;
    const requests: Delivery[] = [];
    const toasts: string[] = [];
    const stopToast = GlobalUI.instance.bindNotice(message => toasts.push(message));
    let windows = 0;
    const stopWindows = GlobalEvent.instance.on(CommerceEvent.SandboxReady, () => { windows++; });
    controller.configure({
        async deliver(name, fields, receive, fail) {
            requests.push({
                name, fields,
                reply: body => receive({ version: 1, kind: "response", name, body, ok: true }),
                fail,
            });
        },
    });
    const take = (name: AuthenticatedGameProtocol): Delivery => {
        const sent = requests.shift();
        assert(sent);
        assert.equal(sent.name, name);
        return sent;
    };
    const product = { productId: "recharge_gem_1", category: "RECHARGE_DIAMOND", currency: "CNY", priceMinor: 600,
        baseDiamonds: 60, firstBonusDiamonds: 60, firstBonusAvailable: true, rechargeCredit: 600, minLevel: 1 };
    await verifyProductArtwork(product);
    verifyRechargePage(product);
    const quote: CommerceCatalogData = {
        catalogVersion: "stage0-cn-1", sandboxEnabled: true, totalRecharge: 0, products: [product],
    };
    const order: CommerceOrderData = { orderId: "order-1", productId: product.productId, currency: "CNY", priceMinor: 600,
        baseDiamonds: 60, status: "PENDING" };
    const receipt: CommerceReceipt = { orderId: order.orderId, receiptId: "receipt-1", productId: product.productId,
        roleId: "role-1", serverId: "dev-hao", actualBaseDiamonds: 60, actualBonusDiamonds: 60, rechargeCredit: 600,
        totalRecharge: 600, assetRevision: 5 };

    controller.initialize();
    try {
        controller.sync(4);
        const initial = take(Protocol.COMMERCE_ORDER_SYNC);
        assert.deepEqual(initial.fields, { limit: 20 });
        initial.reply({ orders: [], receipts: [], totalRecharge: 0 });
        controller.refreshCatalog();
        take(Protocol.COMMERCE_CATALOG).reply(quote);

        assert.equal(controller.create(product.productId), true);
        assert.equal(controller.create(product.productId), false);
        const disconnected = take(Protocol.COMMERCE_ORDER_CREATE);
        disconnected.fail(new SocketFailure("DISCONNECTED"));
        assert.equal(requests.length, 0);
        controller.sync(4);
        const resumed = take(Protocol.COMMERCE_ORDER_CREATE);
        assert.deepEqual(resumed.fields, disconnected.fields);
        resumed.reply({ order, sandboxToken: "private-test-token" });
        assert.equal(windows, 1);
        take(Protocol.COMMERCE_ORDER_SYNC).reply({ orders: [order], receipts: [], totalRecharge: 0 });
        take(Protocol.COMMERCE_CATALOG).reply(quote);
        assert.equal(controller.confirm("SUCCESS"), true);
        assert.equal(controller.confirm("CANCELLED"), false);
        const confirmation = take(Protocol.COMMERCE_SANDBOX_CONFIRM);
        ProtocolRouter.instance.dispatch(controller, {
            version: 1, kind: "event", name: Protocol.COMMERCE_ORDER_FULFILLED, body: receipt,
        });
        assert.equal(model.snapshot.catalog?.products[0].firstBonusAvailable, false);
        assert.equal(model.snapshot.totalRecharge, 600);
        confirmation.reply({ order: { ...order, status: "FULFILLED" }, receipt });
        take(Protocol.COMMERCE_CATALOG).reply(quote);
        assert.deepEqual(toasts, ["充值到账：60 + 60 钻石"]);
        assert.equal(model.snapshot.catalog?.products[0].firstBonusAvailable, false);
        assert.equal(model.snapshot.totalRecharge, 600);

        controller.sync(5);
        take(Protocol.COMMERCE_ORDER_SYNC).reply({ orders: [{ ...order, status: "PAID" }], receipts: [receipt],
            totalRecharge: 600 });
        assert.equal(toasts.length, 2);
        assert.match(toasts[1], /正在发货/);
        take(Protocol.COMMERCE_CATALOG).reply(quote);
        assert.equal(controller.create(product.productId), true);
        take(Protocol.COMMERCE_ORDER_CREATE).reply({ order, sandboxToken: "private-test-token" });
        controller.sync(5);
        take(Protocol.COMMERCE_ORDER_SYNC).reply({ orders: [order], receipts: [], totalRecharge: 600 });
        assert.equal(controller.confirm("SUCCESS"), false, "等待新连接目录期间禁止确认");
        take(Protocol.COMMERCE_CATALOG).fail(new Error("目录刷新失败"));
        assert.equal(controller.confirm("SUCCESS"), false, "目录失败时旧沙盒不能恢复点击");
        controller.ensureQuote();
        controller.ensureQuote();
        take(Protocol.COMMERCE_CATALOG).reply({ ...quote, sandboxEnabled: false });
        controller.ensureQuote();
        assert.deepEqual(requests, [], "重开或切页只补拉一次失效报价");
        assert.equal(model.snapshot.sandboxOrder, null);
        assert.equal(controller.confirm("SUCCESS"), false);
        controller.refreshCatalog();
        const oldRole = requests.shift();
        assert(oldRole);
        controller.resetSession();
        oldRole.reply(quote);
        assert.equal(model.snapshot.catalog, null);
        assert.equal(model.snapshot.totalRecharge, 0);
        assert.equal(model.snapshot.sandboxOrder, null);

        controller.sync(5);
        take(Protocol.COMMERCE_ORDER_SYNC).reply({ orders: [], receipts: [receipt], totalRecharge: 600 });
        assert.equal(toasts.length, 3, "重登只恢复历史，不重弹已入账订单");
        controller.refreshCatalog();
        take(Protocol.COMMERCE_CATALOG).reply({ ...quote, sandboxEnabled: false });
        assert.equal(controller.create(product.productId), false);
        assert.equal(controller.confirm("SUCCESS"), false);
        assert.match(toasts.at(-1) ?? "", /线上支付渠道暂未开放/);
        assert.equal(windows, 3);
        assert.deepEqual(requests, []);

        controller.refreshCatalog();
        take(Protocol.COMMERCE_CATALOG).reply(quote);
        assert.equal(controller.create(product.productId), true);
        take(Protocol.COMMERCE_ORDER_CREATE).reply({ order, sandboxToken: "private-test-token" });
        assert.equal(controller.confirm("SUCCESS"), true);
        take(Protocol.COMMERCE_SANDBOX_CONFIRM).fail(new SocketFailure("COMMERCE_ASSET_OVERFLOW", "暂未发货"));
        take(Protocol.COMMERCE_ORDER_SYNC).reply({ orders: [{ ...order, status: "PAID" }], receipts: [], totalRecharge: 600 });
        assert.equal(model.snapshot.sandboxOrder, null);
        assert.match(toasts.at(-1) ?? "", /正在发货/);
        assert.deepEqual(requests, []);

        const repeatReceipt = { ...receipt, receiptId: "receipt-repeat", actualBonusDiamonds: 0, totalRecharge: 1200, assetRevision: 6 };
        ProtocolRouter.instance.dispatch(controller, {
            version: 1, kind: "event", name: Protocol.COMMERCE_ORDER_FULFILLED, body: repeatReceipt,
        });
        assert.equal(toasts.at(-1), "充值到账：60 钻石");
        take(Protocol.COMMERCE_CATALOG).reply(quote);
        console.log("PASS commerce artwork, quote, checkout, prayer resume, receipts, role reset, and hero pass rollover and task gates");
    } finally {
        controller.dispose();
        stopToast();
        stopWindows();
    }
}

void run().catch(error => { console.error(error); process.exitCode = 1; });
