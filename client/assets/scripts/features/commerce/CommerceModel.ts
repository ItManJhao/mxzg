/** 保存当前角色的权威充值报价、累充值与回执去重状态；钻石余额归资产快照。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import { HERO_PRAYER_PRODUCT } from "./data/CommerceData";
import type {
    CommerceCatalogData,
    CommerceOrderData,
    CommerceReceipt,
    CommerceState,
    CommerceSyncData,
} from "./data/CommerceData";

const EMPTY: CommerceState = { catalog: null, totalRecharge: 0, sandboxOrder: null, hasPaidOrder: false };

export class CommerceModel extends BaseModel {
    public static readonly instance = new CommerceModel();

    private state = EMPTY;
    private readonly receipts = new Set<string>();
    private readonly consumedBonuses = new Set<string>();

    public get snapshot(): CommerceState {
        return this.state;
    }

    /** 提交最新目录，保留在该次查询后已确认的首购消耗。 */
    public replaceCatalog(catalog: CommerceCatalogData): void {
        this.commit({
            catalog: this.visibleCatalog(catalog),
            totalRecharge: Math.max(this.state.totalRecharge, catalog.totalRecharge),
        });
    }

    /** 分页历史可比最近收到的到账推送旧，累充保持已知的最新值。 */
    public replaceOrderSummary(sync: CommerceSyncData): void {
        this.commit({
            totalRecharge: Math.max(this.state.totalRecharge, sync.totalRecharge),
            hasPaidOrder: sync.orders.some(order => order.status === "PAID"),
            paidPrayerOrderId: sync.orders.find(order => order.productId === HERO_PRAYER_PRODUCT && order.status === "PAID")?.orderId,
        });
    }

    /** 原单重放可能先于同步返回已验付状态；补单失败后仍禁止重复支付。 */
    public markPrayerPaid(orderId: string): void {
        this.commit({ hasPaidOrder: true, paidPrayerOrderId: orderId });
    }

    /** 立即反映真实首购到账，避免目录刷新完成前仍显示双倍角标。 */
    public acceptReceipt(receipt: CommerceReceipt): boolean {
        if (this.receipts.has(receipt.receiptId)) {
            return false;
        }
        this.receipts.add(receipt.receiptId);
        if (receipt.actualBonusDiamonds > 0) {
            this.consumedBonuses.add(receipt.productId);
        }
        const catalog = this.state.catalog;
        this.commit({
            catalog: catalog ? this.visibleCatalog(catalog) : null,
            totalRecharge: Math.max(this.state.totalRecharge, receipt.totalRecharge),
            paidPrayerOrderId: this.state.paidPrayerOrderId === receipt.orderId ? undefined : this.state.paidPrayerOrderId,
        });
        return true;
    }

    /** 沙盒视图只能读取冻结订单；确认凭证由 Controller 私有持有。 */
    public showSandboxOrder(order: CommerceOrderData | null): void {
        this.commit({ sandboxOrder: order });
    }

    protected onReset(): void {
        this.state = EMPTY;
        this.receipts.clear();
        this.consumedBonuses.clear();
    }

    private visibleCatalog(catalog: CommerceCatalogData): CommerceCatalogData {
        return {
            ...catalog,
            products: catalog.products.map(product => product.firstBonusAvailable && this.consumedBonuses.has(product.productId)
                ? { ...product, firstBonusAvailable: false }
                : product),
        };
    }

    private commit(state: Partial<CommerceState>): void {
        this.state = { ...this.state, ...state };
        this.incrementVersion();
    }
}
