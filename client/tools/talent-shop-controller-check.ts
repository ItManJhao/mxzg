/** R28 技能店回归。通过认证通道替身控制交付顺序，验证原槽购买、刷新资格、重连和会话清理。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { Button, Label, Node, Sprite, UITransform } from "cc";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { BagInfoView } from "../assets/scripts/features/bag/ui/BagInfoView";
import { BagItemCatalog } from "../assets/scripts/features/bag/utils/BagItemCatalog";
import { ConfirmView } from "../assets/scripts/features/common/ui/ConfirmView";
import type { ConfirmArgs } from "../assets/scripts/features/common/data/CommonViewData";
import { TalentShopCell } from "../assets/scripts/features/talentshop/ui/TalentShopCell";
import { TalentShopView } from "../assets/scripts/features/talentshop/ui/TalentShopView";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { TalentShopController } from "../assets/scripts/features/talentshop/TalentShopController";
import { TalentShopModel } from "../assets/scripts/features/talentshop/TalentShopModel";
import type { TalentShopState } from "../assets/scripts/features/talentshop/data/TalentShopData";
import { TalentShopUtils } from "../assets/scripts/features/talentshop/utils/TalentShopUtils";
import { Protocol, type AuthenticatedGameProtocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { installUiLocale } from "./LocalizedUiFixture";

const now = 1_800_000_000;
const shop = TalentShopController.instance;
const model = TalentShopModel.instance;
const { TALENT_SHOP_STATUS: status, TALENT_SHOP_BUY: buy, TALENT_SHOP_REFRESH: refresh } = Protocol;

/** 实际发包顺序和后端原始格号不同，同一种石头各有魔力位和钻石位。 */
function shelf(shelfVersion: number, free = 3, paid = 0): TalentShopState {
    return {
        roleId: "role", shelfVersion, freeRefreshCount: free, freeRefreshLimit: 3,
        nextFreeRefreshAtSeconds: free === 3 ? 0 : now + 28_800,
        paidRefreshUsed: paid, paidRefreshLimit: 20, paidRefreshCost: { itemId: 901401, quantity: 200 },
        items: [52, 5, 53, 3, 4, 54].map((configId, index) => ({
            slotIndex: index + 1, configId, itemId: 920000 + (configId > 49 ? configId - 49 : configId),
            quantity: 1, discount: configId > 49 ? 80 : 100, purchased: false,
            price: configId > 49 ? { itemId: 900002, quantity: 1600 } : { itemId: 901401, quantity: 2500 },
        })),
    };
}

interface Pending {
    name: AuthenticatedGameProtocol;
    body: { requestId?: string };
    reply(data: unknown): void;
    reject(error: Error): void;
}

const requests: Pending[] = [];
const operations: Pick<AccountOperations, "deliver"> = {
    async deliver(name, body, received, failed) {
        requests.push({
            name, body: body as Pending["body"], reject: failed,
            reply(data) {
                received({ version: 1, kind: "response", name, body: data, ok: true });
            },
        });
    },
};

/** 每次仅准一笔请求，调用者决定回执或失败何时到达。 */
function next(name: AuthenticatedGameProtocol): Pending {
    assert.equal(requests.length, 1, name);
    const command = requests.shift()!;
    assert.equal(command.name, name);
    return command;
}

/** 资格来自服务端。达到上限后仍可使用免费次数，到点补读，不在前端自行累加。 */
function checkRefreshDisplay(): void {
    const heroes = [1, 2].map(id => ({
        id: String(id), templateId: 8000 + id, level: 1, star: 11,
        talents: { slots: [{ slot: 2, skillType: id === 1 ? 150010001 : 150020001, level: 3 }] },
    }));
    const roster = { status: "ready" as const, error: "", heroes };
    assert.equal(TalentShopUtils.learnedStones(roster).size, 0);
    assert.deepEqual(Array.from(TalentShopUtils.learnedStones({
        ...roster, mainFormation: { formationId: 1, version: 1, assistanceUnlocked: false,
            unlockedIds: [1], slots: [{ position: 1, heroId: "2" }] },
    })), [920002]);
    assert.equal(TalentShopUtils.remaining(shelf(1), now), null);
    assert.equal(TalentShopUtils.remaining(shelf(1, 2), null), null);
    assert.equal(TalentShopUtils.remaining(shelf(1, 2), now), 28_800);
    assert.equal(TalentShopUtils.remaining(shelf(1, 0), now + 28_801), 0);
    assert.equal(TalentShopUtils.refreshKey(shelf(1, 0, 19)), "talentShop.refreshCost");
    assert.equal(TalentShopUtils.refreshKey(shelf(1, 0, 20)), "talentShop.refreshLimit");
    assert.equal(TalentShopUtils.refreshKey(shelf(1, 1, 20)), "talentShop.refreshFree");
}

