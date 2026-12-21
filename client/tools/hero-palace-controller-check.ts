/** 离线装配真实主城会话、聊天路由与殿堂控制器。测试通道自行控制回包顺序，不连接游戏服。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { Button, Node, Sprite, UITransform } from "cc";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { CityHubView } from "../assets/scripts/features/city/ui/CityHubView";
import { CityMapLayoutUtils } from "../assets/scripts/features/city/utils/CityMapLayoutUtils";
import { RolePersonalChoiceUtils } from "../assets/scripts/features/account/utils/RolePersonalChoiceUtils";
import { BattleSpineService } from "../assets/scripts/features/battle/ui/BattleSpineService";
import { HeroPalaceSeatSlot } from "../assets/scripts/features/heropalace/ui/HeroPalaceSeatSlot";
import { HeroPalaceRewardView } from "../assets/scripts/features/heropalace/ui/HeroPalaceRewardView";
import { HeroPalaceView } from "../assets/scripts/features/heropalace/ui/HeroPalaceView";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
import { HomeView } from "../assets/scripts/features/home/ui/HomeView";
import { HomeFeatureNavigation } from "../assets/scripts/game/app/HomeFeatureNavigation";
import { CityNavigationUtils } from "../assets/scripts/game/config/CityNavigationUtils";
import { ChatController } from "../assets/scripts/features/chat/ChatController";
import { ChatModel } from "../assets/scripts/features/chat/ChatModel";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { HeroEvent } from "../assets/scripts/features/hero/utils/HeroEvent";
import { HERO_PALACE_TYPES, type HeroPalaceState } from "../assets/scripts/features/heropalace/data/HeroPalaceData";
import { HeroPalaceDisplayUtils as Display } from "../assets/scripts/features/heropalace/utils/HeroPalaceDisplayUtils";

import { AccountComposition } from "../assets/scripts/game/app/AccountComposition";
import { ApplicationModules } from "../assets/scripts/game/app/ApplicationModules";
import { DevelopmentPreview } from "../assets/scripts/game/app/DevelopmentPreview";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import { CHAT_CHANNEL_IDS, Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { installUiLocale } from "./LocalizedUiFixture";

const roleId = "palace-hero";
const originServerId = "local-1";
const role = { id: roleId, serverId: originServerId, nickname: "测试", level: 19, gold: 0, diamonds: 0 };
const seat = { roleId, rankNo: 1, name: role.nickname, power: 8_000_000, imageId: 1, headId: 1, borderId: 14, level: 20 };
const boards = HERO_PALACE_TYPES.map(palaceType => ({
    palaceType, noticeId: 180 + palaceType, seats: palaceType === 1 ? [seat] : [],
    rewards: [1005014, 1005015, 1005016].map(itemId => ({ itemId, quantity: 1 })),
}));
const status: HeroPalaceState = {
    roleId, originServerId, requiredLevel: 20, canClaim: true, canWorship: true, claimedTypes: [], worshippedTypes: [],
    servers: [{ originServerId: "local-2", boards }, { originServerId, boards }],
};
const worshipped = { ...status, canWorship: false, worshippedTypes: [1] };
const claimed = { ...worshipped, canClaim: false, claimedTypes: [1] };

interface Pending {
    name: string;
    body: { requestId?: string; palaceType?: number; originServerId?: string };
    reply(result: unknown): void;
    fail(error: unknown): void;
}
const requests: Pending[] = [];

/** 模拟当前连接的身份检查和协议交付，其他玩法静默等待，保持测试与网络隔离。 */
const deliver: AccountOperations["deliver"] = async (name, body, received, failed) => {
    if (name.startsWith("heroPalace.")) {
        requests.push({
            name, body: body as Pending["body"], fail: failed,
            reply(result) {
                const frame = { name, kind: "response", version: 1, ok: true, body: result };
                try {
                    MainSocketOptionsUtils.validateResponse(frame, roleId);
                    received(frame);
                } catch (error) {
                    failed(error);
                }
            },
        });
    }
};

function take(name: string): Pending {
    const request = requests.shift();
    assert.equal(request?.name, name);
    return request!;
}

