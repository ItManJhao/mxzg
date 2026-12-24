/** 全屏商业化壳的路由、惰性挂载、支付归属及销毁退订回归。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Button, Label, Node, Prefab, ScrollView, Sprite, SpriteFrame, UITransform } from "cc";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import { CurrencyBar } from "../assets/scripts/features/common/ui/CurrencyBar";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { CommerceModel } from "../assets/scripts/features/commerce/CommerceModel";
import { FundModel } from "../assets/scripts/features/commerce/FundModel";
import type { FundState, MonthFundProductId } from "../assets/scripts/features/commerce/data/FundData";
import { GrowthFundView } from "../assets/scripts/features/commerce/ui/GrowthFundView";
import { MonthFundView } from "../assets/scripts/features/commerce/ui/MonthFundView";
import { MonthCardModel } from "../assets/scripts/features/commerce/MonthCardModel";
import type { SecretShopPageArgs } from "../assets/scripts/features/commerce/data/SecretShopData";
import { SecretShopPage } from "../assets/scripts/features/commerce/ui/SecretShopPage";
import { RetentionModel } from "../assets/scripts/features/commerce/RetentionModel";
import type { RetentionModuleState, RetentionPageArgs } from "../assets/scripts/features/commerce/data/RetentionData";
import { RetentionEvent } from "../assets/scripts/features/commerce/utils/RetentionEvent";
import { RetentionRechargeView } from "../assets/scripts/features/commerce/ui/RetentionRechargeView";
import { RetentionSignInView } from "../assets/scripts/features/commerce/ui/RetentionSignInView";
import type { CommerceOrderData } from "../assets/scripts/features/commerce/data/CommerceData";
import { PROMOTION_TABS } from "../assets/scripts/features/commerce/data/PromotionData";
import { CommercePacksPage } from "../assets/scripts/features/commerce/ui/CommercePacksPage";
import type { PackPeriodType } from "../assets/scripts/features/commerce/data/CommercePacksData";
import { CommerceSandboxView } from "../assets/scripts/features/commerce/ui/CommerceSandboxView";
import { MonthCardView } from "../assets/scripts/features/commerce/ui/MonthCardView";
import { PrivilegeShopView } from "../assets/scripts/features/commerce/ui/PrivilegeShopView";
import { PromotionShell } from "../assets/scripts/features/commerce/ui/PromotionShell";
import { TriggerGiftController } from "../assets/scripts/features/commerce/TriggerGiftController";
import type { TriggerGiftOffer } from "../assets/scripts/features/commerce/data/TriggerGiftData";
import { TriggerGiftPanel } from "../assets/scripts/features/commerce/ui/TriggerGiftPanel";
import { TriggerGiftEvent } from "../assets/scripts/features/commerce/utils/TriggerGiftEvent";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { PromotionTabCell } from "../assets/scripts/features/commerce/ui/PromotionTabCell";
import { RechargeShopView } from "../assets/scripts/features/commerce/ui/RechargeShopView";
import { CommerceEvent } from "../assets/scripts/features/commerce/utils/CommerceEvent";
import { PromotionLayoutUtils } from "../assets/scripts/features/commerce/utils/PromotionLayoutUtils";
import { HeroListView } from "../assets/scripts/features/hero/ui/HeroListView";
import type { IHomeActions } from "../assets/scripts/features/home/data/HomeViewData";
import { HomeView } from "../assets/scripts/features/home/ui/HomeView";
import { PageLayers } from "../assets/scripts/game/app/PageLayers";
import { ApplicationPages } from "../assets/scripts/game/app/ApplicationPages";
import { PrefabLoader } from "../assets/scripts/kernel/framework/assets/PrefabLoader";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { UIRegistry } from "../assets/scripts/kernel/framework/ui/UIRegistry";
import { installUiLocale } from "./LocalizedUiFixture";

const makePrefab = (factory: () => Node): Prefab => Object.assign(new Prefab(), { _instantiate: factory });
const atFrameEnd = () => new Promise<void>(resolve => setImmediate(resolve));
const iconFrame = () => Object.assign(new SpriteFrame(), { originalSize: { width: 40, height: 40 } });

function createShell() {
    const root = new Node("Shell");
    const shell = root.addComponent(PromotionShell);
    const branch = (name: string) => {
        const node = new Node(name);
        node.parent = root;
        return node.addComponent(UITransform);
    };
    const track = branch("TabScroll").node.addComponent(ScrollView);
    const viewport = branch("TabViewport");
    viewport.node.parent = track.node;
    viewport.setContentSize(PromotionLayoutUtils.WIDTH, PromotionLayoutUtils.TAB_HEIGHT);
    const content = branch("TabContent");
    content.node.parent = viewport.node;
    track.content = content.node;
    const dotNodes: Node[] = [];
    const iconNodes: Node[] = [];
    const tabPrefab = makePrefab(() => {
        const node = new Node("Tab");
        const tab = node.addComponent(PromotionTabCell);
        node.addComponent(Button);
        const button = node.addComponent(UIButton);
        const icon = new Node("Icon");
        icon.addComponent(UITransform);
        icon.setPosition(0, 19, 0);
        iconNodes.push(icon);
        const redDot = new Node("RedDot");
        redDot.active = false;
        dotNodes.push(redDot);
        const title = new Node("Title");
        title.addComponent(Label);
        Object.assign(tab, { button, icon: icon.addComponent(Sprite), redDot,
            title: title.addComponent(I18nText), selection: new Node("Selected") });
        return node;
    });
    Object.assign(shell, {
        background: branch("Background"), stage: branch("Stage"), mapHeader: branch("Map").node,
        backButton: branch("Back").node.addComponent(Button), walletHost: branch("Wallet").node,
        walletPrefab: makePrefab(() => {
            const node = new Node("Balance");
            node.addComponent(CurrencyBar);
            return node;
        }),
        tabScroll: track, tabPrefab, rechargeIcon: iconFrame(), privilegeIcon: iconFrame(),
        secretShopIcon: iconFrame(), growthGiftIcon: iconFrame(), honorIcon: iconFrame(), supremeIcon: iconFrame(), contentHost: branch("ContentHost"),
        growthFundIcon: iconFrame(), monthFundStandardIcon: iconFrame(), monthFundPremiumIcon: iconFrame(),
        dailyPackIcon: iconFrame(), weeklyPackIcon: iconFrame(), monthlyPackIcon: iconFrame(),
        signInIcon: iconFrame(), rechargeLowIcon: iconFrame(), rechargeHighIcon: iconFrame(),
    });
    return { shell, dotNodes, iconNodes, tabStrip: content.node };
}

/** 按服务端各轨可见性动态插签，真实点击后保留当前选择，两条积天轨道共用一页。 */
async function verifyRetentionTabs(): Promise<void> {
    const { shell, dotNodes, tabStrip } = createShell();
    const model = RetentionModel.instance;
    const dots = GlobalRedDot.instance;
    const oldLoad = PrefabLoader.loadPrefab;
    const tracks: string[] = [];
    let mounts = 0;
    let revision = 0;
    let goToRetention!: SecretShopPageArgs["goToRetention"];
    let goToShop!: () => void;
    let signIn!: Node;
    let shop!: Node;
    const click = (index: number) => {
        const node = tabStrip.children[index];
        const button = node.getComponent(UIButton)!;
        button["onLoad"]();
        button["onEnable"]();
        node.emit(Button.EventType.CLICK);
        button["onDisable"]();
    };
    const publish = (level: number) => {
        const row = (requiredLevel: number): RetentionModuleState => ({
            requiredLevel, visible: level >= requiredLevel, redDot: level >= requiredLevel,
            periodKey: "1", progress: 1, completed: false, tiers: [],
        });
        model.replace({ roleId: "fixture", serverDate: "2026-12-15", revision: ++revision,
            nextResetAtSeconds: 0, paidMinor: 0, sevenDayLogin: row(7), monthlySignIn: row(6),
            rechargeDaysLow: row(6), rechargeDaysHigh: row(13) });
        GlobalEvent.instance.emit(RetentionEvent.Changed, undefined);
    };
    PrefabLoader.loadPrefab = async path => makePrefab(() => {
        const node = new Node(path);
        const stub = { onOpen: () => {}, onClose: () => {}, setContentSize: () => {} };
        if (path.endsWith("SecretShopPage")) {
            Object.assign(node.addComponent(SecretShopPage), stub, {
                onOpen: (args: SecretShopPageArgs) => { goToRetention = args.goToRetention; },
            });
        } else if (path.endsWith("RetentionSignInView")) {
            signIn = node;
            Object.assign(node.addComponent(RetentionSignInView), stub);
        } else if (path.endsWith("RetentionRechargeView")) {
            mounts++;
            Object.assign(node.addComponent(RetentionRechargeView), stub, {
                onOpen: (args: RetentionPageArgs) => { goToShop = args.openRechargeShop; },
                selectKind: (kind: string) => tracks.push(kind),
            });
        } else if (path.endsWith("RechargeShopView")) {
            shop = node;
            Object.assign(node.addComponent(RechargeShopView), stub);
        } else {
            assert(path.endsWith("MonthCardView"));
            Object.assign(node.addComponent(MonthCardView), stub, { selectCard: () => {} });
        }
        return node;
    });
    try {
        publish(5);
        shell.runOpen({ group: "welfare", account: new AccountModel(), bottomNavigationHeight: () => 134, openItemInfo: () => {} });
        await atFrameEnd();
        assert.equal(tabStrip.children.length, 6, "低等级不展示任何未开放的留存页签");
        publish(6);
        assert.equal(tabStrip.children.length, 8);
        shell.navigate("welfare");
        await atFrameEnd();
        assert(signIn.active, "每日签到红点优先");
        click(3);
        await atFrameEnd();
        assert(!dotNodes.at(-5)!.active, "秘境商城不接红点");
        goToRetention("rechargeDaysHigh");
        assert.equal(tracks.length, 0, "隐藏的高档来源不可误跳低档");
        goToRetention("rechargeDaysLow");
        await atFrameEnd();
        assert.equal(tracks.at(-1), "RECHARGE_DAYS_LOW");
        publish(12);
        assert.equal(tabStrip.children.length, 8);
        publish(13);
        assert.equal(tabStrip.children.length, 9);
        assert.equal(tracks.at(-1), "RECHARGE_DAYS_LOW");
        assert.equal(tracks.length, 1, "新签解锁不得重新定位当前积天列表");
        assert(!signIn.active, "新签解锁不抢手动选中页");
        for (const [index, key] of [[0, GameRedDotKey.RETENTION_SIGN_IN], [7, GameRedDotKey.RECHARGE_DAYS_LOW],
            [8, GameRedDotKey.RECHARGE_DAYS_HIGH]] as const) {
            const dot = dotNodes.slice(-9)[index];
            dots.set(key, true);
            assert(dot.active && dots.isVisible(GameRedDotKey.MONTH_CARD));
            dots.set(key, false);
            assert(!dot.active && !dots.isVisible(GameRedDotKey.MONTH_CARD));
        }
        click(3);
        goToRetention("rechargeDaysLow");
        assert.equal(tracks.at(-1), "RECHARGE_DAYS_LOW", "来源 65 直切低档");
        click(3);
        goToRetention("rechargeDaysHigh");
        await atFrameEnd();
        assert.equal(tracks.at(-1), "RECHARGE_DAYS_HIGH");
        assert.equal(mounts, 1, "切换双轨复用已挂载的积天页");
        goToShop();
        await atFrameEnd();
        assert(shop.active, "未达标入口直切同壳充值商城");
    } finally {
        shell.runDispose();
        PrefabLoader.loadPrefab = oldLoad;
        model.reset();
        dots.reset();
    }
}

