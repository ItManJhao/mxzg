/** 验证首充从主城提示、双档弹窗到认证批领、跨日补查和换号清理的客户端链路。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { Button, Label, Mask, Node, Prefab, Sprite, UITransform } from "cc";
import { ApplicationRedDots } from "../assets/scripts/game/app/ApplicationRedDots";
import { Protocol, type AuthenticatedGameProtocol } from "../assets/scripts/game/protocol/Protocol";
import { ProtocolRouter } from "../assets/scripts/game/protocol/ProtocolRouter";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import { CityChromeView } from "../assets/scripts/features/city/ui/CityChromeView";
import { FirstRechargeController } from "../assets/scripts/features/commerce/FirstRechargeController";
import { FirstRechargeModel } from "../assets/scripts/features/commerce/FirstRechargeModel";
import type { FirstRechargeState, FirstRechargeTierData } from "../assets/scripts/features/commerce/data/FirstRechargeData";
import { FirstRechargeView } from "../assets/scripts/features/commerce/ui/FirstRechargeView";
import { CommerceEvent } from "../assets/scripts/features/commerce/utils/CommerceEvent";
import { RewardStrip } from "../assets/scripts/features/common/ui/RewardStrip";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { SuperContent, SuperLayout } from "../assets/scripts/kernel/framework/ui/SuperContent";
import { SuperScroll } from "../assets/scripts/kernel/framework/ui/SuperScroll";
import { UIStateSwitch } from "../assets/scripts/kernel/framework/ui/UIStateSwitch";
import { UITabGroup } from "../assets/scripts/kernel/framework/ui/UITabGroup";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { installUiLocale } from "./LocalizedUiFixture";

interface Delivery {
    readonly name: AuthenticatedGameProtocol;
    readonly body: unknown;
    readonly reply: (body: unknown) => void;
    readonly fail: (error: Error) => void;
}

/** 渲染实跑 View 和公共控件，跳过依赖场景画布及道具图集的部分。 */
function makeView() {
    const view = new FirstRechargeView();
    const tabs = new UITabGroup();
    tabs.configure([1, 2].map(tierId => ({
        key: String(tierId),
        button: new Node().addComponent(Button),
        redDotAnchor: new Node(),
    })));
    const makeStateSwitch = (keys: string[]): UIStateSwitch => {
        const component = new UIStateSwitch();
        component.configure(keys.map(state => ({ state, nodes: [] })));
        return component;
    };
    const heroStates = makeStateSwitch(["1", "2"]);
    const actionStates = makeStateSwitch(["recharge", "claim", "tomorrow", "claimed"]);
    const actionNode = new Node("Action");
    const button = actionNode.addComponent(Button);
    const actionButton = actionNode.addComponent(UIButton);
    actionButton.throttleMs = 0;
    actionButton.grayTargets = [actionNode.addComponent(Sprite)];
    actionButton.playSound = false;
    actionButton["onEnable"]();

    const navigation: string[] = [];
    const closeButton = new Node("Close").addComponent(UIButton);
    const dayStates = [1, 2, 3].map(() => makeStateSwitch(["UNQUALIFIED", "LOCKED", "CLAIMABLE", "CLAIMED"]));
    Object.assign(view, {
        tabs,
        actionStates,
        actionButton,
        closeButton,
        heroStates,
        bindPanelScale() {},
        tierLabels: [new Label(), new Label()],
        progressLabel: new Label(),
        dayLabels: [new Label(), new Label(), new Label()],
        dayStates,
        rewardStrips: [{ configure() {} }, { configure() {} }, { configure() {} }],
        close() {
            navigation.push("close");
            view.runClose();
        },
    });
    return {
        tabs, heroStates, actionStates, button, navigation, dayStates,
        open: () => view.runOpen({ openRechargeShop: () => navigation.push("shop"), openItemInfo() {} }),
        close: () => view.runClose(),
        click: () => actionNode.emit(Button.EventType.CLICK),
    };
}

