/** 促销壳挂载的成长基金页，读取权威档位和订单状态，负责列表、购买条与页面交互。 */
import { _decorator, Label, Node, Tween, UITransform, Widget, tween } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { CommerceController } from "../CommerceController";
import { CommerceModel } from "../CommerceModel";
import { FundController } from "../FundController";
import type { GrowthFundState, GrowthFundTierState } from "../data/FundData";
import { CommerceDisplayUtils } from "../utils/CommerceDisplayUtils";
import { CommerceEvent } from "../utils/CommerceEvent";
import { FundEvent } from "../utils/FundEvent";
import { GrowthFundTierCell } from "./GrowthFundTierCell";

const { ccclass, property } = _decorator;
const DIAMOND_ID = 900002;
const PURCHASE_LEVEL = 6;
const PURCHASE_SPACE = 70;
const BOARD_BOTTOM = 12;

@ccclass("GrowthFundView")
export class GrowthFundView extends BaseView<{ openItemInfo(itemId: number, quantity: number): void }> {
    @property(SuperScroll) private scroll!: SuperScroll;
    @property(Widget) private boardAlignment!: Widget;
    @property(Node) private purchaseBar!: Node;
    @property(UIButton) private purchaseButton!: UIButton;
    @property(Label) private purchaseLabel!: Label;
    @property(Node) private loadingLabel!: Node;

    private rows: ReadonlyArray<GrowthFundTierState> = [];
    private focusedTier?: number;
    private purchaseShown?: boolean;

    /** 列表、订单和语言监听由壳内页面持有，随关壳释放。 */
    public onOpen(): void {
        this.bindScroll(this.scroll, this.renderTier);
        this.onClick(this.purchaseButton.node, this.buy);
        const refresh = this.createRefreshListener(this.render);
        this.onEvent(FundEvent.Changed, refresh);
        this.onEvent(CommerceEvent.Updated, refresh);
        this.ownListener(GlobalI18n.instance.subscribe(refresh));
        this.render();
        FundController.instance.refreshIfDue();
    }

    /** 跟随壳提供的真实内容高度更新裁剪区，底部始终贴住导航上缘。 */
    public setContentSize(width: number, height: number): void {
        this.node.getComponent(UITransform)!.setContentSize(width, height);
        for (const widget of this.node.getComponentsInChildren(Widget)) {
            widget.updateAlignment();
        }
    }

    /** 切回已挂载页时，定位到当前首个可领或未领档位。 */
    public onSelected(): void {
        this.focus();
    }

    /** 关壳时停止购买条收起的表现任务。 */
    public onClose(): void {
        Tween.stopAllByTarget(this.boardAlignment);
    }

    /** 已领档位稳定置尾，购买、领奖改变目标档时重新定位。 */
    private render(): void {
        const growth = FundController.instance.model.state?.growth;
        const tiers = growth?.tiers ?? [];
        this.rows = tiers.filter(tier => !tier.claimed).concat(tiers.filter(tier => tier.claimed));
        const previousFocus = this.focusedTier;
        const activated = this.purchaseShown === true && growth?.purchased;
        this.focusedTier = (this.rows.find(tier => tier.claimable) ?? this.rows.find(tier => !tier.claimed))?.tierId;
        this.loadingLabel.active = !growth;
        this.renderPurchase(growth);
        this.scroll.list.setData(this.rows);
        if ((activated || previousFocus !== this.focusedTier) && this.node.activeInHierarchy) {
            this.focus();
        }
    }

    private focus(): void {
        const index = this.rows.findIndex(tier => tier.tierId === this.focusedTier);
        if (index <= 0) {
            this.scroll.toStart();
        } else {
            this.scroll.centerItem(index);
        }
    }

    /** 价格来自基金状态，待支付也要覆盖统一商城正在创建的本地订单。 */
    private renderPurchase(growth: GrowthFundState | undefined): void {
        const visible = !!growth && !growth.purchased;
        if (this.purchaseShown !== visible) {
            const animate = this.purchaseShown === true && growth?.purchased && this.node.activeInHierarchy;
            this.purchaseShown = visible;
            this.purchaseBar.active = visible;
            Tween.stopAllByTarget(this.boardAlignment);
            const bottom = visible ? PURCHASE_SPACE : BOARD_BOTTOM;
            if (animate) {
                tween(this.boardAlignment).to(0.2, { bottom }, {
                    easing: "quadOut",
                    onUpdate: () => this.boardAlignment.updateAlignment(),
                }).start();
            } else {
                this.boardAlignment.bottom = bottom;
                this.boardAlignment.updateAlignment();
            }
        }
        if (!growth || !visible) {
            return;
        }
        const i18n = GlobalI18n.instance;
        const controller = FundController.instance;
        const pending = growth.purchasePending || controller.isOrderPending(growth.productId);
        const price = CommerceDisplayUtils.formatPrice("CNY", growth.priceMinor, i18n.locale);
        this.purchaseLabel.string = pending ? i18n.t("commerce.fund.growth.pending")
            : growth.open ? i18n.t("commerce.fund.growth.buy", price) : i18n.t("commerce.fund.growth.locked", PURCHASE_LEVEL);
        this.purchaseButton.setDisabled(!growth.open || pending || controller.busy || !CommerceController.instance.canUseQuote
            || !!CommerceModel.instance.snapshot.sandboxOrder);
    }

    /** 保留原版额外钻石列，从服务端总量扣出首列展示值。领奖继续使用权威档位 ID。 */
    private renderTier(node: Node, tier: GrowthFundTierState): void {
        const controller = FundController.instance;
        const growth = controller.model.state?.growth;
        const total = tier.rewards.find(reward => reward.itemId === DIAMOND_ID)?.quantity ?? 0;
        const bonus = tier.level > 150 ? 618 + (tier.level - 150) * 20 : 618;
        node.getComponent(GrowthFundTierCell)!.show(tier, total - bonus, bonus, !!growth?.purchased, controller.busy,
            () => this.claim(tier.tierId), quantity => this.args!.openItemInfo(DIAMOND_ID, quantity));
    }

    /** 未购买时解释解锁条件，已激活时由控制器确认该档当前可领。 */
    private claim(tierId: number): void {
        const controller = FundController.instance;
        const growth = controller.model.state?.growth;
        if (!growth) {
            return;
        }
        if (!growth.purchased) {
            const i18n = GlobalI18n.instance;
            const message = growth.open ? i18n.t("commerce.fund.growth.buyFirst")
                : i18n.t("commerce.fund.growth.locked", PURCHASE_LEVEL);
            GlobalUI.instance.toast(message);
            return;
        }
        controller.claimGrowth(tierId);
    }

    /** 购买走统一沙盒订单，支付结果从基金 Model 重新渲染。 */
    private buy(): void {
        FundController.instance.buy("growth_fund");
    }
}
