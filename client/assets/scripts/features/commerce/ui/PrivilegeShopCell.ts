/** 复用特权商品格绘制原皮、奖励预览与唯一动作；点击交给宿主页。 */
import { _decorator, Button, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { CountdownLabel } from "../../../kernel/framework/ui/CountdownLabel";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { RewardStripItemData } from "../../common/data/CommonComponentData";
import { RewardStrip } from "../../common/ui/RewardStrip";
import {
    GOD_EQUIPMENT_PRIVILEGE_DAYS,
    GOD_EQUIPMENT_PRIVILEGE_GIFT_ID,
    PRIVILEGE_GIFT_ART_ORDER,
    type PrivilegeShopAction,
    type PrivilegeShopItemData,
} from "../data/PrivilegeShopData";
import { CommerceDisplayUtils } from "../utils/CommerceDisplayUtils";
import { PrivilegeShopDisplayUtils } from "../utils/PrivilegeShopDisplayUtils";

const { ccclass, property } = _decorator;

@ccclass("PrivilegeShopCell")
export class PrivilegeShopCell extends Component {
    @property(Sprite) private productIcon!: Sprite;
    @property([SpriteFrame]) private productFrames: SpriteFrame[] = [];
    @property(I18nText) private nameLabel!: I18nText;
    @property(I18nText) private descriptionLabel!: I18nText;
    @property(Node) private ribbonRed!: Node;
    @property(Node) private ribbonBlue!: Node;
    @property(I18nText) private ribbonLabel!: I18nText;
    @property(I18nText) private cornerLabel!: I18nText;
    @property(Node) private permanentBadge!: Node;
    @property(RewardStrip) private rewardStrip!: RewardStrip;
    @property(Button) private actionButton!: Button;
    @property(I18nText) private actionLabel!: I18nText;
    @property(Node) private actionPriceIcon!: Node;
    @property(Node) private actionRedDot!: Node;
    @property(Node) private actionDisabled!: Node;
    @property(I18nText) private detailLabel!: I18nText;
    @property(CountdownLabel) private countdown!: CountdownLabel;
    @property(I18nText) private settlementLabel!: I18nText;

    private activate?: () => void;
    private endsAt = 0;
    private stop?: () => void;

    /** 展示一次列表绑定，重用时以最新操作覆盖此前格子的点击意图。 */
    public render(item: PrivilegeShopItemData, action: PrivilegeShopAction, nowSeconds: number, enabled: boolean,
        hasClaimableReward: boolean, activate: () => void, openReward: (reward: RewardStripItemData) => void): void {
        const i18n = GlobalI18n.instance;
        const giftKey = "commerce.privilege.gift." + item.giftId;
        const diamond = item.diamondCost !== undefined;
        const godEquipment = item.giftId === GOD_EQUIPMENT_PRIVILEGE_GIFT_ID;
        this.activate = enabled ? activate : undefined;
        this.productIcon.spriteFrame = this.productFrames[PRIVILEGE_GIFT_ART_ORDER.indexOf(item.giftId)] ?? null;
        this.nameLabel.node.getComponent(Label)!.string = i18n.t(giftKey + ".name");
        this.descriptionLabel.node.getComponent(Label)!.string = i18n.t(giftKey + ".description");
        this.ribbonRed.active = !diamond;
        this.ribbonBlue.active = diamond;
        const ribbon = diamond ? "diamonds" : item.permanent ? "permanent" : "limited";
        this.ribbonLabel.node.getComponent(Label)!.string = i18n.t("commerce.privilege.ribbon." + ribbon);
        this.cornerLabel.node.getComponent(Label)!.string = i18n.t(giftKey + ".corner");
        this.permanentBadge.active = item.permanent;
        this.rewardStrip.configure(item.rewards.slice(0, 4), openReward);

        this.actionLabel.node.getComponent(Label)!.string = this.actionText(action);
        this.actionButton.interactable = enabled;
        this.actionDisabled.active = !enabled;
        this.actionPriceIcon.active = action.kind === "diamonds";
        this.actionRedDot.active = hasClaimableReward && item.claimable;
        this.endsAt = action.kind === "active" ? item.endsAtSeconds : 0;
        this.detailLabel.node.active = (godEquipment && item.active) || this.endsAt > 0;
        this.syncCountdown();
        if (godEquipment && item.active) {
            this.detailLabel.node.getComponent(Label)!.string = i18n.t("commerce.privilege.godProgress",
                PrivilegeShopDisplayUtils.remainingDays(item, nowSeconds), item.claimedDays, GOD_EQUIPMENT_PRIVILEGE_DAYS);
        }
        this.settlementLabel.node.active = item.pendingSettlement;
        if (item.pendingSettlement) {
            this.settlementLabel.node.getComponent(Label)!.string = i18n.t("commerce.privilege.settlement");
        }
    }

    /** 虚拟格离屏后计时组件自动停用。复用或切回时按原始到期秒恢复，绝不自行解锁。 */
    private syncCountdown(): void {
        if (this.endsAt > 0) {
            this.countdown.startUntil(this.endsAt, {
                mode: "dhms", formatKey: "commerce.privilege.expiry", expiredKey: "commerce.privilege.refreshing",
            });
        } else {
            this.countdown.stop();
        }
    }

    /** 仅在显示期响应玩家操作。 */
    protected onEnable(): void {
        this.syncCountdown();
        this.stop = UIButton.bind(this.actionButton.node, () => {
            if (this.actionButton.interactable) {
                this.activate?.();
            }
        });
    }

    protected onDisable(): void {
        this.stop?.();
        this.stop = undefined;
    }

    protected onDestroy(): void {
        this.onDisable();
        this.activate = undefined;
    }

    /** 现金显示冻结的 CNY 报价，钻石价格使用预制图标和数字。 */
    private actionText(action: PrivilegeShopAction): string {
        const i18n = GlobalI18n.instance;
        const key = "commerce.privilege.action." + action.kind;
        switch (action.kind) {
            case "diamonds": return String(action.cost);
            case "cash": return CommerceDisplayUtils.formatPrice(action.currency, action.priceMinor, i18n.locale);
            case "remaining": return i18n.t(key, action.days);
            case "lock": return i18n.t(key, action.minLevel);
            default: return i18n.t(key);
        }
    }
}
