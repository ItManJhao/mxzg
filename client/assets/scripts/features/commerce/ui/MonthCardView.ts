/** 促销壳复用本页展示两档月卡，选卡交给宿主页签，领取交给 MonthCardController。 */
import { _decorator, Label, Node, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { MonthCardController } from "../MonthCardController";
import { MonthCardModel } from "../MonthCardModel";
import type { MonthCardStatusData, MonthCardViewArgs } from "../data/MonthCardData";
import { CommerceEvent } from "../utils/CommerceEvent";

const { ccclass, property } = _decorator;
const DIAMOND_ITEM_ID = 900002;
const ARTWORK_BOTTOM_BLEED = 14;

@ccclass("MonthCardView")
export class MonthCardView extends BaseView<MonthCardViewArgs> {
    @property(UITransform) private artworkViewport!: UITransform;
    @property(UITransform) private starfields!: UITransform;
    @property(UITransform) private cardDetails!: UITransform;
    @property(Node) private cardSupport!: Node;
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

    private cardType: 1 | 2 = 1;

    /** 首次挂载补读状态，之后由促销壳复用实例切换月卡。 */
    public onOpen(): void {
        this.onClick(this.actionButton.node, this.activate);
        this.onEvent(CommerceEvent.MonthCardUpdated, this.render);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.render();
        MonthCardController.instance.refreshIfDue();
    }

    /** 星光向下衔接导航栏透明上缘，三段卡面仍按宿主安全区缩放。 */
    public setContentSize(width: number, height: number): void {
        this.node.getComponent(UITransform)!.setContentSize(width, height);
        const artworkHeight = height + ARTWORK_BOTTOM_BLEED;
        this.artworkViewport.setContentSize(width, artworkHeight);
        this.artworkViewport.node.setPosition(0, -ARTWORK_BOTTOM_BLEED / 2);
        const artworkScale = Math.max(width / this.starfields.width, artworkHeight / this.starfields.height);
        this.starfields.node.setScale(artworkScale, artworkScale, 1);
        this.starfields.node.setPosition(0, artworkHeight / 2);
        const detailsScale = Math.min(1, width / this.cardDetails.width, height / this.cardDetails.height);
        this.cardDetails.node.setScale(detailsScale, detailsScale, 1);
    }

    /** 宿主选择荣耀或至尊月卡；后续状态推送继续渲染这一档。 */
    public selectCard(cardType: 1 | 2): void {
        this.cardType = cardType;
        if (this.args) {
            this.render();
        }
    }

    /** 当前页签始终展示静态卡面，取到可用状态后再展示奖励数值和操作。 */
    private render(): void {
        this.cardStyles.setState(String(this.cardType));
        const card = this.selectedCard();
        this.cardSupport.active = !!card;
        this.dailyLabel.node.active = !!card;
        this.totalLabel.node.active = !!card;
        if (card) {
            this.renderCard(card, MonthCardController.instance.statusDue);
        }
    }

    private selectedCard(): MonthCardStatusData | undefined {
        const state = MonthCardModel.instance.snapshot;
        return state?.open ? state.cards.find(card => card.cardType === this.cardType) : undefined;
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
            this.args!.openRechargeShop();
        } else if (card.claimableDays > 0) {
            MonthCardController.instance.claim(card.cardType);
        }
    }
}
