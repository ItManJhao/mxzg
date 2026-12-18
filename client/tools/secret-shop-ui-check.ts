/** 秘境商城离线回归。模拟账号通道，使用实际货架配置及商城控制器验证会话与界面。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Button, Label, Node, Sprite, UITransform } from "cc";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { PROMOTION_TABS } from "../assets/scripts/features/commerce/data/PromotionData";
import { SecretShopSourceView } from "../assets/scripts/features/commerce/ui/SecretShopSourceView";
import { RetentionModel } from "../assets/scripts/features/commerce/RetentionModel";
import { RetentionEvent } from "../assets/scripts/features/commerce/utils/RetentionEvent";
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
import { SecretShopBuyView } from "../assets/scripts/features/commerce/ui/SecretShopBuyView";
import { SecretShopCell } from "../assets/scripts/features/commerce/ui/SecretShopCell";
import { SecretShopPage } from "../assets/scripts/features/commerce/ui/SecretShopPage";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { installUiLocale } from "./LocalizedUiFixture";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import type { SecretShopBuyRequest, SecretShopOffer, SecretShopState } from "../assets/scripts/features/commerce/data/SecretShopData";
import { SecretShopController } from "../assets/scripts/features/commerce/SecretShopController";
import { SecretShopModel } from "../assets/scripts/features/commerce/SecretShopModel";
import { SecretShopEvent } from "../assets/scripts/features/commerce/utils/SecretShopEvent";
import { BagItemCatalog } from "../assets/scripts/features/bag/utils/BagItemCatalog";
import { GlobalConfig } from "../assets/scripts/game/config/GlobalConfig";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";

const state: SecretShopState = {
    roleId: "shop-one", currencyItemId: 901817,
    offers: JSON.parse(readFileSync("backend/src/main/resources/gameplay/secret-shop-rules.json", "utf8")).offers,
};
const controller = SecretShopController.instance;
const model = SecretShopModel.instance;

interface Delivery {
    name: string;
    body: SecretShopBuyRequest;
    reply(value: unknown): void;
    fail(error: unknown): void;
}

const requests: Delivery[] = [];
const operations: Pick<AccountOperations, "deliver"> = {
    async deliver(name, body, receive, fail) {
        requests.push({ name, body: body as SecretShopBuyRequest, fail,
            reply: value => receive({ version: 1, kind: "response", name, body: value, ok: true }) });
    },
};

function take(name: string = Protocol.SECRET_SHOP_LIST): Delivery {
    const request = requests.shift();
    assert(request, "缺少认证请求 " + name);
    assert.equal(request.name, name);
    return request;
}

/** 旧连接迟到、切页、繁忙退避和切号都不能让一份订单变成两次扣款。 */
function checkSession(): void {
    const original = { setTimeout, clearTimeout, toast: GlobalUI.instance.toast };
    const timers = new Map<number, () => void>();
    let sequence = 0;
    globalThis.setTimeout = ((run: () => void) => {
        timers.set(++sequence, run);
        return sequence;
    }) as typeof setTimeout;
    globalThis.clearTimeout = ((id: number) => timers.delete(id)) as typeof clearTimeout;
    const completed: number[] = [];
    const tips: string[] = [];
    const off = GlobalEvent.instance.on(SecretShopEvent.BuyCompleted, id => completed.push(id));
    GlobalUI.instance.toast = text => tips.push(text);
    try {
        controller.configure(operations);
        controller.initialize();
        controller.sync();
        assert.equal(requests.length, 0, "登录不预读商城");
        controller.enter();
        const stale = take();
        controller.leave();
        controller.enter();
        stale.reply(state);
        assert.equal(model.state, null, "切页前的查询不能交给重开的商城");
        assert(controller.busy);
        take().reply(state);
        assert.equal(model.state, state);

        controller.buy(1, 2);
        controller.buy(15, 1);
        const first = take(Protocol.SECRET_SHOP_BUY);
        assert(first.body.requestId);
        assert.deepEqual(first.body, { requestId: first.body.requestId, productId: 1, count: 2 });
        assert.equal(requests.length, 0, "连点不能启动第二笔购买");
        controller.pause();
        controller.leave();
        controller.sync();
        const replay = take(Protocol.SECRET_SHOP_BUY);
        assert.deepEqual(replay.body, first.body);
        const receipt = { ...first.body, state: { ...state }, get actual() { throw Error("购买回执不能再弹奖"); } };
        first.fail(new SocketFailure("DISCONNECTED"));
        first.reply(receipt);
        assert.deepEqual(completed, []);
        replay.fail(new SocketFailure("BUSY"));
        assert(controller.busy);
        assert.equal(timers.size, 1);
        const [id, retry] = Array.from(timers)[0];
        timers.delete(id);
        retry();
        const retried = take(Protocol.SECRET_SHOP_BUY);
        assert.deepEqual(retried.body, first.body);
        retried.reply(receipt);
        assert.equal(model.state, receipt.state, "离页后仍要收尾已提交的购买");
        assert.deepEqual(completed, [1]);
        assert.deepEqual(tips, []);
        assert.equal(requests.length, 0);

        controller.enter();
        take().reply(state);
        controller.buy(1, 2);
        take(Protocol.SECRET_SHOP_BUY).fail(new SocketFailure("SECRET_SHOP_COST_INSUFFICIENT", "余额不足"));
        assert.deepEqual(tips, ["余额不足"]);
        controller.buy(1, 1);
        const late = take(Protocol.SECRET_SHOP_BUY);
        assert.notEqual(late.body.requestId, first.body.requestId);
        assert.throws(() => late.reply(receipt), SocketFailure, "回执必须对应当前订单");
        controller.resetSession();
        assert.equal(model.state, null);
        controller.sync();
        controller.enter();
        late.reply({ ...late.body, state });
        assert.equal(model.state, null);
        assert.deepEqual(completed, [1], "换号后不交付旧角色的购买回执");
        take().reply({ ...state, roleId: "shop-two" });

        controller.buy(15, 2);
        const interrupted = take(Protocol.SECRET_SHOP_BUY);
        interrupted.fail(new SocketFailure("INTERNAL_ERROR"));
        assert(controller.purchasing, "未知结果随后断线，必须保留挂单");
        controller.pause();
        controller.sync();
        const visibleReplay = take(Protocol.SECRET_SHOP_BUY);
        assert.deepEqual(visibleReplay.body, interrupted.body);
        visibleReplay.reply({ ...visibleReplay.body, state });
        assert(!controller.purchasing);
        const current = { ...state, roleId: "shop-two" };
        take().reply(current);
        assert.equal(model.state, current, "可见页面重放旧订单后需重新获取当前货架");

        controller.buy(15, 2);
        const pending = take(Protocol.SECRET_SHOP_BUY);
        pending.fail(new SocketFailure("TIMEOUT"));
        controller.sync();
        const resumed = take(Protocol.SECRET_SHOP_BUY);
        assert.deepEqual(resumed.body, pending.body);
        resumed.fail(new SocketFailure("BUSY"));
        assert.equal(timers.size, 1);
        controller.resetSession();
        controller.sync();
        assert.equal(timers.size, 0);
        assert.equal(requests.length, 0, "换号清理未决订单和退避任务");
        assert.equal(model.state, null);
    } finally {
        off();
        controller.dispose();
        globalThis.setTimeout = original.setTimeout;
        globalThis.clearTimeout = original.clearTimeout;
        GlobalUI.instance.toast = original.toast;
    }
}

