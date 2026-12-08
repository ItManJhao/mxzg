/** 渲染双月卡权威状态，页签选择只保留在本次开窗期间。 */
import { _decorator, Label, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { MonthCardController } from "../MonthCardController";
import { MonthCardModel } from "../MonthCardModel";
import type { MonthCardStatusData, MonthCardViewArgs } from "../data/MonthCardData";
import { CommerceEvent } from "../utils/CommerceEvent";

const { ccclass, property } = _decorator;
const DIAMOND_ITEM_ID = 900002;

@UIRegistry.view({
    id: "month-card",
    prefab: "bundles/module/commerce/prefabs/MonthCardView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
    openFailedKey: "commerce.monthCard.openFailed",
})
@ccclass("MonthCardView")
export class MonthCardView extends BaseView<MonthCardViewArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(UIButton) private closeButton!: UIButton;
    @property(UITabGroup) private tabs!: UITabGroup;
    @property(UIStateSwitch) private cardStyles!: UIStateSwitch;
    @property(UIStateSwitch) private cardStatus!: UIStateSwitch;
    @property(Label) private progressLabel!: Label;
    @property(Sprite) private progressFill!: Sprite;
    @property(Label) private activeLabel!: Label;
    @property(Label) private claimableLabel!: Label;
    @property(Label) private settlementLabel!: Label;
    @property(Label) private dailyLabel!: Label;
    @property(Label) private totalLabel!: Label;
    @property(RewardStrip) private rewardStrip!: RewardStrip;
    @property(UIButton) private actionButton!: UIButton;
    @property(UIStateSwitch) private actionStates!: UIStateSwitch;

    private preferDefault = true;

    /** 默认优先打开可领卡；状态未到达时保留页面等待。 */
    public onOpen(): void {
        this.preferDefault = true;
        this.bindPanelScale(this.panel, 0.94, 0.92);
        this.onClick(this.closeButton.node, () => this.close());
        this.onClick(this.actionButton.node, this.activate);
        this.ownListener(this.tabs.onChange(() => {
            this.preferDefault = false;
            this.render();
        }));
        this.onEvent(CommerceEvent.MonthCardUpdated, this.render);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.render();
        MonthCardController.instance.refreshIfDue();
    }

    /** 首次有效回包选择可领卡，后续刷新保留本次选中的页签。 */
    private render(): void {
        const model = MonthCardModel.instance;
        const state = model.snapshot;
        if (!state) {
            this.actionButton.setDisabled(true);
            return;
        }
        if (!state.open) {
            this.close();
            return;
        }
        const controller = MonthCardController.instance;
        const due = controller.statusDue;
        const awaitingDefault = this.preferDefault && (due || controller.busy);
        const card = (this.preferDefault && !awaitingDefault ? undefined : this.selectedCard()) ?? model.defaultCard();
        if (!card) {
            return;
        }
        if (!awaitingDefault) {
            this.preferDefault = false;
        }
        const key = String(card.cardType);
        this.tabs.select(key, false);
        this.cardStyles.setState(key);
        for (const tab of this.tabs.tabs) {
            const entry = state.cards.find(candidate => String(candidate.cardType) === tab.key);
            tab.redDotAnchor!.active = !!entry?.active && entry.claimableDays > 0;
        }
        this.renderCard(card, due || awaitingDefault);
    }

    private selectedCard(): MonthCardStatusData | undefined {
        const cardType = Number(this.tabs.selectedKey);
        return MonthCardModel.instance.snapshot?.cards.find(card => card.cardType === cardType);
    }

    /** 已领天数加当前未领天数等于已解锁天数，剩余天数含今天。 */
    private renderCard(card: MonthCardStatusData, awaitingStatus: boolean): void {
        const i18n = GlobalI18n.instance;
        const number = new Intl.NumberFormat(i18n.locale);
        this.dailyLabel.string = i18n.t("commerce.monthCard.daily", number.format(card.dailyDiamonds));
        this.totalLabel.string = i18n.t("commerce.monthCard.total", card.durationDays, number.format(card.dailyDiamonds * card.durationDays));
        this.rewardStrip.configure([{ itemId: DIAMOND_ITEM_ID, quantity: card.dailyDiamonds }], item => {
            this.args!.openItemInfo(this, item.itemId, item.quantity);
        });

        this.cardStatus.setState(card.active ? "active" : "inactive");
        if (card.active) {
            const remaining = card.durationDays - card.claimedDays - card.claimableDays + 1;
            this.activeLabel.string = i18n.t("commerce.monthCard.active", remaining, card.claimedDays,
                card.durationDays, card.endsOnExclusive);
        } else {
            this.progressLabel.string = i18n.t("commerce.monthCard.progress",
                number.format(card.cycleCredit / 100), number.format(card.thresholdCredit / 100));
            this.progressFill.fillRange = Math.min(1, card.cycleCredit / card.thresholdCredit);
        }
        const claimable = card.active && card.claimableDays > 0;
        this.claimableLabel.node.active = claimable;
        if (claimable) {
            this.claimableLabel.string = i18n.t("commerce.monthCard.claimable", card.claimableDays,
                number.format(card.dailyDiamonds * card.claimableDays));
        }
        this.settlementLabel.node.active = card.pendingSettlementDays > 0;
        if (card.pendingSettlementDays > 0) {
            this.settlementLabel.string = i18n.t("commerce.monthCard.settlement");
        }
        this.actionStates.setState(!card.active ? "recharge" : claimable ? "claim" : "waiting");
        this.actionButton.setDisabled(awaitingStatus || (card.active && (!claimable || MonthCardController.instance.busy)));
    }

    /** 未激活跳商城；已激活把当前卡的批领交给认证通道。 */
    private activate(): void {
        const card = this.selectedCard();
        if (!card || MonthCardController.instance.statusDue) {
            return;
        }
        if (!card.active) {
            const { openRechargeShop } = this.args!;
            this.close();
            openRechargeShop();
        } else if (card.claimableDays > 0) {
            MonthCardController.instance.claim(card.cardType);
        }
    }
}
