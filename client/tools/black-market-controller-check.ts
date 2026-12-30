/** 黑市客户端回归。通过真实 Controller、Model 和协议路由模拟切页、换号和购买断线重试。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { Button, Label, Node, Slider, Sprite, UITransform } from "cc";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GameAssetPathUtils } from "../assets/scripts/game/config/GameAssetPathUtils";
import { BagController } from "../assets/scripts/features/bag/BagController";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { BagInfoView } from "../assets/scripts/features/bag/ui/BagInfoView";
import { BagItemView } from "../assets/scripts/features/bag/ui/BagItemView";
import { BagItemCatalog } from "../assets/scripts/features/bag/utils/BagItemCatalog";
import { BattleSpineService } from "../assets/scripts/features/battle/ui/BattleSpineService";
import { BlackMarketView } from "../assets/scripts/features/blackmarket/ui/BlackMarketView";
import { BlackMarketItemCell } from "../assets/scripts/features/blackmarket/ui/BlackMarketItemCell";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { BlackMarketController } from "../assets/scripts/features/blackmarket/BlackMarketController";
import { BlackMarketModel } from "../assets/scripts/features/blackmarket/BlackMarketModel";
import {
    BLACK_MARKET_STALL,
    BLACK_MARKET_TIME_TOWER,
    type BlackMarketOffer,
    type BlackMarketPurchaseData,
    type BlackMarketState,
} from "../assets/scripts/features/blackmarket/data/BlackMarketData";
import type { GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { UIStateSwitch } from "../assets/scripts/kernel/framework/ui/UIStateSwitch";
import { PriceButton } from "../assets/scripts/features/common/ui/PriceButton";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
import { MarketBuyView } from "../assets/scripts/features/market/ui/MarketBuyView";
import { MarketView } from "../assets/scripts/features/market/ui/MarketView";
import { MarketModel } from "../assets/scripts/features/market/MarketModel";
import { MarketItemCell } from "../assets/scripts/features/market/ui/MarketItemCell";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { destructComponent } from "./CocosDestroyFixture";
import { installUiLocale } from "./LocalizedUiFixture";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

/** 测试认证通道中等待交付的请求。 */
interface Pending {
    readonly name: GameFrame["name"];
    readonly body: unknown;
    readonly reply: (data: unknown) => void;
    readonly reject: (error: Error) => void;
}

/** 仅传送用例明确交付的回包，覆盖客户端在途行为。 */
class Fixture {
    /** 测试用的真实黑市操作入口。 */
    public readonly controller = BlackMarketController.instance;
    /** 独立钱包数据；验证黑市只读取快照。 */
    public readonly account = new AccountModel();
    /** 发出顺序中的测试请求，取出后由测试决定交付时间。 */
    private readonly requests: Pending[] = [];

    /** 用可控制的认证通道装配 Controller，注入普通测试角色的现有余额。 */
    public constructor() {
        const operations: Pick<AccountOperations, "deliver"> = {
            deliver: (name, body, received, failed) => new Promise<void>(resolve => {
                this.requests.push({
                    name,
                    body,
                    reply: data => {
                        try {
                            received({ version: 1, kind: "response", name, body: data, ok: true });
                        } catch (error) {
                            failed(error);
                        }
                        resolve();
                    },
                    reject: error => {
                        failed(error);
                        resolve();
                    },
                });
            }),
        };
        this.account.replace({ busy: false, error: "",
            role: { id: "role", nickname: "黑市验收", level: 10, gold: 250, diamonds: 200 } });
        this.controller.configure(operations, this.account);
        this.controller.initialize();
    }

    /** 取出下一请求并检查业务协议及可选参数。 */
    public next(name: GameFrame["name"], body?: unknown): Pending {
        const request = this.requests.shift();
        assert.ok(request, `缺少 ${name} 请求`);
        assert.equal(request.name, name);
        if (body !== undefined) {
            assert.deepEqual(request.body, body);
        }
        return request;
    }

    /** 确认客户端没有重复发出请求。 */
    public checkEmpty(): void {
        assert.equal(this.requests.length, 0);
    }
}

