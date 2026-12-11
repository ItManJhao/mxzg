/** 祭坛离线回归，加载当前策划表并通过真实模块路由模拟库存、货架和断线回执。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Button, Color, Label, Node, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { UIStateSwitch } from "../assets/scripts/kernel/framework/ui/UIStateSwitch";
import { UITabGroup } from "../assets/scripts/kernel/framework/ui/UITabGroup";
import { AltarShopCell } from "../assets/scripts/features/altar/ui/AltarShopCell";
import { AltarView } from "../assets/scripts/features/altar/ui/AltarView";
import { AltarRebornPickerView } from "../assets/scripts/features/altar/ui/AltarRebornPickerView";
import { PriceButton } from "../assets/scripts/features/common/ui/PriceButton";
import { installUiLocale } from "./LocalizedUiFixture";
import { webcrypto } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import type { GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { AltarController } from "../assets/scripts/features/altar/AltarController";
import { AltarModel } from "../assets/scripts/features/altar/AltarModel";
import { ALTAR_CURRENCY_ITEM_ID, ALTAR_REBORN_LEAF_ITEM_ID } from "../assets/scripts/features/altar/data/AltarData";
import type { AltarItemData, AltarShopState } from "../assets/scripts/features/altar/data/AltarData";
import { AltarEvent } from "../assets/scripts/features/altar/utils/AltarEvent";
import { AltarPreviewUtils } from "../assets/scripts/features/altar/utils/AltarPreviewUtils";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import type { OwnedHeroData } from "../assets/scripts/features/hero/data/HeroSnapshotData";
import type { RewardNotice } from "../assets/scripts/features/reward/data/RewardNoticeData";
import { VipModel } from "../assets/scripts/features/vip/VipModel";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

const ROLE_ID = "role-altar";

function altarPrefab(name: string): any[] {
    return JSON.parse(readFileSync(`client/assets/bundles/module/altar/prefabs/${name}.prefab`, "utf8"));
}

interface Pending {
    readonly name: GameFrame["name"];
    readonly body: unknown;
    readonly reply: (data: unknown) => void;
    readonly reject: (error: Error) => void;
}

/** 认证连接替身，测试自行决定合法回包和失败的交付时刻。 */
class Fixture {
    public readonly controller = new AltarController();
    public readonly rewards: RewardNotice[] = [];
    public readonly account = new AccountModel();
    public snapshotRefreshes = 0;
    private revision = 0;
    private readonly requests: Pending[] = [];

