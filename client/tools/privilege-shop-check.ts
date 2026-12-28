/** V103 特权商城客户端回归：真控制器、展示状态、奖励绑定和红点，共用可控认证通道。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { Button, Label, Node, Sprite, UITransform } from "cc";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import { CommerceController } from "../assets/scripts/features/commerce/CommerceController";
import { CommerceModel } from "../assets/scripts/features/commerce/CommerceModel";
import { PrivilegeShopController } from "../assets/scripts/features/commerce/PrivilegeShopController";
import { PrivilegeShopModel } from "../assets/scripts/features/commerce/PrivilegeShopModel";
import type { CommerceOrderData } from "../assets/scripts/features/commerce/data/CommerceData";
import { PRIVILEGE_GIFT_ART_ORDER } from "../assets/scripts/features/commerce/data/PrivilegeShopData";
import type { PrivilegeShopItemData, PrivilegeShopState } from "../assets/scripts/features/commerce/data/PrivilegeShopData";
import { CommerceSandboxView } from "../assets/scripts/features/commerce/ui/CommerceSandboxView";
import { PrivilegeShopCell } from "../assets/scripts/features/commerce/ui/PrivilegeShopCell";
import { PrivilegeShopView } from "../assets/scripts/features/commerce/ui/PrivilegeShopView";
import { PrivilegeShopDisplayUtils } from "../assets/scripts/features/commerce/utils/PrivilegeShopDisplayUtils";
import type { ConfirmArgs } from "../assets/scripts/features/common/data/CommonViewData";
import { ConfirmView } from "../assets/scripts/features/common/ui/ConfirmView";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { RewardBinding } from "../assets/scripts/features/reward/RewardBinding";
import type { RewardArgs } from "../assets/scripts/features/reward/data/RewardData";
import type { RewardNotice } from "../assets/scripts/features/reward/data/RewardNoticeData";
import { RewardView } from "../assets/scripts/features/reward/ui/RewardView";
import { ApplicationRedDots } from "../assets/scripts/game/app/ApplicationRedDots";
import { Protocol, type AuthenticatedGameProtocol } from "../assets/scripts/game/protocol/Protocol";
import { ProtocolRouter } from "../assets/scripts/game/protocol/ProtocolRouter";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { BaseView } from "../assets/scripts/kernel/framework/ui/BaseView";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
import { SuperContent } from "../assets/scripts/kernel/framework/ui/SuperContent";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { installUiLocale } from "./LocalizedUiFixture";

interface Delivery {
    readonly name: AuthenticatedGameProtocol;
    readonly body: object;
    readonly reply: (body: unknown) => void;
    readonly fail: (error: Error) => void;
}

const NOW_SECONDS = Date.UTC(2027, 0, 15, 15, 59, 30) / 1000;
const NEXT_DAY_SECONDS = NOW_SECONDS + 30;
const GOD_REWARDS = [{ itemId: 910200, quantity: 1 }, { itemId: 901815, quantity: 3 }, { itemId: 901814, quantity: 1 }];

function gift(giftId: number, rank: number, details: Partial<PrivilegeShopItemData>): PrivilegeShopItemData {
    return { giftId, rank, minLevel: 1, levelMet: true, active: false, permanent: false, endsAtSeconds: 0,
        expired: false, canBuy: true, rewards: [], claimedDays: 0, claimable: false, pendingSettlement: false, ...details };
}

const fast = gift(100200, 1, { minLevel: 20, levelMet: false, canBuy: false,
    productId: "privilege_gift_100200", currency: "CNY", priceMinor: 6800 });
const god = gift(100210, 3, { minLevel: 70, levelMet: false, canBuy: false, rewards: GOD_REWARDS,
    productId: "privilege_gift_100210", currency: "CNY", priceMinor: 3000 });
const experience = gift(100610, 4, { permanent: true, productId: "privilege_gift_100610", currency: "CNY", priceMinor: 3000 });
const fourStars = gift(100700, 5, { permanent: true, diamondCost: 980 });
const fiveStars = gift(100800, 6, { permanent: true, diamondCost: 1980 });
const claimable = { ...god, levelMet: true, active: true, canBuy: false, claimable: true, endsAtSeconds: NEXT_DAY_SECONDS + 6 * 86_400 };

function status(items: readonly PrivilegeShopItemData[], hasClaimableReward = false): PrivilegeShopState {
    return { roleId: "privilege-role", serverId: "dev-hao", open: true, serverTimeSeconds: NOW_SECONDS,
        catalogVersion: "gift-v103", cashCatalogVersion: "cash-v103", items, hasClaimableReward };
}

function makeCell() {
    const node = new Node("PrivilegeShopCell");
    const cell = node.addComponent(PrivilegeShopCell);
    const labels = Object.fromEntries(["nameLabel", "descriptionLabel", "actionLabel", "detailLabel", "settlementLabel",
        "ribbonLabel", "cornerLabel"]
        .map(name => {
            const label = new Node(name);
            label.addComponent(Label);
            return [name, label.addComponent(I18nText)];
        }));
    const actionButton = new Node("ActionButton").addComponent(Button);
    const actionRedDot = new Node("ActionRedDot");
    const actionDisabled = new Node("ActionDisabled");
    const actionPriceIcon = new Node("ActionPriceIcon");
    let endsAt = 0;
    let itemClick = (_index: number) => {};
    let rewardItems: readonly PrivilegeShopItemData["rewards"][number][] = [];
    Object.assign(cell, {
        countdown: {
            stop: () => { endsAt = 0; },
            startUntil: (target: number) => { endsAt = target; },
        },
        ...labels, actionButton, actionRedDot, actionDisabled, actionPriceIcon,
        productIcon: new Node().addComponent(Sprite), ribbonRed: new Node(), ribbonBlue: new Node(), permanentBadge: new Node(),
        rewardStrip: {
            configure(items: typeof rewardItems, click: (item: typeof rewardItems[number]) => void) {
                rewardItems = items;
                itemClick = index => click(items[index]);
            },
        },
    });
    cell["onEnable"]();
    return { node, cell, actionButton, actionRedDot, actionDisabled, actionPriceIcon,
        text: (name: string) => labels[name].node.getComponent(Label)!.string,
        click: () => actionButton.node.emit(Button.EventType.CLICK),
        reward: (index: number) => itemClick(index),
        preview: () => rewardItems, endsAt: () => endsAt,
    };
}

function makeView(owner: BaseView) {
    const node = new Node("PrivilegeShopView");
    node.addComponent(UITransform);
    const view = node.addComponent(PrivilegeShopView);
    const nodes = new Node("Content");
    const cells = new Map<number, ReturnType<typeof makeCell>>();
    const details: number[][] = [];
    let repaintCount = 0;
    let scrollStarts = 0;
    const centers: number[] = [];
    Object.assign(view, {
        scroll: {
            toStart: () => { scrollStarts++; },
            centerItem: (index: number) => centers.push(index),
            list: {
                node: nodes,
                setData: (items: readonly PrivilegeShopItemData[]) => {
                    repaintCount++;
                    items.forEach((item, index) => {
                        const row = cells.get(item.giftId) ?? makeCell();
                        cells.set(item.giftId, row);
                        nodes.emit(SuperContent.RENDER_ITEM, row.node, item, index);
                    });
                },
            },
        },
    });
    return { view, cells, details, centers, repaintCount: () => repaintCount, scrollStarts: () => scrollStarts, open: () => view.runOpen({
        owner, openItemInfo: (parent, id, qty) => {
            assert.equal(parent, owner);
            details.push([id, qty]);
        },
    }) };
}

/** 使用真实沙盒按钮和状态订阅；本夹具只跳过宿主的屏幕适配。 */
function makeSandbox(order: CommerceOrderData) {
    const node = new Node("CommerceSandboxView");
    const view = node.addComponent(CommerceSandboxView);
    const closeButton = new Node("CloseButton").addComponent(Button);
    const successButton = new Node("SuccessButton").addComponent(Button);
    const cancelButton = new Node("CancelButton").addComponent(Button);
    Object.assign(view, {
        bindPanelScale: () => {},
        close: () => view.runClose(),
        panel: node.addComponent(UITransform),
        closeButton, successButton, cancelButton,
        failureButton: new Node("FailureButton").addComponent(Button),
        diamondsText: new Node().addComponent(Label),
        priceText: new Node().addComponent(Label),
        orderText: new Node().addComponent(Label),
    });
    view.runOpen({ order });
    return { view, closeButton, successButton, cancelButton };
}

