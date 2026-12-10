/** 冒险日记主面板。展示当期等级、累充摘要和每日任务，领取与导航交给宿主入口。 */
import { _decorator, Label, Node, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalTimeUtils } from "../../../kernel/core/GlobalTimeUtils";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { RewardStripItemData } from "../../common/data/CommonComponentData";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { AdventureDiaryController } from "../AdventureDiaryController";
import type { AdventureDiaryRechargeTierData, AdventureDiaryState, AdventureDiaryTaskData,
    AdventureDiaryViewArgs } from "../data/AdventureDiaryData";
import { AdventureDiaryEvent } from "../utils/AdventureDiaryEvent";
import { CommerceDisplayUtils } from "../utils/CommerceDisplayUtils";
import { AdventureDiaryAction } from "./AdventureDiaryAction";
import { AdventureDiaryLevelRewardsView } from "./AdventureDiaryLevelRewardsView";
import { AdventureDiaryRechargeRewardsView } from "./AdventureDiaryRechargeRewardsView";
import { AdventureDiaryTaskCell } from "./AdventureDiaryTaskCell";

const { ccclass, property } = _decorator;
const DAY_SECONDS = 86_400;

@UIRegistry.view({
    id: "adventure-diary",
    prefab: "bundles/module/commerce/prefabs/AdventureDiaryView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("AdventureDiaryView")
export class AdventureDiaryView extends BaseView<AdventureDiaryViewArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Node) private closeButton!: Node;
    @property(I18nText) private remaining!: I18nText;
    @property(Label) private level!: Label;
    @property(I18nText) private xpText!: I18nText;
    @property(Sprite) private xpFill!: Sprite;
    @property(RewardStrip) private levelPreview!: RewardStrip;
    @property(Node) private levelButton!: Node;
    @property(Node) private levelDot!: Node;
    @property(I18nText) private rechargeSummary!: I18nText;
    @property(RewardStrip) private rechargePreview!: RewardStrip;
    @property(AdventureDiaryAction) private rechargeAction!: AdventureDiaryAction;
    @property(Node) private rechargeButton!: Node;
    @property(Node) private rechargeDot!: Node;
    @property(SuperScroll) private taskScroll!: SuperScroll;

    /** 仅在显示期监听活动快照、语言和列表，子窗的生命周期跟随主面板。 */
    public onOpen(): void {
        const ui = GlobalUI.instance;
        this.onClick(this.closeButton, this.close);
        this.onClick(this.levelButton, () => {
            void ui.openChild(this, AdventureDiaryLevelRewardsView, this.args!).catch(() => {});
        });
        this.onClick(this.rechargeButton, () => {
            void ui.openChild(this, AdventureDiaryRechargeRewardsView, this.args!).catch(() => {});
        });
        this.onClick(this.rechargeAction.node, this.actOnRecharge);
        this.bindScroll<AdventureDiaryTaskData>(this.taskScroll, this.renderTask);
        this.bindPanelScale(this.panel, 0.985, 0.83);
        const refresh = this.createRefreshListener(this.render);
        this.onEvent(AdventureDiaryEvent.Changed, refresh);
        this.ownListener(GlobalI18n.instance.subscribe(refresh));
        this.schedule(this.renderRemaining, 1);
        this.render();
    }

    /** 关窗时停止最后一天的秒级刷新。 */
    public onClose(): void {
        this.unschedule(this.renderRemaining);
    }

    /** 本期结束时关窗。任务换日和权威回执更新使用同一个刷新入口。 */
    private render(): void {
        const { model, nowMs, busy } = AdventureDiaryController.instance;
        const state = model.availableAt(nowMs);
        if (!state) {
            this.close();
            return;
        }
        const maxed = state.level === state.maxLevel;
        this.renderRemaining();
        this.level.string = String(state.level);
        if (maxed) {
            this.xpText.setKey("commerce.adventureDiary.maxLevel");
        } else {
            this.xpText.setKey("commerce.adventureDiary.xpProgress", state.xp, state.nextLevelXp);
        }
        this.xpFill.fillRange = maxed ? 1 : state.xp / state.nextLevelXp;
        this.levelDot.active = state.hasClaimableLevel;
        const nextLevel = state.levelTiers[Math.min(state.level, state.levelTiers.length - 1)];
        this.levelPreview.configure(nextLevel.rewards, this.inspect);
        this.renderRecharge(state, busy);
        this.taskScroll.list.setData(model.tasksAt(nowMs));
    }

    /** 超过一天显示整日数，进入最后一天后使用已校准的服务器时间显示时分秒。 */
    private readonly renderRemaining = (): void => {
        const { model, nowMs } = AdventureDiaryController.instance;
        const state = model.availableAt(nowMs);
        if (!state) {
            return;
        }
        const seconds = Math.ceil((state.endsAtMs! - nowMs) / 1_000);
        if (seconds > DAY_SECONDS) {
            this.remaining.setKey("commerce.adventureDiary.remaining", Math.ceil(seconds / DAY_SECONDS));
        } else {
            this.remaining.setKey("commerce.adventureDiary.remainingClock", GlobalTimeUtils.formatHoursMinutesSeconds(seconds));
        }
    };

    /** 已领完时保留末档；未领完时显示最早的未领或下一档。 */
    private summarizedTier(state: AdventureDiaryState): AdventureDiaryRechargeTierData {
        return state.rechargeTiers.find(tier => !tier.claimed) ?? state.rechargeTiers[state.rechargeTiers.length - 1];
    }

    /** 价格由服务端币种和最小单位生成，快捷操作沿用同一待领档位。 */
    private renderRecharge(state: AdventureDiaryState, busy: boolean): void {
        const tier = this.summarizedTier(state);
        const i18n = GlobalI18n.instance;
        const target = CommerceDisplayUtils.formatPrice(state.currency, tier.requiredMinor, i18n.locale);
        const accrued = CommerceDisplayUtils.formatPrice(state.currency, state.accruedMinor, i18n.locale);
        this.rechargeSummary.setKey("commerce.adventureDiary.rechargeSummary", target, accrued);
        this.rechargePreview.configure(tier.rewards, this.inspect);
        this.rechargeDot.active = state.hasClaimableRecharge;
        this.rechargeAction.show(tier.claimed ? "claimed" : state.accruedMinor >= tier.requiredMinor ? "claim" : "goRecharge",
            busy);
    }

    private readonly renderTask = (node: Node, task: AdventureDiaryTaskData): void => {
        const controller = AdventureDiaryController.instance;
        const claimable = controller.model.canClaim(task);
        node.getComponent(AdventureDiaryTaskCell)!.show(task, claimable, controller.busy, () => {
            if (claimable) {
                controller.claimTask(task);
            } else if (this.args!.openTask(task)) {
                this.close();
            }
        });
    };

    /** 重新读当前档位，避免点击和快照更新交错时领取前一档。 */
    private readonly actOnRecharge = (): void => {
        const controller = AdventureDiaryController.instance;
        const state = controller.model.availableAt(controller.nowMs);
        if (!state) {
            return;
        }
        const tier = this.summarizedTier(state);
        if (tier.claimed) {
            return;
        }
        if (state.accruedMinor >= tier.requiredMinor) {
            controller.claimRecharge(tier.tierId);
        } else {
            this.close();
            this.args!.openRecharge();
        }
    };

    private readonly inspect = ({ itemId, quantity }: RewardStripItemData): void => {
        this.args!.openItemInfo(this, itemId, quantity);
    };
}