    public constructor() {
        const operations: Pick<AccountOperations, "deliver" | "refreshSnapshot"> = {
            refreshSnapshot: async () => { this.snapshotRefreshes++; },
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
        this.setRole(30);
        this.controller.configure(operations, this.account, reward => this.rewards.push(reward), () => this.revision);
        this.controller.initialize();
    }

    public setRole(level: number, id = ROLE_ID): void {
        this.account.replace({ busy: false, error: "", role: { id, nickname: "祭坛验收", level, gold: 1, diamonds: 1 } });
    }

    public assets(revision: number): void {
        this.revision = revision;
        this.controller.observeAssets(revision);
    }

    public next(name: GameFrame["name"]): Pending {
        const pending = this.requests.shift();
        assert.ok(pending, "缺少请求 " + name);
        assert.equal(pending.name, name);
        return pending;
    }

    public checkEmpty(): void {
        assert.equal(this.requests.length, 0);
    }
}

function hero(id: string, star: number, overrides: Partial<OwnedHeroData> = {}): OwnedHeroData {
    return { id, star, templateId: 10105019, locked: false, deployed: false, level: 1, stage: 0, ...overrides };
}

function shelf(shelfVersion: number, bought = 0, blockedHeroIds: readonly string[] = [], roleId = ROLE_ID): AltarShopState {
    return { roleId, shelfVersion, currencyItemId: ALTAR_CURRENCY_ITEM_ID, refreshCost: 4500,
        products: [{ productId: 1, itemId: 20105019, quantity: 50, price: 9000, bought, limit: 1 }],
        blockedHeroIds };
}

function amount(rows: readonly AltarItemData[], itemId: number): number {
    return rows.find(row => row.itemId === itemId)?.quantity ?? 0;
}

function notice(requestId: string, assetRevision: number): RewardNotice {
    return { roleId: ROLE_ID, schemaVersion: 1, mode: "POPUP", requestId, receiptId: requestId,
        assetRevision, items: [{ itemId: ALTAR_CURRENCY_ITEM_ID, credited: 53 }] };
}

/** 以已知配置常量覆盖各养成区间、高星材料和整批 VIP 舍入。 */
function checkRules(): void {
    const low = [hero("left", 4), hero("right", 4)];
    const previews = [0, 12, 13].map(level => AltarPreviewUtils.sacrifice(low, level));
    assert.deepEqual(previews.map(rows => amount(rows, ALTAR_CURRENCY_ITEM_ID)), [50, 55, 60]);
    assert.deepEqual(previews.map(rows => amount(rows, 900102)), [60, 60, 60]);
    assert.deepEqual(previews.map(rows => amount(rows, 900101)), [3000, 3000, 3000]);

    const high = AltarPreviewUtils.sacrifice([hero("grown", 14, { level: 3, stage: 1 })], 12);
    assert.deepEqual(Object.fromEntries(high.map(row => [row.itemId, row.quantity])), {
        900001: 10113, 900101: 825027, 900102: 189550, 900801: 45650,
        901902: 20, 901903: 40, 902054: 10,
    });

    const seven = AltarPreviewUtils.reborn(hero("seven", 7, { templateId: 10205019 }));
    const eight = AltarPreviewUtils.reborn(hero("eight", 8, { templateId: 10505020, level: 2, stage: 1 }));
    assert.ok(seven && eight);
    assert.deepEqual(seven.cost, [{ itemId: ALTAR_REBORN_LEAF_ITEM_ID, quantity: 10 }]);
    assert.deepEqual(eight.cost, [{ itemId: ALTAR_REBORN_LEAF_ITEM_ID, quantity: 30 }]);
    assert.deepEqual(eight.shards, [{ itemId: 20505020, quantity: 100 }, { itemId: 20505000, quantity: 800 }]);
    assert.equal(amount(seven.rewards, 900102), 1000);
    assert.equal(amount(eight.rewards, 900102), 3050);
    assert.equal(amount(eight.rewards, 900001), 10053);
    assert.equal(amount(eight.rewards, 900101), 12);
    assert.equal(amount(eight.rewards, 20005000), 50);
    assert.equal(AltarPreviewUtils.reborn(hero("old", 6)), null);
    assert.equal(AltarPreviewUtils.reborn(hero("missing", 7, { templateId: 10405021 })), null);
}

/** 当前属性的稳定顺序、占用排除和最后一名英雄保留。 */
function checkSelection(): void {
    const heroes = [hero("later", 4, { level: 7 }), hero("manual", 2, { locked: true }),
        hero("occupied", 4), hero("earlier", 4, { level: 3 }), hero("main", 5, { deployed: true }),
        hero("water", 8, { templateId: 10205019 }), hero("fire", 7), hero("old", 6)];
    const fire = AltarPreviewUtils.candidates(heroes, ["occupied"], 1);
    assert.deepEqual(fire.map(row => row.hero.id), ["manual", "occupied", "earlier", "later", "main", "old", "fire"]);
    assert.deepEqual(AltarPreviewUtils.autoSelect(fire, heroes.length), ["earlier", "later", "old", "fire"]);
    const all = AltarPreviewUtils.candidates(heroes, [], 0);
    assert.deepEqual(AltarPreviewUtils.rebornCandidates(all).map(row => row.hero.id), ["fire", "water"]);
    const ids = AltarPreviewUtils.autoSelect(AltarPreviewUtils.candidates(
        Array.from({ length: 13 }, (_, index) => hero(String(index), 1)), [], 0), 13);
    assert.equal(ids.length, 10);
    assert.deepEqual(AltarPreviewUtils.autoSelect(fire, 1), []);
    assert.deepEqual(AltarPreviewUtils.toggleSelection(["earlier"], "later", 2), ["earlier"]);
    assert.deepEqual(AltarPreviewUtils.toggleSelection(["earlier"], "earlier", 2), []);
    assert.deepEqual(AltarPreviewUtils.selectElement(1, 1, ids), { element: 1, heroIds: ids });
    assert.deepEqual(AltarPreviewUtils.selectElement(1, 2, ids), { element: 2, heroIds: [] });
}

/** 真实商店操作只更新货架，购买与刷新沿用快照库存和报价版本。 */
function checkShop(fixture: Fixture, toasts: string[]): void {
    const controller = fixture.controller;
    fixture.setRole(19);
    controller.setVisible(true);
    fixture.checkEmpty();
    fixture.setRole(20);
    controller.reloadVisible();
    fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(1));

