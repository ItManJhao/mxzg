/** 计算、查询和展示数据契约，供模块逻辑和装配入口共享。 */
import type { BagItemDisplayData } from "./BagItemData";

/** 精灵详情的只读展示结果；基础属性和技能分区，不混入普通道具数量与用法。 */
export interface BagSpiritDetail {
    /** 物品同源的名称、图标及品质信息。 */
    readonly face: BagItemDisplayData;
    /** 已生成特性的中文名称；缺配置时明确提示。 */
    readonly attributeName: string;
    /** 特性配置中的真实数值；缺配置时为破折号，不填默认属性。 */
    readonly attributeValue: string;
    /** 对应旧属性编号的图片地址；缺配置时清空。 */
    readonly attributeIcon: string | null;
    /** 实例已经生成的技能，保持服务端槽位顺序。 */
    readonly skills: readonly BagSpiritSkillDisplay[];
    /** 该阶精灵配置可否继续合成。 */
    readonly canCombine: boolean;
}

/** 单个技能槽的本地化标题、说明与真实技能等级。 */
export interface BagSpiritSkillDisplay {
    readonly level: number;
    readonly name: string;
    readonly description: string;
    readonly icon: string | null;
}

/** 一条可读属性；数值格式保留旧基础属性和套装各自口径。 */
export interface EquipmentDetailAttribute {
    /** 旧属性编号，供测试追溯真实配置。 */
    readonly id: number;
    /** 语言表2150000加属性编号对应的名称。 */
    readonly name: string;
    /** 基础属性为原始数值，套装百分比按旧模板保留一位小数。 */
    readonly value: string;
    /** 通过attrshow.icon定位的原属性图片逻辑地址。 */
    readonly icon: string;
}

/** 一个套装激活阈值的只读说明。 */
export interface EquipmentDetailSetBonusData {
    /** 激活所需件数，当前同源配置为2、3、4。 */
    readonly required: number;
    /** 旧版“(N件启动)”文案；按同套实际穿戴件数判断激活。 */
    readonly condition: string;
    /** 当前配置每档一条，结构保留真实属性数组。 */
    readonly attributes: readonly EquipmentDetailAttribute[];
}

/** 背包独立开窗时套装计数为零；从英雄打开时取实际穿戴。 */
export interface EquipmentDetailSet {
    /** 套装语言名称，不混入装备数量。 */
    readonly name: string;
    /** 该英雄当前已穿的同套装备件数。 */
    readonly count: number;
    /** 旧普通装备套装最多四件。 */
    readonly total: 4;
    /** 按所需件数排列的真实套装属性。 */
    readonly bonuses: readonly EquipmentDetailSetBonusData[];
}

/** 只读详情一次生成的完整展示数据，没有玩家能力或资产写状态。 */
export interface EquipmentDetail {
    /** 普通装备配置ID，不是持久库存实例ID。 */
    readonly itemId: number;
    /** 装备名称按旧equipment_type语言键读取。 */
    readonly name: string;
    /** 旧类型前缀及武器/头盔/铠甲/鞋子名称。 */
    readonly typeLine: string;
    /** 真实物品配置的动态图标地址。 */
    readonly icon: string;
    /** 真实装备品质1至6，标题底图和文字样式由页面选择。 */
    readonly rarity: number;
    /** 真实装备星级1至6，不按数量猜测。 */
    readonly star: number;
    /** 逐条向上取整后合计的旧装备评分。 */
    readonly score: number;
    /** 旧equipment_type加100000语言键对应的说明。 */
    readonly description: string;
    /** 按scorecount.idx排序的基础属性，不合并后重新计算评分。 */
    readonly attributes: readonly EquipmentDetailAttribute[];
    /** 没有套装时为null，页面隐藏整段而不是展示0值套装。 */
    readonly set: EquipmentDetailSet | null;
}

