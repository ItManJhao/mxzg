/** 殿堂奖励窗。主界面传入原服和榜号，三档预览与领取状态均来自当前殿堂快照。 */
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { BagFaceData } from "../../bag/data/BagItemData";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { HeroPalaceController } from "../HeroPalaceController";
import { HeroPalaceDisplayUtils } from "../utils/HeroPalaceDisplayUtils";
import { HeroPalaceEvent } from "../utils/HeroPalaceEvent";

const { ccclass, property } = _decorator;

interface HeroPalaceRewardArgs {
    readonly originServerId: string;
    readonly palaceType: number;
}

@UIRegistry.view({
    id: "heroPalaceReward",
    prefab: "bundles/module/heropalace/prefabs/HeroPalaceRewardView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroPalaceRewardView")
export class HeroPalaceRewardView extends BaseView<HeroPalaceRewardArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    /** 固定三档按名次排列，头像框券与详情共用同一份物品展示数据。 */
    @property([Button]) private itemButtons: Button[] = [];
    @property([Node]) private itemIcons: Node[] = [];
    @property([Label]) private itemNames: Label[] = [];
    @property([I18nText]) private conditions: I18nText[] = [];
    @property([UIButton]) private claimButtons: UIButton[] = [];
    @property([I18nText]) private claimLabels: I18nText[] = [];
    @property([Node]) private claimDots: Node[] = [];

    private readonly controller = HeroPalaceController.instance;
    private readonly faces: BagFaceData[] = [];

    /** 同一弹窗被重新打开时只换榜，不重复订阅或注册点击。关窗由 BaseView 统一退订。 */
    public onBind(): void {
        this.bindPanelScale(this.panel, 0.98, 0.94);
        this.onClick(this.closeButton, this.close);
        this.itemButtons.forEach((button, index) => this.onClick(button, () => this.describe(index)));
        this.claimButtons.forEach(button => this.onClick(button.node, () => this.controller.claim(this.args!.palaceType)));
        this.onEvent(HeroPalaceEvent.Updated, this.render);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
    }

    /** 只读父页选中的榜，领取结果随殿堂更新事件重绘。 */
    public onOpen(): void {
        this.render();
    }

    /** 仅本服本人的对应档位可领取或显示已领，其他两档始终未达成。 */
    private render(): void {
        const { originServerId, palaceType } = this.args!;
        const state = this.controller.model.state;
        const server = state?.servers.find(entry => entry.originServerId === originServerId);
        if (!state || !server) {
            this.close();
            return;
        }
        const board = HeroPalaceDisplayUtils.board(server, palaceType);
        const rank = HeroPalaceDisplayUtils.claimRank(state, server, board);
        const claimed = state.claimedTypes.includes(palaceType);
        const element = GlobalI18n.instance.t("heroPalace.tab" + palaceType);
        board.rewards.forEach((reward, index) => {
            const face = BagItemCatalog.face(reward.itemId, reward.quantity);
            this.faces[index] = face;
            GlobalRes.setSprite(this.itemButtons[index].node, face.frame);
            GlobalRes.setSprite(this.itemIcons[index], [face.icon, face.fallback]);
            this.itemNames[index].string = face.title;
            if (palaceType === 6) {
                this.conditions[index].setKey("heroPalace.rewardAll", index + 1);
            } else {
                this.conditions[index].setKey("heroPalace.rewardElement", index + 1, element);
            }
            const own = rank === index + 1;
            const canClaim = own && !claimed;
            this.claimButtons[index].setDisabled(!canClaim || this.controller.busy);
            this.claimDots[index].active = canClaim;
            this.claimLabels[index].setKey(!own ? "heroPalace.rewardLocked"
                : claimed ? "heroPalace.rewardClaimed" : "heroPalace.rewardClaim");
        });
    }

    /** 框券使用背包只读说明，父窗关闭会一并撤销详情。 */
    private describe(index: number): void {
        void GlobalUI.instance.openChild(this, BagInfoView, {
            source: "description", face: this.faces[index],
        }).catch(() => { /* 框架统一反馈打开失败。 */ });
    }
}
