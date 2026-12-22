/** 副本大厅的可复用入口卡。大厅提供配置后的文案、解锁与奖励，卡片负责现有预制控件的绑定。 */
import { RewardStrip } from "../../common/ui/RewardStrip";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import type { DungeonHallCardData } from "../data/DungeonViewData";
import { _decorator, Button, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { RedDotBinding } from "../../../kernel/framework/ui/RedDotBinding";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";

const { ccclass, property } = _decorator;

@ccclass("DungeonHallCardView")
export class DungeonHallCardView extends Component {
    /** 旧版入口画面，由页面按当前门槛换用对应贴图。 */
    @property(Sprite) private _cardArt: Sprite | null = null;
    /** 可进入或锁定的玩法名称，预告文案由预制体单独提供。 */
    @property(I18nText) private _title: I18nText = null!;
    /** 原大厅奖励描述，由语言表提供，预告不显示。 */
    @property(Label) private _descriptionLabel: Label | null = null;
    /** 等级条件未满足时显示预制体内的遮挡条。 */
    @property(UIStateSwitch) private _cardState: UIStateSwitch = null!;
    /** 原等级开启文案。 */
    @property(Label) private _lockLabel: Label | null = null;
    /** 玩法卡右上角的红点锚点，预告卡无需绑定。 */
    @property(Node) private _reminderAnchor: Node | null = null;
    /** 按奖励配置顺序绑定的四张道具图。 */
    @property([Sprite]) private _rewardIcons: Sprite[] = [];
    /** 对应四个奖励位置的品质框。 */
    @property([Sprite]) private _rewardFrames: Sprite[] = [];
    /** 只打开道具说明的四个交互区，未配置奖励时隐藏。 */
    @property([Button]) private _rewardButtons: Button[] = [];
    @property(RewardStrip) private _rewardStrip: RewardStrip = null!;
    /** 格子复用时更新，点击只读本次绑定的奖励。 */
    private current: DungeonHallCardData | null = null;
    /** 当前卡片可复用的公共红点绑定，停用时暂停订阅，销毁时释放。 */
    private reminder: RedDotBinding | null = null;

    /** 复用时替换入口图、锁定、奖励和红点来源。 */
    public render(card: DungeonHallCardData, showReward: (itemId: number, quantity: number) => void): void {
        const reminderChanged = this.current?.reminderPath !== card.reminderPath;
        this.current = card;
        if (reminderChanged && this.enabledInHierarchy) {
            this.bindReminder();
        }
        this._cardArt!.spriteFrame = card.art;
        this._cardArt!.grayscale = card.titleKey === "shelter.title" && !!card.lockText;
        if (card.titleKey) {
            this._title.setKey(card.titleKey);
        }
        this._descriptionLabel!.node.active = !!card.description;
        this._descriptionLabel!.string = card.description;
        this._cardState.setState(card.titleKey ? (card.lockText ? "locked" : "available") : "preview");
        this._lockLabel!.string = card.lockText;
        this.node.getComponent(Button)!.interactable = !!card.titleKey && !card.lockText;
        const entries = card.rewards.map(reward => ({ itemId: reward.item_type, quantity: reward.item_num }));
        this._rewardStrip.configure(entries, reward => showReward(reward.itemId, reward.quantity), (slot, reward) => {
            const index = this._rewardButtons.findIndex(button => button.node === slot);
            const face = reward && BagItemCatalog.face(reward.itemId, reward.quantity);
            const icon = this._rewardIcons[index];
            const frame = this._rewardFrames[index];
            icon.grayscale = frame.grayscale = !!card.lockText;
            GlobalRes.setSprite(icon.node, face ? [face.icon, face.fallback] : null);
            GlobalRes.setSprite(frame.node, face ? face.frame : null);
        });
    }

    /** 滚动回到可见区域时立即读取当前提醒。 */
    protected onEnable(): void {
        this.bindReminder();
    }

    /** 滚出可见范围或大厅关闭时释放旧条目订阅。 */
    protected onDisable(): void {
        this.reminder?.bindPath(null);
    }

    /** 销毁卡片时释放红点实例和订阅。 */
    protected onDestroy(): void {
        this.reminder?.dispose();
    }

    /** 仅订阅当前有提醒的卡，复用为锁定或预告卡时清除旧显示。 */
    private bindReminder(): void {
        const path = this.current?.reminderPath ?? null;
        if (path && !this.reminder && this._reminderAnchor?.isValid) {
            this.reminder = RedDotBinding.atAnchor(this._reminderAnchor);
        }
        this.reminder?.bindPath(path);
    }
}
