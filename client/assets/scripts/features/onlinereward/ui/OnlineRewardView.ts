/** 在线奖励弹窗只负责选档、倒计时与月卡引导，领取结果由全局发奖推送展示。 */
import { _decorator, Button, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { MonthCardModel } from "../../commerce/MonthCardModel";
import { CommerceEvent } from "../../commerce/utils/CommerceEvent";
import type { OnlineRewardViewArgs } from "../data/OnlineRewardData";
import { OnlineRewardController } from "../OnlineRewardController";
import { OnlineRewardEvent } from "../utils/OnlineRewardEvent";
import { OnlineRewardUtils } from "../utils/OnlineRewardUtils";
import { OnlineRewardCell } from "./OnlineRewardCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "online-reward",
    prefab: "bundles/module/onlinereward/prefabs/OnlineRewardView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("OnlineRewardView")
export class OnlineRewardView extends BaseView<OnlineRewardViewArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(Button) private monthCard!: Button;
    @property(I18nText) private offer!: I18nText;
    @property([OnlineRewardCell]) private cells: OnlineRewardCell[] = [];
    @property(I18nText) private countdown!: I18nText;

    private readonly controller = OnlineRewardController.instance;

    /** 显示期只更新倒计时和领取状态，语言切换时重绘数量。 */
    public onOpen(args: OnlineRewardViewArgs): void {
        this.bindPanelScale(this.panel, 0.96, 0.95);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.monthCard, () => {
            this.close();
            args.openMonthCard();
        });
        this.cells.forEach((cell, index) => this.onClick(cell.button, () => this.select(index)));
        this.onEvent(CommerceEvent.MonthCardUpdated, this.renderOffer);
        this.onEvent(OnlineRewardEvent.Changed, this.refresh);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.renderItems()));
        this.schedule(this.refresh, 1);
        this.ownListener(() => this.unschedule(this.refresh));
        this.renderItems();
        this.renderOffer();
        this.refresh();
    }

    private renderItems(): void {
        this.controller.model.state?.tiers.forEach((tier, index) => this.cells[index].setReward(tier));
    }

    private get cardPrice(): number | null {
        const card = MonthCardModel.instance.snapshot?.cards.find(row => row.cardType === 1);
        return card ? card.thresholdCredit / 100 : null;
    }

    private readonly renderOffer = (): void => {
        const price = this.cardPrice;
        if (price === null) {
            this.offer.setKey("onlineReward.offer");
        } else {
            this.offer.setKey("onlineReward.price", price);
        }
    };

    private readonly refresh = (): void => {
        const { state, onlineSeconds } = this.controller.model;
        if (!state || state.completed) {
            this.close();
            return;
        }
        state.tiers.forEach((tier, index) => {
            this.cells[index].show(OnlineRewardUtils.action(tier, onlineSeconds, state.hasActiveMonthCard));
        });
        const left = OnlineRewardUtils.remaining(state, onlineSeconds);
        this.countdown.node.active = left !== null;
        if (left !== null) {
            this.countdown.setKey("onlineReward.next", OnlineRewardUtils.formatTime(left));
        }
    };

    /** 点击时重新读当前档位，等待、无卡和已领都不发请求。 */
    private select(index: number): void {
        const { state, onlineSeconds } = this.controller.model;
        if (!state || state.completed || this.controller.busy) {
            return;
        }
        const tier = state.tiers[index];
        const action = OnlineRewardUtils.action(tier, onlineSeconds, state.hasActiveMonthCard);
        const i18n = GlobalI18n.instance;
        if (action === "waiting") {
            const time = OnlineRewardUtils.formatTime(tier.requiredSeconds + 1 - onlineSeconds);
            GlobalUI.instance.toast(i18n.t("onlineReward.wait", time));
        } else if (action === "guide") {
            const price = this.cardPrice;
            GlobalUI.instance.toast(price === null ? i18n.t("onlineReward.offer") : i18n.t("onlineReward.price", price));
        } else if (action !== "claimed") {
            this.controller.claim(tier.tierId, action === "normal" ? 1 : 2);
        }
    }
}