    BagModel.instance.replaceAll([{ itemId: ALTAR_CURRENCY_ITEM_ID, quantity: 14000 }]);
    assert.equal(controller.balance(ALTAR_CURRENCY_ITEM_ID), 14000);
    assert.equal(controller.buy(0, 1), false);
    assert.deepEqual(toasts.splice(0), ["祭坛货架已更新，请重新选择"]);
    fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(1));
    assert.equal(controller.buy(1, 1), true);
    fixture.next(Protocol.ALTAR_SHOP_BUY).reject(new SocketFailure("ALTAR_STALE_SHELF", "祭坛货架已更新，请重新选择"));
    assert.deepEqual(toasts.splice(0), ["祭坛货架已更新，请重新选择"]);
    fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(1));

    assert.equal(controller.buy(1, 1, 2), false);
    assert.equal(controller.buy(1, 1), true);
    assert.equal(controller.buy(1, 1), false);
    const buy = fixture.next(Protocol.ALTAR_SHOP_BUY);
    const buyBody = buy.body as { requestId: string };
    const reward = notice(buyBody.requestId, 2);
    assert.deepEqual(buy.body, { requestId: buyBody.requestId, shelfVersion: 1, productId: 1, count: 1 });
    buy.reply({ ...reward, state: shelf(1, 1), rewardNotice: reward });
    assert.equal(controller.busy, true);
    assert.equal(controller.refresh(1), false);
    assert.equal(AltarModel.instance.snapshot?.products[0].bought, 0);
    assert.deepEqual(fixture.rewards, []);
    fixture.assets(1);
    assert.equal(controller.busy, true);
    fixture.assets(2);
    assert.equal(controller.busy, false);
    assert.equal(AltarModel.instance.snapshot?.products[0].bought, 1);
    assert.equal(controller.buy(1, 1), false);
    assert.equal(controller.balance(ALTAR_CURRENCY_ITEM_ID), 14000);
    assert.deepEqual(fixture.rewards, [reward]);

    assert.equal(controller.refresh(1), true);
    const refresh = fixture.next(Protocol.ALTAR_SHOP_REFRESH);
    const refreshBody = refresh.body as { requestId: string };
    assert.deepEqual(refresh.body, { requestId: refreshBody.requestId, shelfVersion: 1 });
    fixture.assets(3);
    refresh.reply({ roleId: ROLE_ID, requestId: refreshBody.requestId, receiptId: refreshBody.requestId,
        assetRevision: 3, state: shelf(2) });
    assert.equal(AltarModel.instance.snapshot?.shelfVersion, 2);
    assert.equal(AltarModel.instance.snapshot?.products[0].bought, 0);
    assert.equal(fixture.rewards.length, 1);

    controller.setVisible(false);
    controller.reloadVisible();
    fixture.checkEmpty();
    controller.setVisible(true);
    fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(2));
    assert.equal(controller.buy(2, 1), true);
    const interruptedBuy = fixture.next(Protocol.ALTAR_SHOP_BUY);
    controller.setVisible(false);
    interruptedBuy.reject(new SocketFailure("TIMEOUT"));
    controller.setVisible(true);
    const retry = fixture.next(Protocol.ALTAR_SHOP_BUY);
    assert.deepEqual(retry.body, interruptedBuy.body);
    fixture.assets(4);
    retry.reply({ roleId: ROLE_ID, ...(retry.body as { requestId: string }), receiptId: "shop-replay",
        assetRevision: 4, state: shelf(2, 1) });
    assert.equal(AltarModel.instance.snapshot?.products[0].bought, 0, "历史回执不可覆盖当前货架");
    fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(3));
    assert.equal(AltarModel.instance.snapshot?.shelfVersion, 3);
    assert.equal(AltarModel.instance.snapshot?.products[0].bought, 0);
    fixture.checkEmpty();
}