/** 读取实际首充 Prefab 尺寸，跑三列独立裁剪、横滚到末项及道具选择。 */
function checkRewardCardBounds(): void {
    const prefab = JSON.parse(readFileSync("client/assets/bundles/module/commerce/prefabs/FirstRechargeView.prefab", "utf8"));
    const itemPrefab = JSON.parse(readFileSync("client/assets/bundles/module/common/prefabs/BagItemView.prefab", "utf8"));
    const cellMeta = JSON.parse(readFileSync("client/assets/bundles/module/common/prefabs/BagItemView.prefab.meta", "utf8"));
    type Ref = { readonly __id__: number };
    const uiOf = (source: typeof prefab, { _components }: { _components: Ref[] }) =>
        _components.map(ref => source[ref.__id__]).find(value => value.__type__ === "cc.UITransform");
    const mount = (row: typeof prefab[number], ui = uiOf(prefab, row), parent?: Node): Node => {
        const node = new Node(row._name);
        const transform = node.addComponent(UITransform);
        transform.setContentSize(ui._contentSize.width, ui._contentSize.height);
        transform.setAnchorPoint(ui._anchorPoint.x, ui._anchorPoint.y);
        node.setPosition(row._lpos.x, row._lpos.y, 0);
        node.setScale(row._lscale.x, row._lscale.y, 1);
        if (parent) {
            node.parent = parent;
        }
        return node;
    };
    const { rewardStrips } = prefab.find(row => row.rewardStrips);
    const cardBounds = [];
    for (const [index, count] of [4, 5, 2].entries()) {
        const stripAsset = prefab[rewardStrips[index].__id__];
        assert(stripAsset.scroll, "每张奖励卡必须绑定独立的裁剪列表");
        const scrollAsset = prefab[stripAsset.scroll.__id__];
        const hostRow = prefab[scrollAsset.node.__id__];
        const cardRow = prefab[hostRow._parent.__id__];
        const contentRow = prefab[scrollAsset._content.__id__];
        const portRow = prefab[contentRow._parent.__id__];
        assert.equal(portRow._parent.__id__, scrollAsset.node.__id__);
        assert(portRow._components.some((ref: Ref) => prefab[ref.__id__].__type__ === "cc.Mask"));
        const cfg = prefab[contentRow._components[1].__id__];
        assert.equal(cfg.layoutType, SuperLayout.Horizontal);
        assert.equal(cfg.cellPrefab.__uuid__, cellMeta.uuid);
        const host = mount(hostRow);
        const port = mount(portRow, undefined, host);
        port.addComponent(Mask);
        const content = mount(contentRow, undefined, port);
        const list = content.addComponent(SuperContent);
        Object.assign(list, { layoutType: cfg.layoutType, spacingX: cfg.spacingX,
            paddingLeft: cfg.paddingLeft, paddingRight: cfg.paddingRight, paddingTop: cfg.paddingTop,
            paddingBottom: cfg.paddingBottom, virtual: cfg.virtual });
        const item = itemPrefab[itemPrefab[0].data.__id__];
        const spawnCell = () => {
            const cell = mount(item, uiOf(itemPrefab, item));
            cell.addComponent(Button);
            return cell;
        };
        const cellPrefab = Object.assign(new Prefab(), { data: spawnCell(), _instantiate: spawnCell });
        list.cellPrefab = cellPrefab;
        const scroll = host.addComponent(SuperScroll);
        scroll.content = content;
        scroll.onEnable();
        list["onEnable"]();
        const strip = host.addComponent(RewardStrip);
        Object.assign(strip, { scroll });
        Object.defineProperty(strip, "enabledInHierarchy", { value: true });
        strip["onEnable"]();
        const selected: number[] = [];
        const data = Array.from({ length: count }, (_, i) => ({ itemId: index * 10 + i + 1, quantity: 1 }));
        strip.configure(data, value => selected.push(value.itemId), (cell, value) => { cell.name = String(value!.itemId); });
        const position = scroll.getMaxScrollOffset();
        assert.equal(position.x, (count - 2) * (uiOf(itemPrefab, item)._contentSize.width + list.spacingX));
        assert.equal(position.y, 0);
        assert.equal(host.scale.x, 0.465);
        scroll.restorePosition(position);
        const last = content.children.find(node => node.active && node.name === String(data[count - 1].itemId));
        assert(last, "横滚末项必须可渲染");
        last.emit(Button.EventType.CLICK);
        assert.deepEqual(selected, [data[count - 1].itemId]);
        const viewWidth = port.getComponent(UITransform)!.width;
        const cellWidth = last.getComponent(UITransform)!.width;
        const rightEdge = content.position.x + last.position.x + cellWidth / 2;
        assert.equal(rightEdge, viewWidth / 2, "滚动末项完整落在自己的裁剪框内");
        const halfViewport = viewWidth * host.scale.x / 2;
        assert(halfViewport < uiOf(prefab, cardRow)._contentSize.width / 2);
        cardBounds.push({ left: cardRow._lpos.x - halfViewport, right: cardRow._lpos.x + halfViewport });
        strip["onDisable"]();
        scroll.onDisable();
        list["onDisable"]();
        host.destroy();
    }
    assert(cardBounds[0].right < cardBounds[1].left && cardBounds[1].right < cardBounds[2].left,
        "相邻奖励视口互不重叠");
}

