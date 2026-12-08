/**
 * 主线快速战斗窗口，显示服务器报价及当前关卡的参考产物。
 * 用户确认后由主线控制器领取。奖励、钻石及契约进度随服务端事务更新。
 */
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { RedDotBinding } from "../../../kernel/framework/ui/RedDotBinding";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { RulesView } from "../../common/ui/RulesView";
import { MainChapterController } from "../MainChapterController";
import { MainChapterModel } from "../MainChapterModel";
import { ChapterRewardInfoUtils } from "../utils/ChapterRewardInfoUtils";
import { MainChapterEvent } from "../utils/MainChapterEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "chapter-quick-battle",
    prefab: "bundles/module/battle/prefabs/MainChapterQuickBattleView",
    layer: UILayer.Popup,
    cache: false,
    allowMultiple: false,
    hostId: "remake-modal",
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("MainChapterQuickBattleView")
export class MainChapterQuickBattleView extends BaseView {
    /** 静态面板的设计尺寸，用于在竖屏视口内等比适配整窗。 */
    @property(UITransform) panel: UITransform | null = null;
    /** 关卡掉落的四列竖向列表，布局、遮罩和复用格在预制体中维护。 */
    @property(SuperScroll) rewards: SuperScroll = null!;
    /** 复用虚拟列表与奖励选择生命周期。 */
    @property(RewardStrip) private rewardStrip: RewardStrip = null!;
    /** 关闭窗口。 */
    @property(Button) closeButton: Button = null!;
    /** 打开快速战斗的玩法说明。 */
    @property(Button) infoButton: Button = null!;
    /** 快速战斗、重试和刷新报价共用的操作键。 */
    @property(Button) battleButton: Button = null!;
    /** 按报价显示本次免费提示、剩余次数或等级要求。 */
    @property(Label) countLabel: Label = null!;
    /** 横幅右侧展示服务器提供的每日可用次数。 */
    @property(Label) bannerQuota: Label = null!;
    /** 展示服务器实际费用和请求状态的按钮文字。 */
    @property(Label) battleLabel: Label = null!;
    /** 免费操作的公共红点锚点，位于快速战斗按钮右上角。 */
    @property(Node) freeReminderAnchor: Node = null!;
    /** 当前窗口持有的红点，关窗撤销等待中的加载和可见状态。 */
    private freeReminder: RedDotBinding | null = null;
    /** 列表当前展示的已通关关卡，0 表示尚未绑定或窗口已关闭。 */
    private rewardStage = 0;

    /** 绑定界面后取得当前报价；只读产物先从已安装的配置展示。 */
    public onOpen(): void {
        if (!this.panel) {
            throw new Error("MainChapterQuickBattleView.prefab 缺少面板绑定");
        }
        this.rewards.validateBindings();
        this.freeReminder = RedDotBinding.atAnchor(this.freeReminderAnchor);
        this.onClick(this.closeButton, () => this.close());
        this.onClick(this.infoButton, () => this.showRules());
        this.onClick(this.battleButton, () => this.onBattle());
        this.onEvent(MainChapterEvent.Updated, this.render);
        this.bindPanelScale(this.panel!, 1, 0.84);
        this.schedule(this.refreshExpiredQuote, 1);
        this.render();
        MainChapterController.instance.refreshQuickBattle();
    }

