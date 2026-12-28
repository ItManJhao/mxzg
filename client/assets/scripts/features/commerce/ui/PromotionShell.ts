/** 全屏商业化容器。按深链惰性挂载子页，交易与领奖仍归各模块控制器。 */
import { _decorator, Button, instantiate, Node, Prefab, ScrollView, SpriteFrame, UITransform, Vec2 } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { PrefabLoader } from "../../../kernel/framework/assets/PrefabLoader";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { CurrencyBar } from "../../common/ui/CurrencyBar";
import { CommerceController } from "../CommerceController";
import { CommerceModel } from "../CommerceModel";
import { FundController } from "../FundController";
import { MonthCardController } from "../MonthCardController";
import { MonthCardModel } from "../MonthCardModel";
import { RetentionModel } from "../RetentionModel";
import { RetentionEvent } from "../utils/RetentionEvent";
import { RetentionSignInView } from "./RetentionSignInView";
import { RetentionRechargeView } from "./RetentionRechargeView";
import { TriggerGiftController } from "../TriggerGiftController";
import { HERO_PRAYER_PRODUCT } from "../data/CommerceData";
import { PROMOTION_TABS, type PromotionGroup, type PromotionPage, type PromotionShellArgs, type PromotionTabData } from "../data/PromotionData";
import { CommerceEvent } from "../utils/CommerceEvent";
import { TriggerGiftEvent } from "../utils/TriggerGiftEvent";
import { FundEvent } from "../utils/FundEvent";
import { PromotionLayoutUtils as Layout } from "../utils/PromotionLayoutUtils";
import { CommerceSandboxView } from "./CommerceSandboxView";
import { CommercePacksPage } from "./CommercePacksPage";
import { GrowthGiftPage } from "./GrowthGiftPage";
import { GrowthFundView } from "./GrowthFundView";
import { MonthCardView } from "./MonthCardView";
import { MonthFundView } from "./MonthFundView";
import { PrivilegeShopView } from "./PrivilegeShopView";
import { PromotionTabCell } from "./PromotionTabCell";
import { RechargeShopView } from "./RechargeShopView";
import { SecretShopPage } from "./SecretShopPage";
import { TriggerGiftPanel } from "./TriggerGiftPanel";

const { ccclass, property } = _decorator;
const PREFABS: Readonly<Record<PromotionPage, string>> = {
    recharge: "bundles/module/commerce/prefabs/RechargeShopView",
    privilege: "bundles/module/commerce/prefabs/PrivilegeShopView",
    "month-card": "bundles/module/commerce/prefabs/MonthCardView",
    "retention-sign-in": "bundles/module/commerce/prefabs/RetentionSignInView",
    "retention-recharge": "bundles/module/commerce/prefabs/RetentionRechargeView",
    "secret-shop": "bundles/module/commerce/prefabs/SecretShopPage",
    "growth-gift": "bundles/module/commerce/prefabs/GrowthGiftPage",
    "growth-fund": "bundles/module/commerce/prefabs/GrowthFundView",
    "month-fund": "bundles/module/commerce/prefabs/MonthFundView",
    "packs-daily": "bundles/module/commerce/prefabs/CommercePacksPage",
    "packs-weekly": "bundles/module/commerce/prefabs/CommercePacksPage",
    "packs-monthly": "bundles/module/commerce/prefabs/CommercePacksPage",
    "trigger-gift": "bundles/module/commerce/prefabs/TriggerGiftPanel",
};

type EmbeddedPage = RechargeShopView | MonthCardView | PrivilegeShopView | GrowthFundView | MonthFundView | CommercePacksPage
    | GrowthGiftPage | SecretShopPage | TriggerGiftPanel | RetentionSignInView | RetentionRechargeView;

