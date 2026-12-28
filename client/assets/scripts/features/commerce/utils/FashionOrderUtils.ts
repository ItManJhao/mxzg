/** 永久皮肤店仅持久化建单原参，凭证始终由订单服务重发。 */
import { sys } from "cc";
import { HERO_FASHION_RULES } from "../../../game/config/HeroFashionRules.generated";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import type { RoleProfile } from "../../account/data/AccountModelData";

interface FashionOrder {
    productId: string;
    catalogVersion: string;
    requestId: string;
}

export class FashionOrderUtils {
    private constructor() {}

    /** 两个店档独立于普通钻石充值目录。 */
    public static supports(productId: string): boolean {
        return HERO_FASHION_RULES.shops.some(row => String(row.productId) === productId);
    }

    /** 本机存储是不可信输入，只提取原业务号和版本。 */
    public static read(role: RoleProfile, productId: string): FashionOrder | undefined {
        try {
            const raw = sys.localStorage.getItem(this.key(role, productId));
            if (raw) {
                const saved = JSON.parse(raw);
                if (typeof saved?.requestId === "string" && saved.requestId
                    && typeof saved.catalogVersion === "string" && saved.catalogVersion) {
                    return { productId, requestId: saved.requestId, catalogVersion: saved.catalogVersion };
                }
            }
        } catch {
            this.warn();
        }
        return undefined;
    }

    /** 发单前先落盘，无法保存时禁止建单，避免遗留无法找回的占位。 */
    public static save(role: RoleProfile, order: FashionOrder): boolean {
        try {
            const { productId, requestId, catalogVersion } = order;
            sys.localStorage.setItem(this.key(role, productId), JSON.stringify({ requestId, catalogVersion }));
            return true;
        } catch {
            this.warn();
            return false;
        }
    }

    /** 收到明确终态后只清理该角色该商品。 */
    public static remove(role: RoleProfile, productId: string): void {
        try {
            sys.localStorage.removeItem(this.key(role, productId));
        } catch {
            this.warn();
        }
    }

    private static key(role: RoleProfile, productId: string): string {
        return "mxzg.commerce.fashion." + (role.serverId ?? "") + "." + role.id + "." + productId;
    }

    private static warn(): void {
        GlobalLog.shared.warnOnce("PLATFORM", "FashionOrderUtils", "FASHION_ORDER_STORAGE", "本机无法保存或读取皮肤订单信息");
    }
}