/** 使用排序后首格下单，确认原始货架、双价独立、重复点击以及只读资产。 */
function checkPurchase(): void {
    const raw = shelf(7);
    shop.setVisible(true);
    next(status).reply(raw);
    const offers = model.snapshot!.items;
    assert.deepEqual(offers.map(row => row.configId), [3, 4, 5, 52, 53, 54]);
    assert.equal(raw.items[0].configId, 52);
    assert.equal(offers[0].itemId, offers[3].itemId);
    assert.equal(offers[3].price.quantity, 1600);
    shop.buy(7, offers[0].slotIndex);
    shop.refresh(7);
    shop.buy(7, offers[0].slotIndex);
    const order = next(buy);
    assert.match(order.body.requestId!, /^[a-f0-9-]{36}$/);
    assert.deepEqual(order.body, { requestId: order.body.requestId, expectedShelfVersion: 7, slotIndex: 4 });
    const state = { ...raw, items: raw.items.map(row => ({ ...row, purchased: row.slotIndex === 4 })) };
    order.reply({ requestId: order.body.requestId, state });
    assert.equal(model.snapshot!.items[0].purchased, true);
    assert.equal(model.snapshot!.items[3].purchased, false);
    assert.equal(shop.balance(901401), 3000);
    assert.equal(shop.balance(900002), 2000);
    assert.equal(BagModel.instance.quantity(offers[0].itemId), 0);
    shop.buy(7, 4);
    assert.equal(requests.length, 0);
}

/** 旧报价不改投新格位，版本冲突后重新读取。买入和刷新重放必须原样复用幂等号。 */
function checkRecovery(messages: string[]): void {
    shop.refresh(7);
    const stale = next(refresh);
    assert.deepEqual(stale.body, { requestId: stale.body.requestId, expectedShelfVersion: 7 });
    stale.reject(new SocketFailure("TALENT_SHOP_SHELF_CHANGED"));
    assert.equal(messages.length, 1);
    next(status).reply(shelf(8));
    shop.buy(7, 1);
    next(status).reply(shelf(8));
    for (const protocol of [buy, refresh]) {
        if (protocol === buy) {
            shop.buy(8, 1);
        } else {
            shop.refresh(8);
        }
        const pending = next(protocol);
        pending.reject(new SocketFailure("DISCONNECTED"));
        assert.equal(shop.busy, true);
        shop.refresh(8);
        assert.equal(requests.length, 0);
        shop.reloadVisible();
        const replay = next(protocol);
        assert.deepEqual(replay.body, pending.body);
        replay.reply({ requestId: replay.body.requestId, state: shelf(7) });
        assert.equal(model.snapshot!.shelfVersion, 8, "历史回执不得回滚当前展示");
        next(status).reply(protocol === buy ? shelf(8, 2) : shelf(8, 0, 20));
        assert.equal(shop.busy, false);
    }
    shop.refresh(8);
    assert.equal(requests.length, 0);
}