/** 遣散和重生禁止非法草稿；掉线后按原命令重传，关窗及换号各自清理应有状态。 */
function checkRecovery(fixture: Fixture, toasts: readonly string[]): void {
    const controller = fixture.controller;
    HeroRosterModel.instance.replace({ status: "ready", error: "",
        heroes: [hero("sacrifice", 4), hero("reborn", 7), hero("blocked", 8)] });
    VipModel.instance.update({ level: 12, tasks: [] });
    controller.reloadVisible();
    fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(3, 0, ["blocked"]));
    assert.equal(controller.rebornCandidates().find(row => row.hero.id === "blocked")?.blocked, true);
    assert.equal(controller.reborn("reborn"), false, "20 级只能遣散和打开商店");
    fixture.setRole(30);
    assert.equal(controller.sacrifice(["blocked"]), false);
    assert.equal(controller.sacrifice(["sacrifice", "sacrifice"]), false);
    assert.equal(controller.sacrifice(Array.from({ length: 11 }, () => "sacrifice")), false);
    assert.equal(amount(controller.previewSacrifice(["sacrifice"]), ALTAR_CURRENCY_ITEM_ID), 27);
    const results: string[] = [];
    const stopSacrifice = GlobalEvent.instance.on(AltarEvent.Sacrificed, fixture, result => results.push(result.receiptId));
    const stopReborn = GlobalEvent.instance.on(AltarEvent.Reborn, fixture, result => results.push(result.receiptId));
    try {
        assert.equal(controller.sacrifice(["sacrifice"]), true);
        const first = fixture.next(Protocol.ALTAR_SACRIFICE);
        const sacrificeBody = first.body as { requestId: string };
        assert.match(sacrificeBody.requestId, /^[a-f0-9-]{36}$/);
        assert.equal(controller.sacrificeRequestId, sacrificeBody.requestId);
        assert.deepEqual(first.body, { requestId: sacrificeBody.requestId, heroIds: ["sacrifice"] });
        first.reject(new SocketFailure("DISCONNECTED", "祭坛断线"));
        assert.equal(controller.busy, true);
        assert.equal(controller.reborn("reborn"), false);
        assert.deepEqual(toasts, ["祭坛断线"]);
        controller.setVisible(false);
        controller.reloadVisible();
        const retry = fixture.next(Protocol.ALTAR_SACRIFICE);
        assert.deepEqual(retry.body, first.body);
        const reward = notice(sacrificeBody.requestId, 5);
        retry.reply({ ...reward, sacrificedCount: 1, rewardNotice: reward });
        assert.equal(controller.busy, true);
        assert.deepEqual(results, []);
        fixture.assets(5);
        assert.deepEqual(results, [reward.receiptId]);
        assert.equal(controller.busy, false);
        assert.deepEqual(fixture.rewards.slice(1), [reward]);
        fixture.checkEmpty();

        controller.setVisible(true);
        fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(3));
        assert.equal(controller.reborn("reborn"), true);
        const reborn = fixture.next(Protocol.ALTAR_REBORN);
        const rebornBody = reborn.body as { requestId: string };
        const lateReward = notice(rebornBody.requestId, 5);
        controller.resetSession();
        fixture.setRole(30, "new-role");
        reborn.reply({ ...lateReward, rewardNotice: lateReward });
        assert.equal(controller.busy, false);
        assert.equal(controller.protectionReady, false);
        assert.equal(AltarModel.instance.snapshot, null);
        assert.deepEqual(results, [reward.receiptId]);
        assert.deepEqual(fixture.rewards.slice(1), [reward]);
        controller.reloadVisible();
        fixture.checkEmpty();

        controller.setVisible(true);
        fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(1, 0, [], "new-role"));
        assert.equal(AltarModel.instance.snapshot?.roleId, "new-role");
        assert.equal(AltarModel.instance.snapshot?.shelfVersion, 1);
        assert.equal(controller.busy, false);
        fixture.checkEmpty();
    } finally {
        stopSacrifice();
        stopReborn();
    }
}

