/** 技能店弹窗。展示当前货架、主线已学状态和魔力余额，确认后将原始版本与格位交回控制器。 */
import { _decorator, Button, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { GlobalTimeUtils } from "../../../kernel/core/GlobalTimeUtils";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { HeroRosterEvent } from "../../hero/utils/HeroRosterEvent";
import { HeroTalentUtils } from "../../hero/utils/HeroTalentUtils";
import type { TalentShopItem } from "../data/TalentShopData";
import { TalentShopController } from "../TalentShopController";
import { TalentShopModel } from "../TalentShopModel";
import { TalentShopEvent } from "../utils/TalentShopEvent";
import { TalentShopUtils } from "../utils/TalentShopUtils";
import { TalentShopCell } from "./TalentShopCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "talent-shop",
    prefab: "bundles/module/talentshop/prefabs/TalentShopView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("TalentShopView")
export class TalentShopView extends BaseView {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(SuperScroll) private shelf!: SuperScroll;
    @property(I18nText) private balance!: I18nText;
    @property(I18nText) private freeCount!: I18nText;
    @property(I18nText) private paidCount!: I18nText;
    @property(I18nText) private countdown!: I18nText;
    @property(UIButton) private refreshButton!: UIButton;
    @property(I18nText) private refreshText!: I18nText;

    private readonly controller = TalentShopController.instance;
    private checkedDeadline = 0;
    private paidDay?: number;

    /** 页面生命周期内才监听名册、背包与货架。首次读取和断线恢复由控制器处理。 */
    public onOpen(): void {
        this.checkedDeadline = 0;
        this.paidDay = undefined;
        this.bindPanelScale(this.panel, 0.96, 0.91);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.refreshButton.node, this.refresh);
        this.onEvent(TalentShopEvent.Updated, this.render);
        const update = this.createRefreshListener(this.render);
        this.onEvent(BagEvent.BagUpdate, update);
        this.onEvent(HeroRosterEvent.Updated, update);
        this.ownListener(GlobalI18n.instance.subscribe(update));
        this.ownListener(() => this.unschedule(this.tick));
        this.controller.setVisible(true);
        this.render();
    }

    /** 已下发的购买或刷新留在控制器内等待回执。 */
    public onClose(): void {
        this.controller.setVisible(false);
    }

    /** 接收服务端整批展示状态。计时每秒只刷新文字，不重新绑定货架。 */
    private render(): void {
        const state = TalentShopModel.instance.snapshot;
        this.balance.setKey("talentShop.value", this.controller.balance(HeroTalentUtils.MANA));
        this.freeCount.node.active = this.paidCount.node.active = !!state;
        this.unschedule(this.tick);
        if (!state) {
            this.countdown.node.active = false;
            this.refreshText.setKey("talentShop.retry");
            this.refreshButton.setDisabled(this.controller.busy);
            this.shelf.list.setData([]);
            return;
        }
        this.freeCount.setKey("talentShop.freeCount", state.freeRefreshCount, state.freeRefreshLimit);
        this.paidCount.setKey("talentShop.paidCount", state.paidRefreshUsed, state.paidRefreshLimit);
        const key = TalentShopUtils.refreshKey(state);
        this.refreshText.setKey(key, state.paidRefreshCost.quantity);
        this.refreshButton.setDisabled(this.controller.busy || key === "talentShop.refreshLimit");
        const learned = TalentShopUtils.learnedStones(HeroRosterModel.instance.snapshot);
        this.shelf.list.setData(state.items, (node: Node, offer: TalentShopItem) => {
            node.getComponent(TalentShopCell)!.render(offer, learned.has(offer.itemId), this.controller.busy,
                () => this.describe(offer), () => this.confirm(offer, state.shelfVersion));
        });
        this.countdown.node.active = false;
        if (state.freeRefreshCount < state.freeRefreshLimit || state.paidRefreshUsed > 0) {
            this.schedule(this.tick, 1);
            this.tick();
        }
    }

    /** 由服务器时钟计算恢复秒数和上海自然日。达到边界只补查一次，不在本地发免费次数。 */
    private tick(): void {
        const now = GlobalClock.instance.nowSeconds();
        const state = TalentShopModel.instance.snapshot;
        if (!state || now === null) {
            return;
        }
        const remaining = TalentShopUtils.remaining(state, now);
        this.countdown.node.active = remaining !== null;
        if (remaining !== null) {
            this.countdown.setKey("talentShop.timer", GlobalTimeUtils.formatHoursMinutesSeconds(remaining));
        }
        const today = Math.floor((now + 8 * 3600) / 86400);
        this.paidDay ??= today;
        const expired = remaining === 0 && this.checkedDeadline !== state.nextFreeRefreshAtSeconds;
        if (!this.controller.busy && (expired || this.paidDay !== today)) {
            if (expired) {
                this.checkedDeadline = state.nextFreeRefreshAtSeconds;
            }
            this.paidDay = today;
            this.controller.reloadVisible();
        }
    }

    /** 展示只读物品详情，关店同时取消尚未完成的子窗加载。 */
    private describe(offer: TalentShopItem): void {
        const face = BagItemCatalog.face(offer.itemId, offer.quantity);
        void GlobalUI.instance.openChild(this, BagInfoView, { source: "description", face }).catch(() => {
            // 窗口框架统一处理加载失败和父页取消。
        });
    }

    /** 在确认框保留魔石名称和实扣金额。已领悟的魔石仍可购买用于升级。 */
    private confirm(offer: TalentShopItem, version: number): void {
        const i18n = GlobalI18n.instance;
        const { itemId, quantity } = offer.price;
        const currency = BagItemCatalog.face(itemId, quantity).title;
        const item = BagItemCatalog.face(offer.itemId, offer.quantity).title;
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: i18n.t("talentShop.title"),
            message: i18n.t("talentShop.confirm", quantity, currency, item),
            onConfirm: () => {
                if (this.controller.balance(itemId) < quantity) {
                    GlobalUI.instance.toast(i18n.t("shop.insufficient", currency));
                } else {
                    this.controller.buy(version, offer.slotIndex);
                }
            },
        }).catch(() => {
            // 关闭确认框不发单，错误由框架统一记录。
        });
    }

    /** 免费额度到点时先重读以免沿用旧价格，付费刷新使用服务端给出的魔力消耗。 */
    private refresh(): void {
        const state = TalentShopModel.instance.snapshot;
        if (!state || TalentShopUtils.remaining(state, GlobalClock.instance.nowSeconds()) === 0) {
            this.controller.reloadVisible();
            return;
        }
        const { itemId, quantity } = state.paidRefreshCost;
        if (!state.freeRefreshCount && this.controller.balance(itemId) < quantity) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("shop.insufficient", BagItemCatalog.face(itemId, quantity).title));
            return;
        }
        this.controller.refresh(state.shelfVersion);
    }
}
