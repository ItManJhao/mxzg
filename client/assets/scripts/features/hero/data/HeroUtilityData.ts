/** 计算、查询和展示数据契约，供模块逻辑和装配入口共享。 */
import type { BagItemData } from "../../bag/data/BagItemData";
import type { Node, Sprite, SpriteFrame } from "cc";

/** 旧配置中的一项加成，数值保留原始单位供汇总后统一格式化。 */
export interface FormationBonusData {
    /** 旧版属性编号，对应语言表的名称和数值模板。 */
    readonly attribute: number;
    /** 配置原值，百分比属性使用万分整数。 */
    readonly value: number;
}

/** 元素攻击方对守方的优势配对，区分双向关系。 */
export interface FormationElementRelationData {
    /** 施加克制的元素编号。 */
    readonly attacker: number;
    /** 被克制的元素编号。 */
    readonly defender: number;
    /** 配表伤害倍率，10000 表示原伤害。 */
    readonly damage: number;
    /** 配表命中倍率，10000 表示原命中。 */
    readonly hit: number;
}

/** 同类光环的一档门槛及属性。 */
export interface FormationElementTier {
    /** elementaddition 原配置编号，供当前选中态和回归核对。 */
    readonly id: number;
    /** 依据原元素人数和语言模板绘制的条件。 */
    readonly condition: string;
    /** 当前这一档的全部属性文案。 */
    readonly bonus: string;
    /** true 表示本草稿实际生效的档位，同组至多一项。 */
    readonly active: boolean;
}

/** 同一类型的光环说明与当前激活情况。 */
export interface FormationElementGroup {
    /** 1 至 5 为单元素，6 为五元素组合。 */
    readonly type: number;
    /** 旧配置对应的光环名称。 */
    readonly name: string;
    /** true 表示本组达到至少一个门槛。 */
    readonly active: boolean;
    /** 按原规则表顺序展示的所有档位。 */
    readonly tiers: readonly FormationElementTier[];
}

/** 页面和弹窗使用同一草稿投影。 */
export interface FormationElementPreview {
    /** 用于页面入口的旧元素图尾码，未激活为 10000。 */
    readonly icon: string;
    /** 全队光环效果，空字符串表示未激活。 */
    readonly summary: string;
    /** 光环按属性编号汇总后的原值，仍使用旧表单位。 */
    readonly bonuses: readonly FormationBonusData[];
    /** 按旧语言和实际克制配对显示的描述。 */
    readonly restraint: string;
    /** 来自配表的全部优势方向，供克制示意图核对。 */
    readonly relations: readonly FormationElementRelationData[];
    /** 先展示激活的类别，同状态按原类别编号升序排列。 */
    readonly groups: readonly FormationElementGroup[];
}

/** 契约阵型窗口中的一个普通格位。 */
export interface FormationMatrixSlot {
    /** 旧版普通出阵编号 1 至 8，助战位不出现在说明窗。 */
    readonly position: number;
    /** 此阵型配置是否开放该格，与玩家是否解锁整个阵型无关。 */
    readonly open: boolean;
    /** 配置百分比文案，空字符串表示该格没有加成。 */
    readonly bonus: string;
}

/** 一种契约阵型的名称、说明与阵位预览。 */
export interface FormationMatrixEntry {
    /** 原阵型编号，供服务端选项匹配和图标定位。 */
    readonly id: number;
    /** 语言表中的阵型名称。 */
    readonly name: string;
    /** 语言表中的属性类型，如平衡型。 */
    readonly kind: string;
    /** 锁定卡片显示的简短解锁条件。 */
    readonly shortRequirement: string;
    /** 预览锁定阵型时显示的完整解锁条件。 */
    readonly requirement: string;
    /** 当前阵型的普通格，按格位编号从小到大排列。 */
    readonly slots: readonly FormationMatrixSlot[];
}

