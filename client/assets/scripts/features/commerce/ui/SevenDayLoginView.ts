/** 主城七日登录弹窗仅保留选中的日期，档位和奖励由留存快照决定。 */
import { _decorator, Sprite, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { RetentionController } from "../RetentionController";
import { RetentionModel } from "../RetentionModel";
import type { SevenDayLoginViewArgs } from "../data/RetentionData";
import { RetentionEvent } from "../utils/RetentionEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "seven-day-login",
    prefab: "bundles/module/commerce/prefabs/SevenDayLoginView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
    openFailedKey: "commerce.retention.login.openFailed",
})
@ccclass("SevenDayLoginView")
export class SevenDayLoginView extends BaseView<SevenDayLoginViewArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(UIButton) private closeButton!: UIButton;
    @property(UITabGroup) private days!: UITabGroup;
    @property([I18nText]) private dayLabels: I18nText[] = [];
    @property([Sprite]) private dayIcons: Sprite[] = [];
    @property(I18nText) private selectedDay!: I18nText;
    @property(RewardStrip) private rewards!: RewardStrip;
    @property(UIButton) private claimButton!: UIButton;
    @property(I18nText) private claimLabel!: I18nText;

    /** 首次打开优先定位可领档，后续同步保留正在预览的日期。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel, 0.99, 0.96);
        this.onClick(this.closeButton.node, () => this.close());
        this.onClick(this.claimButton.node, () => {
            RetentionController.instance.claim("SEVEN_DAY_LOGIN", Number(this.days.selectedKey));
        });
        this.ownListener(this.days.onChange(() => this.render()));
        this.onEvent(RetentionEvent.Changed, this.render);
        this.render(true);
    }

    /** 是否关窗跟随服务端显隐，累计登录满七日仍可逐档补领。 */
    private render(opening = false): void {
        const login = RetentionModel.instance.state?.sevenDayLogin;
        if (!login?.visible) {
            this.close();
            return;
        }
        if (opening) {
            const first = login.tiers.find(tier => tier.state === "CLAIMABLE");
            this.days.select(String(first?.tierIndex ?? (login.progress || 1)), false);
        }
        login.tiers.forEach(({ tierIndex, state }, index) => {
            this.dayLabels[index].setKey("commerce.retention.login.day", tierIndex);
            this.dayIcons[index].grayscale = state === "CLAIMED";
            this.days.tabs[index].redDotAnchor!.active = state === "CLAIMABLE";
        });
        const tier = login.tiers[Number(this.days.selectedKey) - 1];
        this.selectedDay.setKey("commerce.retention.login.day", tier.tierIndex);
        this.rewards.configure(tier.rewards, ({ itemId, quantity }) => {
            this.args!.openItemInfo(this, itemId, quantity);
        });
        this.claimLabel.setKey(tier.state === "CLAIMABLE" ? "commerce.retention.claim"
            : tier.state === "CLAIMED" ? "commerce.retention.claimed" : "commerce.retention.login.locked");
        this.claimButton.setDisabled(tier.state !== "CLAIMABLE" || RetentionController.instance.busy);
    }
}