/** 精英碎片显示用的单次消耗配置。 */
export interface HeroPieceComposeDefinition {
    /** 当前物品配置ID，普通材料及精灵不会进入本规则。 */
    readonly itemId: number;
    /** 每合成一次消耗的碎片数，来自item.use_value。 */
    readonly required: number;
}

/** 数量弹窗从当前库存派生的持有量和可执行次数。 */
export interface BagUseStockData {
    readonly itemId: number;
    /** 当前服务端快照中的绝对持有量，不是合成次数。 */
    readonly owned: number;
    readonly maximum: number;
}

/** 碎片可执行次数为 floor(owned / required)，不按英雄剩余容量预扣。 */
export interface HeroPieceComposeState extends HeroPieceComposeDefinition, BagUseStockData {
}

/** 旧英雄碎片格子的配置样式；数量和完成度由调用方传入当前库存。 */
export interface ItemPieceDisplay {
    /** 同源配置的1至5星，不以所在页签或物品名称猜测。 */
    readonly star: number;
    /** 合成所需真实碎片数，来源为item.use_value，不能套到mode9的英雄ID。 */
    readonly required: number;
}

/** 页面根据真实打开来源提供的只读上下文，不是额外的玩家状态。 */
export interface ItemDetailContext {
    /** true表示当前库存详情；false表示产物或奖励的配置说明，不显示使用或分解。 */
    readonly inventory: boolean;
    /** 由现有HeroType检查item.idx减10000000是否命中，不为随机碎片伪造英雄。 */
    readonly specificHero?: boolean;
    /** true表示期限独立实例；旧期限详情只传配置ID，因此不能显示分解入口。 */
    readonly timed?: boolean;
}

/** 已知范围的只读详情；不包含数量、期限或可执行的资产操作。 */
export interface ItemDetailDisplay {
    /** 源物品配置ID，供显示缺失追溯，不是库存实例ID。 */
    readonly itemId: number;
    /** 旧getPropType直接读取mode得到的类型全文，不使用place或type字段。 */
    readonly typeLine: string;
    /** 配置正文去除旧富文本标签并保留换行；缺失时明确标记，保留其余真实展示。 */
    readonly description: string;
    /** 保留旧font合法颜色和逐项换行的Cocos RichText正文，不携带图片、点击或其他可执行标记。 */
    readonly richDescription: string;
    /** true表示同源正文确实缺失，不能将缺失占位当作已恢复内容。 */
    readonly missingDescription: boolean;
    /** 非碎片为null；详情只显示星和角标，不显示库存完成度或数量。 */
    readonly piece: ItemPieceDisplay | null;
    /** 旧底部首按钮：具体英雄碎片显示详情，否则有真实来源时显示来源。 */
    readonly bottomAction: "detail" | "source" | null;
    /** 旧顶部来源图标仅在底部已经用于英雄详情且存在来源时显示。 */
    readonly showSourceIcon: boolean;
    /** 旧use_type大于0且从库存打开时显示，数量不足和等级不改变此可见条件。 */
    readonly showUse: boolean;
    /** 旧非期限库存表参数并且decomposition为1时显示，真实分解仍未开放。 */
    readonly showDecompose: boolean;
    /** 旧CCB的语言5327，不按使用类型自行改为合成或前往。 */
    readonly useLabel: string;
    /** 底部首按钮对应详情或来源文案；隐藏时保留来源文案不产生操作。 */
    readonly detailLabel: string;
    /** 旧CCB的语言3921，不混用其他模块的分解文案。 */
    readonly decomposeLabel: string;
}

/** 背包格子的真实完成度；只作当前数量展示，不表示已经执行合成。 */
export interface ItemPieceProgress {
    /** 保留真实库存数，可超过合成需求。 */
    readonly current: number;
    /** 同源配置中的合成需求数。 */
    readonly required: number;
    /** 0至1的进度，超额库存仅将进度条截到1，不截文字。 */
    readonly ratio: number;
    /** 旧格子count/need_num文本，没有额外独立数量标签。 */
    readonly text: string;
}