/** 圣器独立身份与佩戴关系；闲置实例没有 heroId。 */
export interface HeroArtifactItem {
    readonly instanceId: string;
    readonly templateId: number;
    readonly slot: number;
    readonly heroId?: string;
}

/** 服务器随名册交付的独立圣器与英雄槽位。 */
export interface HeroArtifactState {
    readonly items: readonly HeroArtifactItem[];
    readonly slots: readonly { heroId: string; slot: number }[];
}

/** 激活或培养所需的真实普通物品及数量。 */
export interface HeroArtifactCost {
    readonly itemId: number;
    readonly quantity: number;
}

/** 槽位的英雄等级、星级门槛和激活赠品。 */
export interface HeroArtifactSlot {
    readonly slot: number;
    readonly level: number;
    readonly star: number;
    readonly costs: readonly HeroArtifactCost[];
    readonly rewardTemplateId: number;
}

/** 允许使用的素材英雄条件与明确的傀儡替代道具。 */
export interface HeroArtifactMaterial {
    readonly templateId: number;
    readonly element: number;
    readonly star: number;
    readonly count: number;
    readonly replacementItemId: number;
}

/** 培养、转换和详情使用原八种模板配置。 */
export interface HeroArtifactDefinition {
    readonly templateId: number;
    readonly slot: number;
    readonly rarity: number;
    readonly setId: number;
    readonly heroMaterials: readonly HeroArtifactMaterial[];
    readonly upgradeCosts: readonly HeroArtifactCost[];
    readonly upgradeTargets: readonly number[];
    readonly transformCosts: readonly HeroArtifactCost[];
    readonly transformTarget: number;
    readonly attributes: readonly HeroArtifactAttribute[];
    readonly specialAttributes: readonly HeroArtifactAttribute[];
    readonly score: number;
}

export interface HeroTemplateFaceData {
    readonly templateId: number;
    readonly name: string;
    readonly elem: number | null;
    readonly icon: string | null;
}

/** 单个可在法阵选中的初始英雄配方和当前名册的备料进度。 */
export interface HeroCreationOption {
    /** 英雄配置标识和展示图标。 */
    readonly face: HeroTemplateFaceData;
    /** 原配方，包含星级及逐行消耗。 */
    readonly recipe: HeroStarRecipeData;
    /** 能在各行分配到的当前英雄和替代道具总数，包含本体。 */
    readonly available: number;
    /** 完成配方所需的英雄总量，包含本体。 */
    readonly required: number;
    /** 本体、材料和固定费用都已齐备。 */
    readonly ready: boolean;
}

/** 选择窗中的堆叠装备，已有服务端库存键才可提交穿戴。 */
export type WearCandidate = BagItemData & { readonly instanceId: string };

/** 一件已穿装备；ID 是持久实例，不允许转换为数值。 */
export interface HeroEquipmentData {
    /** 持久装备实例 ID。 */
    readonly instanceId: string;
    /** equipmenttype 的 equipment_type，与实例 ID 分离。 */
    readonly templateId: number;
    /** 普通装备槽位 1 至 4，不包含符文、神器。 */
    readonly slot: number;
    /** 旧 soul_lv，非负附魂等级。 */
    readonly soulLevel: number;
    /** 服务端判定已生效的附魂技能；缺失表示未生效，不能按等级自行推测。 */
    readonly soulSkill?: Readonly<{
        skillId: number;
        level: number;
    }>;
}

/** 图鉴中的品质最高装备模板，属性为原模板基础值。 */
export interface GodEquipmentCatalogRow {
    readonly templateId: number;
    readonly star: number;
    readonly setType: number;
    readonly attributes: readonly { readonly type: number; readonly value: number }[];
}

/** 同源固定货架上的商品以及原套装页签。 */
export interface GodEquipmentShopProduct {
    readonly productId: number;
    readonly section: number;
    readonly itemId: number;
    readonly quantity: number;
    readonly costQuantity: number;
    readonly purchaseLimit: number;
}

