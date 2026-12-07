/** 超值首充弹窗显示服务器的双档奖励，当前选档只在本次开窗期间保留。 */
import { _decorator, Label, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { CommonDialogShell } from "../../common/ui/CommonDialogShell";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { FirstRechargeController } from "../FirstRechargeController";
import { FirstRechargeModel } from "../FirstRechargeModel";
import type { FirstRechargeState, FirstRechargeTierData, FirstRechargeViewArgs } from "../data/FirstRechargeData";
import { CommerceEvent } from "../utils/CommerceEvent";
import { FirstRechargeDisplayUtils } from "../utils/FirstRechargeDisplayUtils";

const { ccclass, property } = _decorator;
const TIER_KEYS = ["commerce.firstRecharge.firstTier", "commerce.firstRecharge.totalTier"];
const DAY_STATUS_KEYS = {
    LOCKED: "commerce.firstRecharge.status.waiting",
    CLAIMABLE: "commerce.firstRecharge.status.claimable",
    CLAIMED: "commerce.firstRecharge.status.claimed",
};

@UIRegistry.view({
    id: "first-recharge",
    prefab: "bundles/module/commerce/prefabs/FirstRechargeView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
    openFailedKey: "commerce.firstRecharge.openFailed",
})
@ccclass("FirstRechargeView")
export class FirstRechargeView extends BaseView<FirstRechargeViewArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(CommonDialogShell) private shell!: CommonDialogShell;
    @property(UITabGroup) private tabs!: UITabGroup;
    @property([Label]) private tierLabels: Label[] = [];
    @property(Label) private progressLabel!: Label;
    @property([Label]) private dayLabels: Label[] = [];
    @property([Label]) private dayStatusLabels: Label[] = [];
    @property([RewardStrip]) private rewardStrips: RewardStrip[] = [];
    @property(UIButton) private actionButton!: UIButton;
    @property(UIStateSwitch) private actionStates!: UIStateSwitch;

    /** 每次打开优先显示可领档位，显示期监听由 BaseView 释放。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel, 0.94, 0.92);
        this.shell.configure({ titleKey: "commerce.firstRecharge.title", onClose: () => this.close() });
        this.ownListener(this.tabs.onChange(() => this.render()));
        this.onClick(this.actionButton.node, this.activate);
        this.onEvent(CommerceEvent.FirstRechargeUpdated, this.render);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.render(true);
    }

    /** 刷新保留玩家所选档位，全部领完或会话清空时关闭弹窗。 */
    private render(preferClaimable = false): void {
        const state = FirstRechargeModel.instance.snapshot;
        if (!state?.unlocked || state.completed) {
            this.close();
            return;
        }
        const selected = preferClaimable ? undefined : this.selectedTier(state);
        const tier = selected ?? FirstRechargeDisplayUtils.defaultTier(state.tiers);
        if (!tier) {
            this.close();
            return;
        }
        this.tabs.select(String(tier.tierId), false);
        const i18n = GlobalI18n.instance;
        state.tiers.forEach((entry, index) => {
            this.tierLabels[index].string = i18n.t(TIER_KEYS[index], entry.requiredRecharge / 100);
            this.tabs.tabs[index].redDotAnchor!.active = entry.hasClaimable;
        });
        this.progressLabel.string = i18n.t("commerce.firstRecharge.progress",
            state.totalRecharge / 100, tier.requiredRecharge / 100);
        tier.days.forEach(({ day, status, rewards }, index) => {
            const statusKey = tier.qualified ? DAY_STATUS_KEYS[status] : "commerce.firstRecharge.status.locked";
            this.dayLabels[index].string = i18n.t("commerce.firstRecharge.day", day);
            this.dayStatusLabels[index].string = i18n.t(statusKey);
            this.rewardStrips[index].configure(rewards, ({ itemId, quantity }) => {
                this.args!.openItemInfo(this, itemId, quantity);
            });
        });
        const action = FirstRechargeDisplayUtils.action(tier);
        this.actionStates.setState(action);
        const enabled = action === "recharge" || (action === "claim" && !FirstRechargeController.instance.busy);
        this.actionButton.setDisabled(!enabled);
    }

    private selectedTier(state: FirstRechargeState | null): FirstRechargeTierData | undefined {
        const tierId = Number(this.tabs.selectedKey);
        return state?.tiers.find(tier => tier.tierId === tierId);
    }

    /** 关闭后跳转商城，或把当前档位的批领意图交给控制器。 */
    private activate(): void {
        const tier = this.selectedTier(FirstRechargeModel.instance.snapshot);
        if (!tier) {
            return;
        }
        const action = FirstRechargeDisplayUtils.action(tier);
        if (action === "recharge") {
            const { openRechargeShop } = this.args!;
            this.close();
            openRechargeShop();
        } else if (action === "claim") {
            FirstRechargeController.instance.claim(tier.tierId);
        }
    }
}
