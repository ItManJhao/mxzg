/** 验证充值商城的商品格展示，以及认证通道内的报价、重放、回执与换号边界。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Label, Node, ProgressBar, Sprite, SpriteFrame, UITransform } from "cc";
import { CommerceController } from "../assets/scripts/features/commerce/CommerceController";
import { CommerceModel } from "../assets/scripts/features/commerce/CommerceModel";
import type {
    CommerceCatalogData,
    CommerceOrderData,
    CommerceProductData,
    CommerceReceipt,
} from "../assets/scripts/features/commerce/data/CommerceData";
import { RechargeShopView } from "../assets/scripts/features/commerce/ui/RechargeShopView";
import { RechargeProductCell } from "../assets/scripts/features/commerce/ui/RechargeProductCell";
import { CommerceDisplayUtils } from "../assets/scripts/features/commerce/utils/CommerceDisplayUtils";
import { CommerceEvent } from "../assets/scripts/features/commerce/utils/CommerceEvent";
import { Protocol, type AuthenticatedGameProtocol } from "../assets/scripts/game/protocol/Protocol";
import { ProtocolRouter } from "../assets/scripts/game/protocol/ProtocolRouter";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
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

async function run(): Promise<void> {
    await installUiLocale();
    await ConfigFixtureUtils.installReal();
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
        console.log("PASS commerce product artwork, quote, peerage, checkout replay, receipt dedup, role reset and disabled sandbox");
    } finally {
        controller.dispose();
        stopToast();
        stopWindows();
    }
}

void run().catch(error => { console.error(error); process.exitCode = 1; });
