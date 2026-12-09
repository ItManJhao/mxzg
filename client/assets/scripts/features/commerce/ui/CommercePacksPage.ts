/** 商业化壳内的日、周、月礼包子页。按服务器周期投影货架、红点和倒计时。 */
import { _decorator, Label, Node, Sprite, SpriteFrame, UITransform, Widget } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { CountdownLabel } from "../../../kernel/framework/ui/CountdownLabel";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { CommerceController } from "../CommerceController";
import { CommerceModel } from "../CommerceModel";
import { CommercePacksController } from "../CommercePacksController";
import type { CommercePacksPageArgs, PackOfferData } from "../data/CommercePacksData";
import { CommerceEvent } from "../utils/CommerceEvent";
import { CommercePacksEvent } from "../utils/CommercePacksEvent";
import { CommercePackCell } from "./CommercePackCell";

const { ccclass, property } = _decorator;
const BANNER_KEYS = {
    DAILY: "commerce.packs.dailyBanner",
    WEEKLY: "commerce.packs.weeklyBanner",
    MONTHLY: "commerce.packs.monthlyBanner",
} as const;

@ccclass("CommercePacksPage")
export class CommercePacksPage extends BaseView<CommercePacksPageArgs> {
    @property(Sprite) private banner!: Sprite;
    @property(SpriteFrame) private weeklyBanner!: SpriteFrame;
    @property(SpriteFrame) private monthlyBanner!: SpriteFrame;
    @property(Label) private bannerTitle!: Label;
    @property(Node) private dailyShelf!: Node;
    @property(Node) private periodShelf!: Node;
    @property(SuperScroll) private dailyScroll!: SuperScroll;
    @property(SuperScroll) private periodScroll!: SuperScroll;
    @property(UIButton) private freeButton!: UIButton;
    @property(Label) private freeLabel!: Label;
    @property(Node) private freeRedDot!: Node;
    @property(CountdownLabel) private countdown!: CountdownLabel;
    @property(Node) private loadingLabel!: Node;
    private startPending = true;

    /** 在壳生命周期内使用同一套货架组件，为当前周期绑定订单和状态刷新。 */
    public onOpen(args: CommercePacksPageArgs): void {
        this.startPending = true;
        const daily = args.periodType === "DAILY";
        this.dailyShelf.active = daily;
        this.periodShelf.active = !daily;
        this.freeButton.node.active = daily;
        if (!daily) {
            this.banner.spriteFrame = args.periodType === "WEEKLY" ? this.weeklyBanner : this.monthlyBanner;
        }
        this.bindScroll(this.scroll, this.renderOffer);
        this.onClick(this.freeButton.node, this.claimFree);
        const refresh = this.createRefreshListener(this.render);
        this.onEvent(CommercePacksEvent.Changed, refresh);
        this.onEvent(CommerceEvent.Updated, refresh);
        this.ownListener(GlobalI18n.instance.subscribe(refresh));
        this.render();
        CommercePacksController.instance.refreshIfDue();
    }

    /** 按壳的可用高度重新对齐页头、裁剪区和底部倒计时。 */
    public setContentSize(width: number, height: number): void {
        this.node.getComponent(UITransform)!.setContentSize(width, height);
        for (const widget of this.node.getComponentsInChildren(Widget)) {
            widget.updateAlignment();
        }
    }

    /** 壳重新显示已经挂载的子页时恢复倒计时，并请求可能已跨期的状态。 */
    public onSelected(): void {
        this.render();
        CommercePacksController.instance.refreshIfDue();
    }

    /** 关壳时取消倒计时与到期回调，余下订阅由 BaseView 清理。 */
    public onClose(): void {
        this.countdown?.stop();
    }

    private get scroll(): SuperScroll {
        return this.args!.periodType === "DAILY" ? this.dailyScroll : this.periodScroll;
    }

    /** 货架直接使用服务端顺序，未达等级档位不进入列表。 */
    private render(): void {
        const controller = CommercePacksController.instance;
        const { periodType } = this.args!;
        const period = controller.model.period(periodType);
        const i18n = GlobalI18n.instance;
        this.bannerTitle.string = i18n.t(BANNER_KEYS[periodType]);
        this.loadingLabel.active = !period;
        if (periodType === "DAILY") {
            const gift = period?.freeGift;
            this.freeLabel.string = i18n.t(gift?.claimed ? "commerce.packs.freeClaimed" : "commerce.packs.free");
            this.freeRedDot.active = !!gift?.available;
            this.freeButton.setDisabled(!gift?.available || controller.busy);
        }
        const scroll = this.scroll;
        scroll.list.setData(period?.offers.filter(offer => offer.unlocked) ?? []);
        if (this.startPending && period && this.node.activeInHierarchy) {
            this.startPending = false;
            scroll.toStart();
        }
        this.renderCountdown();
    }

    /** 倒计时组件只在可见页运行，到期触发现有状态刷新。 */
    private renderCountdown(): void {
        if (!this.node.activeInHierarchy) {
            return;
        }
        const period = CommercePacksController.instance.model.period(this.args!.periodType);
        this.countdown.node.active = !!period;
        if (period) {
            this.countdown.startUntil(Math.ceil(period.periodEndsAtMs / 1000), {
                mode: "dhms",
                formatKey: "commerce.packs.countdown",
                onExpire: this.refreshPeriod,
            });
        }
    }

    private readonly refreshPeriod = (): void => {
        CommercePacksController.instance.refreshIfDue();
    };

    /** 购买按钮沿用商城的报价与沙盒订单状态，重用格子只保留当前商品交互。 */
    private renderOffer(node: Node, offer: PackOfferData): void {
        const controller = CommercePacksController.instance;
        const pending = controller.isOrderPending(offer.productId);
        const disabled = pending || !CommerceController.instance.canUseQuote || !!CommerceModel.instance.snapshot.sandboxOrder;
        node.getComponent(CommercePackCell)!.show(offer, this.args!.periodType, disabled,
            () => controller.buy(offer.productId),
            ({ itemId, quantity }) => this.args!.openItemInfo(this, itemId, quantity));
    }

    /** 免费礼物沿用活动控制器的权威领取流程。 */
    private claimFree(): void {
        CommercePacksController.instance.claimFree();
    }
}
