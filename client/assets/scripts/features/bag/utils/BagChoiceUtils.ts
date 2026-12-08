/** 从旧运行表投影基金自选箱，并用现行英雄及语言配置绘制候选。 */
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import type { BagChoiceOptionData } from "../data/BagChoiceData";
import { BAG_CHOICE_OPTIONS } from "../data/BagChoiceOptionTable";

export class BagChoiceUtils {
    private constructor() {
    }

    /** 物品按表中 use_type 和 use_value 路由到本次已开放的自选组选项。 */
    public static supports(itemId: number): boolean {
        return BagChoiceUtils.group(itemId) !== undefined;
    }

    /** 保留旧运行表顺序和 optionIndex，名称跟随项目当前语言。 */
    public static options(itemId: number): BagChoiceOptionData[] {
        const group = BagChoiceUtils.group(itemId);
        if (group === undefined) {
            return [];
        }
        return BAG_CHOICE_OPTIONS[group].map(({ optionIndex, templateId }) => {
            const hero = HeroCatalog.find(templateId);
            if (!hero?.icon || !hero.elem) {
                throw new Error("自选箱缺少英雄显示配置：" + templateId);
            }
            return { optionIndex, name: hero.name, icon: hero.icon, element: hero.elem };
        });
    }

    /** 两种基金秘笈共用物品表登记的兑换组。 */
    private static group(itemId: number): 1 | 2 | undefined {
        const row = ProjectConfigStore.instance.getConfig(GlobalConfig.Item, itemId);
        if (row?.use_type === 3 && (row.use_value === 1 || row.use_value === 2)) {
            return row.use_value;
        }
        return undefined;
    }
}
