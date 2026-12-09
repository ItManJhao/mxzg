/** 每日首充居中弹窗，展示服务器的三档奖励与充值状态。选中的档位只归本次弹窗。 */
import { _decorator, Label, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { RewardStripItemData } from "../../common/data/CommonComponentData";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { CommercePacksController } from "../CommercePacksController";
import type { DailyPurchaseArgs, DailyPurchaseTierData } from "../data/CommercePacksData";
import { CommerceDisplayUtils } from "../utils/CommerceDisplayUtils";
import { CommercePacksEvent } from "../utils/CommercePacksEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "daily-purchase",
    prefab: "bundles/module/commerce/prefabs/DailyPurchaseView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
    openFailedKey: "commerce.feedback.openFailed",
})
@ccclass("DailyPurchaseView")
export class DailyPurchaseView extends BaseView<DailyPurchaseArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(UITabGroup) private tabs!: UITabGroup;
    @property([Label]) private tierLabels: Label[] = [];
    @property(Label) private progressLabel!: Label;
    @property(RewardStrip) private rewardStrip!: RewardStrip;
    @property(UIButton) private actionButton!: UIButton;
    @property(Label) private actionLabel!: Label;
    @property(UIButton) private closeHint!: UIButton;

    /** 初次打开优先定位到可领奖档。之后的状态推送保留玩家所选档位。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel, 1, 0.92);
        this.onClick(this.closeHint.node, this.close);
        this.onClick(this.actionButton.node, this.activate);
        this.ownListener(this.tabs.onChange(() => this.render()));
        const refresh = this.createRefreshListener(this.render);
        this.onEvent(CommercePacksEvent.Changed, refresh);
        this.ownListener(GlobalI18n.instance.subscribe(refresh));
        this.render(true);
        CommercePacksController.instance.refreshIfDue();
    }

    /** 显示当前档位的差额、奖励和按钮状态，活动已结束时退出弹窗。 */
    private render(initial = false): void {
        const controller = CommercePacksController.instance;
        const state = controller.model.daily;
        if (!state?.unlocked || state.completed) {
            this.close();
            return;
        }
        const selected = initial ? undefined : this.selectedTier();
        const tier = selected ?? state.tiers.find(entry => entry.claimable)
            ?? state.tiers.find(entry => !entry.claimed);
        if (!tier) {
            return;
        }
        this.tabs.select(String(tier.tierId), false);
        const i18n = GlobalI18n.instance;
        const format = (minor: number) => CommerceDisplayUtils.formatPrice(state.currency, minor, i18n.locale);
        state.tiers.forEach((entry, index) => {
            this.tierLabels[index].string = i18n.t("commerce.dailyPurchase.tier", format(entry.requiredMinor));
            this.tabs.tabs[index].redDotAnchor!.active = entry.claimable;
        });
        this.progressLabel.string = tier.claimed ? i18n.t("commerce.dailyPurchase.claimed")
            : tier.claimable ? i18n.t("commerce.dailyPurchase.ready")
            : i18n.t("commerce.dailyPurchase.progress", format(Math.max(0, tier.requiredMinor - state.accruedMinor)));
        this.actionLabel.string = i18n.t(tier.claimed ? "commerce.dailyPurchase.claimed"
            : tier.claimable ? "commerce.dailyPurchase.claim" : "commerce.dailyPurchase.recharge");
        this.actionButton.setDisabled(tier.claimed || (tier.claimable && controller.busy));
        this.rewardStrip.configure(tier.rewards, ({ itemId, quantity }) => this.args!.openItemInfo(this, itemId, quantity),
            this.paintReward);
    }

    private selectedTier(): DailyPurchaseTierData | undefined {
        const state = CommercePacksController.instance.model.daily;
        return state?.tiers.find(tier => String(tier.tierId) === this.tabs.selectedKey);
    }

    /** 保留礼盒自带的红金道具格底板，沿用通用物品格的真实图标和数量。 */
    private readonly paintReward = (node: Node, item: RewardStripItemData | null): void => {
        const view = node.getComponent(BagItemView)!;
        view.show(item, false, item ? BagItemCatalog.face(item.itemId, item.quantity) : undefined);
        view.frame!.active = false;
        if (item) {
            view.count!.string = LocalizedNumberUtils.formatCompact(item.quantity);
        }
    };

    /** 领取意图交给活动控制器。充值深链由应用在本弹窗关闭后处理。 */
    private activate(): void {
        const tier = this.selectedTier();
        if (!tier || tier.claimed) {
            return;
        }
        if (tier.claimable) {
            CommercePacksController.instance.claimDaily(tier.tierId);
            return;
        }
        const { openPacks } = this.args!;
        this.close();
        openPacks();
    }
}
