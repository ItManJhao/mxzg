/** 将已到达的权威特权状态投影成单个操作按钮和活动天数。 */
import { DRAGON_PRIVILEGE_GIFT_ID, GOD_EQUIPMENT_PRIVILEGE_GIFT_ID, PRIVILEGE_CASH_PRODUCT_PREFIX,
    type PrivilegeShopAction, type PrivilegeShopItemData } from "../data/PrivilegeShopData";

const DAY_SECONDS = 86_400;
const SHANGHAI_OFFSET_SECONDS = 8 * 3_600;

export class PrivilegeShopDisplayUtils {
    private constructor() {}

    /** 已冻结的现金订单以产品号归入特权，商品号用于定位显示标题。 */
    public static cashGiftId(productId: string): string | undefined {
        return productId.startsWith(PRIVILEGE_CASH_PRODUCT_PREFIX)
            ? productId.slice(PRIVILEGE_CASH_PRODUCT_PREFIX.length) : undefined;
    }

    /** 结束秒为区服自然日边界，天数包含尚未结束的当日。 */
    public static remainingDays(item: PrivilegeShopItemData, nowSeconds: number): number {
        return Math.max(0, Math.ceil((item.endsAtSeconds - nowSeconds) / DAY_SECONDS));
    }

    /** V103 自然日以 Asia/Shanghai 计算。 */
    public static nextDaySeconds(nowSeconds: number): number {
        return (Math.floor((nowSeconds + SHANGHAI_OFFSET_SECONDS) / DAY_SECONDS) + 1) * DAY_SECONDS
            - SHANGHAI_OFFSET_SECONDS;
    }

    /** 待结算、锁级、已拥有及实际可购买时都只有一个动作。 */
    public static action(item: PrivilegeShopItemData, nowSeconds: number, orderPending: boolean): PrivilegeShopAction {
        if (item.claimable) {
            return { kind: "claim" };
        }
        if (item.active) {
            if (item.permanent) {
                return { kind: "owned" };
            }
            if (item.giftId === DRAGON_PRIVILEGE_GIFT_ID) {
                return { kind: "active" };
            }
            return item.giftId === GOD_EQUIPMENT_PRIVILEGE_GIFT_ID
                ? { kind: "tomorrow" } : { kind: "remaining", days: this.remainingDays(item, nowSeconds) };
        }
        if (!item.levelMet) {
            return { kind: "lock", minLevel: item.minLevel };
        }
        if (orderPending) {
            return { kind: "pending" };
        }
        if (!item.canBuy) {
            return { kind: "unavailable" };
        }
        if (item.diamondCost !== undefined) {
            return { kind: "diamonds", cost: item.diamondCost };
        }
        return { kind: "cash", productId: item.productId!, currency: item.currency!, priceMinor: item.priceMinor! };
    }
}