function receipt(request: Pending, state: HeroPalaceState) {
    return { originServerId, ...request.body, roleId, receiptId: "palace-receipt", actual: { roleId },
        rankNo: request.name === Protocol.HERO_PALACE_CLAIM ? 1 : 0, assetRevision: 3, state };
}

function dot(): boolean {
    return GlobalRedDot.instance.isVisible(GameRedDotKey.HERO_PALACE);
}

/** 挂载可能同步失败，也可能换榜或关窗后才失败。只允许当前席位更新头像。 */
function checkSeatFallback(): void {
    const slot = new Node("Seat").addComponent(HeroPalaceSeatSlot);
    const face = new Node("Face");
    const border = new Node("Border");
    const stage = new Node("Stage");
    Object.assign(slot, { face, border, stage, card: new Node("Card").addComponent(Button), nickname: {}, stats: {} });
    const person = { ...seat, imageId: RolePersonalChoiceUtils.images(2, 0)[0].id };
    const service = BattleSpineService.instance;
    const mount = service.mountBattleSpine;
    const sprite = GlobalRes.setSprite;
    const callbacks: (() => void)[] = [];
    let frame = "";
    try {
        GlobalRes.setSprite = (target, source) => {
            if (target === border) {
                frame = String(source);
            }
        };
        service.mountBattleSpine = (_parent, _stem, fail) => {
            const node = new Node("Actor");
            node.parent = stage;
            callbacks.push(fail);
            if (callbacks.length === 1) {
                fail();
            }
            return { node } as ReturnType<typeof mount>;
        };
        slot.show(person);
        assert.ok(face.active);
        assert.match(frame, /1005014/);
        slot.show({ ...person, borderId: 15 });
        assert.match(frame, /1005015/);
        slot.show({ ...person, roleId: "second" });
        callbacks[0]();
        assert.ok(!face.active);
        slot.clear();
        callbacks[1]();
        assert.ok(!face.active && !border.active);
        assert.equal(stage.children.length, 0);
    } finally {
        GlobalRes.setSprite = sprite;
        service.mountBattleSpine = mount;
    }
}

/** 同一角色 ID 出现在另一原服时也不可领。膜拜次数跨服共享，永久奖励按本服独立显示。 */
function checkBoards(): void {
    const city = JSON.parse(readFileSync("client/assets/bundles/module/home/prefabs/CityHubView.prefab", "utf8"));
    const spot = city.find(node => node._name === "spot-main_hero_palace");
    assert.equal(spot._children.filter(ref => city[ref.__id__]._name === "RedDotAnchor").length, 1);
    const own = Display.server(status);
    const remote = Display.server(status, "local-2");
    assert.equal(Display.server(status, "removed"), own);
    assert.equal(own.originServerId, originServerId);
    assert.notEqual(remote, own);
    assert.deepEqual(HERO_PALACE_TYPES, [1, 2, 3, 4, 5, 6]);
    for (const type of HERO_PALACE_TYPES) {
        const board = Display.board(own, type);
        assert.equal(board.palaceType, type);
        assert.equal(Display.claimRank(claimed, own, board), type === 1 ? 1 : 0);
        assert.equal(Display.claimRank(status, remote, board), 0);
        assert.equal(Display.canWorship(status, board), type === 1);
        assert.equal(Display.hasDot(worshipped, own, board), type === 1);
        assert.equal(Display.hasDot(worshipped, remote, board), false);
        assert.equal(Display.hasDot(claimed, own, board), false);
    }
}

