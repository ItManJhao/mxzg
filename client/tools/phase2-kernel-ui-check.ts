/** 对照真实内核组件验证交互、显示状态和关闭后回调释放。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Button, Color, Label, Node, Sprite } from "cc";
import { strFromU8, strToU8, unzipSync } from "fflate";
import { ConfigPackageUtils } from "../assets/scripts/kernel/config/ConfigPackageUtils";
import { GlobalI18n, type I18nBootData } from "../assets/scripts/kernel/config/GlobalI18n";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { EventScope } from "../assets/scripts/kernel/framework/EventScope";
import { CountdownLabel } from "../assets/scripts/kernel/framework/ui/CountdownLabel";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { UIStateSwitch } from "../assets/scripts/kernel/framework/ui/UIStateSwitch";
import { UITabGroup } from "../assets/scripts/kernel/framework/ui/UITabGroup";
import { destructComponent } from "./CocosDestroyFixture";

function lifecycle(component: unknown): { onEnable(): void; onDisable(): void; onDestroy(): void } {
    return component as ReturnType<typeof lifecycle>;
}

/** 父级作用域在子按钮与页签已析构后清理，仍会执行其余退订。 */
function checkLateCleanup(): void {
    const tabs = new Node("tabs");
    const group = tabs.addComponent(UITabGroup);
    const child = new Node("tab");
    child.parent = tabs;
    const button = child.addComponent(Button);
    const enhanced = child.addComponent(UIButton);
    lifecycle(enhanced).onEnable();
    group.configure([{ key: "one", button }]);
    lifecycle(group).onEnable();
    const stopClick = enhanced.onClick(() => assert.fail("销毁后不应点击"));
    const stopChange = group.onChange(() => assert.fail("销毁后不应切换页签"));
    const scope = new EventScope("tab parent");
    const called: string[] = [];
    scope.add(() => { stopClick(); called.push("button"); });
    scope.add(() => { stopChange(); called.push("tabs"); });

    destructComponent(enhanced);
    destructComponent(group);
    scope.clear();
    assert.deepEqual(called, ["button", "tabs"], "子组件字段已置空，父级退订全部成功");
    assert.doesNotThrow(() => {
        stopClick();
        stopChange();
        lifecycle(enhanced).onDisable();
        lifecycle(enhanced).onDestroy();
        enhanced.setDisabled(true);
        lifecycle(group).onDisable();
        lifecycle(group).onDestroy();
    });
}

function checkUIButton(): void {
    const host = new Node("button");
    const child = new Node("child");
    child.parent = host;
    const button = host.addComponent(Button);
    const rootSprite = host.addComponent(Sprite);
    const childSprite = child.addComponent(Sprite);
    const label = child.addComponent(Label);
    label.color = new Color(2, 4, 6, 255);
    childSprite.grayscale = true;
    let interactable = true;
    Object.defineProperty(button, "interactable", {
        get: () => interactable,
        set: (value: boolean) => {
            if (interactable !== value) {
                interactable = value;
                label.color = new Color(value ? 255 : 120, 0, 0, 255);
            }
        },
    });
    Object.assign(host, { getComponentsInChildren: (type: typeof Sprite | typeof Label) =>
        [host.getComponent(type), child.getComponent(type)].filter(Boolean),
    });
    const enhanced = host.addComponent(UIButton);
    enhanced.disabledTextColor = new Color(15, 16, 17, 255);
    const hooks = lifecycle(enhanced);
    const receiver = { clicks: 0 };
    const remove = enhanced.onClick(function (this: typeof receiver) { this.clicks++; }, receiver);
    const click = () => host.emit(Button.EventType.CLICK);
    const originalPerformance = Object.getOwnPropertyDescriptor(globalThis, "performance")!;
    let now = 0;
    let sounds = 0;
    Object.defineProperty(globalThis, "performance", { configurable: true, value: { now: () => now } });
    try {
        UIButton.configureClickSound(() => { sounds++; });
        hooks.onEnable();
        click();
        now = 299;
        click();
        assert.equal(receiver.clicks, 1);
        assert.equal(sounds, 1);
        now = 300;
        click();
        assert.equal(receiver.clicks, 2);
        assert.equal(sounds, 2);

        enhanced.setDisabled(true);
        assert.equal(button.interactable, false);
        assert.equal(rootSprite.grayscale, true);
        assert.equal(childSprite.grayscale, true);
        assert.equal(label.color.r, 15);
        enhanced.setDisabled(true);
        now = 1000;
        click();
        assert.equal(receiver.clicks, 2);
        assert.equal(sounds, 2);
        enhanced.setDisabled(false);
        assert.equal(button.interactable, true);
        assert.equal(rootSprite.grayscale, false);
        assert.equal(childSprite.grayscale, true);
        assert.equal(label.color.r, 2);

        enhanced.grayTargets = [childSprite];
        enhanced.setDisabled(true);
        assert.equal(rootSprite.grayscale, false);
        enhanced.setDisabled(false);
        enhanced.playSound = false;
        enhanced.throttleMs = 0;
        click();
        click();
        assert.equal(receiver.clicks, 4);
        assert.equal(sounds, 2);
        remove();
        remove();
        click();
        assert.equal(receiver.clicks, 4);

        let afterEnable = 0;
        enhanced.onClick(() => { afterEnable++; });
        hooks.onDisable();
        click();
        assert.equal(afterEnable, 0);
        hooks.onEnable();
        click();
        assert.equal(afterEnable, 1);
        host.destroy();
        host.off = () => { assert.fail("should not unbind a destroyed node"); };
        hooks.onDestroy();
        click();
        assert.equal(afterEnable, 1);
    } finally {
        UIButton.configureClickSound(null);
        Object.defineProperty(globalThis, "performance", originalPerformance);
    }
}

