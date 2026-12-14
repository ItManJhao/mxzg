/** 先知放大镜同源权重、原生弹窗绑定、双入口货架切换和真实背包余额回归。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { Button, Label, Node, Sprite, UITransform } from "cc";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import { BagController } from "../assets/scripts/features/bag/BagController";
import { BagInfoView } from "../assets/scripts/features/bag/ui/BagInfoView";
import { BlackMarketController } from "../assets/scripts/features/blackmarket/BlackMarketController";
import { BLACK_MARKET_PROPHET, BLACK_MARKET_STALL } from "../assets/scripts/features/blackmarket/data/BlackMarketData";
import { BlackMarketShelfUtils } from "../assets/scripts/features/blackmarket/utils/BlackMarketShelfUtils";
import { MarketBuyView } from "../assets/scripts/features/market/ui/MarketBuyView";
import { PROPHET_DRAW_COST, PROPHET_SWAP_COST } from "../assets/scripts/features/prophet/data/ProphetPreviewData";
import { ProphetPreviewUtils } from "../assets/scripts/features/prophet/utils/ProphetPreviewUtils";
import { ProphetShopView } from "../assets/scripts/features/prophet/ui/ProphetShopView";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { readFixture } from "./CommonPanelFixture";
import { installUiLocale } from "./LocalizedUiFixture";

const base = "client/assets/bundles/module/";
const gameplay = "backend/src/main/resources/gameplay/";

/** 对照服务端所有正权重条目、分母及原表次序，覆盖同物品不同数量。 */
function checkProbabilities(): void {
    const rules = readFixture(gameplay + "prophet-rules.json");
    assert.equal(PROPHET_DRAW_COST, rules.drawCost.quantity);
    for (const star of [4, 5]) {
        assert.equal(PROPHET_SWAP_COST[star], rules.swapCosts[star].quantity);
    }
    let count = 0;
    for (const pool of rules.pools) {
        for (const stage of pool.stages) {
            const miss = stage.type === 1 ? pool.guarantee - 1 : pool.guarantee;
            const preview = ProphetPreviewUtils.stage(pool.pool, stage.type === 3, miss);
            assert.equal(preview.title, "prophet.preview." + ["", "ordinary", "guaranteed", "first"][stage.type]);
            assert.equal(preview.guarantee, pool.guarantee);
            assert.equal(preview.totalWeight, stage.totalWeight);
            const entries = stage.entries.filter(row => row.weight > 0);
            assert.deepEqual(preview.entries, entries.map(row => ({ ...row.reward, weight: row.weight })));
            let total = 0;
            for (const entry of preview.entries) {
                total += entry.weight;
                const value = ProphetPreviewUtils.percent(entry.weight, preview.totalWeight);
                assert(value.endsWith("%"));
                assert(Math.abs(parseFloat(value) - 100 * entry.weight / stage.totalWeight) < 0.000051);
            }
            assert.equal(total, stage.totalWeight);
            count += entries.length;
        }
    }
    assert.equal(count, 156);
    assert.deepEqual(ProphetPreviewUtils.stage(1, false, 0).entries.filter(e => e.itemId === 20105000)
        .map(e => e.quantity), [15, 20, 25]);
}

/** 展开母版核对脚本实际指向、唯一关闭钮及网格容纳关系。 */
function checkShell(name: string, mother: number, field: string, columns: number, cellPath: string): void {
    const rows = readFixture(base + "prophet/prefabs/" + name + ".prefab");
    const at = ref => rows[ref.__id__];
    const view = rows.find(row => row.panel && row[field]);
    const panel = at(at(view.panel).node);
    const shell = at(panel._prefab);
    assert.equal(shell.asset.__uuid__, readFixture(base + "common/prefabs/CommonPanel" + mother + ".prefab.meta").uuid);
    const overrides = at(shell.instance).propertyOverrides.map(at);
    assert(overrides.every(row => ["_contentSize", "langKey", "_active"].includes(row.propertyPath.join("."))));
    assert.equal(at(at(view.closeButton).node)._name, "CloseButton");
    const scroll = at(view[field]);
    assert(scroll.vertical && !scroll.horizontal);
    const grid = at(scroll._content)._components.map(at).find(row => row.cellPrefab);
    assert.equal(grid.cellPrefab.__uuid__, readFixture(base + cellPath + ".meta").uuid);
    assert.equal(grid.columns, columns);
    const width = at(scroll.node)._components.map(at).find(row => row._contentSize)._contentSize.width;
    const cell = readFixture(base + cellPath);
    const size = cell[1]._components.map(ref => cell[ref.__id__]).find(row => row._contentSize)._contentSize;
    assert.equal(grid.paddingLeft, grid.paddingRight);
    assert.equal(columns * size.width + (columns - 1) * grid.spacingX + grid.paddingLeft + grid.paddingRight, width);
    if (mother === 2) {
        assert.equal(rows.find(row => row._name === "RulesButton")._active, false);
        assert.equal(at(rows.find(row => row.langKey === "prophet.shop.title").node)._name, "TitleLabel");
        assert.deepEqual(at(view.elements).tabs.map(tab => tab.key), ["0", "1", "2", "3", "4", "5"]);
    } else {
        assert.equal(at(at(view.title).node)._name, "PhaseTitle");
        assert.equal(at(at(view.hint).node)._name, "GuaranteeHint");
        const item = cell.find(row => row.itemNode && row.chance);
        assert.equal(cell[cell[item.itemNode.__id__]._prefab.__id__].asset.__uuid__,
            readFixture(base + "common/prefabs/BagItemView.prefab.meta").uuid);
    }
}