/** 构造同一商店不同刷新周期的货架，可指定页签及已购买次数。 */
function shelf(shelfVersion: number, shopType = BLACK_MARKET_STALL, purchased = 0): BlackMarketState {
    return {
        shopType,
        shelfVersion,
        nextRefreshAt: 1800000000,
        currencyItemId: 900002,
        tabs: [
            { shopType: BLACK_MARKET_STALL, name: "摊位", minimumLevel: 6, available: true },
            { shopType: 100500, name: "竞技场", minimumLevel: 8, available: true },
            { shopType: 101000, name: "英雄", minimumLevel: 1, available: false },
        ],
        offers: [{ productId: 13, itemId: 900102, quantity: 1, costItemId: 900002, costQuantity: 80,
            purchaseLimit: 2, purchased, discount: 20, purchasable: shopType !== 101000 }],
    };
}

/** 切页期间只接受最后所选的货架，换号清空值并忽略已关闭操作的迟到数据。 */
function checkTabSelection(fixture: Fixture): void {
    const controller = fixture.controller;
    controller.setVisible(true);
    fixture.next(Protocol.BLACK_MARKET_LIST, { shopType: BLACK_MARKET_STALL }).reply(shelf(11));
    controller.selectShop(100500);
    const arena = fixture.next(Protocol.BLACK_MARKET_LIST, { shopType: 100500 });
    controller.selectShop(101000);
    assert.equal(controller.selectedShopType, 101000);
    fixture.checkEmpty();
    arena.reply(shelf(22, 100500));
    assert.equal(BlackMarketModel.instance.snapshot?.shopType, BLACK_MARKET_STALL);
    fixture.next(Protocol.BLACK_MARKET_LIST, { shopType: 101000 }).reply(shelf(27, 101000));
    assert.equal(BlackMarketModel.instance.snapshot?.shopType, 101000);
    assert.equal(controller.maximum(shelf(27, 101000).offers[0]), 0);
    controller.reloadVisible();
    const oldAccount = fixture.next(Protocol.BLACK_MARKET_LIST, { shopType: 101000 });
    controller.resetSession();
    oldAccount.reply(shelf(28, 101000));
    assert.equal(BlackMarketModel.instance.snapshot, null);
    assert.equal(controller.selectedShopType, null);
}

/** 不信任旧报价；重连复用购买编号和原报价，随后读取新周期并校验限购。 */
function checkPurchaseRecovery(fixture: Fixture, messages: readonly string[]): void {
    const controller = fixture.controller;
    const state = shelf(30);
    controller.setVisible(true);
    fixture.next(Protocol.BLACK_MARKET_LIST, { shopType: BLACK_MARKET_STALL }).reply(state);
    assert.equal(controller.balance(900001), 250);
    assert.equal(controller.balance(900002), 200);
    assert.equal(controller.maximum(state.offers[0]), 2);
    controller.buy(BLACK_MARKET_STALL, 29, 13, 1);
    fixture.next(Protocol.BLACK_MARKET_LIST, { shopType: BLACK_MARKET_STALL }).reply(state);
    controller.buy(BLACK_MARKET_STALL, 30, 13, 3);
    fixture.checkEmpty();

    controller.buy(BLACK_MARKET_STALL, 30, 13, 2);
    const first = fixture.next(Protocol.BLACK_MARKET_BUY);
    const order = first.body as BlackMarketPurchaseData;
    assert.match(order.requestId, /^[a-f0-9-]{36}$/);
    assert.deepEqual(first.body, { requestId: order.requestId, shopType: BLACK_MARKET_STALL,
        shelfVersion: 30, productId: 13, count: 2 });
    controller.buy(BLACK_MARKET_STALL, 30, 13, 1);
    fixture.checkEmpty();
    first.reject(new SocketFailure("DISCONNECTED", "连接已断开"));
    assert.equal(controller.busy, true);
    assert.deepEqual(messages, ["连接已断开"]);

    const receipt = { requestId: order.requestId, roleId: "role", assetRevision: 2, state: shelf(30, BLACK_MARKET_STALL, 2) };
    controller.reloadVisible();
    fixture.next(Protocol.BLACK_MARKET_BUY, order).reply(receipt);
    assert.equal(BlackMarketModel.instance.snapshot?.offers[0].purchased, 0);
    const refreshed = shelf(31, BLACK_MARKET_STALL, 2);
    fixture.next(Protocol.BLACK_MARKET_LIST, { shopType: BLACK_MARKET_STALL }).reply(refreshed);
    assert.equal(controller.busy, false);
    assert.equal(BlackMarketModel.instance.snapshot?.shelfVersion, 31);
    assert.equal(controller.maximum(refreshed.offers[0]), 0);
    assert.equal(fixture.account.snapshot.role?.diamonds, 200);
    controller.buy(BLACK_MARKET_STALL, 31, 13, 1);
    fixture.checkEmpty();
}