/** 原单重放遇到通道繁忙，延迟补发仍然属于同一订单，历史回执不能覆盖已交付的最新资产。 */
async function checkBusyReplay(): Promise<void> {
    const waitRetry = () => new Promise<void>(resolve => setTimeout(resolve, 350));
    for (const protocol of [buy, refresh]) {
        shop.reloadVisible();
        next(status).reply(shelf(9));
        if (protocol === buy) {
            shop.buy(9, 2);
        } else {
            shop.refresh(9);
        }
        const lost = next(protocol);
        lost.reject(new SocketFailure("DISCONNECTED"));
        shop.reloadVisible();
        const blocked = next(protocol);
        blocked.reject(new SocketFailure("BUSY"));
        assert.equal(shop.busy, true, "通道忙不能丢弃未确认订单");
        shop.refresh(9);
        assert.equal(requests.length, 0);
        await waitRetry();
        const retry = next(protocol);
        assert.deepEqual(retry.body, lost.body);
        const old = { requestId: lost.body.requestId, state: shelf(7) };
        lost.reply(old);
        blocked.reject(new SocketFailure("BUSY"));
        assert.equal(requests.length, 0, "旧连接迟到结果不能结算新尝试");
        if (protocol === buy) {
            BagModel.instance.replaceAll([{ itemId: 901401, quantity: 500 }, { itemId: 920005, quantity: 1 }]);
        }
        retry.reply(old);
        assert.equal(model.snapshot!.shelfVersion, 9);
        if (protocol === refresh) {
            BagModel.instance.replaceAll([{ itemId: 901401, quantity: 300 }, { itemId: 920005, quantity: 1 }]);
        }
        next(status).reply(shelf(10));
        assert.equal(shop.balance(901401), protocol === buy ? 500 : 300);
        assert.equal(shop.balance(920005), 1);
        assert.equal(shop.busy, false);
    }
    shop.buy(10, 2);
    next(buy).reject(new SocketFailure("DISCONNECTED"));
    shop.reloadVisible();
    next(buy).reject(new SocketFailure("BUSY"));
    shop.resetSession();
    shop.setVisible(true);
    next(status).reply(shelf(11));
    await waitRetry();
    assert.equal(requests.length, 0, "换号后不能重试上个角色的订单");
    BagModel.instance.replaceAll([{ itemId: 901401, quantity: 3000 }]);
}

/** 关窗撤销读请求，未确认写即使关窗仍可重放，换号清空并隔离迟到回执。 */
function checkLifecycle(): void {
    shop.reloadVisible();
    const late = next(status);
    shop.setVisible(false);
    shop.reloadVisible();
    assert.equal(requests.length, 0);
    shop.setVisible(true);
    next(status).reply(shelf(11));
    late.reply(shelf(10));
    assert.equal(model.snapshot!.shelfVersion, 11);
    shop.refresh(11);
    const pending = next(refresh);
    shop.setVisible(false);
    pending.reject(new SocketFailure("DISCONNECTED"));
    shop.reloadVisible();
    const replay = next(refresh);
    assert.deepEqual(replay.body, pending.body);
    replay.reply({ requestId: replay.body.requestId, state: shelf(12) });
    assert.equal(requests.length, 0);
    shop.setVisible(true);
    next(status).reply(shelf(12));
    shop.buy(12, 2);
    const previous = next(buy);
    shop.resetSession();
    previous.reply({ requestId: previous.body.requestId, state: shelf(12) });
    assert.equal(model.snapshot, null);
    assert.equal(shop.busy, false);
    shop.reloadVisible();
    assert.equal(requests.length, 0);
}

