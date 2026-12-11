/**
 * 酒馆快照和界面专项：验证冒险点原子提交，以及真实语种包下领取和刷新按钮的显示。
 * 使用内存状态及本地资源，不连接服务器。
 */
import type { RoleProfile } from "../assets/scripts/features/account/data/AccountModelData";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Button, Color, Label, Node, Sprite } from "cc";
import { AssetStateBinding } from "../assets/scripts/game/app/AssetStateBinding";
import { AccountApi } from "../assets/scripts/features/account/AccountApi";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { RoleController } from "../assets/scripts/features/account/RoleController";
import { BagController } from "../assets/scripts/features/bag/BagController";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { BagEvent } from "../assets/scripts/features/bag/utils/BagEvent";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { TavernDispatchModel } from "../assets/scripts/features/tavern/TavernDispatchModel";
import { TavernDispatchController } from "../assets/scripts/features/tavern/TavernDispatchController";
import { TavernDispatchView } from "../assets/scripts/features/tavern/ui/TavernDispatchView";
import type { GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { GameProtocolCodecUtils } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import type { GlobalSocket } from "../assets/scripts/kernel/network/GlobalSocket";
import { installUiLocale } from "./LocalizedUiFixture";

/** 提供合法角色身份；冒险点只在统一快照顶层出现，不混入基础角色或钱包。 */
function role(id = "tavern-owner", gold = 1): RoleProfile {
    return { id, nickname: "冒险点测试", serverId: "local-1", level: 1, gold, diamonds: 0 };
}

/** 创建可省略冒险点的完整资产夹具；普通库存仅保存与金币一致的测试道具数量。 */
function snapshot(revision: number, gold: number, tavernPoints?: unknown,
    owner = "tavern-owner"): Record<string, unknown> {
    return {
        revision,
        role: role(owner, gold),
        heroes: [],
        inventory: gold > 0 ? [{ itemId: 900102, quantity: gold }] : [],
        ...(tavernPoints === undefined ? {} : { tavernPoints }),
    };
}

/** 封装服务端提交后状态；登录与恢复帧由各专项显式指定。 */
function changed(body: unknown): GameFrame {
    return { version: 1, kind: "event", name: "state.changed", body };
}

/** 已提供的冒险点必须完整合法；旧库存保持原义，不能填补未同步扩展。 */
function checkProjection(): void {
    for (const points of [
        { schemaVersion: 1, adventureCount: 0, limit: 0 },
        { schemaVersion: 1, adventureCount: 11000, limit: 11000 },
        { schemaVersion: 1, adventureCount: 12000, limit: 11000 },
        { schemaVersion: 1, adventureCount: Number.MAX_SAFE_INTEGER, limit: Number.MAX_SAFE_INTEGER },
    ]) {
        const source = snapshot(1, 1, points);
        const before = JSON.stringify(source);
        const projected = AccountApi.readSnapshotRole(source);
        assert.deepEqual(projected.tavernPoints, points);
        assert(Object.isFrozen(projected.tavernPoints));
        assert.notEqual(projected.tavernPoints, points, "不能保留解码树的可变引用");
        assert.equal(JSON.stringify(source), before);
    }
    const old = snapshot(1, 1);
    old.inventory = [{ itemId: 900401, quantity: 7 }];
    assert.equal(AccountApi.readSnapshotRole(old).tavernPoints, undefined);
    assert.deepEqual(old.inventory, [{ itemId: 900401, quantity: 7 }], "旧库存不能被静默清空或变成点数");
    const known = { schemaVersion: 1, adventureCount: 1, limit: 11000 };
    assert.throws(() => AccountApi.readSnapshotRole({ ...old, tavernPoints: known }), /900401/);
    const invalid: unknown[] = [
        null, [], 0, "points", {},
        { adventureCount: 0, limit: 1 },
        { schemaVersion: 0, adventureCount: 0, limit: 1 },
        { schemaVersion: 2, adventureCount: 0, limit: 1 },
        { schemaVersion: "1", adventureCount: 0, limit: 1 },
        ...["adventureCount", "limit"].flatMap(key => [
            ...[-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "0", null].map(value => ({
                ...known, [key]: value,
            })),
            Object.fromEntries(Object.entries(known).filter(([field]) => field !== key)),
        ]),
    ];
    for (const value of invalid) {
        assert.throws(() => AccountApi.readSnapshotRole(snapshot(2, 99, value)));
    }
    assert.throws(() => AccountApi.readSnapshotRole(null));
    assert.throws(() => AccountApi.readSnapshotRole([]));
}

/** 唯一账号Model隔离调用方对象；缺失快照覆盖为未同步，不保存第二份当前点数。 */
function checkModelOwnership(): void {
    const account = new AccountModel();
    const points = { schemaVersion: 1 as const, adventureCount: 50, limit: 11 };
    account.replace({ busy: false, role: { ...role(), tavernPoints: points }, error: "" });
    points.adventureCount = 999;
    assert.equal(account.snapshot.role!.tavernPoints!.adventureCount, 50);
    assert(Object.isFrozen(account.snapshot.role!.tavernPoints));
    account.replace({ busy: false, role: AccountApi.readSnapshotRole(snapshot(2, 1)), error: "" });
    assert.equal(account.snapshot.role!.tavernPoints, undefined);
    account.replace({ busy: false, role: null, error: "" });
    assert.equal(account.snapshot.role, null);
}

/** 登录、推送和同版本恢复共用投影；非法扩展或重复900401不能部分更新角色/背包及通知。 */
function checkAtomicDelivery(): void {
    const account = new AccountModel();
    const inventory = new BagModel();
    const bag = new BagController(inventory);
    let commits = 0;
    let notifications = 0;
    let expectedPoints: number | undefined = 10;
    account.replace({ busy: false, role: role(), error: "" });
    bag.initialize();
    const assets = new AssetStateBinding(account, bag, new RoleController(account));
    const verify = (): void => {
        if (account.snapshot.role && inventory.snapshot.synced) {
            notifications++;
            assert.equal(account.snapshot.role.gold, inventory.quantity(900102));
            assert.equal(account.snapshot.role.tavernPoints?.adventureCount, expectedPoints);
        }
    };
    const target = {};
    const stopBag = GlobalEvent.instance.on(BagEvent.BagUpdate, target, verify);
    const stopAccount = account.subscribe(() => {
        commits++;
        verify();
    });
    try {
        const initial = snapshot(1, 1, { schemaVersion: 1, adventureCount: 10, limit: 11 });
        assert(assets.apply({ version: 1, kind: "response", name: "session.login", ok: true,
            body: { initial } }));
        assert.equal(commits, 1, "角色与点数只经同一RoleController提交一次");
        const accountBefore = account.snapshot;
        const bagBefore = inventory.snapshot;
        const notifiedBefore = notifications;
        for (const invalid of [
            snapshot(2, 99, { schemaVersion: 1, adventureCount: -1, limit: 11 }),
            snapshot(2, 99, null),
            { ...snapshot(2, 99, { schemaVersion: 1, adventureCount: 20, limit: 11 }),
                inventory: [{ itemId: 900401, quantity: 99 }] },
            { ...snapshot(2, 99, { schemaVersion: 1, adventureCount: 20, limit: 11 }),
                inventory: [{ itemId: 900102, quantity: -1 }] },
        ]) {
            assert.throws(() => assets.apply(changed(invalid)));
            assert.equal(account.snapshot, accountBefore);
            assert.equal(inventory.snapshot, bagBefore);
            assert.equal(commits, 1);
            assert.equal(notifications, notifiedBefore);
        }
        assert(!assets.apply(changed(snapshot(1, 99, { schemaVersion: 1, adventureCount: 99, limit: 11 }))));
        assert(!assets.apply(changed(snapshot(0, 99, { schemaVersion: 1, adventureCount: 99, limit: 11 }))));
        assert.equal(account.snapshot, accountBefore, "同版推送和低版快照不能覆盖当前点数");
        expectedPoints = 15;
        assert(assets.apply({ version: 1, kind: "response", name: "session.authenticate", ok: true,
            body: { initial: snapshot(1, 1, { schemaVersion: 1, adventureCount: 15, limit: 11 }) } }));
        assert.equal(account.snapshot.role!.tavernPoints!.adventureCount, 15, "同版鉴权首包重新接纳扩展");
        expectedPoints = undefined;
        assert(assets.apply(changed(snapshot(2, 2))));
        assert.equal(account.snapshot.role!.tavernPoints, undefined, "旧快照缺字段必须清除上份点数");
        expectedPoints = 30;
        assert(assets.apply(changed(snapshot(3, 3, { schemaVersion: 1, adventureCount: 30, limit: 11 }))));
        expectedPoints = undefined;
        assert(assets.apply({ version: 1, kind: "response", name: "session.authenticate", ok: true,
            body: { initial: snapshot(3, 3) } }));
        assert.equal(account.snapshot.role!.tavernPoints, undefined, "同版恢复缺扩展也不能沿用旧值");
        account.replace({ busy: false, role: null, error: "" });
        assert.equal(inventory.snapshot.synced, false);
        expectedPoints = 0;
        GlobalEvent.batchNotifications(() => {
            account.replace({ busy: false, role: role("other-owner", 0), error: "" });
            assert(assets.apply({ version: 1, kind: "response", name: "session.login", ok: true,
                body: { initial: snapshot(0, 0, { schemaVersion: 1, adventureCount: 0, limit: 0 }, "other-owner") } }));
        });
        const switched = account.snapshot;
        assert.throws(() => assets.apply(changed(snapshot(999, 999,
            { schemaVersion: 1, adventureCount: 999, limit: 11 }))));
        assert.equal(account.snapshot, switched, "旧角色高版本不能覆盖新角色点数");
    } finally {
        stopBag();
        stopAccount();
        assets.dispose();
        bag.dispose();
        GlobalEvent.instance.offTarget(target);
    }
}

/** 账号登录和当前角色读取必须使用同一Snapshot投影，缺失扩展与坏扩展不能被角色单独读取绕过。 */
async function checkAccountGateway(): Promise<void> {
    const points = { schemaVersion: 1, adventureCount: 12000, limit: 11000 };
    let current: GameFrame = { version: 1, kind: "response", name: "session.login", ok: true,
        body: { initial: snapshot(1, 1, points),
            session: { accessToken: "a".repeat(43), expiresAt: "2099-01-01T00:00:00Z" } } };
    const calls: string[] = [];
    const socket = {
        login: async () => { calls.push("session.login"); return current; },
        connect: async () => { calls.push("connect"); },
        get latestState(): GameFrame { return current; },
    } as unknown as GlobalSocket;
    const api = new AccountApi(socket);
    const login = await api.developmentLogin("player", "local-1");
    assert.deepEqual(login.role.tavernPoints, points);
    assert.deepEqual((await api.currentRole("a".repeat(43))).tavernPoints, points);
    current = changed(snapshot(2, 2));
    assert.equal((await api.currentRole("a".repeat(43))).tavernPoints, undefined);
    current = { ...current, body: snapshot(3, 99, { ...points, limit: -1 }) };
    await assert.rejects(api.currentRole("a".repeat(43)));
    current = { version: 1, kind: "response", name: "session.login", ok: true,
        body: { initial: snapshot(3, 99, { ...points, adventureCount: -1 }),
            session: { accessToken: "a".repeat(43), expiresAt: "2099-01-01T00:00:00Z" } } };
    await assert.rejects(api.developmentLogin("player", "local-1"));
    assert.deepEqual(calls, ["session.login", "connect", "connect", "connect", "session.login"]);
}

/** 读取真实按钮节点，核对两侧留白以及禁用后仍保持独立可见的四语标题。 */
async function checkTavernButtons(): Promise<void> {
    const rows = JSON.parse(readFileSync("client/assets/bundles/module/tavern/prefabs/TavernDispatchView.prefab", "utf8"));
    const binding = rows.find((row: any) => row.claimAllButton && row.refreshButton);
    const components = (node: any) => node._components.map((item: any) => rows[item.__id__]);
    const captionFor = (buttonRef: { __id__: number }, captionName: string) => {
        const buttonNode = rows[rows[buttonRef.__id__].node.__id__];
        const caption = buttonNode._children.map((child: any) => rows[child.__id__])
            .find((child: any) => child._name === captionName);
        assert(buttonNode._active && caption?._active, "按钮和文字节点必须同时显示");
        const captionComponents = components(caption);
        const label = captionComponents.find((component: any) => component.__type__ === "cc.Label");
        const translation = captionComponents.find((component: any) => component.shrink);
        const size = (node: any) => components(node).find((component: any) => component.__type__ === "cc.UITransform")._contentSize;
        const inset = (size(buttonNode).width - size(caption).width) / 2 - Math.abs(caption._lpos.x);
        assert(inset >= 14 && size(caption).height > 0, "按钮文字需在中心保留有效尺寸和两侧边距");
        assert(label._enabled && label._color.a === 255 && translation?._enabled);
        assert(!captionComponents.some((component: any) => component.__type__ === "cc.Sprite"));
        return { label, translation };
    };
    const meter = rows[rows[binding.pointsProgress.__id__].node.__id__];
    assert.equal(rows[meter._parent.__id__]._name, "CafeBanner");
    assert(meter._lpos.x > 0 && meter._lpos.y < 0, "点数条位于横幅右下");
    const claim = captionFor(binding.claimAllButton, "ClaimAllCaption");
    captionFor(binding.refreshButton, "RefreshCaption");
    assert.equal(claim.translation.langKey, "tavern.claimAll", "静态领取标题必须绑定语言键");
    const claimButton = rows[binding.claimAllButton.__id__];
    const grayTargets = claimButton.grayTargets.map((ref: any) => rows[ref.__id__]);
    assert.equal(grayTargets.length, 1, "只灰化领取按钮底图");
    assert.equal(grayTargets[0].__type__, "cc.Sprite");
    assert.equal(grayTargets[0].node.__id__, claimButton.node.__id__);

    const root = new Node("TavernButtons");
    const buttonNode = new Node("ClaimAllButton");
    buttonNode.parent = root;
    const button = buttonNode.addComponent(Button);
    const background = buttonNode.addComponent(Sprite);
    background.grayscale = false;
    const uiButton = buttonNode.addComponent(UIButton);
    uiButton.grayTargets = [background];
    uiButton.disabledTextColor = claimButton.disabledTextColor;
    const captionNode = new Node("ClaimAllCaption");
    captionNode.parent = buttonNode;
    const label = captionNode.addComponent(Label);
    const { r, g, b, a } = claim.label._color;
    label.color = new Color(r, g, b, a);
    const translation = captionNode.addComponent(I18nText);
    translation.langKey = claim.translation.langKey;
    const lifecycle = translation as unknown as { onEnable(): void; onDisable(): void };
    const refreshLabel = new Node("RefreshCaption").addComponent(Label);
    const view = Object.assign(root.addComponent(TavernDispatchView), {
        claimAllButton: uiButton, refreshLabel, refreshButton: new Node("RefreshButton").addComponent(Button),
        pointsLabel: new Node().addComponent(Label), statusLabel: new Node().addComponent(Label),
        resetLabel: new Node().addComponent(Label), refreshTicketLabel: new Node().addComponent(Label),
        pointsProgress: { progress: 0 }, tasks: { list: { setData: () => {} } },
        listStates: { setState: () => {} }, resetCountdown: { startUntil: () => {} },
    }) as unknown as { render(): void };
    const now = 1_700_000_000;
    const model = TavernDispatchModel.instance;
    const task = { taskId: "finish", configId: 1, stars: 1, durationSeconds: 60, pointCost: 1, heroLimit: 1,
        requirements: [], rewards: [], heroIds: [], endsAt: now - 1 };
    GlobalClock.instance.synchronize(now * 1000);
    try {
        for (const [locale, text, refresh] of [
            ["zh-Hans", "一键领取", "免费刷新 3"],
            ["zh-Hant", "一鍵領取", "免費更新 3"],
            ["en", "Claim All", "Free Refresh ×3"],
            ["ja", "一括受取", "無料更新 ×3"],
        ]) {
            await installUiLocale(locale);
            lifecycle.onEnable();
            for (const claimable of [false, true, false]) {
                model.commit({ roleId: "tavern-owner", assetRevision: 1, adventurePoints: 1, adventurePointLimit: 10,
                    freeRefreshes: 3, resetAt: now + 3600, refreshItemId: 0, refreshGemCost: 50, tasks: claimable ? [task] : [] });
                view.render();
                assert.equal(button.interactable, claimable, locale);
                assert.equal(background.grayscale, !claimable, locale);
                assert(captionNode.activeInHierarchy, locale);
                assert.deepEqual([label.color.r, label.color.g, label.color.b, label.color.a], [r, g, b, a], locale);
                assert.equal(label.string, text, locale);
                assert.equal(refreshLabel.string, refresh, locale);
            }
            lifecycle.onDisable();
        }
    } finally {
        lifecycle.onDisable();
        model.reset();
        GlobalClock.instance.invalidate();
        root.destroy();
    }
}

/** 点数不足保持在列表；恰好够时交给原选人窗口。 */
async function checkTavernEntry(): Promise<void> {
    await installUiLocale("ja");
    const root = new Node("TavernEntry");
    const view = root.addComponent(TavernDispatchView) as unknown as { chooseTask(id: string): void };
    const ui = GlobalUI.instance;
    const originalOpen = ui.openChild, originalToast = ui.toast;
    const opened: unknown[] = [], messages: string[] = [];
    ui.openChild = (async (_parent, _view, args) => { opened.push(args); return null; }) as typeof ui.openChild;
    ui.toast = text => messages.push(text);
    const model = TavernDispatchModel.instance;
    const ready = { taskId: "offer", configId: 1, stars: 1, durationSeconds: 60, pointCost: 2200, heroLimit: 1,
        requirements: [], rewards: [], heroIds: [], endsAt: 0 };
    const dispatch = TavernDispatchController.instance;
    const account = new AccountModel();
    let acceptedRevision = 0;
    dispatch.configure({} as AccountOperations, { restore: () => {} }, account, () => acceptedRevision);
    account.replace({ busy: false, error: "", role: { ...role(),
        tavernPoints: { schemaVersion: 1, adventureCount: 2200, limit: 11000 } } });
    const snapshot = { roleId: "tavern-owner", assetRevision: 1, adventurePoints: 2000, adventurePointLimit: 11000,
        freeRefreshes: 3, resetAt: 0, refreshItemId: 0, refreshGemCost: 50, tasks: [ready] };
    try {
        model.commit(snapshot);
        view.chooseTask("offer");
        assert.deepEqual(messages, ["喫茶店PTが足りません"]);
        assert.deepEqual(opened, []);
        acceptedRevision = 2;
        view.chooseTask("offer");
        assert.deepEqual(opened, [{ taskId: "offer" }], "较新角色点数恰好足够，开放选人");
        assert.equal(model.snapshot?.assetRevision, 1, "保留派遣报价版本");
        account.replace({ busy: false, error: "", role: { ...role("other-owner"),
            tavernPoints: { schemaVersion: 1, adventureCount: 9999, limit: 11000 } } });
        view.chooseTask("offer");
        assert.equal(opened.length, 1, "跨角色点数不能开放选人");
        assert.equal(messages.length, 2);
    } finally {
        ui.openChild = originalOpen;
        ui.toast = originalToast;
        model.reset();
        root.destroy();
    }
}

/** 执行纯客户端权威状态和按钮专项，全部检查完成才报告通过。 */
async function main(): Promise<void> {
    checkProjection();
    checkModelOwnership();
    checkAtomicDelivery();
    await checkAccountGateway();
    await checkTavernButtons();
    await checkTavernEntry();
    const javaPath = process.argv.find(value => value.startsWith("--java="))?.slice(7);
    if (javaPath) {
        const frame = GameProtocolCodecUtils.decodeGameFrame(readFileSync(javaPath));
        const body = frame.body as Record<string, unknown>;
        const state = frame.kind === "event" ? body : body.initial;
        const current = AccountApi.readSnapshotRole(state);
        assert(current.tavernPoints, "本轮Java真实帧必须携带独立冒险点");
        assert(Object.isFrozen(current.tavernPoints));
        console.log("Java冒险点真实帧互通通过：" + JSON.stringify(current.tavernPoints));
    }
    console.log("PASS authoritative tavern snapshot, atomic/session-isolated delivery, and four-locale claim and refresh captions");
}

void main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