/** 神装操作使用的同源物品数量。 */
export interface GodEquipmentAmount {
    readonly itemId: number;
    readonly quantity: number;
}

/** 神装升星候选、成本及词条等级精确到目标星级与部位。 */
export interface GodEquipmentUpgradeData {
    readonly definitions: readonly (GodEquipmentCatalogRow & {
        readonly slot: number;
        readonly quality: number;
        readonly combineTarget: number;
        readonly upStarCost: readonly GodEquipmentAmount[];
        readonly recoverReward: readonly GodEquipmentAmount[];
    })[];
    readonly modifiers: readonly { readonly slot: number; readonly star: number; readonly type: number;
        readonly level: number; readonly attributes: readonly GodEquipmentAttribute[] }[];
    readonly qualities: readonly { readonly quality: number; readonly count: number; readonly startLevel: number;
        readonly washCost: readonly GodEquipmentAmount[] }[];
    readonly washLockCosts: readonly (readonly GodEquipmentAmount[])[];
}

/** 一件持久神装始终独立，未装配时没有 heroId。 */
export interface GodEquipmentItem {
    readonly instanceId: string;
    readonly templateId: number;
    readonly slot: number;
    readonly heroId?: string;
    readonly modifiers: readonly GodEquipmentModifier[];
    readonly washNum?: number;
    readonly candidateRevision?: number;
    readonly washModifiers?: readonly GodEquipmentModifier[];
    readonly attributes: readonly GodEquipmentAttribute[];
    readonly star: number;
    readonly quality: number;
}

/** 登录、恢复和 state.changed 含有的完整神装库存与当前门槛。 */
export interface HeroGodEquipmentState {
    readonly requiredRoleLevel: number;
    readonly requiredWorldLevel: number;
    readonly requiredHeroStar: number;
    readonly worldLevel: number;
    readonly items: readonly GodEquipmentItem[];
    readonly drawCount: number;
    readonly freeDraw: boolean;
    readonly shop?: GodEquipmentShopState;
}

/** 同一神装快照中的日周期和已购买数量。 */
export interface GodEquipmentShopState {
    readonly resetAt: number;
    readonly purchases: readonly { readonly productId: number; readonly purchased: number }[];
}

/** 点击前展示的券或钻石用量，最终扣费由服务端确定。 */
export interface GodEquipmentDrawPrice {
    readonly ticket: number;
    readonly quantity: number;
    readonly diamonds: number;
}

/** 每个配置星级独立成格。同一模板可在图鉴出现多次。 */
export interface HeroIllustrationEntry {
    /** 英雄模板 ID，与角色拥有的实例无关。 */
    readonly templateId: number;
    /** 该格代表的原始星级。 */
    readonly stars: number;
    /** 该星级所能达到的等级上限。 */
    readonly level: number;
    /** 原五系元素编号，范围 1～5。 */
    readonly elem: number;
    /** 当前语言下的英雄名称。 */
    readonly name: string;
    /** 当前形态的列表头像资源路径。 */
    readonly face: string | null;
    /** 图鉴详情使用的形态模型编号，可用于骨骼回退。 */
    readonly skinId: number;
    /** 旧英雄配置职业编号，供详情选择标识。 */
    readonly occupation: number;
    /** 当前角色是否曾获得不低于本星级的实例。进化图鉴公开展示。 */
    readonly unlocked: boolean;
    /** 原版进化图鉴为每个可进化模板展示两个最高等级分支。 */
    readonly evolutionBranches?: readonly HeroIllustrationBranchData[];
}

