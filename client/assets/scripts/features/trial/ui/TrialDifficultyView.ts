/**
 * 勇者试炼每日难度窗口。三档横幅及奖励格由预制体提供，资格由服务器确认。
 * 开窗时读取试炼 Model；选定请求由控制器一次提交。
 */
import type { TrialRewardPreview } from "../data/TrialUtilityData";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { TrialDifficultyArgs } from "../data/TrialViewData";
import { _decorator, Button, Label, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import type { TrialDifficulty } from "../../../game/protocol/Protocol";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { TrialController } from "../TrialController";
import { TrialModel } from "../TrialModel";
import { TrialViewUtils } from "../utils/TrialViewUtils";
import { TrialEvent } from "../utils/TrialEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({ id: "trial-difficulty", prefab: "bundles/module/trial/prefabs/TrialDifficultyView",
    layer: UILayer.Popup, hostId: "remake-modal", cache: false, allowMultiple: false,
    modal: { mask: true, closeOnOutside: false } })
@ccclass("TrialDifficultyView")
export class TrialDifficultyView extends BaseView<TrialDifficultyArgs> {
    /** 固定面板负责三档原版横幅和底部提示的缩放。 */
    @property(UITransform) private panel: UITransform | null = null;

    /** 关闭难度窗口并返回副本大厅。 */
    @property(Button) private closeButton: Button | null = null;

    /** 按普通、精英、噩梦顺序确认选择。 */
    @property([Button]) private choices: Button[] = [];

    /** 各档的战力和通关前置；尚未接通的战斗规则单独说明。 */
    @property([Label]) private requirements: Label[] = [];

    /** 每档并排两格，展示该难度整轮配置奖励。 */
    @property([RewardStrip]) private rewardStrips: RewardStrip[] = [];

    /** 可选、待解锁或未加载三种难度入口显示。 */
    @property([UIStateSwitch]) private tierStates: UIStateSwitch[] = [];

    /** 断线后在当前弹窗补读原选定结果。 */
    @property(Button) private retryButton: Button | null = null;

    /** 初次显示订阅进度，并绑定三档选择、查看物品及返回。 */
    public onOpen(args?: TrialDifficultyArgs): void {
        super.onOpen(args);
        if (!args || !this.panel || !this.closeButton || !this.retryButton || this.choices.length !== 3
            || this.requirements.length !== 3 || this.rewardStrips.length !== 3 || this.tierStates.length !== 3) {
            throw new Error("勇者试炼难度窗口绑定不完整");
        }
        this.onClick(this.closeButton, () => {
            this.close();
            args.cancel();
        });
        this.onClick(this.retryButton, () => TrialController.instance.refreshVisible());
        this.choices.forEach((button, index) => this.onClick(button,
            () => TrialController.instance.act("selectDifficulty", { choice: index + 1 })));
        this.ownListener(GlobalI18n.instance.subscribe(() => this.paint()));
        this.ownListener(GlobalEvent.instance.on(TrialEvent.Updated, this, this.paint));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node,
            () => TrialViewUtils.fit(this.node, this.panel!)));
        this.paint();
    }

    /** 以服务端资格显示选择或解锁条件，服务端确认后自动回到地图。 */
    private paint(): void {
        const state = TrialModel.instance.snapshot?.state;
        const controller = TrialController.instance;
        if (state?.difficulty) {
            this.close();
            return;
        }
        this.closeButton!.interactable = !controller.busy && !controller.awaitingResult;
        this.retryButton!.node.active = controller.awaitingResult && !controller.busy;
        this.choices.forEach((button, index) => {
            const tier = state?.difficulties.find(row => row.id === index + 1);
            const unlocked = !!tier?.combatReady && tier.id <= (state?.maxDifficulty ?? 0);
            this.tierStates[index].setState(unlocked ? "selectable" : tier ? "locked" : "loading");
            button.interactable = !controller.busy && !controller.awaitingResult;
            const requirement = this.requirements[index];
            if (tier && !unlocked) {
                requirement.string = this.unlockHint(tier, state?.completedDifficulty ?? 0);
            }
            this.rewardStrips[index].configure(this.displayRewards(tier), this.openReward);
        });
    }

    /** 显示尚未满足的原版解锁条件，保留服务端给出的实际战力门槛。 */
    private unlockHint(tier: TrialDifficulty, completedDifficulty: number): string {
        const i18n = GlobalI18n.instance;
        if (!tier.combatReady) {
            return i18n.t("trial.combatPending");
        }
        const power = i18n.text(41245)?.replace("%s", String(tier.minimumPower))
            ?? i18n.t("trial.unlockPower", tier.minimumPower);
        if (tier.id <= completedDifficulty + 1) {
            return power;
        }
        const clear = i18n.text(41246 + tier.id) ?? i18n.t("trial.clearPrevious", i18n.t(`trial.tier.${tier.id - 1}`));
        return clear + "\n" + power;
    }

    /** 打开服务器下发的奖励物品说明，背包余额仍由统一状态提供。 */
    private readonly openReward = (reward: TrialRewardPreview): void => {
        void GlobalUI.instance.openChild(this, BagInfoView, {
            source: "description",
            face: BagItemCatalog.face(reward.itemId, reward.quantity),
        }).catch(() => { /* GlobalUI 负责开窗错误反馈。 */ });
    };

    /** 按旧版顺序展示金币和试炼血，并保持打开说明时的索引一致。 */
    private displayRewards(tier: TrialDifficulty | undefined): TrialDifficulty["rewards"] {
        return [...(tier?.rewards ?? [])].sort((left, right) => left.itemId - right.itemId);
    }
}
