/**
 * 英雄详情的神装商城。固定货架按旧套装分组，余额与限购取共享快照，实际购买交给神装控制器。
 * 旧版货架、页签和价格确认由预制体与现有通用商店组件负责。
 */
import type { MarketOffer } from "../../market/data/MarketModelData";
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { CountdownLabel } from "../../../kernel/framework/ui/CountdownLabel";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { RuinsEvent } from "../../ruins/utils/RuinsEvent";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { BagModel } from "../../bag/BagModel";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { MarketBuyView } from "../../market/ui/MarketBuyView";
import { MarketItemCell } from "../../market/ui/MarketItemCell";
import { HeroGodEquipmentController } from "../HeroGodEquipmentController";
import { HeroRosterModel } from "../HeroRosterModel";
import { HeroGodEquipmentCatalogUtils } from "../utils/HeroGodEquipmentCatalogUtils";
import { HeroRosterEvent } from "../utils/HeroRosterEvent";
import { HeroGodEquipmentTabCell } from "./HeroGodEquipmentTabCell";
import { HeroEvent } from "../utils/HeroEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-god-equipment-shop",
    prefab: "bundles/module/hero/prefabs/HeroGodEquipmentShopView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroGodEquipmentShopView")
export class HeroGodEquipmentShopView extends BaseView<void> {
    /** 原版商城面板，短屏时等比缩放。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 右上关闭按钮。 */
    @property(Button) private closeButton: Button | null = null;
    /** 套装分类的横向虚拟列表。 */
    @property(SuperScroll) private tabs: SuperScroll | null = null;
    /** 商品的三列虚拟货架。 */
    @property(SuperScroll) private shelf: SuperScroll | null = null;
    /** 当前账户的真实神装碎片余额。 */
    @property(Label) private currencyLabel: Label | null = null;
    /** 到旧版日限购刷新时间的倒计时。 */
    @property(Label) private resetLabel: Label | null = null;
    /** 当前分类是原策划套装编号，每次进入默认首类。 */
    private section = 1;
    /** 上次渲染的日截止 Unix 秒，用于零点切换时重新绑定货架。 */
    private visibleReset = 0;
    /** 当前刷新标签是否使用已校准的服务器时钟。 */
    private clockReady = false;

    /** 绑定虚拟列表、共享快照以及时钟，在退出时随页面解绑。 */
    public onOpen(): void {
        const config = HeroGodEquipmentCatalogUtils.read();
        const sections = Array.from(new Set(config?.products.map(product => product.section) ?? [])).sort((a, b) => a - b);
        this.section = sections[0] ?? 1;
        this.visibleReset = 0;
        this.tabs!.validateBindings();
        this.shelf!.validateBindings();
        this.onClick(this.closeButton!, this.close);
        // 神装碎片来源 61，商城与背包使用同一条受门槛保护的导航。
        this.onClick(this.currencyLabel!.node.parent!, () => {
            this.close();
            GlobalEvent.instance.emit(RuinsEvent.Navigate, "ruins");
        });
        this.bindScroll(this.tabs!, this.showTab, this.selectSection);
        this.bindScroll(this.shelf!, this.showOffer);
        this.bindPanelScale(this.panel!, 0.98, 0.95);
        this.onEvent(BagEvent.BagUpdate, this.render);
        this.onEvent(HeroRosterEvent.Updated, this.render);
        this.onEvent(HeroEvent.GodEquipmentUpdated, this.render);
        this.ownListener(GlobalI18n.instance.subscribe(() => {
            this.tabs!.list.refresh();
            this.render();
        }));
        this.schedule(this.tick, 1);
        this.ownListener(() => this.unschedule(this.tick));
        this.tabs!.list.setData(sections);
        this.tabs!.toStart();
        this.render();
    }

    /** 关闭后停止当前刷新标签的日历时钟。 */
    public onClose(): void {
        this.resetLabel?.node.getComponent(CountdownLabel)?.stop();
    }

    /** 绑定当前看到的套装名称及选中状态。 */
    private showTab(node: Node, section: number): void {
        node.getComponent(HeroGodEquipmentTabCell)!.show(HeroGodEquipmentCatalogUtils.setName(section),
            section === this.section);
    }

    /** 切换套装类别，货架从首格显示，保留横向页签位置。 */
    private selectSection(section: number): void {
        this.section = section;
        this.tabs!.list.refresh();
        this.render();
        this.shelf!.toStart();
    }

    /** 从现有角色快照和固定货架投影一个实时购买选项。 */
    private offer(productId: number): MarketOffer | null {
        const state = HeroRosterModel.instance.snapshot.godEquipment?.shop;
        const config = HeroGodEquipmentCatalogUtils.read();
        const product = config?.products.find(item => item.productId === productId);
        if (!state || !config || !product) {
            return null;
        }
        const reset = HeroGodEquipmentCatalogUtils.resetAt(state, GlobalClock.instance.nowSeconds());
        const purchased = reset === state.resetAt ? state.purchases.find(item => item.productId === productId)?.purchased : 0;
        return HeroGodEquipmentCatalogUtils.offer(product, config.currency, purchased ?? 0);
    }