@UIRegistry.view({
    id: "promotion-shell",
    prefab: "bundles/module/commerce/prefabs/PromotionShell",
    layer: UILayer.Popup,
    hostId: "remake-feature",
    cache: false,
    allowMultiple: false,
    openFailedKey: "commerce.feedback.openFailed",
})
@ccclass("PromotionShell")
export class PromotionShell extends BaseView<PromotionShellArgs> {
    @property(UITransform) private background!: UITransform;
    @property(UITransform) private stage!: UITransform;
    @property(Node) private mapHeader!: Node;
    @property(Button) private backButton!: Button;
    @property(Node) private walletHost!: Node;
    @property(Prefab) private walletPrefab!: Prefab;
    @property(ScrollView) private tabScroll!: ScrollView;
    @property(Prefab) private tabPrefab!: Prefab;
    @property(SpriteFrame) private rechargeIcon!: SpriteFrame;
    @property(SpriteFrame) private privilegeIcon!: SpriteFrame;
    @property(SpriteFrame) private honorIcon!: SpriteFrame;
    @property(SpriteFrame) private supremeIcon!: SpriteFrame;
    @property(SpriteFrame) private secretShopIcon!: SpriteFrame;
    @property(SpriteFrame) private growthGiftIcon!: SpriteFrame;
    @property(SpriteFrame) private growthFundIcon!: SpriteFrame;
    @property(SpriteFrame) private monthFundStandardIcon!: SpriteFrame;
    @property(SpriteFrame) private monthFundPremiumIcon!: SpriteFrame;
    @property(SpriteFrame) private dailyPackIcon!: SpriteFrame;
    @property(SpriteFrame) private weeklyPackIcon!: SpriteFrame;
    @property(SpriteFrame) private monthlyPackIcon!: SpriteFrame;
    @property(SpriteFrame) private signInIcon!: SpriteFrame;
    @property(SpriteFrame) private rechargeLowIcon!: SpriteFrame;
    @property(SpriteFrame) private rechargeHighIcon!: SpriteFrame;
    @property(UITransform) private contentHost!: UITransform;

    private group?: PromotionGroup;
    private selected?: PromotionTabData;
    private awaitDefault = false;
    private tabs: PromotionTabData[] = [];
    private cells: PromotionTabCell[] = [];
    private readonly pages = new Map<PromotionPage, EmbeddedPage>();
    private readonly loading = new Map<PromotionPage, Promise<EmbeddedPage | undefined>>();
    private current?: EmbeddedPage;
    private privilegeGiftId?: number;

