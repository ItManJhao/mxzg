/** 从旧运行表投影自选箱候选，复用现行英雄和道具配置显示奖励。 */
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { HERO_FACE_FALLBACK } from "../../hero/ui/HeroListPresentation";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import type { BagChoiceOptionData } from "../data/BagChoiceData";
import { BAG_CHOICE_OPTIONS } from "../data/BagChoiceOptionTable";
import { BagItemCatalog } from "./BagItemCatalog";

export class BagChoiceUtils {
    private constructor() {
    }

    /** 物品按表中 use_type 和 use_value 路由到本次已开放的自选组选项。 */
    public static supports(itemId: number): boolean {
        return BagChoiceUtils.configuredOptions(itemId) !== undefined;
    }

    /** 保留选项编号和顺序，固定英雄卡按发奖模板和星级显示。 */
    public static options(itemId: number): BagChoiceOptionData[] {
        return (BagChoiceUtils.configuredOptions(itemId) ?? []).map(({ optionIndex, itemId: rewardId, quantity, hero: fixedHero }) => {
            const hero = HeroCatalog.find(fixedHero?.templateId ?? rewardId);
            if (hero?.icon && hero.elem) {
                return { optionIndex, name: hero.name, icon: hero.icon, fallback: HERO_FACE_FALLBACK,
                    frame: GameAssetPathUtils.qualityFrame(5), element: hero.elem, star: fixedHero?.star ?? 5, quantity };
            }
            const face = BagItemCatalog.face(rewardId, quantity);
            return { optionIndex, name: face.title, icon: face.icon, fallback: face.fallback, frame: face.frame, quantity };
        });
    }

    /** 奖励组选项只作展示，兑换时将旧表索引原样交给服务端。 */
    private static configuredOptions(itemId: number) {
        const row = ProjectConfigStore.instance.getConfig(GlobalConfig.Item, itemId);
        return row?.use_type === 3 && row.use_value !== undefined ? BAG_CHOICE_OPTIONS[row.use_value] : undefined;
    }
}
