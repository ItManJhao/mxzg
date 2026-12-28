/** 背包物品快照和页面展示的数据约定，由统一资产入口、Model 和 View 共用。 */
import type { GodEquipmentItem } from "../../hero/data/HeroUtilityData";
import type { BagTabKind } from "./BagTabKind";

/** 服务器库存条目，使用绝对数量；当前按物品配置 ID 聚合。 */
export interface BagItemData {
    /** 当前协议的物品配置 ID，尚非旧版独立装备实例 ID。 */
    readonly itemId: number;
    /** 稳定库存记录 ID，字符串保留精度；旧快照可缺失，不能由配置 ID 冒充。 */
    readonly instanceId?: string;
    /** 服务器确认的绝对持有数量，必须为正安全整数；数量为零时从列表移除。 */
    readonly quantity: number;
}

/** 页面格子与详情共用的配置显示数据，不持有服务器资产。 */
export interface BagFaceData {
    /** 本地化物品名称。 */
    title: string;
    /** 调用入口的副标题；库存详情可按真实mode另取类型，奖励说明保持自己的数量语义。 */
    typeLine: string;
    /** 移除旧富文本标记后的配置说明。 */
    body: string;
    /** 同一正文的Creator富文本，保留旧颜色与换行；缺省时使用body纯文本，不携带交互链接。 */
    readonly richBody?: string;
    /** 登记在资源目录中的物品图标路径。 */
    icon: string;
    /** 主图加载失败时使用的占位图路径。 */
    fallback: string;
    /** 稀有度对应的底框资源路径。 */
    frame: string;
    /** 圣物同种多星共图，背包格需额外标出星级和堆叠数量。 */
    readonly relicStars?: number;
    /** 仅真实精英碎片携带星级与所需数；不把同页签英雄材料当碎片。 */
    readonly shard?: {
        /** 旧物品配置星级，当前精英碎片为1至5。 */
        readonly star: number;
        /** 旧use_value中的合成所需数；持有量始终由当前条目传入。 */
        readonly required: number;
    };
}

/** 静态显示数据附加分类与可见性，隐藏不等于删除库存。 */
export interface BagItemDisplayData extends BagFaceData {
    /** 由旧配置 place 映射的分类，不决定物品使用规则。 */
    readonly category: BagTabKind;
    /** 源配置 place=0 时仅隐藏背包格子，不丢弃库存条目或结算奖励。 */
    readonly hiddenInBag: boolean;
}

/** 期限物品每件独立，不与同配置堆叠库存合并；时间单位均为 Unix 秒。 */
export interface BagTimedItem {
    /** 服务端持久实例 ID，不转为 number。 */
    readonly instanceId: string;
    /** Item 配置 ID，用于显示名称和图标。 */
    readonly itemId: number;
    /** 服务器记录的激活时刻。 */
    readonly activeAtSeconds: number;
    /** 到达该秒即过期，回收由服务端负责。 */
    readonly expiresAtSeconds: number;
}

/** 精灵实例中已生成的单个技能，展示读取服务端持久结果，不在客户端重抽。 */
export interface BagSpiritSkillData {
    /** 服务端保存的技能顺序，从1开始。 */
    readonly sort: number;
    /** 已生成技能配置ID，不是图标或语言索引。 */
    readonly skillId: number;
    /** 已持久化的技能等级，只供展示。 */
    readonly level: number;
}

/** 独立精灵的完整持久投影，由BagModel唯一持有，与普通数量库存分开。 */
export interface BagSpiritItem {
    /** 持久实例ID，始终按字符串传递，同配置的不同实例不得合并。 */
    readonly instanceId: string;
    /** 对应各自的精灵物品及详情显示配置。 */
    readonly itemId: number;
    /** 已生成的单个特性配置ID，本批为1至4，不由客户端推断属性值。 */
    readonly abilityId: number;
    /** 服务端生成的技能列表，按槽位保存，零槽为空。 */
    readonly skills: readonly BagSpiritSkillData[];
}

/** 格子的只读显示投影；独立实例数量固定为一，以 key 区分同配置不同实例。 */
export interface BagListItem extends BagItemData {
    /** 普通堆叠、期限与精灵各自命名空间中的稳定选中键。 */
    readonly key: string;
    /** 仅期限实例具有 Unix 秒到期值，不由配置天数重新计算。 */
    readonly expiresAtSeconds?: number;
    /** 精灵格子保留所属实例的冻结特性和技能，普通与期限格子没有此字段。 */
    readonly spirit?: BagSpiritItem;
    /** 神装格直接持有名册中的只读实例，数量固定为一。 */
    readonly godEquipment?: GodEquipmentItem;
}