/** 读取真实价签的紧凑状态，确认一次点击、禁用与换绑后的行为。 */
async function checkShelfPresentation(): Promise<void> {
    for (const [module, file] of [["market", "MarketItemCell"], ["blackmarket", "BlackMarketItemCell"]]) {
        const rows = JSON.parse(readFileSync(`client/assets/bundles/module/${module}/prefabs/${file}.prefab`, "utf8"));
        const serialized = rows.find(row => row.currencyAmount && row.doneTranslation && row.stateSwitch);
        assert.ok(serialized, file + " 绑定公共价签");
        const buttonHost = rows[serialized.node.__id__];
        const native = buttonHost._components.map(ref => rows[ref.__id__]).find(row => row.__type__ === "cc.Button");
        assert.deepEqual(native.clickEvents, [], file + " 无并行原生点击入口");
        const node = new Node("Price");
        node.addComponent(Button);
        const button = node.addComponent(UIButton);
        button.grayTargets = [node.addComponent(Sprite)];
        button.playSound = false;
        button["onLoad"]();
        button["onEnable"]();
        const display = node.addComponent(UIStateSwitch);
        const binding = rows[serialized.stateSwitch.__id__];
        display.configure(binding.states.map(({ state, nodes }) => ({
            state, nodes: nodes.map(ref => new Node(rows[ref.__id__]._name)),
        })), "currency");
        const price = new PriceButton();
        const amount = new Node("Amount").addComponent(Label);
        const sold = new Node("Sold out").addComponent(Label);
        Object.assign(price, { node, button, stateSwitch: display, currencyAmount: amount, doneLabel: sold });
        price["onLoad"]();
        price["onEnable"]();
        const clicks: string[] = [];
        price.configure({ kind: "currency", itemId: 900002, amount: 123, affordable: true }, () => clicks.push("first"));
        node.emit(Button.EventType.CLICK);
        node.emit(Button.EventType.CLICK);
        assert.deepEqual(clicks, ["first"], "重复点击没有第二个入口");
        const usual = amount.color;
        price.configure({ kind: "currency", itemId: 900002, amount: 950, affordable: false, disabled: true }, () => clicks.push("busy"));
        assert.notDeepEqual(amount.color, usual, "余额不足的报价以不足颜色呈现");
        node.emit(Button.EventType.CLICK);
        for (const [locale, expected] of [["zh-Hans", "售罄"], ["zh-Hant", "售罄"], ["en", "Sold out"], ["ja", "売り切れ"]]) {
            await installUiLocale(locale);
            price.configure({ kind: "done", textKey: "shop.soldOut" }, () => clicks.push("done"));
            assert.equal(sold.string, expected);
            assert.equal(display.currentState, "done");
            assert.ok(GlobalI18n.instance.text("shop.quantity.bought"));
            if (locale === "en") {
                assert.equal(MainSocketOptionsUtils.formatFailure("BLACK_MARKET_INSUFFICIENT"), "Not enough currency.");
            }
        }
        node.emit(Button.EventType.CLICK);
        assert.deepEqual(clicks, ["first"]);
        price.configure({ kind: "currency", itemId: 900002, amount: 100, affordable: true });
        assert.deepEqual(amount.color, usual);
        assert.equal(display.currentState, "currency");
        destructComponent(button);
        destructComponent(price);
    }
}

if (!globalThis.crypto) {
    Object.defineProperty(globalThis, "crypto", { configurable: true, value: webcrypto });
}
const fixture = new Fixture();
const messages: string[] = [];
const originalToast = GlobalUI.instance.toast;
GlobalUI.instance.toast = message => messages.push(message);
try {
    checkTabSelection(fixture);
    checkPurchaseRecovery(fixture, messages);
    console.log("PASS 黑市客户端切页、换号、过期报价、重复购买及重连恢复");
} finally {
    fixture.controller.dispose();
    GlobalUI.instance.toast = originalToast;
}

