/** 离线验证星盘与真实账号、主阵、升星、背包及底栏红点的协作。仅接管认证出口以控制回包次序。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { Button, Label, Node, UITransform } from "cc";
import { HeroListView } from "../assets/scripts/features/hero/ui/HeroListView";
import { HeroAstrolabeNodeView } from "../assets/scripts/features/astrolabe/ui/HeroAstrolabeNodeView";
import { HeroAstrolabeUnlockView } from "../assets/scripts/features/astrolabe/ui/HeroAstrolabeUnlockView";
import { ASTROLABE } from "../assets/scripts/features/astrolabe/data/HeroAstrolabeTable";
import { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { HeroAstrolabeController } from "../assets/scripts/features/astrolabe/HeroAstrolabeController";
import type { HeroAstrolabeState } from "../assets/scripts/features/astrolabe/data/HeroAstrolabeData";
import { HeroAstrolabeDisplayUtils as Display } from "../assets/scripts/features/astrolabe/utils/HeroAstrolabeDisplayUtils";
import { HeroAstrolabeEvent } from "../assets/scripts/features/astrolabe/utils/HeroAstrolabeEvent";
import { BagChoiceUtils } from "../assets/scripts/features/bag/utils/BagChoiceUtils";
import { BagItemCatalog } from "../assets/scripts/features/bag/utils/BagItemCatalog";
import { BAG_CHOICE_OPTIONS } from "../assets/scripts/features/bag/data/BagChoiceOptionTable";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { FormationSaveModel } from "../assets/scripts/features/hero/FormationSaveModel";
import { FormationEvent } from "../assets/scripts/features/hero/utils/FormationEvent";
import { HeroEvent } from "../assets/scripts/features/hero/utils/HeroEvent";
import { AccountComposition } from "../assets/scripts/game/app/AccountComposition";
import { ApplicationModules } from "../assets/scripts/game/app/ApplicationModules";
import { DevelopmentPreview } from "../assets/scripts/game/app/DevelopmentPreview";
import { HomeFeatureNavigation } from "../assets/scripts/game/app/HomeFeatureNavigation";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { installUiLocale } from "./LocalizedUiFixture";

const role = { id: "astro", serverId: "local-1", nickname: "测试", level: 29, gold: 0, diamonds: 0 };
const initial: HeroAstrolabeState = {
    roleId: role.id, requiredLevel: 30, currentMainStar: 60, maxStar: 65,
    active: false, activeElements: [], litNodes: [],
    canDrawElement: true, canActivate: false, canLight: false,
};
const opened = { ...initial, activeElements: [1, 2, 3, 4, 5], active: true, canDrawElement: false, canLight: true };
const controller = HeroAstrolabeController.instance;
const state = () => controller.model.state;
const dot = () => GlobalRedDot.instance.isVisible(GameRedDotKey.HERO_ASTROLABE);

interface Pending {
    name: string;
    body: { requestId?: string; nodeIndex?: number; skillId?: number };
    reply(result: unknown): void;
    fail(error: unknown): void;
}

const requests: Pending[] = [];
const deliver: AccountOperations["deliver"] = async (name, body, receive, fail) => {
    if (name.startsWith("astrolabe.")) {
        requests.push({
            name, body: body as Pending["body"], fail,
            reply(result) {
                const frame = { name, kind: "response", version: 1, ok: true, body: result };
                try {
                    MainSocketOptionsUtils.validateResponse(frame, role.id);
                    receive(frame);
                } catch (error) {
                    fail(error);
                }
            },
        });
    }
};

function take(protocol: string): Pending {
    const pending = requests.shift();
    assert.equal(pending?.name, protocol);
    assert.equal(requests.length, 0, "防连点及多事件轻读应合并为一笔");
    return pending!;
}

function receipt(pending: Pending, next: HeroAstrolabeState, operation: string, drawnElement = 0) {
    return { ...pending.body, operation, drawnElement, receiptId: "receipt", roleId: role.id, state: next,
        actual: { roleId: role.id }, assetRevision: 6 };
}

function lit(count: number): HeroAstrolabeState {
    const litNodes = ASTROLABE.nodes.slice(0, count).map(({ nodeIndex, skillIds }) =>
        ({ nodeIndex, skillId: skillIds[2] ?? 0 }));
    return { ...opened, litNodes, maxStar: 84 };
}

/** 后端使用索引，不能按选项数组下标预览材料。 */
function checkChoice(): void {
    for (const [box, group, optionIndex, itemId, quantity] of [
        [905215, 5, 71, 908002, 2],
        [905312, 13, 143, 908003, 5], [905312, 13, 144, 908002, 5],
        [905323, 21, 167, 908002, 3], [905323, 21, 168, 908003, 1],
    ]) {
        const option = BAG_CHOICE_OPTIONS[group]?.find(row => row.optionIndex === optionIndex);
        assert.deepEqual(option, { optionIndex, itemId, quantity });
        const preview = BagChoiceUtils.options(box).find(row => row.optionIndex === optionIndex);
        const face = BagItemCatalog.face(itemId, quantity);
        assert.deepEqual([preview?.quantity, preview?.name, preview?.icon], [quantity, face.title, face.icon]);
    }
}

