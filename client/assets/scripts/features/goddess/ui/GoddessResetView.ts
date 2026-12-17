/**
 * 女神培养页的重置确认窗。仅展示当前角色这一版报价，重置与返奖分别由女神控制器和全局奖励通道处理。
 */
import { _decorator, Button, Color, Label, Node, UITransform } from "cc";
import type { GoddessResetQuote, GoddessTrainingCost } from "../../../game/protocol/Protocol";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { GoddessViewArgs } from "../data/GoddessViewData";
import { GoddessController } from "../GoddessController";
import { GoddessModel } from "../GoddessModel";
import { GoddessEvent } from "../utils/GoddessEvent";

const { ccclass, property } = _decorator;
type GoddessResetArgs = GoddessViewArgs & { readonly type: number };

@UIRegistry.view({
    id: "goddess-reset",
    prefab: "bundles/module/goddess/prefabs/GoddessResetView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("GoddessResetView")
export class GoddessResetView extends BaseView<GoddessResetArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(Button) private cancelButton!: Button;
    @property(Button) private confirmButton!: Button;
    @property(SuperScroll) private refundScroll!: SuperScroll;
    @property(Label) private costLabel!: Label;
    @property(Label) private balanceLabel!: Label;

    private preview: { roleId: string; version: number } | null = null;

    /** 记录玩家看到的角色与培养版本。重复打开同一窗口时复用显示期监听。 */
    public onOpen(args?: GoddessResetArgs): void {
        super.onOpen(args);
        const state = GoddessModel.instance.snapshot;
        const role = args?.account.snapshot.role;
        if (!args || !state || !role) {
            this.close();
            return;
        }
        if (!this.preview) {
            this.preview = { roleId: role.id, version: state.version };
            this.bindPanelScale(this.panel, 0.97, 0.9);
            this.bindScroll(this.refundScroll, this.renderRefund);
            this.onClick(this.closeButton, () => this.close());
            this.onClick(this.cancelButton, () => this.close());
            this.onClick(this.confirmButton, this.confirm);
            this.onEvent(GoddessEvent.ResetCompleted, this.close);
            const refresh = this.createRefreshListener(this.render);
            this.onEvent(GoddessEvent.Updated, refresh);
            this.ownListener(args.account.subscribe(refresh));
            this.ownListener(GlobalI18n.instance.subscribe(refresh));
        }
        this.render();
    }

    /** 关闭即撤销这次确认，显示期监听由基类统一解除。 */
    public onClose(): void {
        this.preview = null;
    }

    /** 重读后版本变化、回到初态或换号时，关闭旧报价，需从培养页重新发起确认。 */
    private currentQuote(): GoddessResetQuote | undefined {
        const state = GoddessModel.instance.snapshot;
        const { account, type } = this.args!;
        if (!this.preview || account.snapshot.role?.id !== this.preview.roleId || state?.version !== this.preview.version
            || !state.reset || state.reset.blocked || !state.goddesses.some(entry => entry.type === type && entry.unlocked)) {
            this.close();
            return;
        }
        return state.reset;
    }

    /** 服务器的重置报价只有一笔钻石消耗。余额变化只影响显示与点击提示。 */
    private render(): void {
        const quote = this.currentQuote();
        if (!quote) {
            return;
        }
        const price = quote.costs[0].quantity;
        const balance = this.args!.account.snapshot.role!.diamonds;
        this.costLabel.string = String(price);
        this.balanceLabel.string = LocalizedNumberUtils.formatCompact(balance);
        this.balanceLabel.color = balance < price ? new Color(183, 40, 27) : new Color(79, 42, 26);
        this.refundScroll.list.setData(quote.refunds);
        this.confirmButton.interactable = !GoddessController.instance.busy;
    }

    /** 复用公共物品格的图标和品质框，按界面语种缩写大额金币及材料数量。 */
    private renderRefund(node: Node, item: GoddessTrainingCost): void {
        const cell = node.getComponent(BagItemView)!;
        cell.show(item, false, BagItemCatalog.face(item.itemId, item.quantity), false);
        cell.count!.string = LocalizedNumberUtils.formatCompact(item.quantity);
    }

    /** 提交前复核当前确认仍然有效，连点与请求结果交由控制器处理。 */
    private confirm(): void {
        const quote = this.currentQuote();
        if (!quote || GoddessController.instance.busy) {
            return;
        }
        if (this.args!.account.snapshot.role!.diamonds < quote.costs[0].quantity) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("goddess.reset.insufficient"));
            return;
        }
        GoddessController.instance.train(this.args!.type, "RESET");
    }
}