/** 已确认的回执只补查统一快照；换号时撤销准备中的旧身份补查。 */
async function checkMissingSnapshot(fixture: Fixture): Promise<void> {
    const controller = fixture.controller;
    controller.resetSession();
    fixture.setRole(30);
    fixture.assets(0);
    controller.setVisible(true);
    fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(1));

    const refresh = (version: number, revision: number) => {
        assert.equal(controller.refresh(version), true);
        const pending = fixture.next(Protocol.ALTAR_SHOP_REFRESH);
        const { requestId } = pending.body as { requestId: string };
        pending.reply({ roleId: ROLE_ID, requestId, receiptId: requestId, assetRevision: revision,
            state: shelf(version + 1) });
    };
    refresh(1, 1);
    assert.equal(controller.busy, true);
    controller.resetSession();
    fixture.setRole(30, "different-role");
    fixture.assets(0);
    assert.equal(controller.busy, false);
    assert.equal(AltarModel.instance.snapshot, null);
    fixture.setRole(30);
    controller.setVisible(true);
    fixture.next(Protocol.ALTAR_SHOP_LIST).reply(shelf(1));
    refresh(1, 2);
    await wait(1300);
    assert.equal(fixture.snapshotRefreshes, 1, "只补查本次交易的快照，不重放已经成功的命令");
    fixture.checkEmpty();
    fixture.assets(2);
    assert.equal(controller.busy, false);
    assert.equal(AltarModel.instance.snapshot?.shelfVersion, 2);
}