/** 预制体字段已反序列化时，宿主 onOpen 可以先于页签自身的加载与启用。 */
function checkLazyUITabGroup(): void {
    const mount = () => {
        const host = new Node("lazy tabs");
        const first = new Node("first");
        const second = new Node("second");
        first.parent = host;
        second.parent = host;
        const group = Object.assign(new UITabGroup(), { node: host, initialKey: "first",
            tabs: ["first", "second"].map((key, index) => ({
                key, button: (index ? second : first).addComponent(Button), redDotAnchor: new Node(key + "-dot"),
            })) });
        const hooks = group as unknown as { onLoad(): void } & ReturnType<typeof lifecycle>;
        return { group, hooks, first, second };
    };
    const early = mount();
    const picked: string[] = [];
    const repeats: string[] = [];
    early.group.onChange(key => picked.push(key));
    early.group.onReselect = key => repeats.push(key);
    assert.equal(early.group.select("second", false), true, "onOpen 可先选中尚未加载的页签");
    early.hooks.onEnable();
    early.hooks.onLoad();
    early.first.emit(Button.EventType.CLICK);
    assert.deepEqual(picked, ["first"]);
    assert.deepEqual(repeats, [], "迟到的 onLoad 不重复登记点击");
    early.hooks.onDisable();
    early.hooks.onEnable();
    early.second.emit(Button.EventType.CLICK);
    assert.deepEqual(picked, ["first", "second"], "重新启用只恢复一次监听");
    early.hooks.onDestroy();

    const locked = mount();
    locked.group.setLocked("second", true);
    locked.hooks.onEnable();
    let lockedClicks = 0;
    locked.group.onLockedClick = () => { lockedClicks++; };
    locked.second.emit(Button.EventType.CLICK);
    assert.equal(locked.group.selectedKey, "first", "先设锁态，启用后仍保留");
    assert.equal(lockedClicks, 1);
    locked.hooks.onDestroy();

    const dotted = mount();
    const redDot = GlobalRedDot.instance;
    const original = redDot.watch;
    const paths: string[] = [];
    redDot.watch = function (path, listener) {
        paths.push(path);
        return original.call(this, path, listener);
    };
    try {
        dotted.group.bindRedDot("second", "fixture.lazy");
        assert.deepEqual(paths, [], "未启用时保留路径但不监听");
        dotted.hooks.onEnable();
        assert.deepEqual(paths, ["fixture.lazy"], "先登记的红点在启用时挂接");
    } finally {
        dotted.hooks.onDestroy();
        redDot.watch = original;
    }

    const enabled = mount();
    enabled.hooks.onEnable();
    enabled.second.emit(Button.EventType.CLICK);
    assert.equal(enabled.group.selectedKey, "second", "先启用也能自动读取序列化页签");
    enabled.hooks.onDestroy();
}

