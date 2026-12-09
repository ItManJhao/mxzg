/** 随机箱的界面路由和可选数量，使用当前物品配置与唯一库存。 */
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { BagModel } from "../BagModel";
import type { BagUseStockData } from "../data/BagUtilityData";

export class BagRandomBoxUtils {
    private static readonly maxCount = 1000;

    private constructor() {
    }

    /** 与服务端的堆叠开箱路由一致，具体使用资格以服务端为准。 */
    public static stock(itemId: number): BagUseStockData | null {
        const row = ProjectConfigStore.instance.getConfig(GlobalConfig.Item, itemId);
        if (row?.type !== 6 || row.use_type !== 1) {
            return null;
        }
        const owned = BagModel.instance.quantity(itemId);
        return { itemId, owned, maximum: Math.min(owned, BagRandomBoxUtils.maxCount) };
    }
}
