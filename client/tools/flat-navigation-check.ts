/**
 * 用真实应用装配与导航验证平级宿主、先到命名窗、切页和换号。
 * 引擎替身只提供静态节点及可控的顶栏就绪点，不启动 Creator 或请求账号。
 */
import { strict as assert } from "node:assert";
import { AudioClip, AudioSource, Button, createdNodes, Label, Node, Prefab, resources, sys, UITransform, Widget } from "cc";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import { RoleNameView } from "../assets/scripts/features/account/ui/RoleNameView";
import { ChapterEndView } from "../assets/scripts/features/battle/ui/ChapterEndView";
import type { CityChromeOpenArgs } from "../assets/scripts/features/city/data/CityViewData";
import { GuildModel } from "../assets/scripts/features/guild/GuildModel";
import { HeroListView } from "../assets/scripts/features/hero/ui/HeroListView";
import { CityChromeShell } from "../assets/scripts/features/city/ui/CityChromeShell";
import { CityDirectoryView } from "../assets/scripts/features/home/ui/CityDirectoryView";
import { HeroInfoView } from "../assets/scripts/features/hero/ui/HeroInfoView";
import { PromotionShell } from "../assets/scripts/features/commerce/ui/PromotionShell";
import { UIStateSwitch } from "../assets/scripts/kernel/framework/ui/UIStateSwitch";
import { CityChromeView } from "../assets/scripts/features/city/ui/CityChromeView";
import { FirstSummonView } from "../assets/scripts/features/hero/ui/FirstSummonView";
import { GuildWorldBossView } from "../assets/scripts/features/guild/ui/GuildWorldBossView";
import { GuildWarView } from "../assets/scripts/features/guild/ui/GuildWarView";
import { HomeView } from "../assets/scripts/features/home/ui/HomeView";
import { PageLayers } from "../assets/scripts/game/app/PageLayers";
import { ApplicationPages } from "../assets/scripts/game/app/ApplicationPages";
import { PrefabLoader } from "../assets/scripts/kernel/framework/assets/PrefabLoader";
import { BaseView } from "../assets/scripts/kernel/framework/ui/BaseView";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../assets/scripts/kernel/framework/ui/UIRegistry";
import { UILayer } from "../assets/scripts/kernel/framework/ui/UILayer";

class Login extends BaseView {}

function child(parent: Node, name: string): Node {
    const node = new Node(name);
    node.parent = parent;
    return node;
}

function prefab(create: () => Node): Prefab {
    return Object.assign(new Prefab(), { _instantiate: create });
}

/** 只替换录制的页面内容，保留正式页的注册、宿主选择、装配和生命周期。 */
function page(ctor: new () => BaseView): Node {
    const node = new Node(ctor.name);
    Object.assign(node.addComponent(ctor), { onBind() {}, onOpen() {}, onClose() {} });
    return node;
}