/** 同一份报价在货位、确认页单价与合计均使用当前语言，而且订单仍使用原次数。 */
async function checkMarketAmounts(): Promise<void> {
    for (const [file, captions] of [
        ["MarketBuyView", ["ItemNameLabel", "QuantityLabel", "LimitLabel", "TotalCostLabel"]],
        ["MarketView", ["RefreshLabel"]],
    ] as const) {
        const rows = JSON.parse(readFileSync(`client/assets/bundles/module/market/prefabs/${file}.prefab`, "utf8"));
        for (const caption of captions) {
            const label = rows.find(row => row.__type__ === "cc.Label" && rows[row.node.__id__]._name === caption);
            assert(label._color.r >= 240 && label._color.g >= 220 && label._color.b >= 180);
            assert(label._enableOutline && label._outlineWidth >= 2 && label._outlineColor.r < 80,
                caption + " 在深色版面上使用高对比度文字");
        }
    }
    const sprite = () => new Node("icon").addComponent(Sprite);
    const label = () => new Node("amount").addComponent(Label);
    const button = () => new Node("button").addComponent(Button);
    const setSprite = GlobalRes.setSprite;
    const config = ProjectConfigStore.instance;
    const getConfig = config.getConfig;
    GlobalRes.setSprite = () => {};
    config.getConfig = () => undefined;
    try {
        for (const [locale, unit, total] of [
            ["zh-Hans", "10万", "70万"], ["zh-Hant", "10萬", "70萬"],
            ["en", "100K", "700K"], ["ja", "10万", "70万"],
        ]) {
            await installUiLocale(locale);
            const refreshCaption = label(), refreshCount = label();
            refreshCaption.node.addComponent(UITransform).setContentSize(130, 34);
            const market = Object.assign(new MarketView(), { _refreshButton: button(), _refreshIcon: sprite(),
                _refreshCountLabel: refreshCount, _refreshLabel: refreshCaption,
            }) as unknown as { renderRefresh(): void };
            MarketModel.instance.replace({ shelfVersion: 1, offers: [], freeRefreshes: 3, paidRefreshes: 2,
                freeRefreshLimit: 5, paidRefreshLimit: 80, nextFreeRefreshAt: 0, nextPaidResetAt: 0,
                refreshCostItemId: 900002, refreshCostQuantity: 50 });
            market.renderRefresh();
            assert.equal(refreshCount.string, GlobalI18n.instance.t("market.refreshUses", 2, 80), "货架显示已用次数");
            const offer = { ...shelf(30).offers[0], costQuantity: 100_000, purchaseLimit: 0 };
            const purchase = new MarketBuyView();
            const xform = new Node("Quote").addComponent(UITransform);
            xform.setContentSize(500, 480);
            const unitCost = label(), totalCost = label();
            const plus = button(), max = button(), confirm = button();
            Object.assign(purchase, { node: xform.node, _panel: xform, _nameLabel: label(), _quantityLabel: label(),
                _icon: sprite(), _frame: sprite(), _unitCostIcon: sprite(), _costIcon: sprite(), _sliderFill: sprite(),
                _unitCostLabel: unitCost, _costLabel: totalCost, _limitLabel: label(),
                _slider: new Node("slider").addComponent(Slider),
                _closeButton: button(), _cancelButton: button(), _minusButton: button(),
                _confirmButton: confirm, _plusButton: plus, _maxButton: max });
            const bought: number[] = [];
            purchase.runOpen({ offer, refreshOn: [], read: () => ({ offer, maximum: 7, busy: false }),
                buy: quantity => bought.push(quantity) });
            assert.equal(unitCost.string, unit, "确认页高额单价");
            max.node.emit(Button.EventType.CLICK);
            assert.equal(totalCost.string, total, "更改实际购买次数重新计算本地化总价");
            confirm.node.emit(Button.EventType.CLICK);
            assert.deepEqual(bought, [7], "缩写只影响显示，提交仍用原数量");
            purchase.runDispose();

            const priceHost = button();
            const discount = label();
            discount.node.parent = new Node("ribbon");
            const legacy = label();
            const cell = new MarketItemCell();
            Object.assign(cell, { _itemIcon: sprite(), _qualityFrame: sprite(), _currencyIcon: sprite(),
                _quantityLabel: label(), _priceLabel: legacy, _discountLabel: discount, _soldOut: new Node("sold"),
                _buyButton: priceHost });
            cell.render({ ...offer, costQuantity: 750_000 }, false, () => {}, () => {});
            const price = locale === "en" ? "750K" : locale === "zh-Hant" ? "75萬" : "75万";
            assert.equal(legacy.string, price);
            class CompactFixture extends PriceButton {
                protected onLoad(): void {}
            }
            const compact = priceHost.node.addComponent(CompactFixture);
            let quoteLabel = "";
            compact.configure = data => {
                if (data.kind === "currency") quoteLabel = data.amountText ?? "";
            };
            cell.render({ ...offer, costQuantity: 750_000 }, false, () => {}, () => {});
            assert.equal(quoteLabel, price, "实际紧凑价签获得同样的语种金额");
        }
    } finally {
        GlobalRes.setSprite = setSprite;
        config.getConfig = getConfig;
        MarketModel.instance.replace(null);
    }
}

