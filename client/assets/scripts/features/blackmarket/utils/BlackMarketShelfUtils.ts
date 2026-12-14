/** 黑市和树内先知商店共用的货架展示与数量确认。报价与库存始终来自当前选中货架。 */
import type { Node } from "cc";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import type { AccountModel } from "../../account/AccountModel";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { MarketBuyView } from "../../market/ui/MarketBuyView";
import { BlackMarketController } from "../BlackMarketController";
import { BlackMarketModel } from "../BlackMarketModel";
import { BLACK_MARKET_STALL, type BlackMarketOffer, type BlackMarketState } from "../data/BlackMarketData";
import { BlackMarketItemCell } from "../ui/BlackMarketItemCell";
import { BlackMarketEvent } from "./BlackMarketEvent";

export class BlackMarketShelfUtils {
    private constructor() {}

    /** 切签等候期间禁止跨货架引用同号商品。 */
    public static current(): BlackMarketState | null {
        const state = BlackMarketModel.instance.snapshot;
        return state?.shopType === BlackMarketController.instance.selectedShopType ? state : null;
    }

    /** 筛选按英雄配置的碎片 ID 做关联，独立精华仅在「全部」中显示。 */
    public static offers(state: BlackMarketState | null, element: number): readonly BlackMarketOffer[] {
        const offers = state?.offers ?? [];
        if (!element) {
            return offers;
        }
        const shards = new Set(ProjectConfigStore.instance.getConfig(GlobalConfig.HeroType)
            .filter(hero => hero.elem === element).map(hero => hero.item_id));
        return offers.filter(offer => shards.has(offer.itemId));
    }

    /** 两个入口使用同一格子、余额和确认窗，详情可在购买禁用时查看。 */
    public static renderCell(owner: BaseView<unknown>, node: Node, state: BlackMarketState, offer: BlackMarketOffer,
        limitKey: string, closed = false, account?: AccountModel): void {
        const controller = BlackMarketController.instance;
        node.getComponent(BlackMarketItemCell)!.render(offer, limitKey, state.shopType !== BLACK_MARKET_STALL,
            controller.busy || closed, controller.balance(offer.costItemId) >= offer.costQuantity,
            () => this.openItem(owner, offer), () => this.openPurchase(owner, state, offer, account));
    }

    private static openItem(owner: BaseView<unknown>, offer: BlackMarketOffer): void {
        void GlobalUI.instance.openChild(owner, BagInfoView, {
            source: "description", face: BagItemCatalog.face(offer.itemId, offer.quantity),
        }).catch(() => { /* GlobalUI 统一报告打开失败。 */ });
    }

    /** 打开数量窗时保留货架身份，变更后不能把旧订单提交给同号商品。 */
    private static openPurchase(owner: BaseView<unknown>, state: BlackMarketState, offer: BlackMarketOffer,
        account?: AccountModel): void {
        const controller = BlackMarketController.instance;
        if (controller.maximum(offer) < 1) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("shop.insufficient", BagItemCatalog.face(offer.costItemId, 0).title));
            return;
        }
        void GlobalUI.instance.openChild(owner, MarketBuyView, {
            offer,
            account,
            refreshOn: [BlackMarketEvent.Updated],
            read: () => this.readPurchase(state, offer.productId),
            buy: count => controller.buy(state.shopType, state.shelfVersion, offer.productId, count),
        }).catch(() => { /* GlobalUI 统一报告打开失败。 */ });
    }

    private static readPurchase(original: BlackMarketState, productId: number) {
        const state = this.current();
        const now = GlobalClock.instance.nowSeconds();
        if (!state || state.shopType !== original.shopType || state.shelfVersion !== original.shelfVersion
                || (state.nextRefreshAt > 0 && now !== null && now >= state.nextRefreshAt)) {
            return null;
        }
        const offer = state.offers.find(row => row.productId === productId);
        const controller = BlackMarketController.instance;
        return offer?.purchasable ? { offer, maximum: controller.maximum(offer), busy: controller.busy } : null;
    }
}