function checkUITabGroup(): void {
    const host = new Node("tabs");
    const group = host.addComponent(UITabGroup);
    const makeTab = (key: string, locked = false) => ({
        key,
        button: new Node(key).addComponent(Button),
        normalNode: new Node(key + "-normal"),
        selectedNode: new Node(key + "-selected"),
        lockNode: new Node(key + "-lock"),
        redDotAnchor: new Node(key + "-dot"),
        locked,
    });
    const first = makeTab("first");
    const second = makeTab("second");
    const locked = makeTab("locked", true);
    const enhanced = second.button.node.addComponent(UIButton);
    lifecycle(enhanced).onEnable();
    const changed: string[] = [];
    const lockedClicks: string[] = [];
    const stop = group.onChange(key => changed.push(key));
    group.onLockedClick = key => lockedClicks.push(key);

    const manager = GlobalRedDot.instance;
    const watch = manager.watch;
    const active = new Map<string, number>();
    manager.watch = function (path, listener) {
        active.set(path, (active.get(path) ?? 0) + 1);
        const detach = watch.call(manager, path, listener);
        return () => {
            active.set(path, active.get(path)! - 1);
            detach();
        };
    };

    try {
        group.configure([first, second, locked], "first");
        group.bindRedDot("first", "fixture.first");
        assert.equal(active.size, 0);
        const hooks = lifecycle(group);
        hooks.onEnable();
        const repeats: string[] = [];
        group.onReselect = key => repeats.push(key);
        first.button.node.emit(Button.EventType.CLICK);
        assert.deepEqual(repeats, ["first"]);
        assert.deepEqual(changed, []);
        assert.equal(active.get("fixture.first"), 1);
        assert.equal(first.normalNode.active, false);
        assert.equal(first.selectedNode.active, true);
        assert.equal(locked.lockNode.active, true);
        locked.button.node.emit(Button.EventType.CLICK);
        assert.deepEqual(lockedClicks, ["locked"]);
        assert.equal(group.selectedKey, "first");

        second.button.node.emit(Button.EventType.CLICK);
        assert.equal(second.selectedNode.active, true);
        assert.equal(first.selectedNode.active, false);
        assert.deepEqual(changed, ["second"]);
        assert.equal(group.select("second"), true);
        assert.deepEqual(changed, ["second"]);
        group.setLocked("second", true);
        assert.equal(second.lockNode.active, true);
        assert.equal(group.selectedKey, "first");
        assert.deepEqual(changed, ["second", "first"]);
        group.setLocked("first", true);
        assert.equal(group.selectedKey, "");
        assert.equal(group.select("locked", false), false);
        assert.deepEqual(lockedClicks, ["locked"]);

        group.bindRedDot("first", "fixture.replacement");
        assert.equal(active.get("fixture.first"), 0);
        assert.equal(active.get("fixture.replacement"), 1);
        hooks.onDisable();
        assert.equal(active.get("fixture.replacement"), 0);
        locked.button.node.emit(Button.EventType.CLICK);
        assert.deepEqual(lockedClicks, ["locked"]);
        hooks.onEnable();
        assert.equal(active.get("fixture.replacement"), 1);
        group.configure([locked, second], "second");
        assert.equal(active.get("fixture.replacement"), 0);
        group.bindRedDot("second", "fixture.detachedAnchor");
        assert.equal(active.get("fixture.detachedAnchor"), 1);
        second.redDotAnchor.destroy();
        assert.equal(active.get("fixture.detachedAnchor"), 0);
        first.button.node.emit(Button.EventType.CLICK);
        assert.deepEqual(lockedClicks, ["locked"]);
        stop();
        stop();
        group.setLocked("second", true);
        assert.deepEqual(changed, ["second", "first", ""]);
        locked.button.node.destroy();
        hooks.onDestroy();
    } finally {
        manager.watch = watch;
        lifecycle(enhanced).onDestroy();
    }
}

