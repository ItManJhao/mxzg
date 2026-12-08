/** 月度基金报酬一览。按服务端日档分布展示 30 天，跟随领取、结算和语种刷新。 */
import { _decorator, Button, Graphics, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { FundController } from "../FundController";
import type { MonthFundDayData, MonthFundProductState } from "../data/FundData";
import type { MonthFundPreviewArgs } from "../data/MonthFundViewData";
import { FundEvent } from "../utils/FundEvent";
import { MonthFundPreviewCell } from "./MonthFundPreviewCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "month-fund-preview",
    prefab: "bundles/module/commerce/prefabs/MonthFundPreviewView",
    layer: UILayer.Popup,
    hostId: "remake-feature",
    cache: false,
    allowMultiple: false,
    openFailedKey: "commerce.feedback.openFailed",
})
@ccclass("MonthFundPreviewView")
export class MonthFundPreviewView extends BaseView<MonthFundPreviewArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(UITransform) private backdrop!: UITransform;
    @property(Graphics) private shade!: Graphics;
    @property(Button) private closeButton!: Button;
    @property(SuperScroll) private scroll!: SuperScroll;

    /** 窗口总从第一天开始，状态刷新保留当前滚动位置。 */
    public onOpen(args?: MonthFundPreviewArgs): void {
        super.onOpen(args);
        this.bindPanelScale(this.panel, 0.925, 0.9, visible => {
            this.backdrop.setContentSize(visible.width, visible.height);
            this.shade.clear();
            this.shade.rect(-visible.width / 2, -visible.height / 2, visible.width, visible.height);
            this.shade.fill();
        });
        this.onClick(this.closeButton, this.close);
        this.bindScroll<MonthFundDayData>(this.scroll, this.renderDay, this.openDayItem);
        this.onEvent(FundEvent.Changed, this.render);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.render();
        this.scroll.toStart();
    }

    private product(): MonthFundProductState | undefined {
        return FundController.instance.model.state?.month.products.find(product => product.productId === this.args!.productId);
    }

    private render(): void {
        const product = this.product();
        this.scroll.list.setData(product?.days.filter(day => day.day > 0) ?? []);
    }

    /** 领取按连续日档推进，未领的可领取范围直接由权威天数确定。 */
    private renderDay(node: Node, day: MonthFundDayData): void {
        const controller = FundController.instance;
        const product = this.product()!;
        const settlesAt = controller.model.state!.month.settlesAtMs;
        const settled = product.purchased && settlesAt > 0 && settlesAt <= controller.serverTimeMs;
        const remaining = product.pendingSettlementDays > 0 ? "settlement" : settled ? "settled" : "locked";
        const state = day.day <= product.claimedDays ? "claimed"
            : day.day <= product.claimedDays + product.claimableDays ? "claimable" : remaining;
        node.getComponent(MonthFundPreviewCell)!.render(day, state);
    }

    private openDayItem(day: MonthFundDayData): void {
        const reward = day.rewards[0];
        if (reward) {
            this.args!.openItemInfo(this, reward.itemId, reward.quantity);
        }
    }
}