/** 进化图鉴中的一条只读预览分支。 */
export interface HeroIllustrationBranchData {
    /** 分支编号，1 为左，2 为右。 */
    readonly type: number;
    /** 本分支配置中的最高进化等级。 */
    readonly level: number;
    /** 进化小人和立绘共用的形态编号。 */
    readonly fashionId: number;
    /** 分支说明可使用的本地图标路径。 */
    readonly icon: string | null;
    /** 配置语言表给出的流派名。 */
    readonly name: string;
    /** 配置语言表给出的流派说明。 */
    readonly description: string;
    /** 被该分支强化的原技能 ID。 */
    readonly oldSkillId: number;
    /** 进化后技能配置 ID，可能和原 ID 相同。 */
    readonly newSkillId: number;
    /** 进化后技能的最高等级。 */
    readonly newSkillLevel: number;
    /** 累计属性，键为旧属性编号，值为定值或万分比。 */
    readonly attributes: ReadonlyMap<number, number>;
}

/** 两种图鉴共用的四维基础属性和技能详情投影。 */
export interface HeroIllustrationPreview {
    /** 图鉴预览使用的最高强化阶段。 */
    readonly stage: number;
    /** 无装备、助战或被动叠加的攻击。 */
    readonly attack: number;
    /** 无装备、助战或被动叠加的生命。 */
    readonly hp: number;
    /** 无装备、助战或被动叠加的防御。 */
    readonly defense: number;
    /** 无装备、助战或被动叠加的速度。 */
    readonly speed: number;
    /** 当前星级和阶段的四槽普通英雄技能。 */
    readonly skills: readonly HeroSkillFaceData[];
    /** 进化图鉴对比分支生效前后的同一技能。 */
    readonly evolutionSkills?: Readonly<{ before: HeroSkillFaceData; after: HeroSkillFaceData }>;
}

/** 服务器最新快照中的已镶宝石。模板 ID 不等于持久槽位记录。 */
export interface HeroJewelData {
    /** 已镶嵌关系的字符串 ID，换装时保留。 */
    readonly instanceId: string;
    /** 道具及宝石配置 ID。 */
    readonly templateId: number;
    /** 宝石槽位 1 至 3。 */
    readonly slot: number;
}

/** 宝石定义由同源策划工具生成，客户端只用于界面。 */
export interface HeroJewelDefinition {
    readonly itemId: number;
    readonly slot: number;
    readonly star: number;
    readonly rarity: number;
    readonly recipe: readonly JewelIngredient[];
    readonly attributes: readonly JewelAttribute[];
    readonly fighting: readonly JewelAttribute[];
}

/** 套装说明与同英雄当前已达到该档位的槽位数。 */
export interface HeroJewelSetProgress {
    /** 本档要求的最低宝石星级。 */
    readonly star: number;
    /** 达到本档的实际镶嵌槽数量。 */
    readonly count: number;
    /** 保留原始属性单位，供展示工具格式化。 */
    readonly attributes: readonly JewelAttribute[];
}

/** 按钮和消耗栏使用同一份普通升级报价。 */
export interface HeroLevelQuote {
    readonly status: "ready" | "max" | "resonating" | "unavailable";
    readonly levelLimit: number | null;
    readonly gold: number;
    readonly heroExp: number;
    readonly goldEnough: boolean;
    readonly heroExpEnough: boolean;
    readonly levels: number;
    readonly fromLevel: number | null;
    /** 旧版阈值内且可以升级时，按钮显示“升N级”。 */
    readonly jumpLabel: boolean;
}

/** 强化进阶的展示条件；ready 表示等级与星级达标，是否足额由余额标记独立描述。 */
export interface HeroStageQuote {
    readonly status: "ready" | "locked" | "max" | "resonating" | "unavailable";
    readonly stage: number | null;
    readonly nextStage: number | null;
    readonly requiredLevel: number | null;
    readonly requiredStar: number | null;
    readonly gold: number;
    readonly stone: number;
    readonly goldEnough: boolean;
    readonly stoneEnough: boolean;
}

