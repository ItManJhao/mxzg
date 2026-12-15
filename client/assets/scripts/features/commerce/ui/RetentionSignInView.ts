/** 福利签到页。按服务端月进度与今日签次展示五列奖励，首签与二签点击同一档。 */
import { _decorator, Node, UITransform, Widget } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { RetentionController } from "../RetentionController";
import { RetentionModel } from "../RetentionModel";
import type { RetentionPageArgs, RetentionTierData } from "../data/RetentionData";
import { RetentionEvent } from "../utils/RetentionEvent";
import { RetentionSignInCell } from "./RetentionSignInCell";

const { ccclass, property } = _decorator;

@ccclass("RetentionSignInView")
export class RetentionSignInView extends BaseView<RetentionPageArgs> {
    @property(SuperScroll) private scroll!: SuperScroll;
    @property(I18nText) private progress!: I18nText;
    @property(I18nText) private status!: I18nText;
    @property(Node) private recharge!: Node;

    /** 福利壳接管充值跳转与详情弹窗，签到结果以服务端状态为准。 */
    public onOpen(args: RetentionPageArgs): void {
        this.onClick(this.recharge, args.openRechargeShop);
        this.bindScroll(this.scroll, this.renderDay);
        this.onEvent(RetentionEvent.Changed, this.createRefreshListener(this.render));
        this.render();
    }

    /** 适应壳的实际可用高度，月末仍能定位到今日格。 */
    public setContentSize(width: number, height: number): void {
        this.node.getComponent(UITransform)!.setContentSize(width, height);
        for (const widget of this.node.getComponentsInChildren(Widget)) {
            widget.updateAlignment();
        }
        const days = RetentionModel.instance.state?.monthlySignIn.tiers ?? [];
        const index = days.findIndex(day => day.state === "CLAIMABLE" || day.bonusState === "CLAIMABLE");
        if (index > 0) {
            this.scroll.centerItem(index);
        }
    }

    private render(): void {
        const sign = RetentionModel.instance.state?.monthlySignIn;
        if (!sign) {
            this.scroll.list.setData([]);
            return;
        }
        this.progress.setKey("commerce.retention.signInProgress", sign.progress);
        this.status.setKey(sign.signedToday === 2 ? "commerce.retention.signInDone"
            : sign.tiers.some(day => day.bonusState === "CLAIMABLE") ? "commerce.retention.signInBonus"
            : sign.signedToday === 1 ? "commerce.retention.signInPaid" : "commerce.retention.signInReady");
        this.scroll.list.setData(sign.tiers);
    }

    /** 今日格直接签到，已领和未解锁的格子保留查看功能。 */
    private renderDay(node: Node, day: RetentionTierData): void {
        node.getComponent(RetentionSignInCell)!.show(day, reward => {
            if (day.bonusState === "CLAIMABLE" || day.state === "CLAIMABLE") {
                RetentionController.instance.claim("MONTHLY_SIGN_IN", day.tierIndex,
                    day.bonusState === "CLAIMABLE" ? "BONUS" : "PRIMARY");
            } else {
                this.args!.openItemInfo(this, reward.itemId, reward.quantity);
            }
        });
    }
}