/** 使用真实四语包检查货位金额、限购、售罄和复用格的单一点击路径。 */
async function checkLocalizedShopCell(): Promise<void> {
    class ClickFixture extends UIButton {
        public mount(): void { super.onLoad(); super.onEnable(); }
        public resetThrottle(): void { super.onDisable(); super.onEnable(); }
        public release(): void { super.onDestroy(); }
    }
    class PriceFixture extends PriceButton {
        public mount(): void { super.onLoad(); super.onEnable(); }
        public release(): void { super.onDestroy(); }
    }
    const node = new Node("AltarShopCell");
    const engineButton = node.addComponent(Button);
    const button = node.addComponent(ClickFixture);
    const money = new Node("PriceBoard");
    button.grayTargets = [money.addComponent(Sprite)];
    const currencyAmount = money.addComponent(Label);
    currencyAmount.color = new Color(255, 255, 255);
    const sold = new Node("SoldOutTag");
    const doneLabel = sold.addComponent(Label);
    const limit = new Node("PurchaseLimit").addComponent(Label);
    const stateSwitch = node.addComponent(UIStateSwitch);
    stateSwitch.configure([{ state: "currency", nodes: [money] }, { state: "done", nodes: [sold] }]);
    button.mount();
    const price = Object.assign(new PriceFixture(), { node, button, stateSwitch, currencyAmount, doneLabel });
    price.mount();
    const cell = node.addComponent(AltarShopCell);
    Object.assign(cell, { _limit: limit, _price: price, _item: { render: () => {} } });
    const row = shelf(1).products[0];
    let clicks = 0;
    const stop = UIButton.bind(node, () => { clicks++; });
    try {
        for (const [locale, expectedLimit, expectedSold] of [
            ["zh-Hans", "限购 0/1", "已售罄"],
            ["zh-Hant", "限購 0/1", "已售罄"],
            ["en", "Limit 0/1", "Sold out"],
            ["ja", "購入 0/1", "販売終了"],
        ]) {
            await installUiLocale(locale);
            cell.render(row, ALTAR_CURRENCY_ITEM_ID, row.price, false);
            assert.equal(limit.string, expectedLimit);
            assert.equal(currencyAmount.string, String(row.price));
            assert.equal(currencyAmount.color.g, 255);
            assert.equal(engineButton.interactable, true);
            cell.render(row, ALTAR_CURRENCY_ITEM_ID, row.price - 1, false);
            assert.equal(currencyAmount.color.g, 116);
            const before = clicks;
            node.emit(Button.EventType.CLICK);
            node.emit(Button.EventType.CLICK);
            assert.equal(clicks, before + 1, "余额不足仍可通过唯一点击查看来源，连续两次手势受节流");
            cell.render({ ...row, bought: row.limit }, ALTAR_CURRENCY_ITEM_ID, row.price, false);
            assert.equal(money.active, false);
            assert.equal(sold.active, true);
            assert.equal(doneLabel.string, expectedSold);
            node.emit(Button.EventType.CLICK);
            assert.equal(clicks, before + 1, "售罄格不派发选择");
            cell.render(row, ALTAR_CURRENCY_ITEM_ID, row.price, true);
            assert.equal(engineButton.interactable, false);
            button.resetThrottle();
        }
        assert.equal(GlobalI18n.instance.t("altar.rebornPrice", 100), "100 蘇生");
    } finally {
        stop();
        price.release();
        button.release();
        await installUiLocale();
    }
}

/** 原 Prefab 的第三行价签完整落在遮罩内，遮罩与页脚按钮互不抢占。 */
function checkShopViewport(): void {
    const shop = altarPrefab("AltarShopView");
    const cell = altarPrefab("AltarShopCell");
    const node = (asset: any[], name: string) => asset.find(row => row._name === name && row.__type__ === "cc.Node");
    const shape = (asset: any[], node: any) => node._components.map(ref => asset[ref.__id__])
        .find(row => row.__type__ === "cc.UITransform")._contentSize;
    const mask = node(shop, "Viewport");
    const scroll = node(shop, "ShopProducts");
    const body = shop.find(row => row.columns === 3 && row.virtual);
    const rowHeight = shape(cell, node(cell, "AltarShopCell")).height;
    const price = node(cell, "PriceBoard");
    const priceBottom = node(cell, "AltarShopCell")._lpos.y + price._lpos.y - shape(cell, price).height / 2;
    const priceEnd = body.paddingTop + 2 * (rowHeight + body.spacingY) + rowHeight / 2 - priceBottom;
    const maskHeight = shape(shop, mask).height;
    const maskBottom = scroll._lpos.y - maskHeight / 2;
    assert.equal(shape(shop, scroll).height, maskHeight);
    assert.equal(node(shop, "Content")._lpos.y, maskHeight / 2, "初始纵向内容与遮罩顶边对齐");
    assert.ok(maskHeight - priceEnd >= 6, "第三行价格板完整可见并留出至少 6px 底距");
    for (const name of ["SpiritStoneWallet", "RefreshShopButton"]) {
        const footer = node(shop, name);
        assert.ok(maskBottom - (footer._lpos.y + shape(shop, footer).height / 2) >= 8, "遮罩与页脚控件留有独立间距");
    }
}

