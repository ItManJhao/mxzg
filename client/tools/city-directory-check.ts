/** 玩法目录离线专项。读取真实语言包、门槛和 Prefab，验证主城红点、弹窗准入及既有导航。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Button, Label, Node, Prefab, Sprite, SpriteFrame, UITransform } from "cc";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { QuestViewArgs } from "../assets/scripts/features/quest/data/QuestViewData";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { MagicCubeEvent } from "../assets/scripts/features/magiccube/utils/MagicCubeEvent";
import { TimeTempleEvent } from "../assets/scripts/features/timetemple/utils/TimeTempleEvent";
import { CITY_DIRECTORY, type CityDirectoryEntry } from "../assets/scripts/features/home/data/CityDirectoryData";
import { CityDirectoryBinding } from "../assets/scripts/features/home/ui/CityDirectoryBinding";
import { CityDirectoryCell } from "../assets/scripts/features/home/ui/CityDirectoryCell";
import { CityDirectoryView } from "../assets/scripts/features/home/ui/CityDirectoryView";
import { BlackMarketModel } from "../assets/scripts/features/blackmarket/BlackMarketModel";
import { BlackMarketController } from "../assets/scripts/features/blackmarket/BlackMarketController";
import { FloatingIslandsController } from "../assets/scripts/features/floating/FloatingIslandsController";
import { TimeTowerController } from "../assets/scripts/features/timetower/TimeTowerController";
import { HadesController } from "../assets/scripts/features/hades/HadesController";
import { HeroGodEquipmentController } from "../assets/scripts/features/hero/HeroGodEquipmentController";
import { RuinsController } from "../assets/scripts/features/ruins/RuinsController";
import { AncientBattlefieldView } from "../assets/scripts/features/ruins/ui/AncientBattlefieldView";
import { CityDirectoryUtils } from "../assets/scripts/features/home/utils/CityDirectoryUtils";
import { HomeFeatureNavigation } from "../assets/scripts/game/app/HomeFeatureNavigation";
import { GlobalConfig } from "../assets/scripts/game/config/GlobalConfig";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { PrefabLoader } from "../assets/scripts/kernel/framework/assets/PrefabLoader";
import { BaseView } from "../assets/scripts/kernel/framework/ui/BaseView";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { RedDotBinding } from "../assets/scripts/kernel/framework/ui/RedDotBinding";
import { SuperContent } from "../assets/scripts/kernel/framework/ui/SuperContent";
import { UIRegistry } from "../assets/scripts/kernel/framework/ui/UIRegistry";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { installUiLocale } from "./LocalizedUiFixture";

const pages = {
    main_summon: "first-summon", main_hero_make: "hero-creation", main_prophet_tree: "prophet-tree",
    main_hero_palace: "hero-palace", main_blessingpool: "blessing-pool", main_altar: "altar", smith: "smith",
    main_shop: "market", main_black_market: "black-market", main_pub_task: "tavern-dispatch",
    main_pvp: "arena", main_fantasy_tower: "tower", main_rank: "ranking", "video-hall": "video-hall",
    "ancient-battlefield": "ancient-battlefield", main_hero_pernute: "time-temple", main_magic_cube: "magic-cube",
};

function checkPrefab(): void {
    const spec = UIRegistry.viewSpecOf(CityDirectoryView)!;
    const read = (file: string) => JSON.parse(readFileSync("client/assets/" + file, "utf8"));
    assert.equal(spec.hostId, "remake-modal");
    assert.equal(spec.allowMultiple, false);
    const data = read(spec.prefab + ".prefab");
    const component = data.find(row => row.entriesScroll);
    const panelUuid = read("bundles/module/common/prefabs/CommonPanel2.prefab.meta").uuid;
    assert.equal(data.filter(row => row.asset?.__uuid__ === panelUuid).length, 1);
    assert.deepEqual(data.filter(row => row.__type__ === "CCPropertyOverrideInfo").map(row => row.propertyPath[0]).sort(),
        ["_contentSize", "langKey"], "只覆写母版尺寸和标题");
    assert(data.some(row => row.propertyPath?.[0] === "closeButton" && row.targetInfo));
    const list = data.find(row => row.cellPrefab);
    const cellPath = "bundles/module/home/prefabs/CityDirectoryCell.prefab";
    const cell = read(cellPath);
    assert.equal(list.cellPrefab.__uuid__, read(cellPath + ".meta").uuid);
    for (const doc of [data, cell]) {
        JSON.stringify(doc, (name, value) => {
            if (name === "__id__") {
                assert(doc[value], "目录 Prefab 引用越界 " + value);
            }
            return value;
        });
    }
    const cellSize = cell.find(row => row.__type__ === "cc.UITransform")._contentSize;
    const port = data[data[list.node.__id__]._parent.__id__];
    const size = data[port._components[0].__id__]._contentSize;
    assert(list.columns * cellSize.width + (list.columns - 1) * list.spacingX + list.paddingLeft + list.paddingRight <= size.width);
    const rows = Math.ceil(CITY_DIRECTORY.length / list.columns);
    assert(rows * cellSize.height + (rows - 1) * list.spacingY + list.paddingTop + list.paddingBottom <= size.height);
    assert.equal(new Set(CITY_DIRECTORY.map(entry => component.icons[entry.icon].__uuid__)).size, 17);
    const cube = read("bundles/module/home/ui/main-city_icon-main_magic_cube.png.meta");
    assert.equal(component.icons[16].__uuid__, cube.uuid + "@f9941");
    assert(cell.some(row => row._name === "RedDotAnchor"));
}

function checkAccess(): void {
    assert.deepEqual(CITY_DIRECTORY.map(entry => entry.id), Object.keys(pages));
    for (const entry of CITY_DIRECTORY) {
        const gate = ProjectConfigStore.instance.requireConfig(GlobalConfig.OpenCondition, entry.gateId);
        assert(CityDirectoryUtils.access(entry, gate.level).open, entry.id);
        const locked = CityDirectoryUtils.access(entry, gate.level - 1);
        assert(!locked.open && locked.status.includes(String(gate.level)) && locked.hint.includes(String(gate.level)));
    }
    const item = CITY_DIRECTORY[0];
    const gate = ProjectConfigStore.instance.requireConfig(GlobalConfig.OpenCondition, item.gateId);
    const original = ProjectConfigStore.instance.getConfig;
    try {
        ProjectConfigStore.instance.getConfig = (() => ({ ...gate, open_server_day: 3 })) as typeof original;
        const early = CityDirectoryUtils.access(item, 20, 2);
        assert(!early.open && early.hint.includes("3") && early.status.includes("3"));
        assert(CityDirectoryUtils.access(item, 20, 3).open);
    } finally {
        ProjectConfigStore.instance.getConfig = original;
    }
}

function child(parent: Node, name: string): Node {
    const node = new Node(name);
    node.parent = parent;
    node.addComponent(UITransform).setContentSize(64, 64);
    return node;
}

async function checkDirectory(): Promise<void> {
    const owner = new Node("Home").addComponent(BaseView);
    const button = child(owner.node, "BtnDirectory");
    const title = child(button, "Title").addComponent(Label);
    const anchor = child(button, "RedDotAnchor");
    const account = new AccountModel();
    const setLevel = (level: number) => account.replace({ busy: false, error: "", role: {
        id: "test", nickname: "test", level, gold: 0, diamonds: 0,
    } });
    const history: string[] = [];
    const toast: string[] = [];
    const opened = new Map<string, any>();
    let current = "remake-home";
    let smithTab: string | undefined;
    let quest: QuestViewArgs | undefined;
    const flow = new HomeFeatureNavigation({
        keepOnly() {}, back: () => true,
        openById: async (id, args) => {
            history.push(id);
            opened.set(id, args);
            if (id === "smith") {
                smithTab = (args as { tab?: string }).tab;
            }
            if (id === "quest") {
                quest = args as QuestViewArgs;
            }
        },
    }, { account, authorized: () => true, current: () => current, notice: text => {
        if (text) { toast.push(text); }
    }, openPrayer() {}, openMagicCube() { history.push("magic-cube"); }, openTimeTemple(args) {
        history.push(args.tab === "rollback" ? "time-temple-rollback" : "time-temple");
    } });
    const ui = GlobalUI.instance;
    const original = { openChild: ui.openChild, toast: ui.toast };
    const dots = GlobalRedDot.instance;
    const load = PrefabLoader.loadPrefab;
    RedDotBinding.configurePrefab("bundles/module/common/prefabs/RedDot");
    PrefabLoader.loadPrefab = async () => Object.assign(new Prefab(), { _instantiate: () => new Node("RedDot") });
    const flush = () => new Promise<void>(resolve => setImmediate(resolve));
    const select = new Node("Grid");
    const cell = child(select, "Cell").addComponent(CityDirectoryCell);
    const caption = child(cell.node, "Title").addComponent(Label);
    const icon = child(cell.node, "Icon").addComponent(Sprite);
    const marker = child(cell.node, "RedDotAnchor");
    Object.assign(cell, { icon, title: caption, backdrop: cell.node.addComponent(Sprite), redDotAnchor: marker,
        status: child(cell.node, "Status").addComponent(Label), lock: child(cell.node, "Lock") });
    let directory: CityDirectoryView | null = null;
    const icons = CITY_DIRECTORY.map(() => Object.assign(new SpriteFrame(), { originalSize: { width: 72, height: 80 } }));
    let items: readonly CityDirectoryEntry[] = [];
    let focused = CITY_DIRECTORY[3];
    let rendered = 0;
    const refresh = () => {
        rendered++;
        select.emit(SuperContent.RENDER_ITEM, cell.node, focused);
    };
    const list = { node: select, refresh, setData: (rows: readonly CityDirectoryEntry[]) => { items = rows; refresh(); } };
    const openView = () => {
        const view = new Node("CityDirectoryView").addComponent(CityDirectoryView);
        Object.assign(view, { closeButton: child(view.node, "Close").addComponent(Button),
            panel: child(view.node, "Panel").getComponent(UITransform), entriesScroll: { list }, icons,
            close: () => {
                history.push("close");
                view.runDispose();
                view.node.destroy();
                directory = null;
            },
        });
        return view;
    };
    ui.openChild = (async (parent, view, args) => {
        assert.equal(parent, owner);
        assert.equal(view, CityDirectoryView);
        directory ??= openView();
        directory.runOpen(args);
        return directory;
    }) as typeof ui.openChild;
    ui.toast = text => { toast.push(text); };
    setLevel(1);
    const binding = new CityDirectoryBinding(owner, button, {
        level: () => account.snapshot.role?.level ?? 0, openFeature: id => flow.open(id),
    });
    try {
        assert.equal(title.string, "玩法目录");
        const open = () => button.emit(Button.EventType.CLICK);
        const click = () => select.emit(SuperContent.SELECT_ITEM, focused);
        dots.setMany({ [GameRedDotKey.HERO_PALACE]: true, [GameRedDotKey.RANKING]: true, [GameRedDotKey.MAIL]: true });
        open();
        open();
        assert.deepEqual(items, CITY_DIRECTORY);
        assert(icon.grayscale);
        click();
        assert.deepEqual(history, []);
        assert.deepEqual(toast, ["角色达到 20 级开启英雄殿堂"]);
        await flush();
        assert(!anchor.getChildByName("RedDot") && !marker.getChildByName("RedDot"));
        setLevel(20);
        const beforeUpgrade = rendered;
        binding.refresh();
        assert.equal(rendered - beforeUpgrade, 1, "同一目录重复打开只订阅一次等级刷新");
        await flush();
        assert(!icon.grayscale && marker.getChildByName("RedDot")?.active && anchor.getChildByName("RedDot")?.active);
        dots.set(GameRedDotKey.HERO_PALACE, false);
        assert(!marker.getChildByName("RedDot")?.active && anchor.getChildByName("RedDot")?.active);
        dots.set(GameRedDotKey.RANKING, false);
        assert(!anchor.getChildByName("RedDot")?.active, "无关邮件红点不能点亮目录");
        dots.set(GameRedDotKey.SUMMON_NORMAL, true);
        assert(anchor.getChildByName("RedDot")?.active);
        dots.reset();
        assert(!anchor.getChildByName("RedDot")?.active);
        for (const entry of CITY_DIRECTORY) {
            if (!entry.redDot) {
                continue;
            }
            const gate = ProjectConfigStore.instance.requireConfig(GlobalConfig.OpenCondition, entry.gateId);
            setLevel(gate.level - 1);
            binding.refresh();
            dots.set(entry.redDot, true);
            assert(!anchor.getChildByName("RedDot")?.active, entry.id + " 未开放时不能参与聚合");
            setLevel(gate.level);
            binding.refresh();
            assert(anchor.getChildByName("RedDot")?.active, entry.id + " 达级后应立即点亮");
            dots.reset();
        }
        for (const [index, entry] of CITY_DIRECTORY.entries()) {
            const gate = ProjectConfigStore.instance.requireConfig(GlobalConfig.OpenCondition, entry.gateId);
            setLevel(gate.level);
            binding.refresh();
            focused = entry;
            if (index > 0) { open(); }
            refresh();
            assert.equal(caption.string, GlobalI18n.instance.t(entry.titleKey));
            assert.equal(icon.spriteFrame, icons[entry.icon]);
            click();
            click();
            assert.deepEqual(history.splice(0), ["close", pages[entry.id]], "先关目录再导航，关窗后重复点击无效");
        }
        // 角色等级不变，世界等级变化也必须刷新锁态，同时拦住关闭与二次导航。
        open();
        HeroRosterModel.instance.replace({ status: "ready", heroes: [], godEquipment: { worldLevel: 0 } } as any);
        binding.refresh();
        click();
        assert(icon.grayscale && history.length === 0);
        assert.equal(toast.at(-1), GlobalI18n.instance.t("socket.failure.MAGIC_CUBE_LOCKED"));
        HeroRosterModel.instance.replace({ status: "ready", heroes: [], godEquipment: { worldLevel: 1 } } as any);
        binding.refresh();
        assert(!icon.grayscale);
        click();
        GlobalEvent.instance.emit(MagicCubeEvent.STALL, undefined);
        assert.deepEqual(history.splice(0), ["close", "magic-cube", "black-market"]);
        focused = CITY_DIRECTORY.find(entry => entry.id === "ancient-battlefield")!;
        setLevel(49);
        open();
        refresh();
        click();
        assert(icon.grayscale && history.length === 0);
        assert.match(toast.at(-1)!, /50/);
        HeroRosterModel.instance.replace({ status: "ready", heroes: [], godEquipment: { worldLevel: 0 } } as any);
        setLevel(50);
        binding.refresh();
        assert(icon.grayscale);
        flow.open(focused.id);
        assert(!history.length, "世界等级未到不能直达");
        HeroRosterModel.instance.replace({ status: "ready", heroes: [], godEquipment: { worldLevel: 1 } } as any);
        binding.refresh();
        assert(!icon.grayscale);
        click();
        assert.deepEqual(history.splice(0), ["close", "ancient-battlefield"]);
        checkAncientCards();
        HeroRosterModel.instance.replace({ status: "ready", heroes: [],
            godEquipment: { worldLevel: 1, requiredWorldLevel: 1, requiredRoleLevel: 70 } } as any);
        HeroGodEquipmentController.instance.configure({} as any, HeroRosterModel.instance, account, () => 1, () => {});
        HadesController.instance.configure({} as any, account, {} as any);
        FloatingIslandsController.instance.configure({} as any, account);
        FloatingIslandsController.instance.initialize();
        TimeTowerController.instance.configure({} as any, account);
        TimeTowerController.instance.initialize();
        const ruins = RuinsController.instance;
        for (const level of [50, 69, 70, 84, 85, 94, 95, 139, 140]) {
            setLevel(level);
            ruins.openShelter();
            opened.get("shelter").backToHall();
            assert.deepEqual(history.splice(0), ["shelter", "ancient-battlefield"]);
            ruins.openRuins();
            if (level >= 70) {
                ruins.openAncient();
            }
            assert.deepEqual(history.splice(0), level >= 70 ? ["ruins", "ancient-battlefield"] : []);
            const parent = opened.get("ancient-battlefield");
            assert.equal(parent.floatingGate(), level < 85 ? "FLOATING_ROLE_LEVEL" : "");
            parent.openFloating();
            if (level >= 85) {
                opened.get("floating").backToHome();
            }
            assert.deepEqual(history.splice(0), level >= 85 ? ["floating", "ancient-battlefield"] : []);
            assert.equal(parent.timeTowerGate(), level < 95 ? "TIME_TOWER_ROLE_LEVEL" : "");
            parent.openTimeTower();
            if (level >= 95) {
                opened.get("timetower").backToHome();
            }
            assert.deepEqual(history.splice(0), level >= 95 ? ["timetower", "ancient-battlefield"] : []);
            assert.equal(!!parent.hadesGate(), level < 140);
            parent.openHades();
            if (level >= 140) {
                opened.get("hades").backToHome();
            }
            assert.deepEqual(history.splice(0), level >= 140 ? ["hades", "ancient-battlefield"] : []);
        }
        setLevel(95);
        HeroRosterModel.instance.replace({ status: "ready", heroes: [], godEquipment: { worldLevel: 0 } } as any);
        const parent = opened.get("ancient-battlefield");
        assert.equal(parent.timeTowerGate(), "TIME_TOWER_WORLD_LEVEL");
        parent.openTimeTower();
        assert.equal(history.length, 0);
        assert.equal(toast.at(-1), GlobalI18n.instance.t("timetower.failure.TIME_TOWER_WORLD_LEVEL"));
        assert.equal(parent.floatingGate(), "FLOATING_WORLD_LEVEL");
        parent.openFloating();
        assert.equal(history.length, 0);
        assert.equal(toast.at(-1), GlobalI18n.instance.t("floating.failure.FLOATING_WORLD_LEVEL"));
        HeroRosterModel.instance.replace({ status: "ready", heroes: [], godEquipment: { worldLevel: 1 } } as any);
        for (const shopType of [102200, 102300]) {
            setLevel(79);
            assert(!flow.open("main_black_market", { shopType }));
            assert.match(toast.at(-1)!, /80/);
            setLevel(80);
            assert(flow.open("main_black_market", { shopType }));
            assert.deepEqual(history.splice(0), ["black-market"]);
            assert.equal(opened.get("black-market").shopType, shopType);
            current = "black-market";
            BlackMarketModel.instance.replace({ shopType: 100800, shelfVersion: 1, currencyItemId: 900002,
                nextRefreshAt: 0, offers: [], tabs: [{ shopType, name: "shop", minimumLevel: 80, available: true }] });
            BlackMarketController.instance.setVisible(true, 100800);
            assert(flow.open("main_black_market", { shopType }));
            assert.equal(BlackMarketController.instance.selectedShopType, shopType);
            assert.equal(history.length, 0);
            current = "remake-home";
        }
        for (const level of [4, 5, 19, 20]) {
            setLevel(level);
            assert.equal(flow.openConfiguredDestination("main_smith_shop_gem"), level === 20);
            assert.deepEqual(history.splice(0), level === 20 ? ["smith"] : []);
        }
        assert.equal(smithTab, "jewel");
        current = "smith";
        assert(flow.open("smith"));
        assert.equal(history.length, 0);
        assert(flow.openConfiguredDestination("main_smith_shop_gem"));
        assert.deepEqual(history.splice(0), ["smith"], "同页直达也要应用目标签");
        current = "remake-home";
        GlobalEvent.instance.emit(TimeTempleEvent.WATCH, undefined);
        GlobalEvent.instance.emit(TimeTempleEvent.OPEN, { tab: "rollback" });
        assert.deepEqual(history.splice(0), ["black-market", "time-temple-rollback"]);
        setLevel(20);
        flow.openQuest("daily");
        assert.deepEqual(history.splice(0), ["quest"]);
        assert(quest?.navigate && quest.canNavigate);
        for (const destination of ["main_summon", "main_pvp", "main_fantasy_tower", "main_shop", "main_black_market",
            "main_altar", "main_prophet_tree", "main_blessingpool", "main_pub_task", "main_smith_shop"]) {
            assert(quest.canNavigate(destination));
            assert(quest.navigate(destination));
            const key = destination === "main_smith_shop" ? "smith" : destination;
            assert.deepEqual(history.splice(0), [pages[key]], "任务跳转仍然直达，无目录中转");
        }
        assert.equal(quest.canNavigate("unknown"), false);
        binding.dispose();
        open();
        click();
        dots.set(GameRedDotKey.HERO_CREATION, true);
        await flush();
        assert(!anchor.getChildByName("RedDot") && !history.length);
    } finally {
        binding.dispose();
        BlackMarketController.instance.resetSession();
        FloatingIslandsController.instance.dispose();
        TimeTowerController.instance.dispose();
        flow.dispose();
        directory?.runDispose();
        owner.node.destroy();
        select.destroy();
        directory?.node.destroy();
        Object.assign(ui, original);
        PrefabLoader.loadPrefab = load;
        dots.reset();
        RedDotBinding.configurePrefab(null);
    }
}

async function main(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    await installUiLocale();
    HeroRosterModel.instance.replace({ status: "ready", heroes: [], godEquipment: { worldLevel: 1 } } as any);
    checkPrefab();
    checkAccess();
    await checkDirectory();
    assert.deepEqual(CITY_DIRECTORY.map(entry => GlobalI18n.instance.t(entry.titleKey)),
        "召唤法阵 英雄制造 先知之树 英雄殿堂 祈福池 祭坛 铁匠铺 市场 黑市 酒馆派遣 竞技场 幻境之塔 排行榜 录像馆 远古战场 时光神殿 共鸣魔方".split(" "));
    await installUiLocale("ja");
    assert.equal(GlobalI18n.instance.t("city.directory"), "コンテンツ");
    assert.deepEqual(CITY_DIRECTORY.map(entry => GlobalI18n.instance.t(entry.titleKey)),
        "召喚魔法陣 ヒーロー作成 先知大樹 ヒーロー殿堂 祈願の池 祭壇 鍛冶屋 市場 闇市 酒場派遣 競技場 幻境の塔 ランキング 映像館 古代戦場 刻の神殿 共鳴キューブ".split(" "));
    checkAccess();
    console.log("city-directory-check passed: 17 routes, native panel, grid bounds, locks, red dots, close order and zh-Hans / ja");
}

/** 核对五张卡的等级边界、锁态红点过滤与各自的原始跳转。 */
function checkAncientCards(): void {
    const view = new AncientBattlefieldView() as any;
    const touches: Array<() => void> = [];
    const route: string[] = [];
    const controller = { level: 50, shelterDot: true, hasDot: true,
        openShelter() { route.push("shelter"); }, openRuins() { route.push("ruins"); } };
    const dots = GlobalRedDot.instance;
    const states = (n: number) => Array.from({ length: n }, () => ({}));
    const listeners: Array<() => void> = [];
    Object.assign(view, {
        controller, args: { hadesGate: () => controller.level < 140 ? "HADES_LOCKED" : "",
            openHades: () => route.push("hades"),
            floatingGate: () => controller.level < 85 ? "FLOATING_ROLE_LEVEL" : "",
            openFloating: () => route.push("floating"),
            timeTowerGate: () => controller.level < 95 ? "TIME_TOWER_ROLE_LEVEL" : "",
            openTimeTower: () => route.push("timetower"), backToHome: () => route.push("home") },
        cards: [0, 1, 2, 3, 4], frames: states(15), marks: states(6), dots: states(5),
        gates: states(5).map(() => ({ setKey(key) { this.key = key; } })),
        prizes: states(17).map(() => ({ show(item, locked) { this.value = [item.itemId, locked]; } })),
        onClick: (index, fn) => { if (index != null) { touches[index] = fn; } },
        showPage: (back, render) => { touches[5] = back; render(); },
        ownListener: stop => listeners.push(stop),
    });
    dots.set(GameRedDotKey.HADES, true);
    dots.set(GameRedDotKey.FLOATING, true);
    dots.set(GameRedDotKey.TIME_TOWER, true);
    try {
        view.onOpen();
        for (const level of [50, 69, 70, 84, 85, 94, 95, 139, 140]) {
            controller.level = level;
            view.render();
            const open = [true, level >= 70, level >= 140, level >= 85, level >= 95];
            assert.deepEqual(view.dots.map(dot => dot.active), open);
            assert.deepEqual(view.frames.map(frame => frame.grayscale), open.flatMap(on => [!on, !on, !on]));
            assert.equal(view.gates[4].key, level >= 95 ? "ruins.enter" : "timetower.failure.TIME_TOWER_ROLE_LEVEL");
            assert.equal(view.marks[5].grayscale, level < 95);
            assert.deepEqual(view.prizes.slice(13).map(slot => slot.value),
                [902035, 901811, 1011003, 1021003].map(id => [id, level < 95]));
        }
        dots.set(GameRedDotKey.HADES, false);
        assert(dots.isVisible(GameRedDotKey.ANCIENT));
        assert(CityDirectoryUtils.hasReminder(140));
        dots.set(GameRedDotKey.FLOATING, false);
        assert.equal(view.dots[3].active, false);
        assert(dots.isVisible(GameRedDotKey.ANCIENT) && CityDirectoryUtils.hasReminder(95));
        dots.set(GameRedDotKey.TIME_TOWER, false);
        assert.equal(view.dots[4].active, false);
        assert(!dots.isVisible(GameRedDotKey.ANCIENT));
        assert(!CityDirectoryUtils.hasReminder(140));
        dots.set(GameRedDotKey.FLOATING, true);
        assert(view.dots[3].active && CityDirectoryUtils.hasReminder(85));
        touches.forEach(fn => fn());
        assert.deepEqual(route, ["shelter", "ruins", "hades", "floating", "timetower", "home"]);
    } finally {
        listeners.forEach(stop => stop());
        dots.set(GameRedDotKey.FLOATING, false);
        dots.set(GameRedDotKey.HADES, false);
        dots.set(GameRedDotKey.TIME_TOWER, false);
    }
}

void main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
