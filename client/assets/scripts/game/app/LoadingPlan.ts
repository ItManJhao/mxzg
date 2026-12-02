/** 三阶段唯一人工配置入口：登录仅列启动表，登录后统一配置包，其余目标按页面或资源声明。
 * 未列入任何阶段的资源在实际使用时加载，不扫描全目录、不全量常驻。
 * 预制体的直接绑定依赖由Creator自动带入；加载资源不等于开放对应玩法。
 */
import { ResourceAssetsUtils } from "../../kernel/framework/assets/ResourceAssetsUtils";
import { ResourceDescriptor, ResourceKind } from "../../kernel/framework/assets/ResourceTypes";
import { ConfigName, GlobalConfig } from "../config/GlobalConfig";
import type { ViewClass } from "../../kernel/framework/ui/UIRegistry";
import { ServerPickerView } from "../../features/account/ui/ServerPickerView";
import { HomeView } from "../../features/home/ui/HomeView";
import { CityEffectPlayUtils } from "../../features/city/ui/CityEffectPlayUtils";
import { BagView } from "../../features/bag/ui/BagView";
import { BagInfoView } from "../../features/bag/ui/BagInfoView";
import { HeroListView } from "../../features/hero/ui/HeroListView";
import { HeroInfoView } from "../../features/hero/ui/HeroInfoView";
import { MainChapterView } from "../../features/battle/ui/MainChapterView";
import { DungeonHallView } from "../../features/dungeon/ui/DungeonHallView";
import { GuildView } from "../../features/guild/ui/GuildView";
import { VipView } from "../../features/vip/ui/VipView";

/** 页面只引用View类的唯一Prefab定义；预载不调用prepare。其他目标直接写资源或需要解析的配置。 */
export type LoadingTarget = ResourceDescriptor | { bundle: string; path: string; type: ResourceKind }
    | { config: ConfigName } | { configPackage: true } | { page: ViewClass<unknown> };

/** 首屏同用途的一组美术资源使用同一进度项，并行准备。 */
export interface LoadingAssetGroup {
    readonly label: string;
    readonly assets: readonly ResourceDescriptor[];
}

/** 三个数组分别决定加载时机；空数组表示该阶段不准备额外资源。 */
export const LOADING_PLAN: {
    /** 登录页面出现前必须完成的目标。 */
    login: readonly LoadingTarget[];
    /** 登录成功后、主城出现前必须完成的目标。 */
    enterGame: readonly (LoadingTarget | LoadingAssetGroup)[];
    /** 主城显示后逐项准备，带 bottomTab 的入口使用主城底栏同一份解锁条件。 */
    background: readonly (LoadingTarget | { page: ViewClass<unknown>; bottomTab: "dungeon" | "clan" })[];
} = {
    login: [
        { config: GlobalConfig.Language },
        { config: GlobalConfig.LoadingTips },
        ResourceAssetsUtils.describe("spine", "jiemian", "SkeletonData"),
        ResourceAssetsUtils.describe("spine", "jindutiao", "SkeletonData"),
        ResourceAssetsUtils.describe("maps", "ui/map-bg-loading", "SpriteFrame"),
        ResourceAssetsUtils.describe("audio", "bgm-logo", "AudioClip"),
        { page: ServerPickerView },
    ],
    enterGame: [
        // 工具自动打包login启动表以外的全部配置，不在此逐张或逐模块重复列出。
        { configPackage: true },
        { label: "准备主城特效", assets: CityEffectPlayUtils.preloadAssets() },
        { page: HomeView },
        { page: BagView },
    ],
    background: [
        { page: HeroListView },
        { page: MainChapterView },
        { page: DungeonHallView, bottomTab: "dungeon" },
        { page: GuildView, bottomTab: "clan" },
        { page: VipView },
        // 两个常用详情排在底栏一级页面之后，共用现有的逐项让帧队列。
        { page: BagInfoView },
        { page: HeroInfoView },
        // 自定义资源示例：{ bundle: "spine", path: "shangcheng", type: "SkeletonData" }
        // 图片路径须指向SpriteFrame，例如：common包内ui/other_rare-4/spriteFrame。
    ],
};