/** 较晚点击的活动入口撤销正在加载的英雄页，随后仍可通过底栏重新打开英雄。 */
async function verifyPromotionSupersedesPendingHero(): Promise<void> {
    const ui = GlobalUI.instance;
    const pageHost = new Node("PageHost");
    const model = new AccountModel();
    model.replace({ busy: false, error: "", role: { id: "pending-hero", nickname: "Hero", level: 20, gold: 0, diamonds: 0 } });
    type Context = ConstructorParameters<typeof ApplicationPages>[0];
    const pages = new ApplicationPages({
        layers: new PageLayers(pageHost), account: { model } as Context["account"],
        role: {} as Context["role"], entry: {} as Context["entry"], inHome: () => true,
        openGmFromProfile: () => {}, syncRoute: () => {}, showToast: () => {},
    });
    let actions!: IHomeActions;
    let finishHero!: (prefab: Prefab) => void;
    const deferredHero = new Promise<Prefab>(resolve => { finishHero = resolve; });
    let heroLoads = 0;
    const hero = makePrefab(() => {
        const node = new Node("Hero");
        Object.assign(node.addComponent(HeroListView), { onOpen: () => {}, onClose: () => {} });
        return node;
    });
    const restoreLoad = PrefabLoader.loadPrefab;
    PrefabLoader.loadPrefab = path => {
        if (path.endsWith("HeroListView")) {
            heroLoads++;
            return deferredHero;
        }
        if (path.endsWith("HomeView")) {
            return Promise.resolve(makePrefab(() => {
                const node = new Node("Home");
                Object.assign(node.addComponent(HomeView), {
                    onOpen: () => {}, onClose: () => {},
                    render: () => {}, showFeature: () => {}, showPromotion: () => {},
                    bind: (bound: IHomeActions) => { actions = bound; return () => {}; },
                });
                return node;
            }));
        }
        if (path.endsWith("PromotionShell")) {
            return Promise.resolve(makePrefab(() => createShell().shell.node));
        }
        assert(path.endsWith("RechargeShopView"), path);
        return Promise.resolve(makePrefab(() => {
            const node = new Node("Recharge");
            Object.assign(node.addComponent(RechargeShopView), { onOpen: () => {}, setContentSize: () => {} });
            return node;
        }));
    };
    try {
        await ui.open(HomeView);
        actions.openFeature("hero");
        await atFrameEnd();
        assert.equal(heroLoads, 1);
        actions.openFeature("recharge-shop");
        await atFrameEnd();
        assert(ui.isOpen(PromotionShell));
        assert(pageHost.getChildByName("PageLayer")!.children.some(node => node.getComponent(PromotionShell)), "商业化全屏壳在公共底栏之下");
        finishHero(hero);
        await atFrameEnd();
        assert(!ui.isOpen(HeroListView), "较早的英雄页完成加载后不能盖住活动壳");
        assert.equal(heroLoads, 1, "活动壳接管后旧英雄意图不能重新打开");
        actions.openFeature("hero");
        await atFrameEnd();
        assert(ui.isOpen(HeroListView));
        assert(!ui.isOpen(PromotionShell));
    } finally {
        pages.dispose();
        PrefabLoader.loadPrefab = restoreLoad;
        pageHost.destroy();
    }
}