/** 复用真实标签、格子与页面逻辑，替身只负责按钮触发、调度与窗口装配。 */
async function checkPresentation(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    const text = () => {
        const host = new Node();
        host.addComponent(Label);
        return host.addComponent(I18nText);
    };
    const display = (value: I18nText) => value.node.getComponent(Label)!.string;
    const button = () => {
        const host = new Node();
        host.addComponent(Button);
        const target = host.addComponent(UIButton);
        target.throttleMs = 0;
        target["onEnable"]();
        return target;
    };
    const sprite = () => new Node().addComponent(Sprite);
    const buyButton = button(), infoButton = button(), refreshButton = button();
    const discount = new Node(), learned = new Node(), price = text(), limit = text();
    const cell = new TalentShopCell();
    const itemIcon = sprite();
    itemIcon.grayscale = false;
    buyButton.grayTargets = [itemIcon];
    refreshButton.grayTargets = [sprite()];
    Object.assign(cell, { buyButton, infoButton, discount, learned, price, limit,
        itemIcon, quality: sprite(), currency: sprite(), nameText: text(), quantity: text() });
    cell["onLoad"]();
    const countdown = text(), refreshText = text(), paidCount = text(), freeCount = text();
    const panel = new Node().addComponent(UITransform);
    panel.setContentSize(582, 736);
    const page = new TalentShopView();
    let tick: (() => void) | null = null;
    const shelfList = { setData(rows, render) {
        if (rows.length) {
            assert.equal(rows.length, 6);
            render({ getComponent: () => cell }, rows[3]);
        }
    } };
    Object.assign(page, { node: panel.node, panel, closeButton: new Node().addComponent(Button),
        shelf: { list: shelfList }, refreshButton, freeCount, paidCount, refreshText, countdown, balance: text(),
        schedule(fn) { tick = fn.bind(page); }, unschedule() { tick = null; } });
    const original = { sprite: GlobalRes.setSprite, open: GlobalUI.instance.openChild };
    let child: unknown, confirmation: ConfirmArgs;
    GlobalRes.setSprite = () => {};
    GlobalUI.instance.openChild = (async (_owner, view, args) => {
        child = view;
        confirmation = args as ConfirmArgs;
    }) as typeof original.open;
    try {
        for (const [locale, free, sold] of [["zh-Hans", "免费刷新", "已售罄"], ["ja", "無料更新", "売り切れ"]]) {
            await installUiLocale(locale);
            GlobalClock.instance.synchronize(now * 1000);
            page.runOpen();
            next(status).reply(shelf(1));
            assert.equal(display(refreshText), free);
            assert.equal(countdown.node.active, false);
            assert.equal(tick, null);
            assert.equal(discount.active, true);
            assert.equal(display(price), "1600");
            infoButton.node.emit(Button.EventType.CLICK);
            assert.equal(child, BagInfoView);
            buyButton.node.emit(Button.EventType.CLICK);
            assert.equal(child, ConfirmView);
            assert.ok(confirmation.message.includes("1600") && confirmation.message.includes(BagItemCatalog.face(920003, 1).title)
                && confirmation.message.includes(BagItemCatalog.face(900002, 1).title));
            assert.equal(requests.length, 0);
            confirmation.onConfirm();
            const order = next(buy);
            const raw = shelf(1);
            order.reply({ requestId: order.body.requestId, state: {
                ...raw, items: raw.items.map(row => ({ ...row, purchased: row.slotIndex === 1 })),
            } });
            assert.equal(itemIcon.grayscale, true);
            assert.equal(display(limit), sold);
            refreshButton.node.emit(Button.EventType.CLICK);
            const first = next(refresh);
            first.reply({ requestId: first.body.requestId, state: shelf(2, 2) });
            assert.equal(itemIcon.grayscale, false);
            assert.equal(countdown.node.active, true);
            assert.match(display(countdown), /08:00:00/);
            GlobalClock.instance.synchronize((now + 28_800) * 1000);
            tick!();
            tick!();
            next(status).reply(shelf(2));
            assert.equal(countdown.node.active, false);
            assert.equal(tick, null);
            shop.reloadVisible();
            next(status).reply({ ...shelf(3, 0, 20), nextFreeRefreshAtSeconds: now + 57_600 });
            assert.equal(refreshButton.node.getComponent(Button)!.interactable, false);
            page.runClose();
            assert.equal(tick, null);
            shop.resetSession();
        }
    } finally {
        page.runDispose();
        GlobalClock.instance.invalidate();
        GlobalUI.instance.openChild = original.open;
        GlobalRes.setSprite = original.sprite;
    }
}

async function run(): Promise<void> {
    Object.defineProperty(globalThis, "crypto", { configurable: true, value: webcrypto });
    await installUiLocale();
    const original = GlobalUI.instance.toast;
    const messages: string[] = [];
    GlobalUI.instance.toast = message => { messages.push(message); };
    const account = new AccountModel();
    account.replace({ busy: false, error: "", role: { id: "role", nickname: "R28", level: 1, gold: 0, diamonds: 2000 } });
    BagModel.instance.replaceAll([{ itemId: 901401, quantity: 3000 }]);
    shop.configure(operations, account);
    shop.initialize();
    try {
        checkRefreshDisplay();
        checkPurchase();
        checkRecovery(messages);
        await checkBusyReplay();
        checkLifecycle();
        await checkPresentation();
        shop.setVisible(true);
        next(status).reply(shelf(15));
        shop.refresh(15);
        next(refresh).reject(new SocketFailure("DISCONNECTED"));
        shop.reloadVisible();
        next(refresh).reject(new SocketFailure("BUSY"));
        shop.dispose();
        await new Promise<void>(resolve => setTimeout(resolve, 350));
        assert.equal(requests.length, 0, "退出应用后不得重试");
        assert.equal(shop.busy, false);
        console.log("PASS R28 技能店排序、双价原槽、刷新计时、上限、版本重查、原单 BUSY 重试、关窗、换号、退出与双语组件");
    } finally {
        shop.dispose();
        BagModel.instance.reset();
        GlobalUI.instance.toast = original;
    }
}

void run().catch(error => { console.error(error); process.exitCode = 1; });