function checkPages(): void {
    for (let slot = 1; slot <= 15; slot++) {
        assert.equal(Display.nodeIndex(1, slot), slot);
        assert.equal(Display.nodeIndex(2, slot), slot + 15);
    }
    assert.equal(Display.pageHint(lit(14), 1), true);
    assert.equal(Display.pageHint(lit(14), 2), false);
    assert.equal(Display.pageHint(lit(15), 1), false);
    assert.equal(Display.pageHint(lit(15), 2), true);
    assert.equal(Display.pageHint({ ...lit(27), canLight: false }, 2), false);
}

const button = () => new Node("Button").addComponent(Button);

/** 真实名册窗口仅替换滚动数据出口。按钮由等级事件刷新，预读未抵达时点击意图不叠加。 */
function openHeroList() {
    const view = new Node("List").addComponent(HeroListView);
    const entry = button();
    const red = new Node("RedDot");
    red.parent = entry.node;
    const dragon = button();
    new Node("RedDot").parent = dragon.node;
    Object.assign(view, {
        astrolabeButton: entry, dragonTab: dragon, btnHero: button(), catalogTab: button(), fashionShopButton: button(),
        evolutionCatalogButton: button(), elemButtons: Array.from({ length: 6 }, button),
        catalogElements: Array.from({ length: 5 }, button), catalogSelection: Array.from({ length: 5 }, () => new Node()),
        rosterSelection: Array.from({ length: 6 }, () => new Node()), capacityLabel: new Node().addComponent(Label),
        emptyLabel: new Node().addComponent(Label),
        heroScroll: { validateBindings() {}, list: { node: new Node("List"), setData() {} } },
    });
    let opens = 0;
    const navigation = new HomeFeatureNavigation(GlobalUI.instance, {
        current: () => "hero", authorized: () => true, notice() {}, openPrayer() {},
        openAstrolabe: owner => {
            assert.equal(owner, view);
            opens++;
        },
    });
    // HeroInfoView.goBack 通过 openById("hero") 无参重建列表，必须仍能打开星盘。
    view.runOpen();
    return { view, navigation, button: entry.node, red, opens: () => opens };
}

/** 驱动真实解锁窗的按钮、结算监听和动画调度，关窗后确保动画和迟到回执都被解绑。 */
function openUnlock() {
    const view = new Node("Unlock").addComponent(HeroAstrolabeUnlockView);
    const panel = new Node("Panel").addComponent(UITransform);
    panel.setContentSize(580, 860);
    const actionButton = button();
    new Node("RedDot").parent = actionButton.node;
    const text = { setKey() {} };
    const animations = new Set<() => void>();
    Object.assign(view, {
        panel, backButton: button(), rulesButton: button(), actionButton,
        chords: new Node(), amount: new Node().addComponent(Label), cost: new Node(),
        actionText: text, bonusText: text, strategy: text,
        schedule: (tick: () => void) => animations.add(tick), unscheduleAllCallbacks: () => animations.clear(),
    });
    view.runOpen();
    return { view, button: actionButton.node, animations };
}