/** 从正式 Prefab 读取按钮映射，逐个验证隐藏分栏启用后的点击派发。 */
function checkBatch2Tabs(): void {
    const prefabs = {
        "blackmarket/BlackMarketView": ["0 1 2 3 4 5"],
        "blessingpool/BlessingPoolView": ["normal advanced"],
        "goddess/GoddessView": ["LEVEL SKILL BREAK REFINE WASH"],
        "smith/SmithView": ["equipment spirit jewel god", "1 2 3 4", "1 2 3"],
        "smith/SmithSpiritSkillView": ["1 2 3 4"],
        "trial/TrialSupportView": ["friend dispatch"],
    };
    for (const [file, expected] of Object.entries(prefabs)) {
        const [feature, name] = file.split("/");
        const rows = JSON.parse(readFileSync(`client/assets/bundles/module/${feature}/prefabs/${name}.prefab`, "utf8"));
        const groups = rows.filter(row => Array.isArray(row.tabs) && row.tabs[0]?.__type__ === "UITabItem");
        assert.deepEqual(groups.map(group => group.tabs.map(tab => tab.key).join(" ")), expected, file);
        for (const serialized of groups) {
            const buttons = serialized.tabs.map(({ key, button, locked }) => {
                const native = rows[button.__id__];
                const node = rows[native.node.__id__];
                const components = node._components.map(ref => rows[ref.__id__]);
                const transform = components.find(component => component.__type__ === "cc.UITransform");
                assert.equal(native.__type__, "cc.Button");
                assert(native._enabled && native._interactable && node._active, key + " 序列化按钮有效");
                assert(transform._contentSize.width > 0 && transform._contentSize.height > 0, key + " 具备可点热区");
                assert.equal(native.clickEvents?.length ?? 0, 0);
                const host = new Node(node._name);
                const sceneButton = host.addComponent(Button);
                if (components.some(component => "throttleMs" in component)) {
                    lifecycle(host.addComponent(UIButton)).onEnable();
                }
                return { key, button: sceneButton, locked };
            });
            assert.equal(new Set(buttons.map(({ button }) => button.node.name)).size, buttons.length);
            const group = new UITabGroup();
            const hooks = group as unknown as ReturnType<typeof lifecycle>;
            Object.assign(group, { tabs: buttons, initialKey: serialized.initialKey });
            const taps: string[] = [];
            group.onChange(key => taps.push(key));
            group.onReselect = key => taps.push(key);
            // 模拟活动/等级允许选择全部页签，实际公共控件接收 Cocos 按钮事件。
            for (const { key } of buttons) group.setLocked(key, false);
            taps.length = 0;
            hooks.onEnable();
            for (const { key, button } of buttons) {
                button.node.emit(Button.EventType.CLICK);
                assert.equal(group.selectedKey, key);
            }
            assert.deepEqual(taps, buttons.map(({ key }) => key), "每个真实页签仅派发一次选择或重选");
            hooks.onDestroy();
        }
    }
}