/** 用真实门槛和点击处理检查建筑灰阶、主城提示与功能页路由。 */
function checkEntry(): void {
    const account = new AccountModel();
    const atom = "main_hero_palace";
    const pages: string[] = [];
    const notices: string[] = [];
    const home = new Node("Home").addComponent(HomeView);
    const navigation = new HomeFeatureNavigation({
        keepOnly: () => {}, back: () => true, openById: async id => { pages.push(id); },
    }, {
        account, authorized: () => true, current: () => "remake-home",
        notice: message => home.showNotice(message), openPrayer: () => {},
    });
    const hub = new Node("City").addComponent(CityHubView);
    const spot = new Node("spot-" + atom);
    spot.parent = hub.node;
    spot.addComponent(Button);
    const icon = spot.addComponent(Sprite);
    const plate = new Node("NamePlate");
    plate.parent = spot;
    const title = plate.addComponent(Sprite);
    Object.assign(home, { closed: false });
    Object.assign(hub, {
        started: true, views: new Map([[spot.name, spot]]),
        layout: CityMapLayoutUtils.buildCityMapLayout({ main: [{ atom, x: 0, y: 0, zorder: 2 }] }, null, null),
    });
    const toast = GlobalUI.instance.toast;
    GlobalUI.instance.toast = message => { notices.push(message); };
    try {
        assert.deepEqual(CityMapLayoutUtils.cityAtomRoute(atom), { panel: atom, via: "open" });
        account.replace({ busy: false, role, error: "" });
        hub.runOpen({ onAtom: id => navigation.open(id), onMainline: () => {},
            query: { level: () => account.snapshot.role!.level, openDay: () => 0, db: CityNavigationUtils.readCityGates } });
        (hub as unknown as { bindSpots(): void }).bindSpots();
        hub.refreshLocks();
        assert.ok(icon.grayscale && title.grayscale);
        spot.emit(Button.EventType.CLICK);
        assert.match(notices[0], /20/);
        assert.deepEqual(pages, []);
        account.replace({ busy: false, role: { ...role, level: 20 }, error: "" });
        hub.refreshLocks();
        assert.ok(!icon.grayscale && !title.grayscale);
        spot.emit(Button.EventType.CLICK);
        assert.deepEqual(pages, ["hero-palace"]);
    } finally {
        navigation.dispose();
        hub.runDispose();
        GlobalUI.instance.toast = toast;
    }
}

/** 用真实主窗绑定六个页签，记录背景加载、分区按钮、奖券红点与显示期任务。 */
function checkPage(palace: ApplicationModules["heroPalace"]): void {
    const view = new Node("Palace").addComponent(HeroPalaceView);
    const button = () => new Node("Button").addComponent(Button);
    const tabs = HERO_PALACE_TYPES.map(button);
    const left = button();
    const right = button();
    const rewardDot = new Node("Claim");
    const worshipDot = new Node("Worship");
    const background = new Node("Background").addComponent(UITransform);
    const panel = new Node("Panel").addComponent(UITransform);
    panel.setContentSize(640, 900);
    const dots = HERO_PALACE_TYPES.map(() => new Node("Dot"));
    const gold = { string: "" };
    const text = { setKey() {} };
    const clock = new Set<() => void>();
    let art = "";
    let server = "";
    let renders = 0;
    let cleared = 0;
    Object.assign(view, {
        background, panel, tabs, left, right, dots, gold, rewardDot, worshipDot, selected: new Node("Selected"),
        back: button(), rules: button(), rewards: button(), ticket: new Node("Ticket"),
        title: { setKey(_key: string, id: string) { server = id; renders++; } },
        worship: { node: button().node, setDisabled() {} }, action: text, condition: text,
        seats: [1, 2, 3].map(() => ({ node: button().node, show() {}, clear() { cleared++; } })),
        schedule: (fn: () => void) => clock.add(fn), unschedule: (fn: () => void) => clock.delete(fn),
    });
    const setSprite = GlobalRes.setSprite;
    GlobalRes.setSprite = (target, source) => {
        if (target === background.node) {
            art = String(source);
        }
    };
    try {
        view.runOpen();
        assert.equal(clock.size, 1);
        take(Protocol.HERO_PALACE_STATUS).reply(status);
        assert.equal(gold.string, "30,000");
        assert.equal(server, originServerId);
        assert.ok(left.node.active && !right.node.active && rewardDot.active && worshipDot.active);
        const previousSeats = cleared;
        left.node.emit(Button.EventType.CLICK);
        assert.equal(cleared - previousSeats, 3, "切服后撤销原角色展示");
        assert.equal(server, "local-2");
        assert.ok(!left.node.active && right.node.active && !rewardDot.active && worshipDot.active);
        right.node.emit(Button.EventType.CLICK);
        const previousTabs = cleared;
        for (const type of HERO_PALACE_TYPES) {
            tabs[type - 1].node.emit(Button.EventType.CLICK);
            assert.equal(art, "maps/ui/map-bg-hero-palace-" + type);
            assert.equal(rewardDot.active, type === 1);
            assert.equal(worshipDot.active, type === 1);
        }
        assert.equal(cleared - previousTabs, 15, "火榜至全系榜五次切换各清理三个席位");
        assert.deepEqual(dots.map(dot => dot.active), [true, false, false, false, false, false]);
        assert.equal(requests.length, 0, "切榜和切服不重复联网");
        palace.refresh();
        take(Protocol.HERO_PALACE_STATUS).reply({ ...status, servers: [Display.server(status)] });
        assert.ok(!left.node.active && !right.node.active);
        palace.refresh();
        const delayed = take(Protocol.HERO_PALACE_STATUS);
        const clearedBeforeClose = cleared;
        view.runClose();
        assert.equal(clock.size, 0);
        assert.equal(cleared - clearedBeforeClose, 3, "关闭主窗时逐个清理席位");
        const beforeClose = renders;
        delayed.reply(status);
        assert.equal(renders, beforeClose, "关窗后迟到回包不接触已销毁的主界面");
    } finally {
        view.runDispose();
        GlobalRes.setSprite = setSprite;
    }
}