/** 沿脚本绑定核对真实货架、独立提示和刷新条，避免有商品时把文案盖在列表内。 */
function checkHeroBindings(): void {
    const read = (name: string) => JSON.parse(readFileSync(
        `client/assets/bundles/module/blackmarket/prefabs/${name}.prefab`, "utf8"));
    const rows = read("BlackMarketView");
    const viewport = rows.find(row => row.backgroundRoot && row.contentRoot);
    assert(viewport, "黑市背景和货架应分别缩放");
    const bg = rows[viewport.backgroundRoot.__id__];
    const goods = rows[viewport.contentRoot.__id__];
    assert.equal(bg._name, "Background");
    assert.equal(goods._name, "Storefront");
    assert.deepEqual(bg._parent, goods._parent);
    assert.deepEqual(bg._parent, viewport.node);
    assert.deepEqual([viewport.designWidth, viewport.designHeight, viewport.backgroundWidth, viewport.backgroundHeight],
        [640, 1280, 640, 1280], "保留原稿的 640×1280，背景等比覆盖而货架完整显示");
    const view = rows.find(row => row._currencyCounter && row._shelf);
    const shelf = rows[rows[view._shelf.__id__].node.__id__];
    const notice = rows[rows[view._shelfNotice.__id__].node.__id__];
    const height = node => node._components.map(ref => rows[ref.__id__])
        .find(component => component.__type__ === "cc.UITransform")._contentSize.height;
    assert.deepEqual(notice._parent, shelf._parent, "刷新条隐藏后提示仍可见");
    assert(shelf._lpos.y - height(shelf) / 2 - notice._lpos.y - height(notice) / 2 >= 8);
    assert.equal(rows[view._resetFooter.__id__]._name, "ResetFooter");
    assert.equal(rows[view._currencyIcon.__id__].__type__, "cc.Sprite");
    const cells = read("BlackMarketItemCell");
    const binding = cells.find(row => row._purchase && row._limit);
    const price = cells[binding._purchase.__id__];
    assert(cells[binding._limit.__id__]._enableOutline, "暖色卡底的限购提示保留描边");
    assert(price.insufficientColor.g < 70 && price.insufficientColor.r > price.insufficientColor.g * 2,
        "米白价签上的余额不足数字使用深红色");
}

/** 使用现行 18 件商品配置，模拟服务端在同一永久版本下切换每日礼包开放态。 */
function heroShelf(available: boolean): BlackMarketState {
    const rules = JSON.parse(readFileSync("backend/src/main/resources/gameplay/black-market-rules.json", "utf8"));
    const catalog = rules.tabs.find(row => row.shopType === 101000);
    const state = shelf(1, 101000);
    return {
        ...state, nextRefreshAt: 0, currencyItemId: catalog.currencyItemId,
        tabs: state.tabs.map(tab => tab.shopType === 101000 ? { ...tab, available } : tab),
        offers: catalog.products.map(row => ({ ...row, productId: row.id, purchased: 0, purchasable: available })),
    };
}