async function run(): Promise<void> {
    await installUiLocale();
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { value: webcrypto });
    }
    const controller = PrivilegeShopController.instance;
    const model = PrivilegeShopModel.instance;
    const commerce = CommerceController.instance;
    const requests: Delivery[] = [];
    const operations: Parameters<typeof controller.configure>[0] = {
        async deliver(name, body, received, failed) {
            requests.push({ name, body: body as object, fail: failed,
                reply: value => received({ version: 1, kind: "response", name, body: value, ok: true }) });
        },
    };
    const take = (name: AuthenticatedGameProtocol): Delivery => {
        const sent = requests.shift();
        assert(sent, "缺少预期认证操作 " + name);
        assert.equal(sent.name, name);
        return sent;
    };
    const takeStatus = () => take(Protocol.COMMERCE_PRIVILEGE_STATUS);
    const changed = () => ProtocolRouter.instance.dispatch(controller,
        { version: 1, kind: "event", name: Protocol.COMMERCE_PRIVILEGE_CHANGED, body: {} });

    const rewards = new RewardBinding({ currentRole: null, requireRoleOwner: role => assert.equal(role, "privilege-role") });
    const dots = new ApplicationRedDots(new AccountModel());
    const dotVisible = () => GlobalRedDot.instance.isVisible(GameRedDotKey.PRIVILEGE_SHOP);
    dots.setReady(true);
    const owner = new Node("PromotionShell").addComponent(BaseView);
    const fixture = makeView(owner);
    const ui = GlobalUI.instance;
    const openChild = ui.openChild;
    const open = ui.open;
    const toast = ui.toast;
    let confirm: ConfirmArgs | undefined;
    const popups: RewardArgs[] = [];
    const feedback: string[] = [];
    ui.openChild = (async (parent, ctor, args: ConfirmArgs) => {
        assert.equal(parent, owner);
        assert.equal(ctor, ConfirmView);
        confirm = args;
        return new Node().addComponent(ConfirmView);
    }) as typeof openChild;
    ui.open = (async (ctor, args: RewardArgs) => {
        assert.equal(ctor, RewardView);
        popups.push(args);
        return new Node().addComponent(RewardView);
    }) as typeof open;
    ui.toast = (message => feedback.push(String(message))) as typeof toast;

    const actualSet = globalThis.setTimeout;
    const actualClear = globalThis.clearTimeout;
    const clock = GlobalClock.instance;
    const actualNow = clock.nowSeconds;
    const timers = new Map<number, { run: () => void; delay: number }>();
    let count = 0;
    let nowSeconds = NOW_SECONDS;
    clock.nowSeconds = () => nowSeconds;
    globalThis.setTimeout = ((run: () => void, delay: number) => {
        timers.set(++count, { run, delay });
        return count;
    }) as typeof setTimeout;
    globalThis.clearTimeout = ((id: number) => timers.delete(id)) as typeof clearTimeout;
    function fire(delay: number): void {
        const entry = Array.from(timers).find(([, timer]) => timer.delay === delay);
        assert(entry, "缺少延时 " + delay);
        timers.delete(entry[0]);
        entry[1].run();
    }

    function receipt(sent: Delivery, giftId: number, revision: number, itemId: number): RewardNotice {
        const { requestId } = sent.body as { requestId: string };
        return { roleId: "privilege-role", assetRevision: revision, schemaVersion: 1, requestId, mode: "POPUP",
            receiptId: "3218f7d1-9e96-4576-b77f-000000" + giftId, items: [{ itemId, credited: 1 }] };
    }

    function deliverReceipt(sent: Delivery, giftId: number, notice: RewardNotice): void {
        sent.reply({ ...sent.body, giftId, roleId: notice.roleId, receiptId: notice.receiptId,
            assetRevision: notice.assetRevision, serverId: "dev-hao", rewards: notice });
    }

    controller.configure(operations, rewards);
    commerce.configure(operations, rewards);
    controller.initialize();
    commerce.initialize();
    owner.runOpen();
    rewards.setReady(true);
    rewards.controller.observeRevision(20);
    try {
        const initialState = status([fast, god, experience, fourStars, fiveStars]);
        commerce.refreshCatalog();
        take(Protocol.COMMERCE_CATALOG).reply({ sandboxEnabled: true, products: [], catalogVersion: "cash-v103", totalRecharge: 0 });
        controller.sync();
        takeStatus().fail(new SocketFailure("BUSY"));
        fire(500);
        const pending = takeStatus();
        changed();
        changed();
        assert.equal(requests.length, 0);
        pending.reply(initialState);
        takeStatus().reply(initialState);
        assert.deepEqual(model.items.map(item => item.giftId), [100610, 100700, 100800, 100200, 100210]);
        assert.equal(dotVisible(), false);
        fixture.open();
        const cell = (id: number) => fixture.cells.get(id)!;
        assert.equal(fixture.scrollStarts(), 1);
        assert.equal(cell(100200).text("ribbonLabel"), "限时特权");
        assert.equal(cell(100200).text("cornerLabel"), "必买");
        assert.equal(cell(100610).text("ribbonLabel"), "永久特权");
        assert.equal(cell(100210).text("cornerLabel"), "超值");
        assert.equal(cell(100800).text("ribbonLabel"), "钻石特权");
        assert.equal(cell(100700).text("cornerLabel"), "极品");
        assert.equal(cell(100200).text("actionLabel"), "Lv.20 解锁");
        assert.equal(cell(100210).text("actionLabel"), "Lv.70 解锁");
        assert.equal(cell(100610).text("actionLabel").replace("¥", ""), "30");
        assert.equal(cell(100700).text("actionLabel"), "980");
        assert.equal(cell(100800).text("actionLabel"), "1980");
        assert.equal(cell(100800).actionPriceIcon.active, true);
        assert.equal(cell(100200).actionDisabled.active, true);
        assert.equal(cell(100200).actionButton.interactable, false);
        assert.deepEqual(cell(100210).preview(), GOD_REWARDS);
        cell(100210).reward(2);
        assert.deepEqual(fixture.details, [[901814, 1]]);

        cell(100700).click();
        assert(confirm);
        assert.match(confirm.message, /980.*高级咖啡馆特权/);
        assert.equal(requests.length, 0, "扣钻必须等待确认");
        changed();
        takeStatus().reply({ ...initialState, catalogVersion: "new-gift-v103" });
        assert.equal(fixture.scrollStarts(), 1, "报价刷新保留滚动位置");
        confirm.onConfirm();
        assert.deepEqual(feedback.splice(0), ["请求未完成，请稍后重试"], "确认期间报价失效要显示反馈");
        assert.equal(requests.length, 0, "报价更新后旧确认不能扣钻");
        cell(100700).click();
        confirm.onConfirm();
        const buy = take(Protocol.COMMERCE_PRIVILEGE_BUY);
        assert.equal(requests.length, 0, "确认重复执行只发送一次");
        assert.match((buy.body as { requestId: string }).requestId, /^[\da-f-]{36}$/);
        buy.fail(new SocketFailure("DISCONNECTED"));
        controller.sync();
        const buyReplay = take(Protocol.COMMERCE_PRIVILEGE_BUY);
        assert.deepEqual(buyReplay.body, buy.body);
        const buyNotice = receipt(buyReplay, 100700, 7, 900202);
        deliverReceipt(buyReplay, 100700, buyNotice);
        const heldFour = { ...fourStars, active: true, canBuy: false };
        takeStatus().reply(status([fast, god, experience, heldFour, fiveStars]));
        assert.equal(fixture.scrollStarts(), 2, "商品重排回到完整首卡");
        assert.equal(cell(100700).text("actionLabel"), "已拥有");
        assert.equal(popups.length, 1);
        popups[0].onClosed?.();
        await new Promise<void>(resolve => setImmediate(resolve));

        changed();
        const prePurchase = status([fast, god, experience, heldFour, fiveStars]);
        takeStatus().reply({ ...prePurchase, cashCatalogVersion: "stale-cash-v103" });
        cell(100610).click();
        take(Protocol.COMMERCE_CATALOG).reply({ sandboxEnabled: true, products: [], catalogVersion: "cash-v103", totalRecharge: 0 });
        takeStatus().reply(prePurchase);
        assert.deepEqual(feedback.splice(0), ["请求未完成，请稍后重试"], "现金版本不符后要同时更新两份目录");
        assert.equal(requests.length, 0);

        cell(100610).click();
        const cashOrder: CommerceOrderData = { productId: experience.productId!, orderId: "cash-order-1", currency: "CNY",
            priceMinor: 3000, baseDiamonds: 300, status: "PENDING" };
        take(Protocol.COMMERCE_ORDER_CREATE).reply({ order: cashOrder, sandboxToken: "cash-token" });
        assert.equal(cell(100610).text("actionLabel"), "订单待结算");
        assert.equal(cell(100610).actionButton.interactable, false);
        const sandbox = makeSandbox(cashOrder);
        commerce.refreshCatalog();
        assert.equal(sandbox.successButton.interactable, false);
        take(Protocol.COMMERCE_CATALOG).fail(new Error("目录暂时无法刷新"));
        assert.equal(CommerceModel.instance.snapshot.sandboxOrder, cashOrder);
        assert.equal(commerce.canUseQuote, false);
        assert.equal(commerce.create(experience.productId!), false, "新订单仍须有效报价");
        assert.equal(sandbox.successButton.interactable, true);
        assert.equal(sandbox.cancelButton.interactable, true);
        assert.equal(sandbox.closeButton.interactable, true);
        assert.deepEqual(feedback.splice(0), ["目录暂时无法刷新"]);
        sandbox.successButton.node.emit(Button.EventType.CLICK);
        const confirmed = take(Protocol.COMMERCE_SANDBOX_CONFIRM);
        assert.deepEqual(confirmed.body, { orderId: cashOrder.orderId, sandboxToken: "cash-token", outcome: "SUCCESS" });
        const cash = { ...cashOrder, roleId: "privilege-role", serverId: "dev-hao", receiptId: "cash-1", category: "PRIVILEGE_GIFT",
            actualBaseDiamonds: 300, actualBonusDiamonds: 0, rechargeCredit: 3000, totalRecharge: 3000, assetRevision: 8 };
        confirmed.reply({ order: { ...cashOrder, status: "FULFILLED" }, receipt: cash });
        const heldExperience = { ...experience, active: true, canBuy: false };
        takeStatus().reply(status([fast, god, heldExperience, heldFour, fiveStars]));
        take(Protocol.COMMERCE_CATALOG).reply({ sandboxEnabled: true, products: [], catalogVersion: "cash-v103", totalRecharge: 3000 });
        ProtocolRouter.instance.dispatch(commerce, { version: 1, kind: "event", name: Protocol.COMMERCE_ORDER_FULFILLED, body: cash });
        assert.equal(CommerceModel.instance.snapshot.totalRecharge, 3000);
        assert.equal(cell(100610).text("actionLabel"), "已拥有");
        assert.deepEqual(feedback.splice(0), ["支付成功，特权已生效"]);

        assert.equal(commerce.create(fast.productId!), true);
        const secondOrder: CommerceOrderData = { ...cashOrder, productId: fast.productId!, orderId: "cancel-order" };
        take(Protocol.COMMERCE_ORDER_CREATE).reply({ order: secondOrder, sandboxToken: "cancel-token" });
        const cancelSandbox = makeSandbox(secondOrder);
        commerce.refreshCatalog();
        take(Protocol.COMMERCE_CATALOG).fail(new Error("目录暂时无法刷新"));
        assert.equal(cancelSandbox.closeButton.interactable, true);
        cancelSandbox.closeButton.node.emit(Button.EventType.CLICK);
        const cancelled = take(Protocol.COMMERCE_SANDBOX_CONFIRM);
        assert.deepEqual(cancelled.body, { orderId: secondOrder.orderId, sandboxToken: "cancel-token", outcome: "CANCELLED" });
        cancelled.reply({ order: { ...secondOrder, status: "CANCELLED" } });
        takeStatus().reply(status([fast, god, heldExperience, heldFour, fiveStars]));
        assert.equal(commerce.create(fast.productId!), false, "关单后仍保持新订单报价门槛关闭");

        changed();
        const activeFast = { ...fast, active: true, levelMet: true, endsAtSeconds: NEXT_DAY_SECONDS + 29 * 86_400 };
        takeStatus().reply(status([activeFast, claimable, heldExperience, heldFour, fiveStars], true));
        assert.equal(dotVisible(), true);
        assert.equal(cell(100210).actionRedDot.active, true);
        assert.equal(cell(100210).text("actionLabel"), "领取");
        assert.equal(cell(100200).text("actionLabel"), "剩余 30 天");
        assert.match(cell(100210).text("detailLabel"), /7 天.*0\/7/);
        assert.equal(PrivilegeShopDisplayUtils.nextDaySeconds(NOW_SECONDS), NEXT_DAY_SECONDS);
        nowSeconds = NEXT_DAY_SECONDS;
        fire(30_000);
        takeStatus().fail(new SocketFailure("BUSY"));
        fire(500);
        takeStatus().fail(new SocketFailure("BUSY"));
        fire(5_000);
        takeStatus().reply({ ...status([activeFast, claimable, heldExperience, heldFour, fiveStars], true),
            serverTimeSeconds: nowSeconds });
        cell(100210).click();
        cell(100210).click();
        const claim = take(Protocol.COMMERCE_PRIVILEGE_CLAIM);
        const claimNotice = receipt(claim, 100210, 9, 910201);
        rewards.controller.receive({ version: 1, kind: "event", name: Protocol.REWARD_GRANTED, body: claimNotice });
        deliverReceipt(claim, 100210, claimNotice);
        assert.equal(popups.length, 2, "神装领奖仅新增一扇通用奖励窗");
        assert.deepEqual(popups[1].items, [{ itemId: 910201, credited: 1 }], "展示服务端抽中的实际条目");
        const tomorrow = { ...claimable, claimable: false, claimedDays: 1, pendingSettlement: true };
        takeStatus().reply(status([activeFast, tomorrow, heldExperience, heldFour, fiveStars]));
        assert.equal(dotVisible(), false);
        assert.equal(cell(100210).actionRedDot.active, false);
        assert.equal(cell(100210).actionButton.interactable, false);
        assert.equal(cell(100210).text("actionLabel"), "明日可领");
        assert.match(cell(100210).text("settlementLabel"), /邮箱已满/);

        popups[1].onClosed?.();
        await new Promise<void>(resolve => setImmediate(resolve));
        assert.deepEqual(PRIVILEGE_GIFT_ART_ORDER, [100200, 100210, 100610, 100700, 100800, 100900]);
        const dragon = gift(100900, 2, {
            minLevel: 80, productId: "privilege_gift_100900", currency: "CNY", priceMinor: 3000,
            rewards: [{itemId: 900002, quantity: 300}, {itemId: 906108, quantity: 1},
                {itemId: 902023, quantity: 2}, {itemId: 902013, quantity: 1}],
        });
        const refreshDragon = (item: PrivilegeShopItemData) => {
            changed();
            takeStatus().reply({ ...status([fiveStars, item, experience]), serverTimeSeconds: nowSeconds });
        };
        fixture.view.focusGift(100900);
        refreshDragon({ ...dragon, levelMet: false, canBuy: false });
        assert.equal(fixture.centers.pop(), 2, "延迟目录按排序结果定位未解锁的圣龙商品");
        fixture.centers.length = 0;
        assert.equal(cell(100900).text("actionLabel"), "Lv.80 解锁");
        assert.deepEqual(cell(100900).preview(), dragon.rewards);
        refreshDragon(dragon);
        assert.equal(cell(100900).text("actionLabel").replace("¥", ""), "30");
        assert.equal(cell(100900).endsAt(), 0);
        nowSeconds += 123;
        const activeDragon = { ...dragon, canBuy: false, active: true, endsAtSeconds: nowSeconds + 604800 };
        const dragonNotice: RewardNotice = {
            roleId: cash.roleId, receiptId: "3218f7d1-9e96-4576-b77f-000000100900", schemaVersion: 1,
            assetRevision: 10, mode: "POPUP",
            items: dragon.rewards.map(row => ({itemId: row.itemId, credited: row.quantity})),
        };
        const paidDragon = { ...cash, productId: dragon.productId, receiptId: dragonNotice.receiptId,
            orderId: "dragon-order", assetRevision: dragonNotice.assetRevision, notice: dragonNotice };
        const feedbackBefore = feedback.length;
        rewards.controller.receive({ version: 1, kind: "event", name: Protocol.REWARD_GRANTED, body: dragonNotice });
        for (let i = 0; i < 2; i++) {
            ProtocolRouter.instance.dispatch(commerce, {
                version: 1, kind: "event", name: Protocol.COMMERCE_ORDER_FULFILLED, body: paidDragon,
            });
        }
        takeStatus().reply({ ...status([fiveStars, activeDragon, experience]), serverTimeSeconds: nowSeconds });
        take(Protocol.COMMERCE_CATALOG).reply({sandboxEnabled: true, products: [], catalogVersion: "cash-v103", totalRecharge: 6000});
        assert.equal(feedback.length, feedbackBefore, "支付奖励窗无需叠加到账文字");
        assert.equal(popups.length, 3, "发奖通知与订单重复回执只弹一次");
        assert.deepEqual(popups[2].items, dragonNotice.items);
        assert.equal(cell(100900).endsAt(), nowSeconds + 604800);
        assert.equal(cell(100900).text("actionLabel"), "生效中");
        assert.equal(cell(100900).actionButton.interactable, false);
        refreshDragon({ ...activeDragon, endsAtSeconds: 0 });
        assert.equal(timers.size, 0, "旧永久持有记录不可每五秒循环查状态");
        nowSeconds = activeDragon.endsAtSeconds - 11;
        refreshDragon(activeDragon);
        nowSeconds += 11;
        fire(11_000);
        takeStatus().reply({ ...status([{ ...dragon, expired: true }]), serverTimeSeconds: nowSeconds });
        assert.equal(cell(100900).endsAt(), 0, "到期复用时重置时钟");
        assert.equal(cell(100900).text("actionLabel").replace("¥", ""), "30", "到期恢复续购报价");
        assert.deepEqual(fixture.centers, [], "状态变化不重复执行直达操作");

        fixture.view.onDestroy();
        const repaints = fixture.repaintCount();
        assert.equal(GlobalI18n.instance.t("city.privilege"), "特权");
        changed();
        const previousRole = takeStatus();
        controller.resetSession();
        previousRole.reply(status([claimable], true));
        assert.equal(model.snapshot, null);
        assert.equal(dotVisible(), false);
        assert.equal(timers.size, 0);
        assert.equal(fixture.repaintCount(), repaints, "销毁后不再重绘");
        assert.equal(requests.length, 0);
        await installUiLocale("ja");
        assert.equal(GlobalI18n.instance.t("city.privilege"), "特権");
        assert.equal(GlobalI18n.instance.t("commerce.privilege.title"), "特権ショップ");
        assert.equal(GlobalI18n.instance.t(701814), "神装備洗練石");
    } finally {
        fixture.view.runClose();
        for (const row of fixture.cells.values()) {
            row.cell["onDestroy"]();
        }
        controller.dispose();
        commerce.dispose();
        rewards.dispose();
        dots.dispose();
        owner.runClose();
        ui.openChild = openChild;
        ui.open = open;
        ui.toast = toast;
        clock.nowSeconds = actualNow;
        globalThis.setTimeout = actualSet;
        globalThis.clearTimeout = actualClear;
    }
    console.log("特权商城：五项商品、真实现金反馈、钻石确认重放、唯一神装奖励窗、权威红点、换号与销毁通过");
}

void run().catch(error => { console.error(error); process.exitCode = 1; });