/** 校验真实货架到滚动列表及复用格的顺序、碎片和两个价格区间。 */
function checkShelf(): void {
    const welfare = PROMOTION_TABS.welfare;
    assert.deepEqual(welfare.map(tab => tab.order), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    assert.equal(welfare[3].page, "secret-shop");
    assert.equal(welfare[3].redDot, undefined);
    const page = new Node().addComponent(SecretShopPage);
    const items: SecretShopOffer[] = [];
    Object.assign(page, {
        balance: new Node().addComponent(Label), status: { node: new Node() },
        scroll: { list: { setData: (offers: SecretShopOffer[]) => items.push(...offers) } },
    });
    model.replace(state);
    page["render"]();
    assert.equal(items.length, 30);
    const node = new Node();
    const cell = node.addComponent(SecretShopCell);
    const price = new Node().addComponent(Label);
    let display: SecretShopOffer[] = [];
    Object.assign(cell, {
        board: new Node(), price, rewards: { configure: (offers: SecretShopOffer[]) => { display = offers; } },
    });
    items.forEach((offer, index) => {
        page["renderOffer"](node, offer, index);
        assert.deepEqual(display, [state.offers[index]]);
        assert.equal(display[0].quantity, 50);
        assert.deepEqual(BagItemCatalog.face(offer.itemId, offer.quantity).shard, { star: 5, required: 50 });
        assert.equal(display[0].costItemId, 901817);
        assert.equal(price.string, index < 14 ? "35" : "70");
    });
    model.reset();
}

/** 使用真实 UIButton 驱动同一个确认窗，余额只由模拟的背包快照提供。 */
function checkPurchase(): void {
    const buy = new Node("Buy").addComponent(SecretShopBuyView);
    const label = () => new Node().addComponent(Label);
    const button = () => new Node().addComponent(Button);
    const choice = () => {
        const control = button().node.addComponent(UIButton);
        control["onLoad"]();
        control["onEnable"]();
        control.throttleMs = 0;
        control.grayTargets = [control.node.addComponent(Sprite)];
        control.textTargets = [label()];
        return control.node;
    };
    const plus = choice(), minus = choice(), max = choice(), confirm = choice();
    const panel = new Node().addComponent(UITransform);
    panel.setContentSize(580, 680);
    const countLabel = label(), costLabel = label(), totalLabel = label(), insufficient = new Node();
    const icon = button();
    Object.assign(buy, {
        panel, closeButton: button(), item: { button: icon, show() {} }, itemName: label(),
        countLabel, costLabel, totalLabel, insufficient, available: label(), ownedShards: label(), balanceLabel: label(),
        plusButton: plus.getComponent(UIButton), minusButton: minus.getComponent(UIButton),
        maxButton: max.getComponent(UIButton), confirmButton: confirm.getComponent(UIButton),
    });
    let wallet = 0;
    const quantity = BagModel.instance.quantity;
    BagModel.instance.quantity = id => id === 901817 ? wallet : 0;
    const click = (node: Node) => node.emit(Button.EventType.CLICK);
    const details: number[][] = [];
    const open = (index: number) => buy.runOpen({
        offer: state.offers[index], openItemInfo: (_, id, quantity) => details.push([id, quantity]),
    });
    const values = () => [countLabel.string, totalLabel.string, costLabel.string].map(Number);
    try {
        controller.configure(operations);
        controller.initialize();
        controller.sync();
        controller.enter();
        take().reply(state);
        open(0);
        assert.deepEqual(values(), [1, 50, 35]);
        assert(insufficient.active && !confirm.getComponent(Button)!.interactable);
        click(confirm);
        assert.equal(requests.length, 0);
        wallet = 175;
        open(0);
        open(0);
        click(plus);
        assert.deepEqual(values(), [2, 100, 70], "重复打开只绑定一次");
        click(max);
        click(plus);
        assert.deepEqual(values(), [5, 250, 175]);
        click(minus);
        assert.deepEqual(values(), [4, 200, 140]);
        wallet = 70000;
        open(29);
        click(max);
        assert.deepEqual(values(), [999, 49950, 69930]);
        wallet = 140;
        open(29);
        click(icon.node);
        assert.deepEqual(details, [[state.offers[29].itemId, 50]]);
        click(minus);
        assert.deepEqual(values(), [1, 50, 70]);
        click(max);
        click(confirm);
        click(confirm);
        const order = take(Protocol.SECRET_SHOP_BUY);
        assert.equal(order.body.productId, state.offers[29].productId);
        assert.equal(order.body.count, 2);
        assert.equal(requests.length, 0);
        assert(controller.purchasing);
        assert.equal(wallet, 140);
        buy.runClose();
        click(icon.node);
        assert.equal(details.length, 1);
    } finally {
        buy.runDispose();
        controller.dispose();
        BagModel.instance.quantity = quantity;
    }
}

/** 901817 两条途径各自受服务端轨道控制，另一条可见时也不允许替代跳转。 */
function checkSources(): void {
    const view = new Node("Sources").addComponent(SecretShopSourceView);
    const button = () => new Node().addComponent(Button);
    const hint = () => new Node().addComponent(I18nText);
    const low = button(), high = button(), lowHint = hint(), highHint = hint();
    Object.assign(view, {
        closeButton: button(), goButton: low, highButton: high, unlockHint: lowHint, highHint,
        bindPanelScale: () => {}, close: () => view.runClose(),
    });
    const targets: string[] = [];
    const open = () => view.runOpen({ goToRetention: track => targets.push(track) });
    const click = (button: Button) => button.node.emit(Button.EventType.CLICK);
    const retention = RetentionModel.instance;
    let revision = 0;
    const change = (lowOpen: boolean, highOpen: boolean) => {
        const row = (visible: boolean, requiredLevel: number) => ({
            visible, requiredLevel, periodKey: "1", completed: false, redDot: false, progress: 0, tiers: [],
        });
        retention.replace({ roleId: "fixture", serverDate: "2026-12-17", revision: ++revision,
            nextResetAtSeconds: 0, paidMinor: 0, sevenDayLogin: row(false, 7), monthlySignIn: row(false, 6),
            rechargeDaysLow: row(lowOpen, 6), rechargeDaysHigh: row(highOpen, 13) });
        GlobalEvent.instance.emit(RetentionEvent.Changed, undefined);
        assert.deepEqual([low.node.active, high.node.active, lowHint.node.active, highHint.node.active],
            [lowOpen, highOpen, !lowOpen, !highOpen]);
    };
    try {
        open();
        change(false, false);
        assert.equal(lowHint.langKey, "commerce.secretShop.source.unlock");
        assert.equal(highHint.langKey, lowHint.langKey);
        click(high);
        click(low);
        assert.deepEqual(targets, []);
        change(true, false);
        click(high);
        click(low);
        assert.deepEqual(targets, ["rechargeDaysLow"]);
        open();
        change(false, true);
        click(low);
        click(high);
        open();
        change(true, true);
        click(high);
        open();
        click(low);
        assert.deepEqual(targets, ["rechargeDaysLow", "rechargeDaysHigh", "rechargeDaysHigh", "rechargeDaysLow"]);
    } finally {
        view.runDispose();
        retention.reset();
    }
}

installUiLocale().then(async () => {
    const { resolveBundleFile } = require(process.cwd() + "/tools/bundle-paths.cjs");
    ProjectConfigStore.instance.initialize(async path => JSON.parse(readFileSync(resolveBundleFile(path + ".json"), "utf8")));
    await ProjectConfigStore.instance.prepare([GlobalConfig.Item, GlobalConfig.Language]);
    checkSession();
    checkShelf();
    checkSources();
    checkPurchase();
    console.log("PASS secret shop: 30 slots, 0/1/999, one binding, purchase, retry, stale delivery and reset");
}).catch(error => {
    console.error(error);
    process.exitCode = 1;
});