/** 用真实点亮按钮提交后关窗重开，新窗口只同步快照，不得被上次的回执关闭。 */
function openPoint(index: number) {
    const view = new Node("Point").addComponent(HeroAstrolabeNodeView);
    const panel = new Node("Panel").addComponent(UITransform);
    panel.setContentSize(580, 600);
    const action = button();
    const text = { setKey() {} };
    let closed = 0;
    Object.assign(view, {
        panel, closeButton: button(), actionButton: { node: action.node, setDisabled() {} },
        indexText: text, threshold: { ...text, getComponent: () => new Label() }, benefit: text, actionText: text,
        hint: { ...text, node: new Node() }, close: () => { closed++; },
    });
    view.runOpen({ nodeIndex: index });
    return { view, action: action.node, closed: () => closed };
}

/** 显式提交原单，重复点击不产生新请求，结算事件的元素顺序采用服务端抽取结果。 */
function checkWrites(): void {
    const drawn: number[] = [];
    const off = GlobalEvent.instance.on(HeroAstrolabeEvent.Settled, drawn, receipt => {
        assert.equal(state(), receipt.state);
        if (receipt.operation === "DRAW_ELEMENT") {
            drawn.push(receipt.drawnElement);
        }
    });
    const order = [2, 5, 4, 1, 3];
    for (let i = 0; i < order.length; i++) {
        assert.equal(controller.activate(), undefined);
        const unlock = i < 2 ? openUnlock() : null;
        const id = unlock ? undefined : controller.drawElement();
        unlock?.button.emit(Button.EventType.CLICK);
        assert.equal(controller.drawElement(), undefined);
        const draw = take(Protocol.ASTROLABE_DRAW_ELEMENT);
        assert.ok(draw.body.requestId);
        if (!unlock) {
            assert.equal(id, draw.body.requestId);
        }
        if (i === 1) {
            unlock!.view.runDispose();
        }
        const reopened = i === 1 ? openUnlock() : null;
        const next = { ...initial, canDrawElement: i < 4, canActivate: i === 4, activeElements: order.slice(0, i + 1) };
        draw.reply(receipt(draw, next, "DRAW_ELEMENT", order[i]));
        assert.equal(dot(), true);
        if (i === 0) {
            assert.equal(unlock!.animations.size, 1);
            unlock!.view.runClose();
            assert.equal(GlobalEvent.instance.targetListenerCount(unlock!.view), 0);
            unlock!.button.emit(Button.EventType.CLICK);
            assert.equal(requests.length, 0);
            unlock!.view.runDispose();
            assert.equal(unlock!.animations.size, 0);
        }
        if (reopened) {
            assert.equal(reopened.animations.size, 0, "重开后只更新抽取结果，不播放旧窗口的动画");
            reopened.view.runDispose();
        }
    }
    off();
    assert.deepEqual(drawn, order);
    assert.equal(controller.drawElement(), undefined);
    const activateId = controller.activate();
    assert.equal(controller.activate(), undefined);
    const activate = take(Protocol.ASTROLABE_ACTIVATE);
    assert.equal(activate.body.requestId, activateId);
    activate.reply(receipt(activate, opened, "ACTIVATE"));
    assert.equal(dot(), true);
    controller.resetNodes();
    controller.light(2, 0);
    assert.equal(requests.length, 0, "禁止空盘重置及跳点");
    for (const index of [1, 2]) {
        const point = openPoint(index);
        point.action.emit(Button.EventType.CLICK);
        point.action.emit(Button.EventType.CLICK);
        const light = take(Protocol.ASTROLABE_LIGHT);
        assert.deepEqual(light.body, { requestId: light.body.requestId, nodeIndex: index, skillId: 0 });
        if (index === 1) {
            point.view.runDispose();
        }
        const next = index === 1 ? openPoint(1) : point;
        light.reply(receipt(light, lit(index), "LIGHT"));
        assert.equal(next.closed(), index === 1 ? 0 : 1, "点亮成功仅关闭提交本单的原窗");
        next.view.runDispose();
    }
    const requestId = controller.light(3, 13);
    assert.equal(controller.light(3, 14), undefined);
    const skill = take(Protocol.ASTROLABE_LIGHT);
    assert.deepEqual(skill.body, { requestId, nodeIndex: 3, skillId: 13 });
    skill.reply(receipt(skill, lit(3), "LIGHT"));
    const resetId = controller.resetNodes();
    assert.equal(controller.resetNodes(), undefined);
    const reset = take(Protocol.ASTROLABE_RESET);
    assert.equal(reset.body.requestId, resetId);
    reset.reply(receipt(reset, opened, "RESET"));
    assert.equal(state(), opened);
}

