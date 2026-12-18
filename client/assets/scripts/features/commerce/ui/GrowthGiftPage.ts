/** 充值壳挂载的成长礼包页。只在可见时读取档位，跳转交给壳，交易及到账由控制器和全局奖励窗处理。 */
import { _decorator, Node, UITransform, Widget } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { EventScope } from "../../../kernel/framework/EventScope";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { GrowthGiftController } from "../GrowthGiftController";
import { GrowthGiftModel } from "../GrowthGiftModel";
import type { GrowthGiftItem, GrowthGiftPageArgs, GrowthGiftTierState } from "../data/GrowthGiftData";
import { GrowthGiftEvent } from "../utils/GrowthGiftEvent";
import { GrowthGiftUtils } from "../utils/GrowthGiftUtils";
import { GrowthGiftCell } from "./GrowthGiftCell";

const { ccclass, property } = _decorator;

@ccclass("GrowthGiftPage")
export class GrowthGiftPage extends BaseView<GrowthGiftPageArgs> {
    @property(Node) private banner!: Node;
    @property(I18nText) private total!: I18nText;
    @property(I18nText) private rank!: I18nText;
    @property(I18nText) private next!: I18nText;
    @property(I18nText) private rule!: I18nText;
    @property(RewardStrip) private dailyRewards!: RewardStrip;
    @property(UIButton) private dailyAction!: UIButton;
    @property(I18nText) private dailyLabel!: I18nText;
    @property(Node) private dailyDot!: Node;
    @property(I18nText) private status!: I18nText;
    @property(SuperScroll) private scroll!: SuperScroll;
    private readonly subscriptions = new EventScope("GrowthGiftPage");

    /** 壳会缓存本页，按钮和列表只绑定一次。 */
    public onOpen(): void {
        this.onClick(this.dailyAction.node, this.onDaily);
        this.onClick(this.status.node, () => GrowthGiftController.instance.refresh());
        this.bindScroll(this.scroll, this.renderTier);
        this.ownListener(() => this.subscriptions.clear());
    }

    /** 登录时已同步，首次进入若缺快照再补读。 */
    protected onEnable(): void {
        this.subscriptions.add(GlobalEvent.instance.on(GrowthGiftEvent.Updated, this, this.render));
        this.subscriptions.add(GlobalI18n.instance.subscribe(() => this.render()));
        this.render();
        const controller = GrowthGiftController.instance;
        if (!GrowthGiftModel.instance.state && !controller.busy) {
            controller.refresh();
        }
    }

    /** 切签撤掉显示期监听，已提交的请求仍由会话处理。 */
    protected onDisable(): void {
        this.subscriptions.clear();
    }

    /** 列表下沿随充值壳可用高度变化，保留底栏净空。 */
    public setContentSize(width: number, height: number): void {
        this.node.getComponent(UITransform)!.setContentSize(width, height);
        for (const widget of this.node.getComponentsInChildren(Widget)) {
            widget.updateAlignment();
        }
    }

    /** 日奖展示当前档，领取状态与升档相互独立。下一档门槛是累计金额，0 表示已满档。 */
    private render(): void {
        const state = GrowthGiftModel.instance.state;
        const busy = GrowthGiftController.instance.busy;
        this.banner.active = !!state;
        this.status.node.active = !state;
        if (!state) {
            this.status.setKey(busy ? "commerce.growthGift.loading" : "commerce.growthGift.retry");
            this.dailyRewards.clear();
            this.scroll.list.clear();
            return;
        }
        this.total.setKey("commerce.growthGift.total", GrowthGiftUtils.money(state.totalRecharge));
        this.rank.setKey("commerce.growthGift.rank", state.currentTierId);
        if (state.nextTierNeedRecharge === 0) {
            this.next.setKey("commerce.growthGift.max");
        } else {
            this.next.setKey("commerce.growthGift.next", GrowthGiftUtils.money(state.nextTierNeedRecharge - state.totalRecharge));
        }
        this.rule.setKey(state.dailyClaimed ? "commerce.growthGift.tomorrow" : "commerce.growthGift.rule");
        this.dailyRewards.configure(state.dailyRewards, this.inspect);
        this.dailyLabel.setKey(state.dailyClaimed ? "commerce.growthGift.claimed"
            : state.supremeCardActive ? "commerce.growthGift.claim" : "commerce.growthGift.activate");
        this.dailyDot.active = GrowthGiftModel.instance.canClaimDaily;
        this.dailyAction.setDisabled(state.dailyClaimed || busy);
        this.scroll.list.setData(GrowthGiftUtils.visibleTiers(state.tiers));
    }

    private readonly inspect = (item: GrowthGiftItem): void => {
        this.args!.openItemInfo(this, item.itemId, item.quantity);
    };

    /** 两个奖励区都把原始数量交给详情页。 */
    private renderTier(node: Node, tier: GrowthGiftTierState): void {
        const total = GrowthGiftModel.instance.state!.totalRecharge;
        node.getComponent(GrowthGiftCell)!.show(tier, GrowthGiftUtils.money(total), GrowthGiftController.instance.busy,
            () => this.onTier(tier), this.inspect);
    }

    /** 未开卡先征得同意再跨组，已开卡直接领取。 */
    private onDaily(): void {
        const state = GrowthGiftModel.instance.state;
        if (!state || state.dailyClaimed) {
            return;
        }
        if (state.supremeCardActive) {
            GrowthGiftController.instance.dailyClaim();
            return;
        }
        const i18n = GlobalI18n.instance;
        this.confirm(i18n.t("commerce.growthGift.confirmCard"), this.args!.openSupremeMonthCard, i18n.t("commerce.growthGift.activate"));
    }

    /** 门槛未满足直接去充值，已解锁先按当前余额选择充值引导或扣钻确认。 */
    private onTier(tier: GrowthGiftTierState, confirmed = false): void {
        if (tier.purchased) {
            return;
        }
        if (!tier.unlocked) {
            this.args!.openRechargeShop();
            return;
        }
        const i18n = GlobalI18n.instance;
        const missing = tier.costDiamonds - (this.args!.account.snapshot.role?.diamonds ?? 0);
        if (missing > 0) {
            this.confirm(i18n.t("commerce.growthGift.insufficient", missing), this.args!.openRechargeShop, i18n.t("commerce.growthGift.recharge"));
            return;
        }
        if (!confirmed) {
            this.confirm(i18n.t("commerce.growthGift.confirmBuy", tier.costDiamonds, tier.tierId),
                () => this.onTier(tier, true));
        } else if (!GrowthGiftController.instance.buy(tier.tierId)) {
            GlobalUI.instance.toast(i18n.t("commerce.feedback.requestFailed"));
        }
    }

    /** 确认窗随子页关闭，切签撤窗时不追加错误提示。 */
    private confirm(message: string, onConfirm: () => void, confirmText?: string): void {
        const ui = GlobalUI.instance;
        if (ui.isOpen(ConfirmView)) {
            return;
        }
        const i18n = GlobalI18n.instance;
        void ui.openChild(this, ConfirmView, {
            title: i18n.t("commerce.growthGift.title"), message, confirmText, onConfirm,
        }).catch(error => {
            if (!GlobalUI.isOpenCancelled(error)) {
                ui.toast(i18n.t("commerce.feedback.openFailed"));
            }
        });
    }
}