/** 名册样式所需的预制体引用；各场景可独立设置尺寸和位置。 */
export interface HeroPortraitRankBindingsData {
    readonly rosterFrame: Sprite | null;
    readonly rosterFrames: readonly SpriteFrame[];
    readonly rosterStarFrames: readonly SpriteFrame[];
    readonly stars: readonly Node[];
    readonly rosterStarBadge: Node | null;
    readonly rosterStarBadgeNumber: Node | null;
}

/** 详情页定位完整立绘所需的本地资源路径及日服布局参数。 */
export interface HeroPortraitInfo {
    /** 包名与包内相对路径；由资源层补齐 SpriteFrame 后缀。 */
    readonly path: string;
    /** 等比转换后的完整画布宽高，单位为图片像素。 */
    readonly width: number;
    readonly height: number;
    /** 日服量取的人物外接框，按左、上、右、下排列，原点为图片左上像素。 */
    readonly box: readonly [number, number, number, number];
    /** 原布局的等比缩放系数。 */
    readonly zoom: number;
    /** 设计单位偏移量，向右为正。 */
    readonly offsetX: number;
    /** 设计单位偏移量，向上为正。 */
    readonly offsetY: number;
}

export interface HeroSkillFaceData {
    /** false 表示展示配置缺失，不允许打开技能说明。 */
    readonly available: boolean;
    /** 四个展示位置，从 0 开始；不含普通攻击 skill_5。 */
    readonly slot: number;
    /** 配置技能 ID；不存在的技能位置为 0。 */
    readonly id: number;
    /** 当前已解锁等级；null 表示服务器尚未同步阶段，0 表示锁定。 */
    readonly level: number | null;
    /** 首次解锁的强化阶段；空位置为 null。 */
    readonly unlockStage: number | null;
    /** 同等级语言表名称；锁定技能使用一级预览名称。 */
    readonly name: string;
    /** 同等级语言表描述；不将策划说明列作为技能文本。 */
    readonly description: string;
    /** 已登记的旧版图标路径；缺图为 null，不拼接猜测路径。 */
    readonly icon: string | null;
}

/** 角色背包内的一项实际物品成本。 */
export interface HeroStarCost {
    readonly itemId: number;
    readonly quantity: number;
}

/** 对应配置原顺序中的一行，0 表示任意类型或元素，-1 表示与目标同类。 */
export interface HeroStarMaterialRow {
    readonly row: number;
    readonly templateId: number;
    readonly element: number;
    readonly star: number;
    readonly count: number;
    readonly replacementItemId: number | null;
    readonly label: string;
}

/** 下一星的完整展示输入，角色等级与世界等级满足其一即可。 */
export interface HeroStarRecipeData {
    readonly fromStar: number;
    readonly toStar: number;
    readonly roleLevel: number;
    readonly worldLevel: number;
    readonly minimumOwnedStar: number;
    readonly minimumOwnedHeroes: number;
    readonly costs: readonly HeroStarCost[];
    readonly rows: readonly HeroStarMaterialRow[];
}

/** 公示列表的一行，图标地址使用现有资源入口。 */
export interface SummonReferenceRow {
    readonly text: string;
    readonly icon?: string | null;
}

/** 只读属性值，百分比仍保留策划的万分数。 */
export interface HeroArtifactAttribute {
    readonly type: number;
    readonly value: number;
}

/** 实例随机词条，仅用于展示已真实生成的编号与等级。 */
export interface GodEquipmentModifier {
    readonly locked?: boolean;
    readonly type: number;
    readonly level: number;
}

/** 服务器计算的属性编号及原始数值，百分比为万分数。 */
export interface GodEquipmentAttribute {
    readonly type: number;
    readonly value: number;
}

/** 合成一枚所需的普通库存类型与正整数个数。 */
export interface JewelIngredient {
    readonly itemId: number;
    readonly quantity: number;
}

/** 配置属性的编号和原始值，百分比值按万分数计。 */
export interface JewelAttribute {
    readonly attr: number;
    readonly value: number;
}