    /** 首次绑定公共栏及窗口级事务；之后的深链仅切换分组和页签。 */
    public onOpen(args: PromotionShellArgs): void {
        if (!this.group) {
            this.onClick(this.backButton, this.close);
            this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, this.layout));
            this.onEvent(CommerceEvent.SandboxReady, this.openSandbox);
            this.onEvent(CommerceEvent.MonthCardUpdated, this.selectDefaultWhenReady);
            this.onEvent(FundEvent.Changed, this.selectDefaultWhenReady);
            this.onEvent(RetentionEvent.Changed, this.onRetentionChanged);
            this.onEvent(TriggerGiftEvent.Changed, this.onGiftChanged);
            this.onEvent(CommerceEvent.Updated, this.onOrderChanged);
            const wallet = instantiate(this.walletPrefab);
            wallet.parent = this.walletHost;
            const bar = wallet.getComponent(CurrencyBar)!;
            bar.bindAccount(args.account);
            bar.configure([{ itemId: 900001 }, { itemId: 900002 }]);
            this.openSandbox();
        }
        this.privilegeGiftId = args.privilegeGiftId;
        this.navigate(args.group, args.tabId);
        this.focusPrivilege();
    }

    /** 复用已打开的商城或异步挂载后定位商品，后续自由切签保留玩家滚动位置。 */
    private focusPrivilege(): void {
        if (this.current instanceof PrivilegeShopView && this.privilegeGiftId !== undefined) {
            this.current.focusGift(this.privilegeGiftId);
            this.privilegeGiftId = undefined;
        }
    }

    /** 同一个壳内变换路由，挂载过的子页与沙盒窗仍由本壳持有。 */
    public navigate(group: PromotionGroup, tabId?: string): void {
        if (group !== this.group) {
            this.group = group;
            this.rebuildTabs(this.tabsFor(group));
        }
        this.awaitDefault = !tabId && this.defaultStatusDue();
        this.select(this.tabs.find(tab => tab.id === tabId) ?? this.claimableTab() ?? this.tabs[0]);
        if (group === "welfare") {
            MonthCardController.instance.refreshIfDue();
        }
        if (group === "welfare" || group === "month-fund") {
            FundController.instance.refreshIfDue();
        }
    }

    private defaultStatusDue(): boolean {
        return this.group === "month-fund" ? FundController.instance.statusDue
            : this.group === "welfare" && (MonthCardController.instance.statusDue
                || FundController.instance.statusDue || !RetentionModel.instance.state);
    }

    private selectDefaultWhenReady(): void {
        if (this.awaitDefault && !this.defaultStatusDue()) {
            this.awaitDefault = false;
            this.select(this.claimableTab() ?? this.tabs[0]);
        }
    }

    private claimableTab(): PromotionTabData | undefined {
        const fund = FundController.instance.model;
        if (this.group === "month-fund") {
            return this.tabs.find(tab => tab.fundProductId && fund.monthProduct(tab.fundProductId)?.redDot);
        }
        if (this.group === "welfare") {
            const state = RetentionModel.instance.state;
            const available = this.tabs.filter(tab => tab.retention && state?.[tab.retention].redDot);
            if (available[0]?.retention === "monthlySignIn") {
                return available[0];
            }
            const card = MonthCardModel.instance.defaultCard();
            if (card?.active && card.claimableDays > 0) {
                return this.tabs.find(tab => tab.cardType === card.cardType);
            }
            if (fund.state?.growth.redDot) {
                return this.tabs.find(tab => tab.id === "growth-fund");
            }
            return available[0];
        }
    }

    private tabsFor(group: PromotionGroup): PromotionTabData[] {
        if (group !== "trigger-gift") {
            const state = RetentionModel.instance.state;
            return PROMOTION_TABS[group].filter(tab => !tab.retention || state?.[tab.retention].visible)
                .sort((left, right) => left.order - right.order);
        }
        const gifts = TriggerGiftController.instance;
        return gifts.model.offersAt(gifts.nowMs).map(offer => ({
            id: offer.offerId, page: "trigger-gift", order: offer.sortOrder,
            label: `commerce.triggerGift.tab${offer.tabGroup}`, triggerTabGroup: offer.tabGroup,
        }));
    }

    /** 仅在可见页签变化时重建。红点由各格订阅，领取与充值不重置当前滚动位置。 */
    private onRetentionChanged(): void {
        if (this.group !== "welfare") {
            return;
        }
        const tabs = this.tabsFor("welfare");
        if (tabs.length !== this.tabs.length || tabs.some((tab, index) => tab !== this.tabs[index])) {
            this.rebuildTabs(tabs);
            const selected = tabs.find(tab => tab === this.selected);
            this.select(selected ?? this.claimableTab() ?? tabs[0]);
        }
        this.selectDefaultWhenReady();
    }

    /** 保持选中报价，旧报价过期或售罄时切到服务端排序首项。 */
    private readonly onGiftChanged = (): void => {
        if (this.group !== "trigger-gift") {
            return;
        }
        if (!TriggerGiftController.instance.model.loaded) {
            this.onOrderChanged();
            return;
        }
        const tabs = this.tabsFor(this.group);
        if (tabs.length !== this.tabs.length || tabs.some((tab, index) => tab.id !== this.tabs[index].id)) {
            const selected = this.selected?.id;
            this.rebuildTabs(tabs);
            this.select(this.tabs.find(tab => tab.id === selected) ?? this.tabs[0]);
        }
        this.onOrderChanged();
    };

    private readonly onOrderChanged = (): void => {
        if (this.group !== "trigger-gift") {
            return;
        }
        const commerce = CommerceController.instance;
        if (!this.tabs.length && TriggerGiftController.instance.model.loaded && !commerce.hasTriggerGiftOrder) {
            this.close();
            return;
        }
        if (this.current instanceof TriggerGiftPanel) {
            const gifts = TriggerGiftController.instance;
            const id = this.selected!.id;
            const offer = gifts.model.offersAt(gifts.nowMs).find(row => row.offerId === id);
            const blocked = !commerce.canUseQuote || !!CommerceModel.instance.snapshot.sandboxOrder;
            this.current.render(offer ?? null, blocked, () => gifts.buy(id));
        }
    };

    private rebuildTabs(tabs: PromotionTabData[]): void {
        const content = this.tabScroll.content!;
        this.clearTabs();
        this.tabs = tabs;
        const icons: Readonly<Record<string, SpriteFrame>> = {
            "recharge-shop": this.rechargeIcon, "privilege-shop": this.privilegeIcon,
            "month-card-honor": this.honorIcon, "month-card-supreme": this.supremeIcon,
            "secret-shop": this.secretShopIcon,
            "growth-gift": this.growthGiftIcon,
            "growth-fund": this.growthFundIcon,
            "month-fund-standard": this.monthFundStandardIcon,
            "month-fund-premium": this.monthFundPremiumIcon,
            "packs-daily": this.dailyPackIcon,
            "packs-weekly": this.weeklyPackIcon,
            "packs-monthly": this.monthlyPackIcon,
            "retention-sign-in": this.signInIcon,
            "retention-recharge-low": this.rechargeLowIcon,
            "retention-recharge-high": this.rechargeHighIcon,
        };
        const tabsWidth = this.tabs.length * Layout.TAB_WIDTH;
        const width = Math.max(Layout.WIDTH, tabsWidth);
        const leading = this.group === "month-fund" ? width / 2 : tabsWidth / 2;
        content.getComponent(UITransform)!.setContentSize(width, Layout.TAB_HEIGHT);
        this.cells = this.tabs.map((tab, index) => {
            const node = instantiate(this.tabPrefab);
            const cell = node.getComponent(PromotionTabCell)!;
            const icon = tab.triggerTabGroup === undefined ? icons[tab.id] : `commerce/ui/trigger-gift/tab-${tab.triggerTabGroup}`;
            cell.bind(tab, icon, () => {
                this.awaitDefault = false;
                this.select(tab);
            });
            node.setPosition((index + 0.5) * Layout.TAB_WIDTH - leading, 0, 0);
            node.parent = content;
            return cell;
        });
    }

    private clearTabs(): void {
        for (const cell of this.cells) {
            cell.unbindTab();
            const node = cell.node;
            if (node?.isValid) {
                node.removeFromParent();
                node.destroy();
            }
        }
        this.cells = [];
    }

    private select(tab: PromotionTabData | undefined): void {
        this.cells.forEach((cell, index) => cell.setSelected(this.tabs[index] === tab));
        if (tab) {
            const index = this.tabs.indexOf(tab);
            this.tabScroll.scrollToOffset(new Vec2(Math.max(0, (index + 0.5) * Layout.TAB_WIDTH - Layout.WIDTH / 2), 0), 0);
        }
        if (this.selected === tab && this.current) {
            return;
        }
        this.selected = tab;
        if (this.current) {
            GlobalUI.instance.closeChildren(this.current);
            this.current.node.active = false;
            this.current = undefined;
        }
        if (!tab) {
            return;
        }
        const page = this.pages.get(tab.page);
        if (page) {
            this.show(tab, page);
            return;
        }
        void this.load(tab).then(loaded => {
            if (loaded && this.selected === tab) {
                this.show(tab, loaded);
            }
        });
    }

    private load(tab: PromotionTabData): Promise<EmbeddedPage | undefined> {
        const pending = this.loading.get(tab.page);
        if (pending) {
            return pending;
        }
        const task = PrefabLoader.loadPrefab(PREFABS[tab.page]).then(prefab => {
            if (!this.group || !this.node.isValid) {
                return;
            }
            const node = instantiate(prefab);
            node.active = false;
            node.parent = this.contentHost.node;
            PrefabLoader.retainPrefabForNode(prefab, node);
            try {
                const page = this.openPage(tab, node);
                this.pages.set(tab.page, page);
                return page;
            } catch (error) {
                node.destroy();
                throw error;
            }
        }).catch(error => {
            if (this.group && this.selected?.page === tab.page) {
                GlobalLog.shared.classified("MODULE", "warn", "PromotionShell", String(error));
                GlobalUI.instance.toast(GlobalI18n.instance.t("commerce.feedback.openFailed"));
            }
        }).then(loaded => {
            this.loading?.delete(tab.page);
            return loaded || undefined;
        });
        this.loading.set(tab.page, task);
        return task;
    }

    private openPage(tab: PromotionTabData, node: Node): EmbeddedPage {
        if (tab.page === "recharge") {
            const page = node.getComponent(RechargeShopView)!;
            page.runOpen();
            return page;
        }
        const openItemInfo = this.args!.openItemInfo;
        if (tab.page === "trigger-gift") {
            const page = node.getComponent(TriggerGiftPanel)!;
            page.runOpen({ openItemInfo });
            return page;
        }
        if (tab.periodType) {
            const page = node.getComponent(CommercePacksPage)!;
            page.runOpen({ periodType: tab.periodType, openItemInfo });
            return page;
        }
        if (tab.page === "privilege") {
            const page = node.getComponent(PrivilegeShopView)!;
            page.runOpen({ owner: this, openItemInfo });
            return page;
        }
        if (tab.page === "secret-shop") {
            const page = node.getComponent(SecretShopPage)!;
            page.runOpen({
                openItemInfo,
                goToRetention: track => {
                    const target = this.tabs.find(item => item.retention === track);
                    if (target) {
                        this.select(target);
                    }
                },
            });
            return page;
        }
        if (tab.page === "growth-gift") {
            const page = node.getComponent(GrowthGiftPage)!;
            page.runOpen({
                account: this.args!.account, openItemInfo,
                openRechargeShop: () => this.navigate("recharge", "recharge-shop"),
                openSupremeMonthCard: () => this.navigate("welfare", "month-card-supreme"),
            });
            return page;
        }
        if (tab.page === "growth-fund") {
            const page = node.getComponent(GrowthFundView)!;
            page.runOpen({ openItemInfo: (itemId, quantity) => openItemInfo(page, itemId, quantity) });
            return page;
        }
        if (tab.page === "month-fund") {
            const page = node.getComponent(MonthFundView)!;
            page.selectProduct(tab.fundProductId!);
            page.runOpen({
                owner: this, openItemInfo,
                onGoSupreme: () => this.navigate("welfare", "month-card-supreme"),
            });
            return page;
        }
        if (tab.retention) {
            const page = tab.page === "retention-sign-in"
                ? node.getComponent(RetentionSignInView)! : node.getComponent(RetentionRechargeView)!;
            page.runOpen({ openItemInfo, openRechargeShop: () => this.navigate("recharge", "recharge-shop") });
            return page;
        }
        const page = node.getComponent(MonthCardView)!;
        page.selectCard(tab.cardType!);
        page.runOpen({
            openRechargeShop: () => this.navigate("recharge", "recharge-shop"),
            openItemInfo: (_owner, itemId, quantity) => openItemInfo(this, itemId, quantity),
        });
        return page;
    }

    private show(tab: PromotionTabData, page: EmbeddedPage): void {
        if (page instanceof MonthCardView) {
            page.selectCard(tab.cardType!);
        } else if (page instanceof MonthFundView) {
            page.selectProduct(tab.fundProductId!);
        } else if (page instanceof RetentionRechargeView) {
            page.selectKind(tab.retention === "rechargeDaysLow" ? "RECHARGE_DAYS_LOW" : "RECHARGE_DAYS_HIGH");
        }
        page.setContentSize(this.contentHost.width, this.contentHost.height);
        page.node.active = true;
        this.current = page;
        this.focusPrivilege();
        if (page instanceof TriggerGiftPanel) {
            this.onOrderChanged();
        }
        if (page instanceof GrowthFundView || page instanceof CommercePacksPage) {
            page.onSelected();
        }
        if (tab.page !== "month-card" && tab.page !== "secret-shop" && tab.page !== "growth-gift" && !tab.retention) {
            CommerceController.instance.ensureQuote();
        }
    }

    /** 用实际导航高度收紧壳的视口，再按舞台坐标排列顶部与子页。 */
    private readonly layout = (): void => {
        const node = this.node;
        const visible = ViewportLayoutUtils.fitVisibleRoot(node);
        const navigationHeight = this.args!.bottomNavigationHeight();
        const size = Layout.layout(visible, navigationHeight);
        const position = node.position;
        const bodyHeight = visible.height - navigationHeight;
        node.getComponent(UITransform)!.setContentSize(visible.width, bodyHeight);
        node.setPosition(position.x, position.y + navigationHeight * node.scale.y / 2, position.z);
        this.background.setContentSize(visible.width, visible.height);
        this.background.node.setPosition(0, -navigationHeight / 2, 0);
        this.stage.setContentSize(Layout.WIDTH, size.height);
        this.stage.node.setScale(size.scale, size.scale, 1);
        this.mapHeader.setPosition(0, size.top - Layout.HEADER_HEIGHT / 2, 0);
        this.walletHost.setPosition(-20, size.top - Layout.TOP_ROW_CENTER, 0);
        this.backButton.node.setPosition(Layout.WIDTH / 2 - 56, size.top - Layout.TOP_ROW_CENTER, 0);
        this.tabScroll.node.setPosition(0, size.top - Layout.TAB_TOP - Layout.TAB_HEIGHT / 2, 0);
        this.contentHost.node.setPosition(0, size.contentY, 0);
        this.contentHost.setContentSize(Layout.WIDTH, size.contentHeight);
        this.current?.setContentSize(Layout.WIDTH, size.contentHeight);
    };

    /** 所有现金档共用随壳的确认窗，重开壳时继续显示同一份未完成报价。 */
    private readonly openSandbox = (): void => {
        const { catalog, sandboxOrder } = CommerceModel.instance.snapshot;
        const ui = GlobalUI.instance;
        if (catalog?.sandboxEnabled && sandboxOrder && sandboxOrder.productId !== HERO_PRAYER_PRODUCT && !ui.isOpen(CommerceSandboxView)) {
            void ui.openChild(this, CommerceSandboxView, { order: sandboxOrder }).catch(() => {});
        }
    };

    /** 切号或关壳撤销挂载及页级监听，控制器的幂等结算仍由账号会话负责。 */
    public onClose(): void {
        this.group = undefined;
        this.selected = undefined;
        this.current = undefined;
        this.awaitDefault = false;
        this.clearTabs();
        for (const page of this.pages.values()) {
            page.runDispose();
        }
        this.pages.clear();
    }
}