/** 使用真实奖励窗的绑定与关闭流程，观测回包是否仍触发已关闭窗口的刷新。 */
function watchRewardDialog() {
    const dialog = new Node("Reward").addComponent(HeroPalaceRewardView);
    const panel = new Node("Panel").addComponent(UITransform);
    panel.setContentSize(500, 600);
    let renders = 0;
    Object.assign(dialog, {
        panel, closeButton: new Node("Close").addComponent(Button), render: () => { renders++; },
    });
    dialog.runOpen({ originServerId, palaceType: 1 });
    return { dialog, renders: () => renders };
}

/** 闭窗只补读系统频道新增公告。未读满十条时，沿用服务端最新十条窗口和增量游标。 */
async function checkNotices(): Promise<void> {
    const chat = ChatController.instance;
    const system = CHAT_CHANNEL_IDS.system;
    const rows: { id: string; channel: number; serverId: string; noticeId: number }[] = [];
    const cursors: (string | undefined)[] = [];
    let world = 1;
    let reads = 0;
    const append = (noticeId: number, serverId = originServerId) => {
        rows.push({ id: String(rows.length + 1), channel: system, serverId, noticeId });
    };
    const changed = async () => {
        chat.onNotify(Protocol.CHAT_CHANGED, {});
        await wait(0);
    };
    chat.configure({
        async deliver(name, body, received) {
            const fields = body as { channel?: number; afterId?: string };
            const reply = (body: unknown) => received({ version: 1, kind: "response", ok: true, name, body });
            const unreadCount = Math.min(10, rows.length);
            if (name === Protocol.CHAT_OVERVIEW) {
                reply({ channels: [{ channel: system, available: true, unreadCount },
                    { channel: CHAT_CHANNEL_IDS.world, available: true, unreadCount: world }], conversations: [] });
            } else if (name === Protocol.CHAT_HISTORY && fields.channel === system) {
                cursors.push(fields.afterId);
                const messages = rows.slice(-10).filter(row => ChatModel.compareId(row.id, fields.afterId ?? "0") > 0);
                reply({ channel: system, messages, latestId: String(rows.length), readThroughId: "0", unreadCount,
                    scopeId: originServerId, canSend: false, hasMore: false, hasNewer: false });
            } else if (name === Protocol.CHAT_READ) {
                reads++;
            }
        },
    } as AccountOperations);
    chat.setVisible(false);
    chat.setScope(null);
    await changed();
    assert.deepEqual(cursors, [], "仅世界频道变化，无须补读系统消息");
    append(181, "local-2");
    append(187);
    await changed();
    await wait(250);
    assert.deepEqual(cursors, [undefined], "聊天窗关闭时，系统未读增长应拉取实际公告");
    assert.equal(requests.length, 0, "外服和无关公告不触发殿堂查询");
    for (const type of HERO_PALACE_TYPES) {
        append(180 + type);
        await changed();
    }
    await wait(250);
    take(Protocol.HERO_PALACE_STATUS).reply(status);
    assert.equal(ChatModel.instance.unread("system"), 8);
    assert.equal(cursors.at(-1), "7");
    assert.equal(requests.length, 0, "本服连续上榜合并为一次查询");
    world++;
    await changed();
    assert.equal(cursors.length, 7);
    chat.setScope({ channel: "system" });
    chat.setVisible(true);
    await wait(0);
    append(181);
    append(186);
    await changed();
    await wait(250);
    take(Protocol.HERO_PALACE_STATUS).reply(status);
    assert.equal(ChatModel.instance.unread("system"), 10);
    chat.setVisible(false);
    chat.setScope(null);
    const full = cursors.length;
    for (let index = 0; index < 5; index++) {
        world++;
        await changed();
    }
    await wait(1_250);
    assert.deepEqual(cursors.slice(full), ["10"], "系统未读封顶时合并探测，空增量不刷新殿堂");
    assert.equal(requests.length, 0);
    append(185);
    await changed();
    await wait(1_300);
    take(Protocol.HERO_PALACE_STATUS).reply(status);
    assert.equal(ChatModel.instance.unread("system"), 10);
    assert.equal(ChatModel.instance.read({ channel: "system" })?.latestId, "11");
    assert.equal(reads, 0, "后台补读和窗口切换都不代替玩家确认已读");
}