async function main(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    const canvas = new Node("Canvas");
    const pageHost = child(canvas, "PageHost");
    pageHost.layer = 1 << 25;
    pageHost.addComponent(UITransform).setContentSize(640, 1280);
    const model = new AccountModel();
    const ui = GlobalUI.instance;
    const pages = new ApplicationPages({
        layers: new PageLayers(pageHost), account: { model }, inHome: () => true, showToast: () => {},
    } as ConstructorParameters<typeof ApplicationPages>[0]);
    const load = PrefabLoader.loadPrefab;
    const loadAsset = resources.load;
    const music = new AudioClip();
    Object.assign(sys, { localStorage: { getItem: () => null } });
    resources.load = (path, _type, done) => {
        assert(path.endsWith("audio/bgm-main-city"));
        done(null, music);
    };
    const login = UIRegistry.registerView(Login, {
        id: "fixture-login", prefab: "login", layer: UILayer.Page, cache: false, allowMultiple: false,
        load: async () => prefab(() => page(Login)),
    });
    const featurePrefab = prefab(() => page(FirstSummonView));
    let releaseChrome!: () => void;
    const ready = new Promise<void>(resolve => { releaseChrome = resolve; });
    let chrome!: Node;
    let navigation!: CityChromeOpenArgs;
    let guildLoading: Promise<void> | undefined;
    const flush = () => new Promise<void>(resolve => setImmediate(resolve));
    let home!: HomeView;
    let name!: Node;
    let currency!: UIStateSwitch;
    let releaseDirectory: ((value: Prefab) => void) | undefined;
    const makeHome = () => {
        const root = new Node("HomeView");
        home = root.addComponent(HomeView);
        home.backgroundRoot = child(root, "LongBackground");
        const content = home.contentRoot = child(root, "SafeContent");
        home.btnDirectory = child(content, "BtnDirectory");
        home.btnDirectory.addComponent(Button);
        child(home.btnDirectory, "Title").addComponent(Label);
        child(home.btnDirectory, "RedDotAnchor");
        home.btnMainline = child(content, "BtnMainline");
        home.btnMainline.addComponent(Button);
        home.chromePrefab = prefab(() => {
            chrome = new Node("CityChromeView");
            const bar = chrome.addComponent(CityChromeView);
            bar.avatar = child(chrome, "Avatar");
            bar.avatar.addComponent(Button);
            bar.actGroup = child(chrome, "Activities");
            bar.utilityRow = child(chrome, "UtilityRow");
            const shell = chrome.addComponent(CityChromeShell);
            shell.topBar = child(chrome, "TopBar");
            shell.bottomBar = child(chrome, "BottomBar");
            const gems = child(shell.topBar, "Gem");
            bar.gemValue = child(gems, "Value");
            bar.gemValue.addComponent(Label);
            currency = gems.addComponent(UIStateSwitch);
            currency.configure(["diamond", "experience"].map(state => ({ state, nodes: [child(gems, state)] })));
            bar.onOpen = args => { navigation = args!; };
            bar.whenReady = () => ready;
            return chrome;
        });
        return root;
    };
    PrefabLoader.loadPrefab = async path => {
        if (path.endsWith("/HomeView")) return prefab(makeHome);
        if (path.endsWith("/RoleNameView")) return prefab(() => name = page(RoleNameView));
        if (path.endsWith("/ChapterEndView")) return prefab(() => page(ChapterEndView));
        if (path.endsWith("/HeroListView")) return prefab(() => page(HeroListView));
        if (path.endsWith("/GuildWorldBossView") || path.endsWith("/GuildWarView")) {
            await guildLoading;
            return prefab(() => page(path.endsWith("/GuildWorldBossView") ? GuildWorldBossView : GuildWarView));
        }
        if (path.endsWith("/HeroInfoView")) return prefab(() => page(HeroInfoView));
        if (path.endsWith("/PromotionShell")) return prefab(() => page(PromotionShell));
        if (path.endsWith("/CityDirectoryView")) return new Promise(resolve => { releaseDirectory = resolve; });
        if (path.endsWith("/FirstSummonView")) return featurePrefab;
        throw new Error(path);
    };
    try {
        assert.deepEqual(pageHost.children.map(n => n.name), ["PageLayer", "ChromeLayer", "WindowLayer", "OverlayLayer"]);
        const [base, bars, windows, overlay] = pageHost.children;
        for (const layer of pageHost.children) {
            assert.equal(layer.layer, pageHost.layer);
            assert(layer.getComponent(UITransform));
            const widget = layer.getComponent(Widget)!;
            assert(widget.isAlignTop && widget.isAlignBottom && widget.isAlignLeft && widget.isAlignRight);
            assert.deepEqual([widget.top, widget.bottom, widget.left, widget.right], [0, 0, 0, 0]);
            assert.equal(widget.alignMode, Widget.AlignMode.ON_WINDOW_RESIZE);
        }
        const first = await ui.open(Login);
        assert.equal(first.node.parent, base);
        assert(!bars.active);
        model.replace({ busy: false, role: { id: "one", nickname: "玩家", gold: 0, diamonds: 0,
            level: 1, firstNamed: false }, error: "" });
        const opening = ui.open(HomeView);
        await new Promise<void>(resolve => setImmediate(resolve));
        assert(!ui.isOpen(HomeView) && ui.isOpen(RoleNameView), "命名窗先于主城页面就绪");
        assert(!bars.activeInHierarchy, "登录页未撤下时不露出准备中的顶底栏");
        assert.equal(name.parent, windows);
        const mask = windows.getChildByName("SharedModalLayer")!;
        assert(mask && mask.getSiblingIndex() < name.getSiblingIndex());
        releaseChrome();
        await opening;
        assert.equal(home.node.parent, base);
        assert.equal(chrome.parent, bars);
        assert(chrome.activeInHierarchy && name.activeInHierarchy && bars.getSiblingIndex() < windows.getSiblingIndex());
        ui.closeById("role-name");

        home.btnDirectory!.emit(Button.EventType.CLICK);
        await new Promise<void>(resolve => setImmediate(resolve));
        assert(releaseDirectory);
        const feature = await ui.openById("first-summon");
        releaseDirectory(prefab(() => page(CityDirectoryView)));
        await new Promise<void>(resolve => setImmediate(resolve));
        assert(!ui.isOpen(CityDirectoryView), "切到其他页面后迟到的主城目录不能遮住功能页");
        assert.equal(home.node.getComponent(AudioSource)?.clip, music);
        assert.equal(feature.node.getPathInHierarchy(), "Canvas/PageHost/PageLayer/FirstSummonView");
        assert.equal(home.node.parent, feature.node.parent);
        assert(!home.contentRoot.active && !home.backgroundRoot.active && chrome.activeInHierarchy);
        assert.equal(chrome.getChildByName("Activities")!.active, false);
        assert.equal(featurePrefab.refCount, 1, "只有真实页面根持有预制依赖");
        const result = await ui.openChild(feature, ChapterEndView);
        assert.equal(result.node.parent, windows);
        assert.equal(mask.parent, windows);
        assert(ui.back());
        assert(!result.node.isValid && home.contentRoot.active && home.backgroundRoot.active);
        assert(chrome.getChildByName("Activities")!.active);
        await ui.openById("hero-info");
        assert.equal(currency.currentState, "experience");
        assert(ui.back());
        assert.equal(currency.currentState, "diamond");
        const promotion = await ui.openChild(home, PromotionShell);
        assert.equal(promotion.node.parent, base);
        assert(!chrome.getChildByName("TopBar")!.active && chrome.getChildByName("BottomBar")!.activeInHierarchy);
        assert(!home.contentRoot.active && !chrome.getChildByName("Activities")!.active);
        ui.close(promotion);
        assert(chrome.getChildByName("TopBar")!.active && chrome.getChildByName("Activities")!.active);
        GuildModel.instance.replace({
            guild: { id: "guild-1", name: "星辰", memberCount: 1, capacity: 10 },
            levelRequired: 1, createCostDiamonds: 0, nameLimit: 10, members: [], applications: [],
            guilds: [], page: 1, hasMore: false, appliedGuildIds: [], rejoinAtSeconds: 0,
        });
        model.replace({ busy: false, error: "", role: { ...model.snapshot.role!, guildName: "星辰", level: 99, firstNamed: true } });
        for (const [ctor, enter] of [[GuildWorldBossView, navigation.actions.openWorldBoss!],
            [GuildWarView, navigation.actions.openGuildWar!]] as const) {
            enter();
            await flush();
            assert(ui.isOpen(ctor) && base.children.some(node => node.getComponent(ctor)));
            assert(!home.contentRoot.active && !mask.parent && chrome.activeInHierarchy);
            navigation.onTab("city");
            assert(!ui.isOpen(ctor) && home.contentRoot.active, ctor.name + " 应随主城签同步关闭");

            let finish!: () => void;
            guildLoading = new Promise<void>(resolve => { finish = resolve; });
            enter();
            await flush();
            assert.equal(ui.snapshot().opening, 1);
            navigation.onTab("hero");
            await flush();
            assert(ui.isOpen(HeroListView));
            finish();
            await flush();
            assert(!ui.isOpen(ctor) && ui.isOpen(HeroListView), ctor.name + " 迟到加载不能覆盖英雄页");
            navigation.onTab("city");
            assert(home.contentRoot.active && !ui.isOpen(HeroListView));
            guildLoading = undefined;
        }
        await ui.open(Login);
        assert(!bars.active && !chrome.isValid && !home.node.isValid);
        assert.equal(featurePrefab.refCount, 0);
        assert.equal(windows.children.length, 0);
        assert.equal(overlay.children.length, 0);
        assert.equal(createdNodes.filter(n => n.name === "LiveShell").length, 0);
        console.log("flat-navigation-check passed");
    } finally {
        releaseChrome();
        pages.dispose();
        GuildModel.instance.replace(null);
        login();
        PrefabLoader.loadPrefab = load;
        resources.load = loadAsset;
        canvas.destroy();
    }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
