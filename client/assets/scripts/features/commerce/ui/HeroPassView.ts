/** 053 英雄战令主面板。显示双轨奖励与当前任务，角色状态、交易和玩法导航分别由宿主交付。 */
import { _decorator, Button, Label, Node, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { CountdownLabel } from "../../../kernel/framework/ui/CountdownLabel";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { CommerceController } from "../CommerceController";
import { CommerceModel } from "../CommerceModel";
import { HERO_PASS_PERIODS, HERO_PASS_PREMIUM_PRODUCT, type HeroPassPeriod, type HeroPassRewardData,
    type HeroPassTaskData, type HeroPassTierData, type HeroPassViewArgs } from "../data/HeroPassData";
import { HeroPassController } from "../HeroPassController";
import { CommerceEvent } from "../utils/CommerceEvent";
import { HeroPassDisplayUtils as Display } from "../utils/HeroPassDisplayUtils";
import { HeroPassEvent } from "../utils/HeroPassEvent";
import { CommerceSandboxView } from "./CommerceSandboxView";
import { HeroPassBuyLevelsView } from "./HeroPassBuyLevelsView";
import { HeroPassPremiumView } from "./HeroPassPremiumView";
import { HeroPassRewardCell } from "./HeroPassRewardCell";
import { HeroPassTaskCell } from "./HeroPassTaskCell";


const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-pass",
    prefab: "bundles/module/commerce/prefabs/HeroPassView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("HeroPassView")
export class HeroPassView extends BaseView<HeroPassViewArgs> {
    @property(Node) private panel!: Node;
    @property(Node) private closeButton!: Node;
    @property(Node) private rewardTab!: Node;
    @property(Node) private taskTab!: Node;
    @property(Node) private rewardTabSelected!: Node;
    @property(Node) private taskTabSelected!: Node;
    @property(Node) private rewardTabDot!: Node;
    @property(Node) private taskTabDot!: Node;
    @property(Node) private rewardPage!: Node;
    @property(Node) private taskPage!: Node;
    @property([Node]) private taskTabs: Node[] = [];
    @property([Node]) private taskGroupSelected: Node[] = [];
    @property([Node]) private taskTabDots: Node[] = [];
    @property(Label) private seasonDate!: Label;
    @property(Label) private level!: Label;
    @property(Label) private xpText!: Label;
    @property(Sprite) private xpFill!: Sprite;
    @property(Node) private premiumButton!: Node;
    @property(Node) private buyLevelsButton!: Node;
    @property(I18nText) private premiumCaption!: I18nText;
    @property(SuperScroll) private rewardScroll!: SuperScroll;
    @property(SuperScroll) private taskScroll!: SuperScroll;
    @property(Node) private premiumLock!: Node;
    @property(Node) private premiumUnlockButton!: Node;
    @property(Node) private claimAllButton!: Node;
    @property(Label) private milestoneLevel!: Label;
    @property(RewardStrip) private milestoneFree!: RewardStrip;
    @property(RewardStrip) private milestonePremium!: RewardStrip;
    @property(CountdownLabel) private taskCountdown!: CountdownLabel;
    private showTasks = false;
    private period: HeroPassPeriod = "daily";

    public onOpen(): void {
        this.onClick(this.closeButton, this.close);
        this.onClick(this.rewardTab, () => this.select(false));
        this.onClick(this.taskTab, () => this.select(true));
        this.taskTabs.forEach((node, index) => this.onClick(node, () => this.select(true, HERO_PASS_PERIODS[index])));
        this.onClick(this.premiumButton, this.openPremium);
        this.onClick(this.premiumUnlockButton, this.openPremium);
        this.onClick(this.buyLevelsButton, () => {
            void GlobalUI.instance.openChild(this, HeroPassBuyLevelsView, this.args!).catch(() => {});
        });
        this.onClick(this.claimAllButton, () => HeroPassController.instance.claimAll());
        this.bindScroll<HeroPassTierData>(this.rewardScroll, this.renderTier);
        this.bindScroll<HeroPassTaskData>(this.taskScroll, this.renderTask);
        this.bindPanelScale(this.panel.getComponent(UITransform)!, 0.98, 0.83);
        const refresh = this.createRefreshListener(this.render);
        this.onEvent(HeroPassEvent.Changed, refresh);
        this.onEvent(CommerceEvent.SandboxReady, this.openSandbox);
        this.ownListener(GlobalI18n.instance.subscribe(refresh));
        this.render();
        this.openSandbox();
    }

    public onClose(): void {
        this.taskCountdown.stop();
    }

    /** 主任务切换保留原子页；切换任务周期时回到该组首项。 */
    private select(tasks: boolean, period = this.period): void {
        const changed = period !== this.period;
        this.showTasks = tasks;
        this.period = period;
        this.render();
        if (changed) {
            this.taskScroll.toStart();
        }
    }

    private render(): void {
        const controller = HeroPassController.instance;
        const state = controller.model.availableAt(controller.nowMs);
        if (!state) {
            this.close();
            return;
        }
        const i18n = GlobalI18n.instance;
        const progress = state.level === state.maxLevel ? state.xpPerLevel : state.xp % state.xpPerLevel;
        this.seasonDate.string = Display.dates(state);
        this.level.string = i18n.t("commerce.heroPass.levelBadge", state.level);
        this.xpText.string = i18n.t("commerce.heroPass.taskProgress", progress, state.xpPerLevel);
        this.xpFill.fillRange = progress / state.xpPerLevel;
        const caption = state.premiumUnlocked ? "commerce.heroPass.premiumActive" : "commerce.heroPass.premiumGift";
        this.premiumCaption.langKey = caption;
        this.premiumCaption.node.getComponent(Label)!.string = i18n.t(caption);
        this.rewardTabSelected.active = !this.showTasks;
        this.taskTabSelected.active = this.showTasks;
        this.rewardPage.active = !this.showTasks;
        this.taskPage.active = this.showTasks;
        this.rewardTabDot.active = state.hasClaimableReward;
        this.taskTabDot.active = controller.model.hasClaimableTaskAt(controller.nowMs);
        this.buyLevelsButton.getComponent(Button)!.interactable = state.level < state.maxLevel;
        if (this.showTasks) {
            const { model, nowMs } = controller;
            HERO_PASS_PERIODS.forEach((period, index) => {
                this.taskGroupSelected[index].active = period === this.period;
                this.taskTabDots[index].active = model.tasksAt(period, nowMs).some(task => model.canClaim(task));
            });
            this.taskScroll.list.setData(model.tasksAt(this.period, nowMs));
            this.taskCountdown.startUntil(Math.ceil(model.taskDeadline(this.period) / 1000),
                { mode: "dhms", prefixKey: "commerce.heroPass.remaining" });
        } else {
            this.rewardScroll.list.setData(state.tiers);
            this.premiumLock.active = !state.premiumUnlocked;
            this.claimAllButton.getComponent(Button)!.interactable = state.hasClaimableReward && !controller.busy;
            const next = Math.min(state.maxLevel, (Math.floor(state.level / 10) + 1) * 10);
            const milestone = state.tiers[next - 1];
            this.milestoneLevel.string = i18n.t("commerce.heroPass.levelBadge", next);
            this.milestoneFree.configure(milestone.freeRewards, this.inspect);
            this.milestonePremium.configure(milestone.premiumRewards, this.inspect);
        }
    }

    private readonly renderTier = (node: Node, tier: HeroPassTierData): void => {
        const controller = HeroPassController.instance;
        const state = controller.model.snapshot!;
        node.getComponent(HeroPassRewardCell)!.show(tier, state.level, state.premiumUnlocked, controller.busy,
            track => controller.claimReward(tier.level, track), this.inspect);
    };

    private readonly renderTask = (node: Node, task: HeroPassTaskData): void => {
        const controller = HeroPassController.instance;
        node.getComponent(HeroPassTaskCell)!.show(task, controller.busy, () => controller.claimTask(task), () => {
            if (this.args!.openTask(task)) {
                this.close();
            }
        });
    };

    private readonly openPremium = (): void => {
        CommerceController.instance.ensureQuote();
        void GlobalUI.instance.openChild(this, HeroPassPremiumView, this.args!).catch(() => {});
    };

    /** 确认框属于统一现金订单，关掉进阶预览后也能在父面板继续处理。 */
    private readonly openSandbox = (): void => {
        const { catalog, sandboxOrder } = CommerceModel.instance.snapshot;
        const ui = GlobalUI.instance;
        if (catalog?.sandboxEnabled && sandboxOrder?.productId === HERO_PASS_PREMIUM_PRODUCT && !ui.isOpen(CommerceSandboxView)) {
            void ui.openChild(this, CommerceSandboxView, { order: sandboxOrder }).catch(() => {});
        }
    };

    private readonly inspect = ({ itemId, quantity }: HeroPassRewardData): void => {
        this.args!.openItemInfo(this, itemId, quantity);
    };
}