    /** 根据服务器报价刷新可用次数、费用和按钮状态。 */
    private render(): void {
        const model = MainChapterModel.instance;
        const stage = Math.max(1, model.state?.maxCleared ?? 0);
        if (this.rewardStage !== stage) {
            const table = ProjectConfigStore.instance.getFileByPath("config/chapterreward");
            const items = ChapterRewardInfoUtils.idleItemsForStage(table, stage);
            this.rewardStrip.configure(items.map(itemId => ({ itemId, quantity: 0 })),
                item => this.showItem(item.itemId), (node, item) => {
                    if (item) {
                        this.paintReward(node, item.itemId);
                    }
                });
            this.rewards.toStart();
            this.rewardStage = stage;
        }
        const quote = model.quickBattle;
        const remaining = quote ? Math.max(0, quote.maxCount - quote.usedCount) : 0;
        const free = !!quote?.unlocked && remaining > 0 && quote.costDiamonds === 0;
        this.bannerQuota.string = quote?.unlocked ? GlobalI18n.instance.t("battle.quickCount", quote.maxCount) : "—";
        this.countLabel.string = !quote ? GlobalI18n.instance.t("battle.quickCountPending")
            : !quote.unlocked ? GlobalI18n.instance.t("battle.quickRequirement")
            : free && !model.quickBattleRequest ? GlobalI18n.instance.t("battle.quickFree")
            : GlobalI18n.instance.t("battle.quickRemaining", remaining, quote.maxCount);
        this.battleLabel.string = model.quickBattleBusy ? GlobalI18n.instance.t("battle.pleaseWait")
            : model.quickBattleRequest ? GlobalI18n.instance.t("battle.confirmPrevious")
            : !quote ? GlobalI18n.instance.t("battle.refreshCount")
            : remaining === 0 && quote.unlocked ? GlobalI18n.instance.t("battle.quickExhausted")
            : quote.costDiamonds > 0 ? GlobalI18n.instance.t("battle.quickCost", LocalizedNumberUtils.formatCompact(quote.costDiamonds)) : GlobalI18n.instance.t("battle.quick");
        this.battleButton.interactable = !model.quickBattleBusy
            && (!!model.quickBattleRequest || !quote || (quote.unlocked && remaining > 0));
        this.freeReminder?.setVisible(free && !model.quickBattleBusy && !model.quickBattleRequest);
    }

    /** 绘制掉落种类及真实星级；数量为零仅表示预览不展示数量。 */
    private paintReward(node: Node, itemId: number): void {
        const cell = node.getComponent(BagItemView);
        if (!cell) {
            throw new Error("快速战斗掉落列表缺少共用物品格");
        }
        const stars = ProjectConfigStore.instance.getConfig(GlobalConfig.EquipmentType, itemId)?.star ?? 0;
        cell.show({ itemId, quantity: 0 }, false, BagItemCatalog.face(itemId, 0), true, false, false, stars);
    }

    /** 打开期间跨日时刷新报价，避免继续展示昨天的计数。 */
    private refreshExpiredQuote(): void {
        const quote = MainChapterModel.instance.quickBattle;
        const now = GlobalClock.instance.nowSeconds();
        if (quote && now !== null && now >= quote.resetAt) {
            MainChapterController.instance.refreshQuickBattle();
        }
    }

    /** 免费直接发送，付费或冒险点满额由共享确认框收集玩家明确操作。 */
    private onBattle(): void {
        const model = MainChapterModel.instance;
        const controller = MainChapterController.instance;
        if (model.quickBattleRequest) {
            controller.claimQuickBattle(null);
            return;
        }
        const quote = model.quickBattle;
        if (!quote) {
            controller.refreshQuickBattle();
            return;
        }
        if (!quote.unlocked || quote.usedCount >= quote.maxCount) {
            return;
        }
        if (quote.costDiamonds === 0 && !quote.tavernFull) {
            controller.claimQuickBattle(quote);
            return;
        }
        const price = quote.costDiamonds > 0 ? GlobalI18n.instance.t("battle.quickPriceClause", LocalizedNumberUtils.formatCompact(quote.costDiamonds)) : "";
        const warning = quote.tavernFull ? "\n" + GlobalI18n.instance.t("battle.quickPointOverflow") : "";
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: GlobalI18n.instance.t("battle.quick"),
            message: price + GlobalI18n.instance.t("battle.quickConfirm") + warning,
            onConfirm: () => controller.claimQuickBattle(quote),
        }).catch(() => { /* 由 GlobalUI 统一处理开窗失败。 */ });
    }

    /** 查看产物配置，不附加背包数量或领取能力。 */
    private showItem(itemId: number): void {
        void GlobalUI.instance.openChild(this, BagInfoView, {
            source: "description",
            face: BagItemCatalog.face(itemId, 0),
        }).catch(() => { /* 由 GlobalUI 统一处理开窗失败。 */ });
    }

    /** 显示普通快速战斗的结算、收费和每日重置说明。 */
    private showRules(): void {
        void GlobalUI.instance.openChild(this, RulesView, {
            title: GlobalI18n.instance.t("battle.quickRulesTitle"),
            message: GlobalI18n.instance.t("battle.quickRules"),
        }).catch(() => { /* 由 GlobalUI 统一处理开窗失败。 */ });
    }

    /** 关窗清理显示监听、定时刷新与详情子窗。 */
    public onClose(): void {
        this.unschedule(this.refreshExpiredQuote);
        GlobalUI.instance.closeChildren(this);
        this.freeReminder?.dispose();
        this.freeReminder = null;
        this.rewardStrip?.clear();
        this.rewardStage = 0;
    }
}
