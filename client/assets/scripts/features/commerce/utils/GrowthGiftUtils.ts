/** 成长礼包页和礼包格共用金额格式与可见档位排序，保留服务端快照原序。 */
import type { GrowthGiftTierState } from "../data/GrowthGiftData";

export class GrowthGiftUtils {
    private constructor() {}

    /** 人民币分转为元，整元不显示小数，其余保留两位。 */
    public static money(fen: number): string {
        return "¥" + (fen / 100).toFixed(fen % 100 === 0 ? 0 : 2);
    }

    /** 仅展示已达到展示门槛的档位，已购沉底，两组各按档号升序。 */
    public static visibleTiers(tiers: readonly GrowthGiftTierState[]): GrowthGiftTierState[] {
        return tiers.filter(tier => tier.visible)
            .sort((a, b) => Number(a.purchased) - Number(b.purchased) || a.tierId - b.tierId);
    }
}