function tier(tierId: number, qualified: boolean, statuses: FirstRechargeTierData["days"][number]["status"][]): FirstRechargeTierData {
    return {
        tierId,
        requiredRecharge: tierId === 1 ? 600 : 6800,
        qualified,
        qualifiedOn: qualified ? "2026-12-04" : "",
        hasClaimable: statuses.includes("CLAIMABLE"),
        days: statuses.map((status, index) => ({ day: index + 1, status, rewards: [{ itemId: 1, quantity: tierId }] })),
    };
}

async function run(): Promise<void> {
    checkRewardCardBounds();
    await installUiLocale();
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { value: webcrypto });
    }
    const controller = FirstRechargeController.instance;
    const model = FirstRechargeModel.instance;
    const requests: Delivery[] = [];
    controller.configure({
        async deliver(name, body, received, failed) {
            requests.push({
                name, body,
                reply: data => received({ version: 1, kind: "response", name, body: data, ok: true }),
                fail: failed,
            });
        },
    });
    const take = (name: AuthenticatedGameProtocol): Delivery => {
        const request = requests.shift();
        assert(request);
        assert.equal(request.name, name);
        return request;
    };
    const takeStatus = () => take(Protocol.COMMERCE_FIRST_RECHARGE_STATUS);
    const changed = () => ProtocolRouter.instance.dispatch(controller, {
        version: 1, kind: "event", name: Protocol.COMMERCE_FIRST_RECHARGE_CHANGED, body: {},
    });
    const dots = new ApplicationRedDots(new AccountModel());
    dots.setReady(true);
    const chrome = new CityChromeView();
    const rail = new Node("ActivityFirstRecharge");
    chrome.firstRechargeButton = rail;
    const stopRail = GlobalEvent.instance.on(CommerceEvent.FirstRechargeUpdated,
        () => chrome.setFirstRechargeVisible(model.entryVisible));
    const dotVisible = () => GlobalRedDot.instance.isVisible(GameRedDotKey.FIRST_RECHARGE);
    const toasts: string[] = [];
    const stopToast = GlobalUI.instance.bindNotice(text => toasts.push(text));
    const realOpen = GlobalUI.instance.open;
    let rewardOpenCount = 0;
    GlobalUI.instance.open = async () => {
        rewardOpenCount++;
        throw new Error("首充回执不得打开额外窗口");
    };

    const realSetTimeout = globalThis.setTimeout;
    const realClearTimeout = globalThis.clearTimeout;
    const clock = GlobalClock.instance;
    const realNowSeconds = clock.nowSeconds;
    let nowSeconds = 1_800_000_000;
    clock.nowSeconds = () => nowSeconds;
    let timerId = 0;
    const timers = new Map<number, { run: () => void; delay: number }>();
    globalThis.setTimeout = ((callback: () => void, delay: number) => {
        const id = ++timerId;
        timers.set(id, { run: callback, delay });
        return id;
    }) as typeof setTimeout;
    globalThis.clearTimeout = ((id: number) => timers.delete(id)) as typeof clearTimeout;
    const fireTimer = (id: number) => {
        const timer = timers.get(id);
        assert(timer);
        timers.delete(id);
        timer.run();
    };

    const unqualified: FirstRechargeState = {
        roleId: "first-role", serverId: "dev-hao", unlocked: true, completed: false, totalRecharge: 0, nextUnlockAtMs: 0,
        tiers: [tier(1, false, ["LOCKED", "LOCKED", "LOCKED"]), tier(2, false, ["LOCKED", "LOCKED", "LOCKED"])],
    };
    const claimable: FirstRechargeState = {
        ...unqualified, totalRecharge: 6800, nextUnlockAtMs: (nowSeconds + 30) * 1000,
        tiers: [tier(1, true, ["CLAIMED", "CLAIMED", "CLAIMED"]), tier(2, true, ["CLAIMABLE", "LOCKED", "LOCKED"])],
    };
    const waiting: FirstRechargeState = {
        ...claimable,
        tiers: [claimable.tiers[0], tier(2, true, ["CLAIMED", "LOCKED", "LOCKED"])],
    };
    const completed: FirstRechargeState = {
        ...waiting, completed: true, nextUnlockAtMs: 0,
        tiers: [waiting.tiers[0], tier(2, true, ["CLAIMED", "CLAIMED", "CLAIMED"])],
    };
    const view = makeView();

    controller.initialize();
    try {
        controller.sync();
        takeStatus().fail(new SocketFailure("BUSY"));
        assert.equal(rail.active, false);
        assert.equal(timers.size, 1);
        const [loginRetryId, loginRetry] = [...timers][0];
        assert(loginRetry.delay > 0);
        fireTimer(loginRetryId);
        const login = takeStatus();
        changed();
        changed();
        assert.equal(requests.length, 0);
        login.reply(unqualified);
        takeStatus().reply(unqualified);
        assert.equal(requests.length, 0);
        assert.equal(rail.active, true);
        assert.equal(dotVisible(), false);

        view.open();
        assert.equal(view.tabs.selectedKey, "1");
        assert.equal(view.actionStates.currentState, "recharge");
        assert.equal(view.heroStates.currentState, "1");
        assert.deepEqual(view.dayStates.map(card => card.currentState), ["UNQUALIFIED", "UNQUALIFIED", "UNQUALIFIED"]);
        assert(view.tabs.select("2"));
        assert.equal(view.tabs.selectedKey, "2");
        assert.equal(view.heroStates.currentState, "2");
        view.click();
        view.click();
        assert.deepEqual(view.navigation, ["close", "shop"]);
        assert.equal(requests.length, 0);

        changed();
        takeStatus().reply(claimable);
        assert.equal(dotVisible(), true);
        const [scheduledUnlockId] = [...timers][0];
        changed();
        takeStatus().fail(new SocketFailure("BUSY"));
        assert.equal(timers.size, 2);
        assert(timers.has(scheduledUnlockId));
        const [busyRetryId] = [...timers].find(([id]) => id !== scheduledUnlockId)!;
        fireTimer(busyRetryId);
        takeStatus().fail(new SocketFailure("BUSY"));
        assert.deepEqual([...timers.keys()], [scheduledUnlockId]);
        view.open();
        assert.equal(view.tabs.selectedKey, "2");
        assert.equal(view.actionStates.currentState, "claim");
        assert.deepEqual(view.dayStates.map(card => card.currentState), ["CLAIMABLE", "LOCKED", "LOCKED"]);
        assert.deepEqual(view.tabs.tabs.map(tab => tab.redDotAnchor!.active), [false, true]);
        assert(view.tabs.select("1"));
        assert.equal(view.actionStates.currentState, "claimed");
        assert.deepEqual(view.dayStates.map(card => card.currentState), ["CLAIMED", "CLAIMED", "CLAIMED"]);
        assert.equal(view.button.interactable, false);
        assert(view.tabs.select("2"));
        view.click();
        view.click();
        const original = take(Protocol.COMMERCE_FIRST_RECHARGE_CLAIM);
        const body = original.body as { tierId: number; requestId: string };
        assert.equal(body.tierId, 2);
        assert.match(body.requestId, /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
        assert.equal(requests.length, 0);
        original.fail(new SocketFailure("DISCONNECTED"));
        assert.equal(view.button.interactable, false);
        controller.sync();
        const replay = take(Protocol.COMMERCE_FIRST_RECHARGE_CLAIM);
        assert.deepEqual(replay.body, original.body);
        changed();
        replay.reply({ requestId: body.requestId, claimedDays: [1], rewardNotice: { receiptId: "test-receipt" } });
        assert.equal(model.snapshot, claimable);
        assert.deepEqual(toasts, []);
        assert.equal(rewardOpenCount, 0);
        takeStatus().reply(waiting);
        assert.equal(view.actionStates.currentState, "tomorrow");
        assert.deepEqual(view.dayStates.map(card => card.currentState), ["CLAIMED", "LOCKED", "LOCKED"]);
        assert.deepEqual(view.tabs.tabs.map(tab => tab.redDotAnchor!.active), [false, false]);
        assert.equal(view.button.interactable, false);
        assert.equal(dotVisible(), false);
        assert.equal(requests.length, 0);
        assert.equal(timers.size, 1);

        const [firstTimerId, firstTimer] = [...timers][0];
        assert.equal(firstTimer.delay, 30_000);
        nowSeconds += 86_430;
        fireTimer(firstTimerId);
        takeStatus().reply(waiting);
        assert.equal(requests.length, 0);
        assert.equal(timers.size, 1);
        const [overdueUnlockId, overdueUnlock] = [...timers][0];
        assert(overdueUnlock.delay > 0);
        fireTimer(overdueUnlockId);
        takeStatus().reply({ ...waiting, nextUnlockAtMs: 0, tiers: [waiting.tiers[0], tier(2, true, ["CLAIMED", "CLAIMABLE", "CLAIMABLE"])] });
        assert.equal(view.actionStates.currentState, "claim");
        view.click();
        const finalClaim = take(Protocol.COMMERCE_FIRST_RECHARGE_CLAIM);
        assert.notDeepEqual(finalClaim.body, original.body);
        finalClaim.reply({ claimedDays: [2, 3] });
        takeStatus().reply(completed);
        assert.equal(rail.active, false);
        assert.deepEqual(view.navigation, ["close", "shop", "close"]);
        assert.equal(timers.size, 0);
        assert.equal(dotVisible(), false);

        controller.resetSession();
        controller.sync();
        takeStatus().fail(new SocketFailure("BUSY"));
        assert.equal(timers.size, 1);
        controller.resetSession();
        assert.equal(timers.size, 0);
        controller.sync();
        takeStatus().reply({ ...claimable, roleId: "second-role", nextUnlockAtMs: (nowSeconds + 30) * 1000 });
        assert.equal(controller.claim(2), true);
        const oldRole = take(Protocol.COMMERCE_FIRST_RECHARGE_CLAIM);
        assert.notDeepEqual(oldRole.body, original.body);
        changed();
        controller.resetSession();
        assert.equal(controller.busy, false);
        assert.equal(model.snapshot, null);
        assert.equal(rail.active, false);
        assert.equal(dotVisible(), false);
        assert.equal(timers.size, 0);
        oldRole.reply({ requestId: "old-request" });
        assert.equal(requests.length, 0);
        controller.sync();
        const newRole = { ...unqualified, roleId: "third-role" };
        takeStatus().reply(newRole);
        assert.equal(model.snapshot, newRole);
        assert.equal(rail.active, true);
        assert.equal(requests.length, 0);
    } finally {
        view.close();
        controller.dispose();
        dots.dispose();
        stopRail();
        stopToast();
        GlobalUI.instance.open = realOpen;
        clock.nowSeconds = realNowSeconds;
        globalThis.setTimeout = realSetTimeout;
        globalThis.clearTimeout = realClearTimeout;
    }
    console.log("首充双档、商城跳转、BUSY 补查、批领重放、跨日刷新、主城显隐与换号通过");
}

void run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