/** 门槛、首读、按钮守卫、断线原单恢复、跨日与换号走同一套应用生命周期。 */
async function checkSession(): Promise<void> {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { value: webcrypto });
    }
    await installUiLocale();
    await ConfigFixtureUtils.installReal();
    checkEntry();
    const account = await AccountComposition.create("ws://127.0.0.1:18080/api/v1/game/socket");
    const preview = new DevelopmentPreview(null, null, () => true);
    const modules = new ApplicationModules(account, preview, () => false, () => {}, () => {}, () => false);
    const palace = modules.heroPalace;
    const toasts: string[] = [];
    const toast = GlobalUI.instance.toast;
    const original = AccountOperations.prototype.deliver;
    AccountOperations.prototype.deliver = deliver;
    GlobalUI.instance.toast = message => { toasts.push(message); };
    const response = (name: string, level: number, revision: number) => {
        const initial = { revision, role: { ...role, level }, inventory: [], heroes: [] };
        const push = name === Protocol.STATE_CHANGED;
        account.socket.onState!({ version: 1, kind: push ? "event" : "response", name,
            ok: !push, body: push ? initial : { initial } });
    };
    try {
        GlobalClock.instance.synchronize(Date.UTC(2026, 11, 21, 15, 58));
        account.model.replace({ busy: false, error: "", role });
        response(Protocol.SESSION_LOGIN, 19, 1);
        modules.setHomeReady(true);
        palace.refresh();
        assert.equal(requests.length, 0);
        assert.equal(dot(), false);
        response(Protocol.STATE_CHANGED, 20, 2);
        modules.setHomeReady(true);
        palace.refresh();
        take(Protocol.HERO_PALACE_STATUS).reply(status);
        assert.equal(requests.length, 0, "到达 20 级后入口预读与开窗合并");
        assert.equal(dot(), true);
        palace.worship(originServerId, 2);
        palace.claim(2);
        assert.equal(requests.length, 0);
        assert.equal(toasts.at(-1), "暂无可膜拜对象");
        await installUiLocale("ja");
        checkEntry();
        palace.worship(originServerId, 2);
        assert.equal(toasts.at(-1), "崇拝できる相手がいません");
        await installUiLocale();
        checkPage(palace);
        checkSeatFallback();
        await checkNotices();

        palace.claim(1);
        const invalid = take(Protocol.HERO_PALACE_CLAIM);
        invalid.reply({ ...receipt(invalid, claimed), requestId: "other" });
        assert.equal(palace.model.state, status, "原单不匹配时不接纳回执状态");
        take(Protocol.HERO_PALACE_STATUS).reply(status);
        palace.worship(originServerId, 1);
        const interrupted = take(Protocol.HERO_PALACE_WORSHIP);
        interrupted.fail(new SocketFailure("TIMEOUT"));
        response(Protocol.SESSION_AUTHENTICATE, 20, 2);
        const retry = take(Protocol.HERO_PALACE_WORSHIP);
        assert.deepEqual(retry.body, interrupted.body);
        retry.fail(new SocketFailure("HERO_PALACE_EMPTY_BOARD"));
        take(Protocol.HERO_PALACE_STATUS).reply(status);

        palace.worship("local-2", 1);
        palace.worship(originServerId, 1);
        palace.claim(1);
        const worship = take(Protocol.HERO_PALACE_WORSHIP);
        assert.equal(worship.body.originServerId, "local-2");
        assert.ok(worship.body.requestId);
        assert.equal(requests.length, 0);
        worship.reply(receipt(worship, worshipped));
        assert.equal(palace.model.state, worshipped);
        assert.equal(dot(), true, "膜拜后仍可领券");
        palace.worship(originServerId, 1);
        palace.claim(1);
        palace.claim(1);
        const claim = take(Protocol.HERO_PALACE_CLAIM);
        assert.equal(claim.body.originServerId, undefined);
        assert.notEqual(claim.body.requestId, worship.body.requestId);
        assert.equal(requests.length, 0);
        account.socket.onDisconnected!("offline");
        claim.reply(receipt(claim, claimed));
        assert.equal(palace.model.state, worshipped, "旧连接结果不得提交");
        response(Protocol.SESSION_AUTHENTICATE, 20, 2);
        const replay = take(Protocol.HERO_PALACE_CLAIM);
        assert.deepEqual(replay.body, claim.body);
        replay.reply(receipt(replay, claimed));
        assert.equal(palace.model.state, worshipped, "重放的冻结快照不覆盖现状，等待新查询");
        take(Protocol.HERO_PALACE_STATUS).reply(claimed);
        assert.equal(dot(), false);
        palace.claim(1);
        assert.equal(requests.length, 0);

        GlobalClock.instance.synchronize(Date.UTC(2026, 11, 21, 16, 0));
        palace.tick();
        palace.tick();
        await wait(250);
        take(Protocol.HERO_PALACE_STATUS).reply({ ...claimed, worshippedTypes: [], canWorship: true });
        assert.equal(dot(), true, "上海零点重查膜拜资格");
        const star = { requestId: "star", heroId: "hero", fromStar: 9, toStar: 10, refunded: [], assetRevision: 5 };
        palace.refresh();
        const beforeStar = take(Protocol.HERO_PALACE_STATUS);
        GlobalEvent.instance.emit(HeroEvent.StarUpdated, star);
        GlobalEvent.instance.emit(HeroEvent.StarUpdated, star);
        await wait(250);
        assert.equal(requests.length, 0);
        beforeStar.reply(claimed);
        take(Protocol.HERO_PALACE_STATUS).reply(status);
        assert.equal(dot(), true, "在途查询后补读升星新席位");

        const watch = watchRewardDialog();
        const opened = watch.renders();
        palace.worship(originServerId, 1);
        const final = take(Protocol.HERO_PALACE_WORSHIP);
        assert.ok(watch.renders() > opened);
        watch.dialog.runClose();
        const beforeClose = watch.renders();
        final.reply(receipt(final, worshipped));
        assert.equal(watch.renders(), beforeClose);
        watch.dialog.runDispose();
        assert.equal(palace.model.state, worshipped, "关闭视图后控制器仍同步状态");
        palace.claim(1);
        const old = take(Protocol.HERO_PALACE_CLAIM);
        palace.invalidate();
        account.model.replace({ busy: false, role: null, error: "" });
        old.reply(receipt(old, claimed));
        await wait(250);
        assert.equal(palace.model.state, null);
        assert.equal(dot(), false);
        assert.equal(palace.busy, false);
        assert.equal(requests.length, 0);
    } finally {
        GlobalUI.instance.toast = toast;
        AccountOperations.prototype.deliver = original;
        preview.dispose();
        modules.dispose();
        account.controller.dispose();
        GlobalClock.instance.invalidate();
    }
}

checkBoards();
checkSession().then(() => console.log("英雄殿堂通过门槛、六榜、双区、红点、系统公告、升星、跨日、原单重放及会话清理检查"))
    .catch(error => {
        console.error(error);
        process.exitCode = 1;
    });