/** 实际页面按服务器时钟跨日补查，图标与报价分流，只有背包快照改变余额。 */
async function checkHeroShelf(): Promise<void> {
    checkHeroBindings();
    await ConfigFixtureUtils.installReal();
    const fixture = new Fixture();
    const market = fixture.controller;
    const open = heroShelf(true), closed = heroShelf(false);
    const nextShelf = () => fixture.next(Protocol.BLACK_MARKET_LIST, { shopType: 101000 });
    const original = { sprite: GlobalRes.setSprite, mount: BattleSpineService.instance.mountNamedSpine,
        child: GlobalUI.instance.openChild, toast: GlobalUI.instance.toast };
    const label = () => new Node().addComponent(Label);
    const balance = label(), status = label(), notice = label(), limit = label();
    const currency = new Node().addComponent(Sprite), reset = new Node();
    const item = new Node().addComponent(BagItemView);
    item.button = item.node.addComponent(Button);
    item.show = () => {};
    const cell = new BlackMarketItemCell();
    let price: Parameters<PriceButton["configure"]>[0], clickPrice: () => void;
    Object.assign(cell, { _itemNode: item.node, _warmCard: new Node(), _title: label(), _limit: limit,
        _promotion: new Node(), _purchase: { configure(data, click) { price = data; clickPrice = click; } } });
    cell["onLoad"]();
    let index = 0, count = 0, focused = -1;
    const scroll = (setData: (rows: readonly BlackMarketOffer[], render: Function) => void = () => {}) =>
        ({ node: new Node(), list: { node: new Node(), setData }, validateBindings() {}, toStart() {} });
    const shelfScroll = scroll((rows, render) => {
        count = rows.length;
        if (rows[index]) {
            render({ getComponent: () => cell }, rows[index]);
        }
    });
    const page = new BlackMarketView();
    const panel = new Node().addComponent(UITransform);
    panel.setContentSize(640, 1280);
    let tick: (() => void) | null = null;
    Object.assign(page, { node: panel.node, _portraitHost: new Node(), _back: new Node().addComponent(Button),
        _currencyCounter: new Node(), _currencyIcon: currency, _balance: balance, _shelfNotice: notice,
        _resetFooter: reset, _status: status, _shelf: shelfScroll, _prophetShelf: scroll(),
        _tabs: { ...scroll(), centerItem(i: number) { focused = i; } },
        _elements: new Node(), _elementTabs: { onChange: () => () => {}, select() {} },
        schedule(fn) { tick = fn.bind(page); }, unschedule() { tick = null; } });
    const messages: string[] = [];
    let icon: unknown, child: unknown, args: any;
    GlobalUI.instance.toast = message => messages.push(message);
    GlobalUI.instance.openChild = (async (_owner, view, input) => { child = view; args = input; }) as any;
    GlobalRes.setSprite = (node, path) => {
        if (node === currency.node) {
            icon = path;
        }
    };
    BattleSpineService.instance.mountNamedSpine = () => {};
    const midnight = Date.parse("2026-12-15T00:00:00+08:00");
    try {
        for (const [locale, unlimited, unavailable] of [
            ["zh-Hans", "不限购", "每日礼包开放后可兑换"],
            ["ja", "購入制限なし", "デイリーパック開放後に交換できます"],
        ]) {
            await installUiLocale(locale);
            const errors = ["BLACK_MARKET_INSUFFICIENT", "BLACK_MARKET_UNAVAILABLE", "BLACK_MARKET_SHELF_CHANGED"]
                .map(code => MainSocketOptionsUtils.formatFailure(code));
            assert(errors.every(Boolean) && new Set(errors).size === 3);
            GlobalClock.instance.synchronize(midnight - 30_000);
            page.runOpen({ shopType: 101000, account: fixture.account });
            nextShelf().reply(closed);
            assert.equal(closed.tabs[focused]?.shopType, 101000, "从指定货架进入时定位对应页签");
            assert.equal(count, 18);
            assert.equal(status.string, "");
            assert.equal(notice.string, unavailable);
            assert.equal(reset.active, false);
            assert.equal(limit.string, unlimited);
            assert.equal(price.disabled, true);
            item.node.emit(Button.EventType.CLICK);
            assert.equal(child, BagInfoView);
            assert.equal(args.source, "description");
            assert.deepEqual(args.face, BagItemCatalog.face(905303, 1));
            assert.equal(icon, GameAssetPathUtils.item(901802));
            assert.equal(balance.string, "0");
            tick!();
            fixture.checkEmpty();
            GlobalClock.instance.synchronize(midnight);
            tick!();
            tick!();
            nextShelf().reply(open);
            tick!();
            fixture.checkEmpty();
            assert.equal(notice.string, "");
            assert.equal(reset.active, false);
            assert.equal(price.kind, "currency");
            assert.equal(price.amountText, "8");
            assert.equal(price.affordable, false);
            assert.equal(price.disabled, false);
            clickPrice();
            assert.equal(messages.pop(), GlobalI18n.instance.t("shop.insufficient", BagItemCatalog.face(901802, 0).title));
            assert.equal(child, BagInfoView);
            page.runClose();
            assert.equal(tick, null);
        }
        const inventory = [{ itemId: 901802, quantity: 80 }];
        BagController.instance.onNotify(Protocol.SESSION_LOGIN, { initial: { revision: 1, inventory } });
        page.runOpen({ shopType: 101000 });
        nextShelf().reply(open);
        let revision = 1;
        for (const [product, quantity, remaining] of [[1, 2, 64], [2, 1, 34], [9, 1, 4], [18, 1, 3]]) {
            index = product - 1;
            const offer = open.offers[index];
            page["render"]();
            clickPrice();
            assert.equal(child, MarketBuyView);
            assert.equal(args.read().maximum, Math.floor(inventory[0].quantity / offer.costQuantity));
            args.buy(quantity);
            const order = fixture.next(Protocol.BLACK_MARKET_BUY);
            const { requestId } = order.body as BlackMarketPurchaseData;
            assert.deepEqual(order.body, { requestId, shopType: 101000, productId: product, count: quantity, shelfVersion: 1 });
            order.reply({ requestId, roleId: "role", assetRevision: ++revision, state: open });
            assert.equal(balance.string, String(inventory[0].quantity), "回执不自行扣币");
            inventory[0].quantity = remaining;
            inventory.push({ itemId: offer.itemId, quantity: offer.quantity * quantity });
            BagController.instance.onNotify(Protocol.STATE_CHANGED, { revision, inventory });
            assert.equal(balance.string, String(remaining));
            assert.equal(BagModel.instance.quantity(offer.itemId), offer.quantity * quantity);
            fixture.checkEmpty();
        }
        index = 0;
        market.selectShop(BLACK_MARKET_STALL);
        fixture.next(Protocol.BLACK_MARKET_LIST, { shopType: BLACK_MARKET_STALL }).reply(shelf(30));
        assert.equal(reset.active, true);
        market.selectShop(101000);
        const inFlight = nextShelf();
        GlobalClock.instance.synchronize(midnight + 86_400_000);
        tick!();
        fixture.checkEmpty();
        inFlight.reply(open);
        nextShelf().reply(closed);
        assert.equal(balance.string, "3");
        assert.equal(reset.active, false);
        assert.equal(price.disabled, true);
        assert.equal(args.read(), null, "永久版本未变也应关闭已失效的确认窗");
        market.reloadVisible();
        const beforeSwitch = nextShelf();
        market.selectShop(BLACK_MARKET_STALL);
        GlobalClock.instance.synchronize(midnight + 2 * 86_400_000);
        market.selectShop(101000);
        beforeSwitch.reply(closed);
        nextShelf().reply(open);
        assert.equal(price.disabled, false, "跨日切回同一页签要重新确认开放态");
        market.reloadVisible();
        const beforeClose = nextShelf();
        page.runClose();
        page.runOpen({ shopType: 101000 });
        beforeClose.reply(open);
        nextShelf().reply(closed);
        assert.equal(price.disabled, true, "重开不沿用关窗前的查询");
        fixture.checkEmpty();
        page.runClose();
        const rules = JSON.parse(readFileSync("backend/src/main/resources/gameplay/black-market-rules.json", "utf8"));
        const shopType = BLACK_MARKET_TIME_TOWER;
        assert.equal(shopType, 102300);
        const catalog = rules.tabs.find(row => row.shopType === shopType);
        assert.deepEqual([catalog.minimumLevel, catalog.currencyItemId, catalog.refreshMode], [80, 902035, 2]);
        const monday = Date.parse("2026-12-21T00:00:00+08:00");
        const state = { ...shelf(50, shopType), currencyItemId: catalog.currencyItemId,
            nextRefreshAt: monday / 1000, tabs: rules.tabs.map(row => ({ ...row, available: true })),
            offers: catalog.products.map(row => ({ ...row, productId: row.id, purchased: 0, purchasable: true })) };
        const towerList = () => fixture.next(Protocol.BLACK_MARKET_LIST, { shopType });
        BagModel.instance.replaceAll([{ itemId: 902035, quantity: 90000, instanceId: "1" }]);
        for (const [locale, day] of [["zh-Hans", "周一"], ["ja", "月曜"]]) {
            await installUiLocale(locale);
            // 各语言独立复现同一周，清除上个用例已升至 51 版的报价。
            market.resetSession();
            GlobalClock.instance.synchronize(monday - 30_000);
            page.runOpen({ shopType });
            towerList().reply(state);
            assert.equal(count, 7);
            assert.equal(state.tabs[focused].shopType, shopType);
            assert.equal(icon, GameAssetPathUtils.item(902035));
            assert(reset.active && notice.string.includes(day) && notice.string.includes("00:00:"), notice.string);
            for (index = 0; index < 7; index++) {
                const offer = state.offers[index];
                assert.deepEqual([offer.costItemId, offer.purchaseLimit], [902035, 0]);
                page["render"]();
                assert.equal(limit.string, GlobalI18n.instance.t("blackmarket.unlimited"));
                clickPrice();
                assert.equal(child, MarketBuyView);
                assert.equal(args.read().maximum, Math.floor(90000 / offer.costQuantity));
                const quantity = index % 2 + 1;
                args.buy(quantity);
                const order = fixture.next(Protocol.BLACK_MARKET_BUY);
                const { requestId } = order.body as BlackMarketPurchaseData;
                assert.deepEqual(order.body, { requestId, shopType, productId: offer.productId, count: quantity, shelfVersion: 50 });
                order.reply({ requestId, roleId: "role", assetRevision: ++revision, state });
            }
            index = 0;
            clickPrice();
            const oldQuote = args;
            GlobalClock.instance.synchronize(monday);
            tick!();
            tick!();
            assert.equal(oldQuote.read(), null, "周一已过期，旧订单必须重新确认");
            const busy = () => towerList().reject(new SocketFailure("BUSY", "BUSY"));
            let elapsed = 0;
            for (const delay of [2, 4, 8, 8]) {
                busy();
                assert(market.busy && notice.string.includes("00:00:00"), "过期时等待新报价");
                tick!();
                GlobalClock.instance.synchronize(monday + (elapsed + delay - 1) * 1000);
                tick!();
                fixture.checkEmpty();
                elapsed += delay;
                GlobalClock.instance.synchronize(monday + elapsed * 1000);
                tick!();
                tick!();
                assert.equal(oldQuote.read(), null, "重试中旧报价仍不可买");
            }
            towerList().reply({ ...state, shelfVersion: 51, nextRefreshAt: monday / 1000 + 604800 });
            assert.equal(oldQuote.read(), null);
            GlobalClock.instance.synchronize(monday + 60_000);
            tick!();
            fixture.checkEmpty();
            assert(notice.string.includes(day) && /16[78]:/.test(notice.string));
            market.selectShop(BLACK_MARKET_STALL);
            const stall = fixture.next(Protocol.BLACK_MARKET_LIST, { shopType: BLACK_MARKET_STALL });
            focused = -1;
            market.selectShop(shopType);
            stall.reply(shelf(60));
            towerList().reply({ ...state, shelfVersion: 51, nextRefreshAt: monday / 1000 + 604800 });
            assert.equal(state.tabs[focused].shopType, shopType, "同页快速切回也应定位时空塔页签");
            market.reloadVisible();
            busy();
            market.selectShop(BLACK_MARKET_STALL);
            fixture.next(Protocol.BLACK_MARKET_LIST, { shopType: BLACK_MARKET_STALL }).reply(shelf(60));
            GlobalClock.instance.synchronize(monday + 120_000);
            tick!();
            fixture.checkEmpty();
            page.runClose();
            market.resetSession();
            page.runOpen({ shopType });
            busy();
            tick!();
            fixture.checkEmpty();
            GlobalClock.instance.synchronize(monday + 122_000);
            tick!();
            towerList().reply({ ...state, shelfVersion: 51, nextRefreshAt: monday / 1000 + 604800 });
            assert.equal(count, 7, "首次进页遇繁忙且无旧快照也能恢复货架");
            fixture.checkEmpty();
            page.runClose();
        }
    } finally {
        page.runDispose();
        destructComponent(cell);
        market.dispose();
        BagModel.instance.reset();
        GlobalClock.instance.invalidate();
        GlobalRes.setSprite = original.sprite;
        BattleSpineService.instance.mountNamedSpine = original.mount;
        GlobalUI.instance.openChild = original.child;
        GlobalUI.instance.toast = original.toast;
    }
    console.log("PASS 101000 / 102300 双语货架与周一报价、开放态、跨日补查、连续购买与资产快照");
}

void checkShelfPresentation().then(checkMarketAmounts).then(checkHeroShelf)
    .catch(error => { console.error(error); process.exitCode = 1; });
