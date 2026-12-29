/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { PriceButtonData } from "../../common/data/CommonComponentData";
import type { FormationSaveRequest } from "./FormationData";
import type { MainFormation, OwnedHeroData } from "./HeroSnapshotData";
import type { FormationElementPreview, HeroIllustrationEntry, HeroSkillFaceData } from "./HeroUtilityData";

/** 父页每次更新草稿后提供最新的只读展示数据。 */
export interface FormationElementArgs {
    /** 读取父页已经计算好的克制、档位及总加成。 */
    readonly readPreview: () => FormationElementPreview;
}

/** 父页草稿和服务器解锁列表的显示参数，保存意图留给父页。 */
export interface FormationMatrixArgs {
    /** 父页当前草稿中的阵型 ID。 */
    readonly formationId: number;
    /** 当前角色由服务端确认的已解锁阵型。 */
    readonly unlockedIds: readonly number[];
    /** 确认时回传解锁的阵型 ID，由父页再次校验。 */
    readonly onConfirm: (formationId: number) => void;
}

/** 出阵页本次草稿中，实际占用这个格位的英雄显示数据。 */
export interface FormationSlotHeroData {
    readonly fashionId?: number;
    readonly face: string | null;
    readonly stars: number;
    readonly level: number;
}

/** 应用可注入关闭结果，保存成功仍留在编辑页供核对服务端同步。 */
export interface FormationRequest {
    /** 关闭结果；只有本次出战草稿被服务端确认后才返回true。 */
    complete(confirmed: boolean): void;
    /** 主线出战确认保存成功后关闭；普通布阵仍留在页面。 */
    closeAfterSave?: boolean;
    /** 其他玩法的显示标题，主线沿用预制体标题。 */
    title?: string;
    /** 三路玩法可打开原有选路控件。默认路线来自调用方当轮快照，说明显示在顶部。 */
    roadSelection?: Readonly<{ initialRoad: number; requirement: string }>;
    /** 其他玩法提供自己的已确认阵容和保存入口，主线使用原统一快照。 */
    formation?: {
        /** 返回当前玩法已同步的阵容和可用格位。 */
        read(): MainFormation | null;
        /** 开放女神的玩法会提供此入口，返回该玩法已确认的女神编号或空槽。 */
        readGoddessId?(): number | undefined;
        /** 将独立草稿和可选路线交给所属玩法，收到确认后给出结果。 */
        save(draft: Omit<FormationSaveRequest, "requestId">, done: (success: boolean) => void, road?: number): void;
        /** 独立玩法可提供已核验的借将，普通阵容和拥有名册不读该实例。 */
        additionalHero?(): OwnedHeroData | undefined;
        /** 玩法已确认的可选借将列表，由其控制器持有真实借用记录。 */
        additionalHeroes?(): readonly OwnedHeroData[];
        /** 可选的拥有英雄准入规则，用于按玩法资格过滤可选队员。 */
        allowOwnedHero?(hero: OwnedHeroData): boolean;
        /** 各玩法提供的当前英雄状态。已上阵也可通过点击撤下损耗或不符合条件的英雄。 */
        heroState?(hero: OwnedHeroData): Readonly<{ canDeploy: boolean; caption: string }>;
        /** 同时上场的借将上限；省略时由玩法服务端按自身规则校验。 */
        maxAdditionalHeroes?: number;
        /** 可选的玩法专属评分入口，可校验该玩法的版本和站位。 */
        previewPower?(draft: Omit<FormationSaveRequest, "requestId">): string | null;
        /** 可选的玩法权威状态监听，窗口关闭时注销。 */
        watch?(refresh: () => void): () => void;
    };
}

/** 可从英雄详情预选当前模板，主城入口沿配置列表默认顺序打开。 */
export interface HeroCreationArgs {
    readonly templateId?: number;
}

/** 列表只绘制传入的当前状态。key 保留精确英雄或神装实例字符串。 */
export interface HeroGrowthChoice {
    readonly key: string;
    readonly title: string;
    readonly caption: string;
    /** 免费或单币种选项可使用现有行的价格控件。 */
    readonly price?: Extract<PriceButtonData, { kind: "free" | "currency" }>;
    readonly details?: string;
    readonly icon: string | null;
    readonly quality?: number;
    readonly action: string;
}

export type HeroCellKind = "empty" | "owned" | "catalog" | "locked";

export interface HeroCellModelData {
    readonly instanceId?: string;
    /** 名册实例的可选穿戴契约，模板图鉴和旧快照不携带。 */
    readonly fashionId?: OwnedHeroData["fashionId"];
    /** 只有名册共鸣实例携带。 */
    readonly resonance?: OwnedHeroData["resonance"];
    kind: HeroCellKind;
    name: string;
    showName: boolean;
    face: string | null;
    elem: number | null;
    stars: number;
    level: number | null;
    /** 已拥有英雄的自身锁定；未获得图鉴使用 kind=locked 区分。 */
    locked: boolean;
    /** 当前英雄位于服务器主线阵容。 */
    deployed: boolean;
}

export interface HeroListModelData {
    synced: boolean;
    mode: "roster" | "book";
    capacityLine: string;
    cells: HeroCellModelData[];
    emptyText: string;
}

/** 滚动格把当前图鉴配置行交回列表，翻页沿列表顺序。 */
export type HeroIllustrationCellModel = HeroCellModelData & { readonly illustration: HeroIllustrationEntry };

/** 当前实例技能或真实获得回执的技能快照，二者只能选择一种来源。 */
export interface HeroSkillArgs {
    /** 当前名册的真实持久实例；获得回执说明不传此值。 */
    readonly heroId?: string;
    /** 四个技能槽的位置，从0开始。 */
    readonly slot: number;
    /** 已由通用获得窗按真实回执成长字段投影，不跟随当前名册变化。 */
    readonly readonlyFace?: HeroSkillFaceData;
}