/** 核对画面上层的热区顺序及列表、重生槽使用相同的名册星级结构。 */
function checkAltarLayout(): void {
    const view = altarPrefab("AltarView");
    const findNode = (asset: any[], name: string) => asset.find(row => row._name === name && row.__type__ === "cc.Node");
    const y = (name: string) => findNode(view, name)._lpos.y;
    const tabs = ["SacrificeTabButton", "RebornTabButton"].map(name => findNode(view, name));
    assert.equal(tabs[0]._lpos.x, -tabs[1]._lpos.x, "页签在立绘上方居中");
    assert.equal(tabs[0]._lpos.y, tabs[1]._lpos.y);
    assert.ok(y("BackButton") > y("SacrificeTabButton") && y("SacrificeTabButton") > y("RulesButton"));
    assert.ok(y("RulesButton") > y("ShopButton") && y("ShopButton") > 200, "说明和商店在立绘右侧");
    assert.equal(findNode(view, "AltarTitle"), undefined);

    for (const rows of [view, altarPrefab("AltarHeroCell")]) {
        const rank = rows.find(row => row.rosterStarFrames && row.rosterFrame);
        const level = rows[rows[rank._level.__id__].node.__id__];
        const starRow = rows[rows[rank.stars[0].__id__]._parent.__id__];
        assert.ok(level._lpos.x > 0 && level._lpos.y > 0, "等级在头像右上角");
        assert.ok(starRow._lpos.y < 0 && rank.stars.length === 5, "星级图标在头像底部");
        assert.equal(rank.rosterStarFrames.length, 2, "金星与紫星沿用名册素材");
        assert.ok(rank.rosterStarBadge && rank.rosterStarBadgeNumber, "高星仍有独立翼徽");
        assert.equal(findNode(rows, "HeroStars"), undefined);
    }
}

