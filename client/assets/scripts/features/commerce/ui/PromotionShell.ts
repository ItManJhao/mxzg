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
import { PROMOTION_TABS, type PromotionGroup, type PromotionPage, type PromotionShellArgs, type PromotionTabData,
    type PromotionTabId } from "../data/PromotionData";
import { CommerceEvent } from "../utils/CommerceEvent";
import { FundEvent } from "../utils/FundEvent";
import { PromotionLayoutUtils as Layout } from "../utils/PromotionLayoutUtils";
import { CommerceSandboxView } from "./CommerceSandboxView";
import { CommercePacksPage } from "./CommercePacksPage";
import { GrowthFundView } from "./GrowthFundView";
import { MonthCardView } from "./MonthCardView";
import { MonthFundView } from "./MonthFundView";
import { PrivilegeShopView } from "./PrivilegeShopView";
import { PromotionTabCell } from "./PromotionTabCell";
import { RechargeShopView } from "./RechargeShopView";

const { ccclass, property } = _decorator;
const PREFABS: Readonly<Record<PromotionPage, string>> = {
    recharge: "bundles/module/commerce/prefabs/RechargeShopView",
    privilege: "bundles/module/commerce/prefabs/PrivilegeShopView",
    "month-card": "bundles/module/commerce/prefabs/MonthCardView",
    "growth-fund": "bundles/module/commerce/prefabs/GrowthFundView",
    "month-fund": "bundles/module/commerce/prefabs/MonthFundView",
    "packs-daily": "bundles/module/commerce/prefabs/CommercePacksPage",
    "packs-weekly": "bundles/module/commerce/prefabs/CommercePacksPage",
    "packs-monthly": "bundles/module/commerce/prefabs/CommercePacksPage",
};

type EmbeddedPage = RechargeShopView | MonthCardView | PrivilegeShopView | GrowthFundView | MonthFundView | CommercePacksPage;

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
    @property(SpriteFrame) private growthFundIcon!: SpriteFrame;
    @property(SpriteFrame) private monthFundStandardIcon!: SpriteFrame;
    @property(SpriteFrame) private monthFundPremiumIcon!: SpriteFrame;
    @property(SpriteFrame) private dailyPackIcon!: SpriteFrame;
    @property(SpriteFrame) private weeklyPackIcon!: SpriteFrame;
    @property(SpriteFrame) private monthlyPackIcon!: SpriteFrame;
    @property(UITransform) private contentHost!: UITransform;

    private group?: PromotionGroup;
    private selected?: PromotionTabData;
    private awaitDefault = false;
    private tabs: PromotionTabData[] = [];
    private cells: PromotionTabCell[] = [];
    private readonly pages = new Map<PromotionPage, EmbeddedPage>();
    private readonly loading = new Map<PromotionPage, Promise<EmbeddedPage | undefined>>();
    private current?: EmbeddedPage;

    /** 首次绑定公共栏及窗口级事务；之后的深链仅切换分组和页签。 */
    public onOpen(args: PromotionShellArgs): void {
        if (!this.group) {
            this.onClick(this.backButton, this.close);
            this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, this.layout));
            this.onEvent(CommerceEvent.SandboxReady, this.openSandbox);
            this.onEvent(CommerceEvent.MonthCardUpdated, this.selectDefaultWhenReady);
            this.onEvent(FundEvent.Changed, this.selectDefaultWhenReady);
            const wallet = instantiate(this.walletPrefab);
            wallet.parent = this.walletHost;
            const bar = wallet.getComponent(CurrencyBar)!;
            bar.bindAccount(args.account);
            bar.configure([{ itemId: 900001 }, { itemId: 900002 }]);
            this.openSandbox();
        }
        this.navigate(args.group, args.tabId);
    }

    /** 同一个壳内变换路由，挂载过的子页与沙盒窗仍由本壳持有。 */
    public navigate(group: PromotionGroup, tabId?: PromotionTabId): void {
        if (group !== this.group) {
            this.group = group;
            this.rebuildTabs();
        }
        this.awaitDefault = !tabId && this.defaultStatusDue();
        this.select(this.tabs.find(tab => tab.id === tabId)
            ?? (this.awaitDefault ? undefined : this.claimableTab()) ?? this.tabs[0]);
        if (group === "welfare") {
            MonthCardController.instance.refreshIfDue();
        }
        if (group === "welfare" || group === "month-fund") {
            FundController.instance.refreshIfDue();
        }
    }

    private defaultStatusDue(): boolean {
        return this.group === "month-fund" ? FundController.instance.statusDue
            : this.group === "welfare" && MonthCardController.instance.statusDue;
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
            const card = MonthCardModel.instance.defaultCard();
            if (card?.active && card.claimableDays > 0) {
                return this.tabs.find(tab => tab.cardType === card.cardType);
            }
            if (fund.state?.growth.redDot) {
                return this.tabs.find(tab => tab.id === "growth-fund");
            }
        }
    }

    private rebuildTabs(): void {
        const content = this.tabScroll.content!;
        this.clearTabs();
        this.tabs = PROMOTION_TABS[this.group!].slice().sort((left, right) => left.order - right.order);
        const icons = {
            "recharge-shop": this.rechargeIcon, "privilege-shop": this.privilegeIcon,
            "month-card-honor": this.honorIcon, "month-card-supreme": this.supremeIcon,
            "growth-fund": this.growthFundIcon,
            "month-fund-standard": this.monthFundStandardIcon,
            "month-fund-premium": this.monthFundPremiumIcon,
            "packs-daily": this.dailyPackIcon,
            "packs-weekly": this.weeklyPackIcon,
            "packs-monthly": this.monthlyPackIcon,
        };
        const tabsWidth = this.tabs.length * Layout.TAB_WIDTH;
        const width = Math.max(Layout.WIDTH, tabsWidth);
        const leading = this.group === "month-fund" ? width / 2 : tabsWidth / 2;
        content.getComponent(UITransform)!.setContentSize(width, Layout.TAB_HEIGHT);
        this.cells = this.tabs.map((tab, index) => {
            const node = instantiate(this.tabPrefab);
            const cell = node.getComponent(PromotionTabCell)!;
            cell.bind(tab, icons[tab.id], () => {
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
        if (this.selected === tab && this.current) {
            return;
        }
        this.selected = tab;
        this.cells.forEach((cell, index) => cell.setSelected(this.tabs[index] === tab));
        if (this.current) {
            GlobalUI.instance.closeChildren(this.current);
            this.current.node.active = false;
            this.current = undefined;
        }
        if (!tab) {
            return;
        }
        const index = this.tabs.indexOf(tab);
        this.tabScroll.scrollToOffset(new Vec2(Math.max(0, (index + 0.5) * Layout.TAB_WIDTH - Layout.WIDTH / 2), 0), 0);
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
        }
        page.setContentSize(this.contentHost.width, this.contentHost.height);
        page.node.active = true;
        this.current = page;
        if (page instanceof GrowthFundView || page instanceof CommercePacksPage) {
            page.onSelected();
        }
        if (tab.page !== "month-card") {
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
        if (catalog?.sandboxEnabled && sandboxOrder && !ui.isOpen(CommerceSandboxView)) {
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
