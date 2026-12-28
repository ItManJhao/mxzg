/** PromotionShell 挂载的特权商城子页，负责商品列表、详情与扣钻确认。 */
import { _decorator, Label, Node, UITransform, Widget } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { CommerceController } from "../CommerceController";
import { CommerceModel } from "../CommerceModel";
import { PrivilegeShopController } from "../PrivilegeShopController";
import { PrivilegeShopModel } from "../PrivilegeShopModel";
import type { PrivilegeShopAction, PrivilegeShopItemData, PrivilegeShopViewArgs } from "../data/PrivilegeShopData";
import { CommerceEvent } from "../utils/CommerceEvent";
import { PrivilegeShopDisplayUtils } from "../utils/PrivilegeShopDisplayUtils";
import { PrivilegeShopEvent } from "../utils/PrivilegeShopEvent";
import { PrivilegeShopCell } from "./PrivilegeShopCell";

const { ccclass, property } = _decorator;

@ccclass("PrivilegeShopView")
export class PrivilegeShopView extends BaseView<PrivilegeShopViewArgs> {
    @property(SuperScroll) private scroll!: SuperScroll;
    @property(I18nText) private emptyLabel: I18nText | null = null;

    private orderedGiftIds: number[] = [];
    private focusGiftId?: number;
    private payingGiftId?: number;

    /** 直达操作只执行一次，状态尚未返回时等目录更新。 */
    public focusGift(giftId: number): void {
        this.focusGiftId = giftId;
        this.applyFocus();
    }

    private applyFocus(): void {
        if (this.focusGiftId === undefined) {
            return;
        }
        const index = this.orderedGiftIds.indexOf(this.focusGiftId);
        if (index >= 0) {
            this.scroll.centerItem(index);
            this.focusGiftId = undefined;
        }
    }

    /** 壳内页随宿主调整尺寸，横幅与裁剪范围沿用 Prefab 的对齐约束。 */
    public setContentSize(width: number, height: number): void {
        this.node.getComponent(UITransform)!.setContentSize(width, height);
        for (const widget of this.node.getComponentsInChildren(Widget)) {
            widget.updateAlignment();
        }
    }

    /** 随壳打开一次；切页复用列表和已打开的确认窗。 */
    public onOpen(args?: PrivilegeShopViewArgs): void {
        super.onOpen(args);
        this.orderedGiftIds = [];
        this.bindScroll(this.scroll, this.renderItem);
        const refresh = this.createRefreshListener(this.render);
        this.onEvent(PrivilegeShopEvent.Updated, refresh);
        this.onEvent(CommerceEvent.Updated, refresh);
        this.ownListener(GlobalI18n.instance.subscribe(refresh));
        this.render();
        if (!PrivilegeShopModel.instance.snapshot) {
            PrivilegeShopController.instance.refresh();
        }
    }

    /** 首次出现或商品重排时对齐首卡；报价与语种刷新保留玩家滚动位置。 */
    private render(): void {
        const model = PrivilegeShopModel.instance;
        const items = model.snapshot?.open ? model.items : [];
        const orderChanged = items.length !== this.orderedGiftIds.length
            || items.some((item, index) => item.giftId !== this.orderedGiftIds[index]);
        this.scroll.list.setData(items);
        if (orderChanged) {
            this.orderedGiftIds = items.map(item => item.giftId);
            // 现金单预占后行序改变，保留玩家刚点击的卡片，结算后可直接看到有效期。
            if (this.payingGiftId !== undefined) {
                this.focusGiftId = this.payingGiftId;
                this.payingGiftId = undefined;
            } else {
                this.scroll.toStart();
            }
        }
        this.applyFocus();
        if (this.emptyLabel) {
            this.emptyLabel.node.active = !items.length;
            if (!items.length) {
                this.emptyLabel.node.getComponent(Label)!.string = GlobalI18n.instance.t(
                    model.snapshot ? "commerce.privilege.unavailable" : "commerce.privilege.loading");
            }
        }
    }

    /** 待支付状态来自当前订单或服务端已占用的现金报价；改用服务器时间计算剩余日。 */
    private renderItem(node: Node, item: PrivilegeShopItemData): void {
        const state = PrivilegeShopModel.instance.snapshot!;
        const now = GlobalClock.instance.nowSeconds() ?? state.serverTimeSeconds;
        const commerce = CommerceController.instance;
        const pending = !!item.productId && (commerce.isOrderPending(item.productId) || !item.canBuy);
        const action = PrivilegeShopDisplayUtils.action(item, now, pending);
        const enabled = !PrivilegeShopController.instance.busy && (action.kind === "claim" || action.kind === "diamonds"
            || (action.kind === "cash" && commerce.canUseQuote && !CommerceModel.instance.snapshot.sandboxOrder));
        node.getComponent(PrivilegeShopCell)!.render(item, action, now, enabled, state.hasClaimableReward,
            () => this.activate(item, action), reward => this.args!.openItemInfo(this.args!.owner, reward.itemId, reward.quantity));
    }

    /** 免费领取与现金条目直接交给控制器；扣钻前确认本次冻结报价。 */
    private activate(item: PrivilegeShopItemData, action: PrivilegeShopAction): void {
        const controller = PrivilegeShopController.instance;
        switch (action.kind) {
            case "claim":
                controller.claim(item.giftId);
                break;
            case "cash":
                if (controller.buyCash(item.giftId)) {
                    this.payingGiftId = item.giftId;
                }
                break;
            case "diamonds": {
                const ui = GlobalUI.instance;
                const state = PrivilegeShopModel.instance.snapshot;
                if (!state || ui.isOpen(ConfirmView)) {
                    return;
                }
                const i18n = GlobalI18n.instance;
                const quote = { giftId: item.giftId, catalogVersion: state.catalogVersion, diamondCost: action.cost };
                void ui.openChild(this.args!.owner, ConfirmView, {
                    title: i18n.t("commerce.privilege.confirm.title"),
                    message: i18n.t("commerce.privilege.confirm.message", quote.diamondCost,
                        i18n.t("commerce.privilege.gift." + item.giftId + ".name")),
                    onConfirm: () => {
                        if (!controller.buy(quote)) {
                            ui.toast(i18n.t("commerce.feedback.requestFailed"));
                        }
                    },
                }).catch(error => {
                    if (!GlobalUI.isOpenCancelled(error)) {
                        ui.toast(i18n.t("commerce.privilege.confirm.openFailed"));
                    }
                });
                break;
            }
        }
    }
}
