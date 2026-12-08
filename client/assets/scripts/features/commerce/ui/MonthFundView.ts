/** 促销壳复用本页展示两档月度基金，购买及批领交给 FundController。 */
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { CommerceController } from "../CommerceController";
import { CommerceModel } from "../CommerceModel";
import { FundController } from "../FundController";
import type { FundRewardData, MonthFundProductId, MonthFundProductState, MonthFundState } from "../data/FundData";
import type { MonthFundViewArgs } from "../data/MonthFundViewData";
import { CommerceDisplayUtils } from "../utils/CommerceDisplayUtils";
import { CommerceEvent } from "../utils/CommerceEvent";
import { FundEvent } from "../utils/FundEvent";
import { MonthFundPreviewView } from "./MonthFundPreviewView";

const { ccclass, property } = _decorator;
const DIAMOND_ITEM_ID = 900002;
const DURATION_DAYS = 30;
const KEY = "commerce.fund.month.";

@ccclass("MonthFundView")
export class MonthFundView extends BaseView<MonthFundViewArgs> {
    @property(UITransform) private canvas!: UITransform;
    @property(Node) private standardArt!: Node;
    @property(Node) private premiumArt!: Node;
    @property(RewardStrip) private totalRewards!: RewardStrip;
    @property(Button) private previewButton!: Button;
    @property(UIButton) private actionButton!: UIButton;
    @property(Label) private actionLabel!: Label;
    @property(Label) private detailLabel!: Label;
    @property(Label) private countdownLabel!: Label;
    @property(Node) private actionRedDot!: Node;
    @property(Node) private valueBadge!: Node;

    private productId: MonthFundProductId = "month_fund_21";
    private renderedDays?: MonthFundProductState["days"];

    /** 随宿主挂载一次，切档和服务器推送复用同一份页面。 */
    public onOpen(args?: MonthFundViewArgs): void {
        super.onOpen(args);
        const refresh = this.createRefreshListener(this.render);
        this.onEvent(FundEvent.Changed, refresh);
        this.onEvent(CommerceEvent.Updated, refresh);
        this.ownListener(GlobalI18n.instance.subscribe(refresh));
        this.onClick(this.previewButton, this.openPreview);
        this.onClick(this.actionButton.node, this.activate);
        this.schedule(this.updateCountdown, 1);
        this.render();
        FundController.instance.refreshIfDue();
    }

    /** 按壳的安全区延伸，底部与主城导航衔接。 */
    public setContentSize(width: number, height: number): void {
        this.node.getComponent(UITransform)!.setContentSize(width, height);
        this.canvas.node.setScale(width / this.canvas.width, height / this.canvas.height, 1);
    }

    /** 宿主页签切换时清理旧档奖励预览。 */
    public selectProduct(productId: MonthFundProductId): void {
        if (productId !== this.productId) {
            GlobalUI.instance.closeChildren(this);
            this.productId = productId;
        }
        if (this.args) {
            this.render();
        }
    }

    /** 停止购窗倒计时并释放本页物品展示。 */
    public onClose(): void {
        this.unschedule(this.updateCountdown);
        this.totalRewards.clear();
        this.renderedDays = undefined;
    }

    /** 切组隐藏时撤回还在加载或已打开的报酬一览。 */
    protected onDisable(): void {
        GlobalUI.instance.closeChildren(this);
    }

    private currentProduct(month?: MonthFundState): MonthFundProductState | undefined {
        return month?.products.find(product => product.productId === this.productId);
    }

    /** 同一次快照驱动奖励预览、行动按钮和累计进度。 */
    private render(): void {
        const controller = FundController.instance;
        const month = controller.model.state?.month;
        const product = this.currentProduct(month);
        this.standardArt.active = this.productId === "month_fund_21";
        this.premiumArt.active = !this.standardArt.active;
        this.renderRewards(product);
        this.previewButton.interactable = !!product?.days.length;

        const i18n = GlobalI18n.instance;
        this.actionRedDot.active = !!product?.redDot;
        this.valueBadge.active = false;
        this.detailLabel.string = "";
        if (!month || !product) {
            this.actionLabel.string = i18n.t(KEY + "loading");
            this.actionButton.setDisabled(true);
        } else if (product.purchased) {
            this.renderPurchased(month, product);
        } else {
            this.renderOffer(month, product);
        }
        this.updateCountdown();
    }

    /** 汇总 D0–D30 各道具的权威数量，D0 单独用于购后即得说明。 */
    private renderRewards(product?: MonthFundProductState): void {
        if (!product) {
            this.totalRewards.clear();
            this.renderedDays = undefined;
            return;
        }
        if (this.renderedDays === product.days) {
            return;
        }
        const totals = new Map<number, number>();
        for (const day of product.days) {
            for (const reward of day.rewards) {
                totals.set(reward.itemId, (totals.get(reward.itemId) ?? 0) + reward.quantity);
            }
        }
        const rewards: FundRewardData[] = [];
        totals.forEach((quantity, itemId) => rewards.push({ itemId, quantity }));
        rewards.sort((left, right) => left.itemId - right.itemId);
        this.totalRewards.configure(rewards, reward => this.args!.openItemInfo(this.args!.owner, reward.itemId, reward.quantity));
        this.renderedDays = product.days;
    }