/** 充值确认窗随壳关闭时保留同一报价，重开后仍可由原会话确认。 */
function verifyPendingRechargeOnClose(): void {
    const order: CommerceOrderData = { orderId: "recharge-pending", productId: "recharge-60",
        currency: "CNY", baseDiamonds: 60, priceMinor: 600, status: "PENDING" };
    CommerceModel.instance.showSandboxOrder(order);
    const node = new Node("CommerceSandbox");
    const sandbox = node.addComponent(CommerceSandboxView);
    const add = <T extends Label | Button>(name: string, type: new () => T): T => {
        const child = new Node(name);
        child.parent = node;
        return child.addComponent(type);
    };
    Object.assign(sandbox, {
        panel: node.addComponent(UITransform), closeButton: add("Close", Button),
        successButton: add("Success", Button), failureButton: add("Failure", Button),
        cancelButton: add("Cancel", Button), diamondsText: add("Diamond", Label),
        priceText: add("Price", Label), orderText: add("Order", Label),
    });
    sandbox.runOpen({ order });
    sandbox.runClose();
    assert.equal(CommerceModel.instance.snapshot.sandboxOrder, order);
    sandbox.runDispose();
}

async function run(): Promise<void> {
    assert.deepEqual(PROMOTION_TABS.recharge.map(tab => [tab.order, tab.id]), [[101, "privilege-shop"], [102, "growth-gift"], [103, "recharge-shop"], [105, "packs-daily"]]);
    assert.deepEqual(PROMOTION_TABS.welfare.map(tab => [tab.order, tab.id]),
        [[1, "retention-sign-in"], [2, "month-card-honor"], [3, "month-card-supreme"], [4, "secret-shop"],
            [5, "packs-weekly"], [6, "packs-monthly"], [7, "growth-fund"], [8, "retention-recharge-low"], [9, "retention-recharge-high"]]);
    assert.deepEqual(PROMOTION_TABS["month-fund"].map(tab => tab.fundProductId), ["month_fund_21", "month_fund_22"]);
    assert.equal(PROMOTION_TABS.activity.length, 0);
    const design = PromotionLayoutUtils.layout({ width: 640, height: 1015 }, 134);
    const phone = PromotionLayoutUtils.layout({ width: 430, height: 932 }, 84);
    assert.equal(design.contentHeight, 621);
    assert(phone.contentHeight > design.contentHeight);
    assert.equal(design.contentY - design.contentHeight / 2, -design.top);
    assert(Math.abs((phone.top - phone.contentY + phone.contentHeight / 2) * phone.scale - 848) < 0.001);
    const shellSpec = UIRegistry.viewSpecOf(PromotionShell);
    assert.equal(shellSpec?.hostId, "remake-feature");
    assert.equal(shellSpec?.modal, undefined);
    // 确认浮层统一挂在城市场景上层，原父窗关闭时仍由 openChild 撤销。
    assert.equal(UIRegistry.viewSpecOf(CommerceSandboxView)?.hostId, "remake-modal");
    const prefab = JSON.parse(readFileSync("client/assets/bundles/module/commerce/prefabs/PromotionShell.prefab", "utf8"));
    assert(prefab.some((entry: { _name: string }) => entry._name === "ContentHost"));
    const tabBinding = prefab.find((entry: { tabScroll?: { __id__: number } }) => entry.tabScroll);
    assert(tabBinding);
    const tabsScroll = prefab[tabBinding.tabScroll.__id__];
    assert.equal(tabsScroll.__type__, "cc.ScrollView");
    assert.equal(prefab[tabsScroll.node.__id__]._name, "TabsScroll");
    assert.equal(tabsScroll.horizontal, true, "福利页签允许横向拖动");
    assert.equal(tabsScroll.vertical, false, "福利页签禁止纵向拖动");
    assert(!prefab.some((entry: { _name: string }) => entry._name === "CloseButton"));

    const giftPrefab = JSON.parse(readFileSync("client/assets/bundles/module/commerce/prefabs/TriggerGiftPanel.prefab", "utf8"));
    const giftBinding = giftPrefab.find((entry: { headings?: unknown[] }) => entry.headings);
    const artCanvas = giftBinding.artCanvas.__id__;
    assert.equal(giftBinding.headings.length, 5);
    for (const [index, ref] of giftBinding.headings.entries()) {
        const heading = giftPrefab[ref.__id__];
        assert.equal(heading._parent.__id__, artCanvas, "五类标题均须与价格按钮同属内容画布");
        assert(giftPrefab[artCanvas]._children.some((child: { __id__: number }) => child.__id__ === ref.__id__));
        const localized = heading._children.flatMap((child: { __id__: number }) => giftPrefab[child.__id__]._components)
            .map((component: { __id__: number }) => giftPrefab[component.__id__].langKey).filter(Boolean);
        assert.deepEqual(localized, ["commerce.triggerGift.tab" + (200 + index), "commerce.triggerGift.detail" + (200 + index)]);
    }

    await installUiLocale();
    await verifyPromotionSupersedesPendingHero();
    await verifyRetentionTabs();
    const { shell, dotNodes, iconNodes } = createShell();
    const mounted = { recharge: 0, privilege: 0, month: 0 };
    const tabs: number[] = [];
    const views: { recharge?: RechargeShopView; month?: MonthCardView; privilege?: PrivilegeShopView } = {};
    const recharge = makePrefab(() => {
        const node = new Node("RechargeShopView");
        const child = node.addComponent(RechargeShopView);
        views.recharge = child;
        Object.assign(child, { onOpen: () => mounted.recharge++, setContentSize: () => {} });
        return node;
    });
    const privileges = makePrefab(() => {
        const node = new Node("PrivilegeShopView");
        const child = node.addComponent(PrivilegeShopView);
        views.privilege = child;
        Object.assign(child, { onOpen: () => mounted.privilege++, setContentSize: () => {} });
        return node;
    });
    let openRecharge = () => {};
    const month = makePrefab(() => {
        const node = new Node("MonthCardView");
        const child = node.addComponent(MonthCardView);
        views.month = child;
        Object.assign(child, { onOpen: (args: { openRechargeShop: () => void }) => { mounted.month++; openRecharge = args.openRechargeShop; },
            selectCard: (type: number) => tabs.push(type), setContentSize: () => {} });
        return node;
    });
    let selectedGrowth = 0;
    let monthFundMounts = 0;
    const selectedFunds: MonthFundProductId[] = [];
    let goSupreme = () => {};
    const growthFund = makePrefab(() => {
        const node = new Node("GrowthFundView");
        Object.assign(node.addComponent(GrowthFundView), {
            onOpen: () => {}, onClose: () => {}, setContentSize: () => {}, onSelected: () => selectedGrowth++,
        });
        return node;
    });
    const monthFund = makePrefab(() => {
        const node = new Node("MonthFundView");
        Object.assign(node.addComponent(MonthFundView), {
            onOpen: (args: { onGoSupreme: () => void }) => { monthFundMounts++; goSupreme = args.onGoSupreme; },
            onClose: () => {}, setContentSize: () => {}, selectProduct: (id: MonthFundProductId) => selectedFunds.push(id),
        });
        return node;
    });
    const packPeriods: PackPeriodType[] = [];
    let packSelected = 0;
    const packPage = makePrefab(() => {
        const node = new Node("CommercePacksPage");
        Object.assign(node.addComponent(CommercePacksPage), {
            onOpen: (args: { periodType: PackPeriodType }) => packPeriods.push(args.periodType),
            onClose: () => {}, setContentSize: () => {}, onSelected: () => packSelected++,
        });
        return node;
    });
    const rendered: string[] = [];
    const giftPage = makePrefab(() => {
        const node = new Node("TriggerGiftPanel");
        Object.assign(node.addComponent(TriggerGiftPanel), {
            onOpen: () => {}, onClose: () => {}, setContentSize: () => {},
            render: (offer: TriggerGiftOffer | null) => rendered.push(offer?.offerId ?? ""),
        });
        return node;
    });
    const requests: string[] = [];
    let unlockPrivilege!: (asset: Prefab) => void;
    const deferred = new Promise<Prefab>(resolve => { unlockPrivilege = resolve; });
    const oldLoad = PrefabLoader.loadPrefab;
    const ui = GlobalUI.instance;
    const oldChild = ui.openChild;
    const oldOpen = ui.isOpen;
    let owner: unknown;
    let confirmation: unknown;
    PrefabLoader.loadPrefab = path => {
        requests.push(path);
        return path.endsWith("RechargeShopView") ? Promise.resolve(recharge)
            : path.endsWith("MonthCardView") ? Promise.resolve(month)
            : path.endsWith("GrowthFundView") ? Promise.resolve(growthFund)
            : path.endsWith("MonthFundView") ? Promise.resolve(monthFund)
            : path.endsWith("CommercePacksPage") ? Promise.resolve(packPage)
            : path.endsWith("TriggerGiftPanel") ? Promise.resolve(giftPage) : deferred;
    };
    ui.isOpen = () => !!confirmation;
    ui.openChild = (async (page, view, args) => {
        assert.equal(view, CommerceSandboxView);
        owner = page;
        confirmation = args;
        return null;
    }) as typeof ui.openChild;

    try {
        shell.runOpen({ group: "recharge", tabId: "recharge-shop", account: new AccountModel(),
            bottomNavigationHeight: () => 134, openItemInfo: () => {} });
        await atFrameEnd();
        assert.deepEqual(mounted, { recharge: 1, privilege: 0, month: 0 });
        assert.deepEqual(iconNodes.slice(-2).map(icon => icon.position.y), [19, 19]);
        assert(views.recharge!.node.active);
        CommerceModel.instance.replaceCatalog({ catalogVersion: "frozen", sandboxEnabled: true, totalRecharge: 0, products: [] });
        const order = { orderId: "fixture-pending", productId: "privilege_gift_100610" } as CommerceOrderData;
        CommerceModel.instance.showSandboxOrder(order);
        GlobalEvent.instance.emit(CommerceEvent.SandboxReady, undefined);
        assert.equal(owner, shell);
        assert.deepEqual(confirmation, { order });
        shell.navigate("recharge", "privilege-shop");
        shell.navigate("recharge", "recharge-shop");
        unlockPrivilege(privileges);
        await atFrameEnd();
        assert(views.recharge!.node.active);
        assert.equal(views.privilege!.node.active, false);
        shell.navigate("recharge", "privilege-shop");
        assert(views.privilege!.node.active);
        assert.equal(CommerceModel.instance.snapshot.sandboxOrder, order);
        assert.deepEqual(confirmation, { order });
        const oldDot = dotNodes[0];
        GlobalRedDot.instance.set(GameRedDotKey.PRIVILEGE_SHOP, true);
        assert(oldDot.active);

        MonthCardModel.instance.replace({ serverId: "local-1", roleId: "fixture", open: true, serverTime: 0,
            nextResetAtEpochMillis: 0, cards: [{ cardType: 2, active: true, claimableDays: 1 }] } as never);
        shell.navigate("welfare");
        await atFrameEnd();
        assert.equal(tabs.at(-1), 2);
        assert.deepEqual(iconNodes.slice(-3).map(icon => icon.position.y), [19, 19, 19]);
        shell.navigate("welfare", "month-card-honor");
        assert.equal(tabs.at(-1), 1);
        assert.equal(mounted.month, 1);
        openRecharge();
        assert(views.recharge!.node.active);
        assert.equal(views.month!.node.active, false);
        assert.equal(requests.length, 3);
        FundModel.instance.replace({ serverTimeMs: 0, nextTransitionAtMs: 0, month: {
            products: [{ productId: "month_fund_21", redDot: false }, { productId: "month_fund_22", redDot: true }],
        } } as FundState);
        shell.navigate("welfare", "growth-fund");
        await atFrameEnd();
        assert.equal(selectedGrowth, 1);
        shell.navigate("month-fund");
        await atFrameEnd();
        assert.equal(selectedFunds.at(-1), "month_fund_22");
        assert.deepEqual(iconNodes.slice(-2).map(icon => icon.position.y), [25, 25]);
        shell.navigate("month-fund", "month-fund-standard");
        assert.equal(selectedFunds.at(-1), "month_fund_21");
        assert.equal(monthFundMounts, 1);
        goSupreme();
        assert.equal(tabs.at(-1), 2);
        assert.equal(CommerceModel.instance.snapshot.sandboxOrder, order);
        shell.navigate("recharge", "recharge-shop");
        GlobalRedDot.instance.set(GameRedDotKey.PRIVILEGE_SHOP, false);
        assert(oldDot.active, "离开分组后旧红点不再有订阅");
        const activeDot = dotNodes.at(-4)!;
        const giftDot = dotNodes.at(-3)!;
        GlobalRedDot.instance.set(GameRedDotKey.GROWTH_GIFT, true);
        assert(giftDot.active && !activeDot.active);
        GlobalRedDot.instance.set(GameRedDotKey.GROWTH_GIFT, false);
        assert(!giftDot.active);
        const dailyDot = dotNodes.at(-1)!;
        GlobalRedDot.instance.set(GameRedDotKey.DAILY_PACK, true);
        assert(dailyDot.active);
        GlobalRedDot.instance.set(GameRedDotKey.DAILY_PACK, false);
        assert(!dailyDot.active);
        shell.navigate("recharge", "packs-daily");
        await atFrameEnd();
        shell.navigate("welfare", "packs-weekly");
        await atFrameEnd();
        shell.navigate("welfare", "packs-monthly");
        await atFrameEnd();
        shell.navigate("recharge", "packs-daily");
        assert.deepEqual(packPeriods, ["DAILY", "WEEKLY", "MONTHLY"]);
        assert.equal(packSelected, 4, "复用已挂载的每日礼包页");
        shell.navigate("recharge", "recharge-shop");
        const remountedDot = dotNodes.at(-4)!;
        GlobalRedDot.instance.set(GameRedDotKey.PRIVILEGE_SHOP, true);
        assert(remountedDot.active);
        assert(!activeDot.active, "切组后旧分组退订");
        const computedCells = (shell as unknown as { cells: PromotionTabCell[] }).cells;
        Object.assign(computedCells[0], { node: null });
        shell.runClose();
        GlobalRedDot.instance.set(GameRedDotKey.PRIVILEGE_SHOP, false);
        assert(remountedDot.active, "关闭时立即解除页签订阅");
        assert.equal(CommerceModel.instance.snapshot.sandboxOrder, order);
        verifyPendingRechargeOnClose();

        const now = 1_800_000_000_000;
        GlobalClock.instance.synchronize(now);
        const gifts = TriggerGiftController.instance.model;
        const trial = (tabGroup: number, expiresAtMs: number, kind = 1): TriggerGiftOffer => ({
            offerId: "offer-" + tabGroup, skuId: tabGroup, productId: "trigger_gift_" + tabGroup, kind, tabGroup,
            priceMinor: 3000, sortOrder: tabGroup, currency: "CNY", remaining: 1,
            triggeredAtMs: now - 1000, expiresAtMs, rewards: [],
        });
        const rows = [trial(202, now + 20_000), trial(200, now + 10_000, 4), trial(201, now - 1000)];
        const replace = (offers: readonly TriggerGiftOffer[], newIds?: string[]) =>
            gifts.replace({ roleId: "fixture", unlocked: true, unlockLevel: 5, offers }, newIds);
        replace(rows, rows.map(offer => offer.offerId));
        assert.deepEqual(gifts.offersAt(now).map(offer => offer.tabGroup), [202, 200]);
        assert.equal(gifts.nextExpiry(now), now + 10_000);
        assert.equal(gifts.takePrompt(now)?.offerId, "offer-200");
        replace(rows, ["offer-200"]);
        assert.equal(gifts.takePrompt(now), undefined, "同一星级触发只提示一次");

        let shellClosed = 0;
        Object.assign(shell, { close: () => shellClosed++ });
        shell.runOpen({ group: "trigger-gift", tabId: "offer-200", account: new AccountModel(),
            bottomNavigationHeight: () => 134, openItemInfo: () => {} });
        await atFrameEnd();
        assert.equal(rendered.at(-1), "offer-200");
        replace([trial(203, now + 30_000, 4), ...rows]);
        GlobalEvent.instance.emit(TriggerGiftEvent.Changed, undefined);
        assert.equal(rendered.at(-1), "offer-200", "新增报价后保留用户选择");
        replace([trial(203, now + 30_000, 4), rows[0]]);
        GlobalEvent.instance.emit(TriggerGiftEvent.Changed, undefined);
        assert.equal(rendered.at(-1), "offer-203", "售罄后按服务器顺序选第一项");
        CommerceModel.instance.showSandboxOrder({ ...order, productId: "trigger_gift_203" });
        replace([]);
        GlobalEvent.instance.emit(TriggerGiftEvent.Changed, undefined);
        assert.equal(shellClosed, 0, "最后一个报价预占时仍保留实际现金单");
        CommerceModel.instance.showSandboxOrder(null);
        GlobalEvent.instance.emit(CommerceEvent.Updated, undefined);
        assert.equal(shellClosed, 1, "最后一笔确认后空货架退出壳");
    } finally {
        TriggerGiftController.instance.model.reset();
        GlobalClock.instance.invalidate();
        shell.runDispose();
        PrefabLoader.loadPrefab = oldLoad;
        ui.openChild = oldChild;
        ui.isOpen = oldOpen;
        CommerceModel.instance.reset();
        MonthCardModel.instance.reset();
        FundModel.instance.reset();
        GlobalRedDot.instance.reset();
    }
    console.log("PASS promotion shell: exact navigation boundary, lazy route and stale mounts, retained cash orders, month cards, red dot disposal, timed gift selection, expiry, prompts and final reservation");
}

void run().catch(error => { console.error(error); process.exitCode = 1; });