/** 真实应用装配中控制登录、跨级、重连与换号的时机。 */
async function checkSession(): Promise<void> {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { value: webcrypto });
    }
    await installUiLocale();
    await ConfigFixtureUtils.installReal();
    checkChoice();
    const account = await AccountComposition.create("ws://127.0.0.1:18080/api/v1/game/socket");
    const preview = new DevelopmentPreview(null, null, () => true);
    const modules = new ApplicationModules(account, preview, () => false, () => {}, () => {}, () => false);
    const original = AccountOperations.prototype.deliver;
    const toast = GlobalUI.instance.toast;
    const errors: string[] = [];
    GlobalUI.instance.toast = value => { errors.push(value); };
    AccountOperations.prototype.deliver = deliver;
    let revision = 0;
    const response = (name: string, level = 30, inventory: {itemId: number; quantity: number}[] = []) => {
        const initial = { revision: ++revision, role: { ...role, level }, inventory, heroes: [] };
        const event = name === Protocol.STATE_CHANGED;
        account.socket.onState!({ version: 1, kind: event ? "event" : "response", name,
            ok: !event, body: event ? initial : { initial } });
    };
    try {
        account.model.replace({ busy: false, error: "", role });
        response(Protocol.SESSION_LOGIN, 29);
        modules.setHomeReady(true);
        const list = openHeroList();
        assert.equal(list.button.active, false);
        controller.refresh();
        await wait(230);
        assert.equal(controller.enabled, false);
        assert.equal(dot(), false);
        assert.equal(requests.length, 0);
        response(Protocol.STATE_CHANGED);
        modules.setHomeReady(true);
        controller.refresh();
        controller.refresh();
        assert.equal(controller.enabled, true);
        assert.equal(list.button.active, true);
        list.button.emit(Button.EventType.CLICK);
        list.button.emit(Button.EventType.CLICK);
        assert.equal(list.opens(), 0);
        assert.equal(requests.length, 0);
        await wait(230);
        take(Protocol.ASTROLABE_STATUS).reply(initial);
        assert.equal(list.opens(), 1);
        assert.equal(list.red.active, true);
        assert.equal(dot(), true);
        list.button.emit(Button.EventType.CLICK);
        assert.equal(list.opens(), 2, "详情返回无参名册，已有快照仍可直接进星盘");
        list.navigation.dispose();
        list.button.emit(Button.EventType.CLICK);
        assert.equal(list.opens(), 2, "场景清理后不能被旧入口接管");
        list.view.runClose();
        list.view.runDispose();
        assert.equal(GlobalEvent.instance.targetListenerCount(list.view), 0);
        assert.equal(GlobalRedDot.instance.isVisible(GameRedDotKey.HERO), true);
        controller.drawElement();
        const wrong = take(Protocol.ASTROLABE_DRAW_ELEMENT);
        wrong.reply({ ...receipt(wrong, opened, "DRAW_ELEMENT", 2), requestId: "other" });
        assert.equal(state(), initial, "非本次原单不能交付");
        assert.equal(errors.length, 1);
        errors.length = 0;
        await wait(230);
        take(Protocol.ASTROLABE_STATUS).reply(initial);
        checkWrites();
        assert.deepEqual(errors, []);

        const firstReplies: string[] = [];
        const stop = GlobalEvent.instance.on(HeroAstrolabeEvent.Settled, firstReplies, r => firstReplies.push(r.requestId));
        controller.light(1, 0);
        const saturated = take(Protocol.ASTROLABE_LIGHT);
        saturated.fail(new SocketFailure("BUSY"));
        controller.light(1, 0);
        assert.equal(requests.length, 0);
        await wait(230);
        const resent = take(Protocol.ASTROLABE_LIGHT);
        assert.deepEqual(resent.body, saturated.body);
        resent.reply(receipt(resent, lit(1), "LIGHT"));
        assert.deepEqual(firstReplies, [saturated.body.requestId], "通道忙后首次成功仍需驱动关窗表现");
        stop();

        response(Protocol.STATE_CHANGED, 30, [{ itemId: 908002, quantity: 5 }]);
        response(Protocol.STATE_CHANGED, 30, [{ itemId: 908002, quantity: 10 }]);
        await wait(230);
        take(Protocol.ASTROLABE_STATUS).reply(opened);
        response(Protocol.STATE_CHANGED);
        await wait(230);
        const stale = take(Protocol.ASTROLABE_STATUS);
        GlobalEvent.instance.emit(HeroEvent.StarUpdated, {
            requestId: "star", heroId: "hero", fromStar: 8, toStar: 9, refunded: [], assetRevision: 7,
        });
        await wait(230);
        stale.reply(opened);
        take(Protocol.ASTROLABE_STATUS).reply(opened);

        FormationSaveModel.instance.replace({ busy: true, savedVersion: 4 });
        GlobalEvent.instance.emit(FormationEvent.SaveChanged, { revision: 1 });
        GlobalEvent.instance.emit(HeroEvent.StarUpdated, undefined);
        response(Protocol.STATE_CHANGED, 30, [{ itemId: 900101, quantity: 5 }]);
        await wait(230);
        assert.equal(requests.length, 0, "保存尚未提交或无关材料不发包");
        FormationSaveModel.instance.replace({ busy: false, savedVersion: 4 });
        GlobalEvent.instance.emit(FormationEvent.SaveChanged, { revision: 2 });
        await wait(230);
        take(Protocol.ASTROLABE_STATUS).reply(lit(2));

        const effects: unknown[] = [];
        const unbind = GlobalEvent.instance.on(HeroAstrolabeEvent.Settled, effects, value => effects.push(value));
        controller.light(3, 13);
        const lost = take(Protocol.ASTROLABE_LIGHT);
        lost.fail(new SocketFailure("TIMEOUT"));
        controller.light(3, 14);
        assert.equal(requests.length, 0);
        response(Protocol.SESSION_AUTHENTICATE);
        await wait(230);
        const retry = take(Protocol.ASTROLABE_LIGHT);
        retry.fail(new SocketFailure("BUSY"));
        await wait(230);
        const replay = take(Protocol.ASTROLABE_LIGHT);
        assert.deepEqual(replay.body, lost.body);
        lost.reply(receipt(lost, lit(3), "LIGHT"));
        assert.equal(controller.busy, true);
        replay.reply(receipt(replay, lit(3), "LIGHT"));
        assert.equal(state()?.litNodes.length, 2, "重放原回执不能覆盖当前状态");
        assert.deepEqual(effects, [], "重放不重复执行窗口表现");
        unbind();
        take(Protocol.ASTROLABE_STATUS).reply({ ...lit(3), canLight: false });
        assert.equal(dot(), false);

        controller.resetNodes();
        const old = take(Protocol.ASTROLABE_RESET);
        controller.refresh();
        account.model.replace({ busy: false, role: null, error: "" });
        old.reply(receipt(old, opened, "RESET"));
        await wait(230);
        assert.equal(state(), null);
        assert.equal(dot(), false);
        assert.equal(controller.busy, false);
        assert.equal(requests.length, 0);
    } finally {
        GlobalUI.instance.toast = toast;
        AccountOperations.prototype.deliver = original;
        preview.dispose();
        modules.dispose();
        account.controller.dispose();
    }
}

checkPages();
checkSession().then(() => console.log("星盘通过跨级、抽取、开盘、点亮、重置、原单重放、红点、自动补读、换号和自选箱预览检查"))
    .catch(error => {
        console.error(error);
        process.exitCode = 1;
    });