async function checkCountdown(): Promise<void> {
    const localeData = [
        { locale: "en", day: "[1]d", prefix: "Remaining", expired: "Expired" },
        { locale: "ja", day: "[1]日", prefix: "残り", expired: "終了" },
    ];
    const bootData = new Map<string, I18nBootData>();
    const locales = localeData.map(({ locale, day, prefix, expired }, index) => {
        const data: I18nBootData = {
            format: 1, locale, version: "fixture", rows: [
                { key: "common.countdown.days", value: day },
                { key: "fixture.prefix", value: prefix },
                { key: "fixture.expired", value: expired },
            ],
            loadingTips: [],
        };
        const bytes = strToU8(JSON.stringify(data));
        bootData.set(locale, data);
        const asset = { path: locale, version: data.version, bytes: bytes.length, crc32: ConfigPackageUtils.checksum(bytes) };
        return { locale, languageId: index + 1, label: locale, aliases: [], font: { useSystemFont: true }, boot: asset, full: asset };
    });
    const i18n = GlobalI18n.instance;
    i18n.configure({
        manifest: { format: 1, locales, fallback: ["en"] },
        regionalDefault: "en",
        readPreference: () => "",
        writePreference: () => {},
        loadBoot: async path => bootData.get(path)!,
        loadFull: async () => new Uint8Array(),
        unzip: unzipSync, encodeUtf8: strToU8, decodeUtf8: strFromU8,
    });

    const host = new Node("countdown");
    const label = host.addComponent(Label);
    const countdown = host.addComponent(CountdownLabel);
    const hooks = lifecycle(countdown);
    const schedule = new Set<() => void>();
    Object.assign(countdown, {
        schedule: (callback: () => void) => { schedule.add(callback); },
        unschedule: (callback: () => void) => { schedule.delete(callback); },
    });
    const tick = () => { for (const callback of [...schedule]) { callback(); } };
    const clock = GlobalClock.instance;
    const readClock = clock.nowSeconds;
    let now: number | null = null;
    clock.nowSeconds = () => now;
    let expires = 0;
    try {
        await i18n.initialize({ systemLocales: ["en"] });
        const target = 300000;
        countdown.startUntil(target, {
            mode: "dhms", prefixKey: "fixture.prefix", expiredKey: "fixture.expired", onExpire: () => { expires++; },
        });
        assert.equal(schedule.size, 0);
        hooks.onEnable();
        assert.equal(label.string, "Remaining --:--:--");
        assert.equal(expires, 0);
        now = target - (2 * 86400 + 3 * 3600 + 15 * 60 + 8);
        tick();
        assert.equal(label.string, "Remaining 2d 03:15:08");
        await i18n.initialize({ systemLocales: ["ja"] });
        assert.equal(label.string, "残り 2日 03:15:08");

        now = target - 5;
        tick();
        assert.equal(label.string, "残り 00:00:05");
        const staleTick = [...schedule][0];
        now = target;
        tick();
        assert.equal(label.string, "終了");
        assert.equal(expires, 1);
        assert.equal(schedule.size, 0);
        staleTick();
        assert.equal(expires, 1);
        await i18n.initialize({ systemLocales: ["en"] });
        assert.equal(label.string, "Expired");

        countdown.startUntil(target + 90001, { onExpire: () => { expires++; } });
        assert.equal(label.string, "25:00:01");
        const hiddenTick = [...schedule][0];
        hooks.onDisable();
        now += 100000;
        hiddenTick();
        await i18n.initialize({ systemLocales: ["ja"] });
        assert.equal(label.string, "25:00:01");
        assert.equal(expires, 1);
        hooks.onEnable();
        assert.equal(schedule.size, 0);
        countdown.startUntil(now + 1, { onExpire: () => { expires++; } });
        const destroyedTick = [...schedule][0];
        hooks.onDestroy();
        now += 2;
        destroyedTick();
        assert.equal(expires, 1);
        assert.equal(schedule.size, 0);
    } finally {
        hooks.onDestroy();
        clock.nowSeconds = readClock;
        i18n.reset();
    }
}

function checkUIStateSwitch(): void {
    const groups = new Node("states").addComponent(UIStateSwitch);
    const shared = new Node("shared");
    const locked = new Node("locked");
    const claimable = new Node("claimable");
    const claimed = new Node("claimed");
    groups.configure([
        { state: "locked", nodes: [locked, shared] },
        { state: "claimable", nodes: [claimable, shared] },
        { state: "claimed", nodes: [claimed] },
    ]);
    assert.deepEqual([locked.active, claimable.active, claimed.active, shared.active], [true, false, false, true]);
    assert.equal(groups.setState("claimable"), true);
    groups.initialState = "locked";
    (groups as unknown as { onLoad(): void }).onLoad();
    assert.equal(groups.currentState, "claimable");
    assert.deepEqual([locked.active, claimable.active, claimed.active, shared.active], [false, true, false, true]);
    assert.equal(groups.setState("unknown"), false);
    assert.equal(groups.currentState, "claimable");
    assert.equal(groups.setState("claimed"), true);
    assert.deepEqual([locked.active, claimable.active, claimed.active, shared.active], [false, false, true, false]);
    claimed.destroy();
    groups.setState("locked");
    groups.configure([{ state: "fresh", nodes: [shared] }]);
    assert.equal(locked.active, false);
    assert.equal(shared.active, true);
    assert.equal(groups.currentState, "fresh");
}

async function main(): Promise<void> {
    checkUIButton();
    checkLazyUITabGroup();
    checkUITabGroup();
    checkBatch2Tabs();
    checkLateCleanup();
    await checkCountdown();
    checkUIStateSwitch();
    console.log("PASS 4 inner UI components and late cleanup after simulated Cocos _destruct");
}

void main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
