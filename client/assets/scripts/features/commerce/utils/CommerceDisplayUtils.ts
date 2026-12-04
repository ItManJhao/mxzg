/** 充值报价与尊贵进度的无状态展示投影，业务资格仍依赖服务端。 */
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import type { CommerceProgressData } from "../data/CommerceData";

export class CommerceDisplayUtils {
    private constructor() {}

    /** 按币种最小单位格式化服务端报价；小数尾零省略，整数精度由目录报价上限保证。 */
    public static formatPrice(currency: string, priceMinor: number, locale: string): string {
        const format = new Intl.NumberFormat(locale || undefined, {
            style: "currency",
            currency,
            currencyDisplay: "narrowSymbol" as Intl.NumberFormatOptions["currencyDisplay"],
            minimumFractionDigits: 0,
        });
        const digits = format.resolvedOptions().maximumFractionDigits ?? 0;
        return format.format(priceMinor / 10 ** digits);
    }

    /** 尊贵档位与累充使用同一份配置、同一套 ×100 定点单位。 */
    public static peerageProgress(totalRecharge: number): CommerceProgressData {
        const rows = ProjectConfigStore.instance.getConfig(GlobalConfig.RolePeerage);
        const target = rows.find(row => row.recharge > totalRecharge);
        return {
            current: totalRecharge / 100,
            next: target ? target.recharge / 100 : null,
            fraction: target ? totalRecharge / target.recharge : 1,
        };
    }
}