/** Lv.1 从道具签切入树店，交付旧读包后核实选择、筛选、实际购买命令与重开余额。 */
async function checkSharedShelf(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    await installUiLocale("ja");
    const market = BlackMarketController.instance;
    const ledger = readFixture(gameplay + "black-market-rules.json");
    const tabs = ledger.tabs.map(({ shopType }) => ({ shopType, minimumLevel: 1, available: true }));
    const state = (shopType: number) => ({
        shopType, tabs, shelfVersion: 1, nextRefreshAt: 0, currencyItemId: 900603,
        offers: ledger.tabs.find(tab => tab.shopType === shopType).products.map(row =>
            ({ ...row, productId: row.id, purchased: 0, purchasable: true })),
    });
    const requests: any[] = [];
    const account = new AccountModel();
    account.replace({ busy: false, error: "", role: { id: "role", level: 1, nickname: "Test", diamonds: 0, gold: 0 } });
    market.configure({ deliver: async (name, body, received) => {
        requests.push({ name, body, reply: data => received({ version: 1, name, body: data, kind: "response", ok: true }) });
    } }, account);
    market.initialize();
    const next = (shopType: number) => {
        const request = requests.shift();
        assert.equal(request.name, Protocol.BLACK_MARKET_LIST);
        assert.deepEqual(request.body, { shopType });
        return request;
    };
    const assets = (revision, quantity) => BagController.instance.onNotify(Protocol.SESSION_LOGIN, {
        initial: { revision, inventory: [{ itemId: 900603, quantity }] },
    });
    const panel = new Node().addComponent(UITransform);
    panel.setContentSize(614, 720);
    const page = new ProphetShopView();
    let rows: any[] = [], filter: (key: string) => void, describe: () => void, buy: () => void;
    let modal: any, options: any;
    const cell = { render(_offer, _limit, _warm, _busy, _affordable, info, purchase) {
        describe = info;
        buy = purchase;
    } };
    const balance = new Node().addComponent(Label);
    Object.assign(page, { node: panel.node, panel, closeButton: new Node().addComponent(Button), balance,
        currency: new Node().addComponent(Sprite), status: new Node().addComponent(Label),
        elements: { onChange(fn) { filter = fn; return () => {}; } },
        shelf: { toStart() {}, list: { setData(items, render) {
            rows = items;
            if (items.length) {
                render({ getComponent: () => cell }, items[0]);
            }
        } } } });
    const original = { openChild: GlobalUI.instance.openChild, sprite: GlobalRes.setSprite };
    GlobalRes.setSprite = () => {};
    GlobalUI.instance.openChild = (async (_owner, ctor, args) => { modal = ctor; options = args; }) as any;
    try {
        assets(1, 120);
        market.setVisible(true, BLACK_MARKET_STALL);
        const old = next(BLACK_MARKET_STALL);
        market.setVisible(false);
        page.runOpen();
        old.reply(state(BLACK_MARKET_STALL));
        assert.equal(rows.length, 0);
        const shelf = state(BLACK_MARKET_PROPHET);
        next(BLACK_MARKET_PROPHET).reply(shelf);
        assert.equal(rows.length, 90);
        assert.equal(balance.string, "120");
        assert(rows.every(row => row.purchaseLimit === 0 && row.costItemId === 900603));
        assert.equal(rows.find(row => row.productId === 15).itemId, 20105010);
        const seen = new Set<number>();
        for (const key of ["1", "2", "3", "4", "5"]) {
            filter!(key);
            assert(rows.length > 0 && rows.length < 90);
            for (const row of rows) {
                assert(!seen.has(row.productId));
                seen.add(row.productId);
            }
        }
        assert.equal(seen.size, 85);
        filter!("0");
        assert.equal(rows.length, 90);
        describe!();
        assert.equal(modal, BagInfoView);
        buy!();
        assert.equal(modal, MarketBuyView);
        assert.equal(options.read().maximum, 2);
        options.buy(1);
        const order = requests.shift();
        assert.equal(order.name, Protocol.BLACK_MARKET_BUY);
        assert.equal(order.body.shopType, BLACK_MARKET_PROPHET);
        assert.equal(order.body.productId, rows[0].productId);
        order.reply({ requestId: order.body.requestId, state: shelf });
        assert.equal(market.balance(900603), 120, "回执不在本地扣减货币");
        assets(2, 60);
        page.runClose();
        assert.equal(options.read(), null);
        market.setVisible(true, BLACK_MARKET_STALL);
        next(BLACK_MARKET_STALL).reply(state(BLACK_MARKET_STALL));
        market.selectShop(BLACK_MARKET_PROPHET);
        next(BLACK_MARKET_PROPHET).reply(shelf);
        assert.equal(BlackMarketShelfUtils.current()?.offers.length, 90);
        assert.equal(market.balance(900603), 60);
        assert.equal(requests.length, 0);
    } finally {
        page.runDispose();
        market.dispose();
        GlobalRes.setSprite = original.sprite;
        GlobalUI.instance.openChild = original.openChild;
    }
}

if (!globalThis.crypto) {
    Object.defineProperty(globalThis, "crypto", { configurable: true, value: webcrypto });
}
checkProbabilities();
checkShell("ProphetPreviewView", 3, "rewards", 4, "prophet/prefabs/ProphetPreviewCell.prefab");
checkShell("ProphetShopView", 2, "shelf", 3, "blackmarket/prefabs/BlackMarketItemCell.prefab");
void checkSharedShelf().then(() => console.log("PASS 12 个先知概率阶段、156 条奖励、原生嵌套面板、双入口与迟到查询"))
    .catch(error => { console.error(error); process.exitCode = 1; });