    private renderOffer(month: MonthFundState, product: MonthFundProductState): void {
        const controller = FundController.instance;
        const i18n = GlobalI18n.instance;
        const instant = product.days.find(day => day.day === 0)?.rewards.find(reward => reward.itemId === DIAMOND_ITEM_ID);
        if (instant) {
            this.detailLabel.string = i18n.t(KEY + "instant",
                new Intl.NumberFormat(i18n.locale).format(instant.quantity));
        }
        if (product.purchasePending || controller.isOrderPending(product.productId)) {
            this.actionLabel.string = i18n.t(KEY + "pending");
            this.actionButton.setDisabled(true);
        } else if (!month.purchaseOpen) {
            this.actionLabel.string = i18n.t(KEY + "cooldown");
            this.actionButton.setDisabled(true);
        } else if (!month.passActive) {
            this.actionLabel.string = i18n.t(KEY + "activatePass");
            this.actionButton.setDisabled(controller.statusDue);
        } else {
            this.actionLabel.string = CommerceDisplayUtils.formatPrice("CNY", product.priceMinor, i18n.locale);
            this.actionButton.setDisabled(controller.statusDue || controller.busy
                || !CommerceController.instance.canUseQuote || !!CommerceModel.instance.snapshot.sandboxOrder);
            this.valueBadge.active = true;
        }
    }

    private renderPurchased(month: MonthFundState, product: MonthFundProductState): void {
        const controller = FundController.instance;
        const i18n = GlobalI18n.instance;
        const progress = i18n.t(KEY + "progress", product.claimedDays, DURATION_DAYS);
        this.detailLabel.string = product.pendingSettlementDays > 0
            ? i18n.t(KEY + "progressSettlement", progress, product.pendingSettlementDays) : progress;
        if (product.claimableDays > 0) {
            this.actionLabel.string = i18n.t(KEY + "claim", product.claimableDays);
        } else if (product.pendingSettlementDays > 0) {
            this.actionLabel.string = i18n.t(KEY + "settlement");
        } else if (product.claimedDays >= DURATION_DAYS) {
            this.actionLabel.string = i18n.t(KEY + "completed");
        } else {
            const settled = month.settlesAtMs > 0 && month.settlesAtMs <= controller.serverTimeMs;
            this.actionLabel.string = i18n.t(KEY + (settled ? "settled" : "tomorrow"));
        }
        this.actionButton.setDisabled(product.claimableDays === 0 || controller.statusDue || controller.busy);
    }

    /** 倒计时只呈现服务器截止时刻，下一轮是否开放由状态回包决定。 */
    private updateCountdown(): void {
        const controller = FundController.instance;
        const month = controller.model.state?.month;
        const product = this.currentProduct(month);
        if (!month || !product || product.purchased) {
            this.countdownLabel.string = "";
            return;
        }
        const now = controller.serverTimeMs;
        const awaitingSettlement = !month.purchaseOpen && month.cooldownEndsAtMs === 0 && month.settlesAtMs > now;
        const deadline = month.purchaseOpen ? month.windowEndsAtMs
            : awaitingSettlement ? month.settlesAtMs : month.cooldownEndsAtMs;
        if (deadline <= 0) {
            this.countdownLabel.string = "";
            return;
        }
        let seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
        if (seconds === 0 && month.purchaseOpen) {
            this.actionButton.setDisabled(true);
        }
        const days = Math.floor(seconds / 86400);
        seconds %= 86400;
        const time = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
            .map(part => String(part).padStart(2, "0")).join(":");
        const i18n = GlobalI18n.instance;
        const remaining = days ? i18n.t(KEY + "daysTime", days, time) : time;
        const countdown = month.purchaseOpen ? "purchaseEnds" : awaitingSettlement ? "settlesIn" : "nextWindow";
        this.countdownLabel.string = i18n.t(KEY + countdown, remaining);
    }

    private activate(): void {
        const controller = FundController.instance;
        const month = controller.model.state?.month;
        const product = this.currentProduct(month);
        if (!month || !product) {
            return;
        }
        if (product.purchased) {
            controller.claimMonth(product.productId);
        } else if (month.purchaseOpen && month.windowEndsAtMs > controller.serverTimeMs) {
            if (month.passActive) {
                controller.buy(product.productId);
            } else {
                this.args!.onGoSupreme();
            }
        }
    }

    private openPreview(): void {
        const ui = GlobalUI.instance;
        void ui.openChild(this, MonthFundPreviewView, {
            productId: this.productId,
            openItemInfo: this.args!.openItemInfo,
        }).catch(error => {
            if (!GlobalUI.isOpenCancelled(error)) {
                ui.toast(GlobalI18n.instance.t("commerce.feedback.openFailed"));
            }
        });
    }
}
