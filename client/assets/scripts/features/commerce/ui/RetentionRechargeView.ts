/** 积天豪礼与积天累充共用页。页签决定轨道，金额与各档领奖状态由服务器下发。 */
import { _decorator, Node, Sprite, SpriteFrame, UITransform, Widget } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { RetentionController } from "../RetentionController";
import { RetentionModel } from "../RetentionModel";
import { RetentionField, type RetentionPageArgs, type RetentionTierData } from "../data/RetentionData";
import { CommerceDisplayUtils } from "../utils/CommerceDisplayUtils";
import { RetentionEvent } from "../utils/RetentionEvent";
import { RetentionRechargeCell } from "./RetentionRechargeCell";

const { ccclass, property } = _decorator;
type Track = "RECHARGE_DAYS_LOW" | "RECHARGE_DAYS_HIGH";

@ccclass("RetentionRechargeView")
export class RetentionRechargeView extends BaseView<RetentionPageArgs> {
    @property(Sprite) private banner!: Sprite;
    @property(SpriteFrame) private lowBanner!: SpriteFrame;
    @property(SpriteFrame) private highBanner!: SpriteFrame;
    @property(I18nText) private title!: I18nText;
    @property(I18nText) private threshold!: I18nText;
    @property(SuperScroll) private scroll!: SuperScroll;
    private kind: Track = "RECHARGE_DAYS_LOW";
    private amount = "";
    private target = "";
    private rechargeTier?: number;

    /** 注册共享列表，壳在首次显示和每次换轨时调用 selectKind。 */
    public onOpen(): void {
        this.bindScroll(this.scroll, this.renderTier);
        const refresh = this.createRefreshListener(this.render);
        this.onEvent(RetentionEvent.Changed, refresh);
        this.ownListener(GlobalI18n.instance.subscribe(refresh));
    }

    /** 两个页签共用节点和滚动池，切换时回到首档。 */
    public selectKind(kind: Track): void {
        this.kind = kind;
        const low = kind === "RECHARGE_DAYS_LOW";
        this.banner.spriteFrame = low ? this.lowBanner : this.highBanner;
        this.title.setKey(low ? "commerce.retention.lowBanner" : "commerce.retention.highBanner");
        this.render();
        this.scroll.toStart();
    }

    /** 壳内列表按可见高度伸缩。 */
    public setContentSize(width: number, height: number): void {
        this.node.getComponent(UITransform)!.setContentSize(width, height);
        for (const widget of this.node.getComponentsInChildren(Widget)) {
            widget.updateAlignment();
        }
    }

    private render(): void {
        const state = RetentionModel.instance.state;
        if (!state) {
            this.scroll.list.setData([]);
            return;
        }
        const track = state[RetentionField[this.kind]];
        const locale = GlobalI18n.instance.locale;
        this.amount = CommerceDisplayUtils.formatPrice("CNY", state.paidMinor, locale);
        this.target = CommerceDisplayUtils.formatPrice("CNY", track.thresholdMinor!, locale);
        this.rechargeTier = state.paidMinor < track.thresholdMinor! ? track.progress + 1 : undefined;
        this.threshold.setKey("commerce.retention.threshold", this.target);
        this.scroll.list.setData(track.tiers);
    }

    /** 每日仅可推进一档，只有尚未达标的下一档提供充值跳转。 */
    private renderTier(node: Node, tier: RetentionTierData): void {
        const kind = this.kind;
        const go = tier.state === "LOCKED" && tier.tierIndex === this.rechargeTier;
        const controller = RetentionController.instance;
        node.getComponent(RetentionRechargeCell)!.show(tier, this.amount, this.target, go, controller.busy,
            go ? this.args!.openRechargeShop : () => controller.claim(kind, tier.tierIndex),
            reward => this.args!.openItemInfo(this, reward.itemId, reward.quantity));
    }
}