    /** 重绘当前分类，角色资产变化不会丢失滚动位置。 */
    private render(): void {
        const state = HeroRosterModel.instance.snapshot.godEquipment?.shop;
        const config = HeroGodEquipmentCatalogUtils.read();
        const now = GlobalClock.instance.nowSeconds();
        this.clockReady = now !== null;
        if (!state || !config) {
            this.visibleReset = 0;
            this.currencyLabel!.string = "";
            this.shelf!.list.clear();
            this.updateResetLabel();
            return;
        }
        this.visibleReset = HeroGodEquipmentCatalogUtils.resetAt(state, now);
        this.currencyLabel!.string = LocalizedNumberUtils.formatCompact(BagModel.instance.quantity(config.currency));
        const current: MarketOffer[] = [];
        for (const product of config.products) {
            if (product.section === this.section) {
                const bought = this.visibleReset === state.resetAt
                    ? state.purchases.find(item => item.productId === product.productId)?.purchased : 0;
                current.push(HeroGodEquipmentCatalogUtils.offer(product, config.currency, bought ?? 0));
            }
        }
        this.shelf!.list.setData(current);
        this.updateResetLabel();
    }

    /** 用同一个通用商品格显示先验报价，购买和商品说明分开。 */
    private showOffer(node: Node, offer: MarketOffer): void {
        node.getComponent(MarketItemCell)!.render(offer, HeroGodEquipmentController.instance.busy,
            () => this.showItem(offer), () => this.confirmPurchase(offer),
            BagModel.instance.quantity(offer.costItemId) >= offer.costQuantity);
    }

    /** 打开商品配置说明，兑换结果所得品质仍由服务器独立抽取。 */
    private showItem(offer: MarketOffer): void {
        const face = BagItemCatalog.face(offer.itemId, offer.quantity);
        void GlobalUI.instance.openChild(this, BagInfoView, { source: "description", face })
            .catch(() => { /* 开窗异常由 GlobalUI 统一反馈。 */ });
    }

    /** 购买确认复用旧商品数量弹窗，报价过期或余额变化时重新校验。 */
    private confirmPurchase(offer: MarketOffer): void {
        const state = HeroRosterModel.instance.snapshot.godEquipment?.shop;
        if (!state || this.visibleReset !== HeroGodEquipmentCatalogUtils.resetAt(state, GlobalClock.instance.nowSeconds())) {
            this.render();
            return;
        }
        const resetAt = this.visibleReset;
        if (HeroGodEquipmentCatalogUtils.maximum(offer, BagModel.instance.quantity(offer.costItemId)) <= 0) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("heroGrowth.god.fragmentMissing"));
            return;
        }
        const controller = HeroGodEquipmentController.instance;
        void GlobalUI.instance.openChild(this, MarketBuyView, {
            offer,
            refreshOn: [HeroEvent.GodEquipmentUpdated, HeroRosterEvent.Updated],
            read: () => {
                const current = HeroRosterModel.instance.snapshot.godEquipment?.shop;
                const latest = this.offer(offer.productId);
                if (!latest || !current || HeroGodEquipmentCatalogUtils.resetAt(current, GlobalClock.instance.nowSeconds()) !== resetAt) {
                    return null;
                }
                return {
                    offer: latest,
                    maximum: HeroGodEquipmentCatalogUtils.maximum(latest, BagModel.instance.quantity(latest.costItemId)),
                    busy: controller.busy,
                };
            },
            buy: quantity => controller.buy(offer.productId, quantity, resetAt),
        }).catch(() => { /* 开窗异常由 GlobalUI 统一反馈。 */ });
    }

    /** 通过统一服务器时钟更新每日限购倒计时，跨日当秒重绘。 */
    private tick(): void {
        const state = HeroRosterModel.instance.snapshot.godEquipment?.shop;
        const now = GlobalClock.instance.nowSeconds();
        if ((now !== null) !== this.clockReady
            || (state && HeroGodEquipmentCatalogUtils.resetAt(state, now) !== this.visibleReset)) {
            this.render();
        }
    }

    /** 显示距每日限购刷新还剩多久，缺少校准时间或截止时刻时显示每日刷新说明。 */
    private updateResetLabel(): void {
        const countdown = this.resetLabel!.node.getComponent(CountdownLabel)!;
        if (this.clockReady && this.visibleReset > 0) {
            countdown.startUntil(this.visibleReset, { formatKey: "heroGrowth.god.resetCountdown" });
        } else {
            countdown.stop();
            this.resetLabel!.string = GlobalI18n.instance.t("heroGrowth.god.resetDaily");
        }
    }
}