/** 挂载原 Prefab 对应的按钮和面板，模拟 View 已打开、子页签尚未激活。 */
async function checkRebornTabClick(): Promise<void> {
    const asset = altarPrefab("AltarView");
    const source = asset.find(row => row._tabs && row._panels);
    const tabSource = asset[source._tabs.__id__];
    const panelSource = asset[source._panels.__id__];
    const nodes = new Map<number, Node>();
    const handle = (ref: { __id__: number }): Node => {
        const id = ref.__id__;
        let node = nodes.get(id);
        if (!node) {
            const data = asset[id];
            node = new Node(data._name);
            nodes.set(id, node);
            node.active = data._active;
            if (data._parent) {
                node.parent = handle(data._parent);
            }
        }
        return node;
    };
    class TabGroupFixture extends UITabGroup {
        public mount(): void { super.onLoad(); super.onEnable(); }
        public unmount(): void { super.onDisable(); }
    }
    class ButtonFixture extends UIButton {
        public mount(): void { super.onEnable(); }
    }
    class PanelFixture extends UIStateSwitch {
        public mount(): void { super.onLoad(); }
    }
    const root = handle(tabSource.node);
    root.addComponent(UITransform);
    const tabs = Object.assign(new TabGroupFixture(), { node: root, initialKey: tabSource.initialKey });
    tabs.tabs = tabSource.tabs.map(row => {
        const serializedButton = asset[row.button.__id__];
        const tabNode = handle(serializedButton.node);
        const button = tabNode.addComponent(Button);
        button.interactable = serializedButton._interactable;
        const clickable = tabNode.addComponent(ButtonFixture);
        clickable.throttleMs = 0;
        clickable.mount();
        return {
            key: row.key, button, locked: row.locked,
            selectedNode: handle(row.selectedNode), normalNode: null, lockNode: null, redDotAnchor: null,
        };
    });
    const reborn = tabs.tabs[1].button!.node;
    const panels = Object.assign(new PanelFixture(), { node: root, initialState: panelSource.initialState });
    panels.states = panelSource.states.map(row => ({ state: row.state, nodes: row.nodes.map(handle) }));
    panels.mount();
    const rebornPanel = panels.states.find(row => row.state === "reborn")!.nodes.find(node => node.name === "RebornPanel")!;
    const rebornRecord = asset[asset[tabSource.tabs[1].button.__id__].node.__id__];
    asset[rebornRecord._parent.__id__]._children.forEach((ref, index) => handle(ref).setSiblingIndex(index));
    assert.equal(reborn.name, "RebornTabButton");
    assert.equal(reborn.parent, rebornPanel.parent, "重生按钮独立于可隐藏面板");
    assert.ok(reborn.getSiblingIndex() > rebornPanel.getSiblingIndex(), "页签位于业务面板上层");
    const newButton = () => new Node().addComponent(Button);
    const picker = handle(asset[source._pickHero.__id__].node).addComponent(Button);
    const view = Object.assign(new AltarView(), {
        node: root, _panel: handle(asset[source._panel.__id__].node).addComponent(UITransform),
        _tabs: tabs, _panels: panels, _heroes: { list: { node: new Node(), setData: () => {} } },
        _back: newButton(), _rules: newButton(), _shop: newButton(), _auto: newButton(), _sacrifice: newButton(),
        _leafSource: newButton(), _pickHero: picker, _available: new Node().addComponent(Label),
        _selectedCount: new Node().addComponent(Label), _leafQuantity: new Node().addComponent(Label),
        _shards: { configure: () => {} }, _rebornHero: { render: () => {} }, _rebornPlus: new Node(),
        _reborn: { configure: () => {} }, onBind: () => { /* 此用例不加载 Spine 资源。 */ },
    });
    const account = new AccountModel();
    const player = (level: number) => account.replace({
        busy: false, error: "", role: { id: ROLE_ID, nickname: "重生验收", level, gold: 1, diamonds: 1 },
    });
    AltarController.instance.configure({ deliver: async () => {}, refreshSnapshot: async () => {} }, account, () => {}, () => 0);
    const ui = GlobalUI.instance;
    const originalToast = ui.toast;
    const originalOpen = ui.openChild;
    let toasts = 0;
    let pickerOpens = 0;
    ui.toast = () => { toasts++; };
    ui.openChild = ((host, target) => {
        assert.equal(host, view);
        assert.equal(target, AltarRebornPickerView);
        pickerOpens++;
        return Promise.resolve();
    }) as typeof ui.openChild;
    const clickReborn = () => reborn.emit(Button.EventType.CLICK);
    try {
        await installUiLocale("en");
        player(20);
        view.runOpen();
        tabs.mount();
        assert.equal(tabs.selectedKey, "sacrifice");
        clickReborn();
        assert.equal(tabs.selectedKey, "sacrifice", "前置锁态保留到子组件激活");
        assert.equal(toasts, 1);
        assert.equal(rebornPanel.active, false);
        view.runClose();
        tabs.unmount();
        tabs.mount();
        player(60);
        view.runOpen();
        clickReborn();
        assert.equal(tabs.selectedKey, "reborn");
        assert.equal(rebornPanel.active, true, "Lv.60 通过 Prefab 实际按钮进入可见的重生面板");
        assert.equal(picker.node.activeInHierarchy, true);
        picker.node.emit(Button.EventType.CLICK);
        assert.equal(pickerOpens, 1, "重生页的选人入口可用");
    } finally {
        view.runClose();
        tabs.unmount();
        ui.toast = originalToast;
        ui.openChild = originalOpen;
        await installUiLocale();
    }
}

async function main(): Promise<void> {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { configurable: true, value: webcrypto });
    }
    await installUiLocale();
    await ConfigFixtureUtils.installReal();
    checkRules();
    checkSelection();
    const toasts: string[] = [];
    const toast = GlobalUI.instance.toast;
    GlobalUI.instance.toast = message => { toasts.push(message); };
    const fixture = new Fixture();
    try {
        checkShop(fixture, toasts);
        checkRecovery(fixture, toasts);
        await checkMissingSnapshot(fixture);
    } finally {
        fixture.controller.dispose();
        GlobalUI.instance.toast = toast;
        BagModel.instance.reset();
        HeroRosterModel.instance.reset();
        VipModel.instance.reset();
    }
    await checkLocalizedShopCell();
    await checkRebornTabClick();
    checkShopViewport();
    checkAltarLayout();
    console.log("祭坛 9 组离线检查通过：返还、选人、商店、连接恢复、资产补查、四语货位、重生页签、第三行遮罩和主界面布局。");
}

void main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
