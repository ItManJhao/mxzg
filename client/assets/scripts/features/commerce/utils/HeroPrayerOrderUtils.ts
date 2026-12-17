/** 祈愿下单前由商业化控制器按区服和角色保存原参，仅用于向服务端重取同一订单。 */
import { sys } from "cc";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import type { RoleProfile } from "../../account/data/AccountModelData";
import { HERO_PRAYER_PRODUCT, type HeroPrayerOrderArgs } from "../data/CommerceData";

export class HeroPrayerOrderUtils {
    private constructor() {}

    /** 本机存储可被修改，仅取原参三项，损坏时交由订单同步处理。 */
    public static read(role: RoleProfile): HeroPrayerOrderArgs | undefined {
        try {
            const raw = sys.localStorage.getItem(this.key(role));
            if (raw) {
                const saved = JSON.parse(raw);
                if (saved?.productId === HERO_PRAYER_PRODUCT && typeof saved.requestId === "string"
                    && typeof saved.catalogVersion === "string" && saved.requestId && saved.catalogVersion) {
                    return { productId: HERO_PRAYER_PRODUCT, catalogVersion: saved.catalogVersion, requestId: saved.requestId };
                }
            }
        } catch {
            this.warn();
        }
        return undefined;
    }

    /** 发单前保存，确认终态或明确拒单后清理；存储异常不影响当前会话交付。 */
    public static write(role: RoleProfile, args?: HeroPrayerOrderArgs): void {
        try {
            const key = this.key(role);
            if (args) {
                sys.localStorage.setItem(key, JSON.stringify({
                    productId: args.productId, requestId: args.requestId, catalogVersion: args.catalogVersion,
                }));
            } else {
                sys.localStorage.removeItem(key);
            }
        } catch {
            this.warn();
        }
    }

    private static key(role: RoleProfile): string {
        return "mxzg.commerce.heroPrayer." + (role.serverId ?? "") + "." + role.id;
    }

    private static warn(): void {
        GlobalLog.shared.warnOnce("PLATFORM", "HeroPrayerOrderUtils", "PRAYER_ORDER_STORAGE", "本机无法保存或读取祈愿续付信息");
    }
}
