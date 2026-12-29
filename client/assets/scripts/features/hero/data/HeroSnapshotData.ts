/** 英雄名册与主线阵型快照的只读数据契约，由英雄 Model、表现和快照工具共用。 */
import type { HeroTalentSlot } from "./HeroTalentData";
import type { HeroEquipmentData } from "./HeroUtilityData";
import type { HeroJewelUtils } from "../utils/HeroJewelUtils";

/** 英雄快照的四维属性。基础成长和最终面板分别保存自己的值。 */
export interface HeroStats {
    /** 当前来源的生命值。 */
    readonly hp: number;
    /** 当前来源的攻击力。 */
    readonly atk: number;
    /** 当前来源的防御力。 */
    readonly def: number;
    /** 当前来源的速度。 */
    readonly spd: number;
}

/** 已同步的图鉴进度按配置模板记录，独立英雄被消耗后仍保留最高星级。 */
export interface HeroIllustrationProgress {
    /** 与静态图鉴匹配的英雄模板 ID。 */
    readonly templateId: number;
    /** 当前角色曾获得过的最高原始星级。 */
    readonly maxStar: number;
}

/** 觉醒属性使用服务端同源表下标，两个特殊项按升序交付。 */
export interface HeroAwakenState {
    readonly baseIndex: number;
    readonly specialIndices: readonly number[];
}

/** 服务端英雄实例 ID 保持字符串 UUID，templateId 为独立的英雄类型配置键。 */
export interface OwnedHeroData {
    /** 共鸣时保留真实养成等级与阶段，原 level、stage 为生效值。 */
    readonly resonance?: { readonly rawLevel: number; readonly rawStage: number };
    /** 英雄实例或分享时的穿戴，旧快照缺失表示默认外观。 */
    readonly fashionId?: number;
    /** 仅已保存方案时存在，基础下标 0 是第一项。 */
    readonly awaken?: HeroAwakenState;
    readonly talents?: { readonly slots: readonly HeroTalentSlot[] };
    /** 持久进化分支/等级及已核验技能；undefined未同步，0/0明确未进化。 */
    readonly evolution?: Readonly<{
        type: number;
        level: number;
        skill?: Readonly<{
            skillId: number;
            level: number;
        }>;
    }>;
    readonly id: string;
    readonly templateId: number;
    readonly level: number;
    readonly star: number;
    /** 服务端面板属性及来源覆盖；complete=false 时仍有旧版加成未恢复。 */
    readonly panelStats?: Readonly<{
        values: HeroStats;
        includedSources: readonly string[];
        pendingSources: readonly string[];
        complete: boolean;
        /** 当前已恢复来源计算的个人战力，缺失时不拿四维面板猜测。 */
        power?: number;
    }>;
    /** 普通装备完整状态；undefined 未同步，items 空数组明确未穿戴。 */
    readonly equipment?: Readonly<{
        items: readonly HeroEquipmentData[];
    }>;
    /** 当前英雄镶嵌的宝石槽；旧快照缺失时保持未同步。 */
    readonly gems?: Readonly<{
        items: ReturnType<typeof HeroJewelUtils.read>;
    }>;
    /** 服务端当前强化阶段；缺失表示未同步。 */
    readonly stage?: number;
    /** 服务端基础成长属性，不包含未恢复的装备和天赋加成。 */
    readonly baseStats?: HeroStats;
    /** 自身持久锁定；undefined 表示旧快照未同步，不能当作未锁定。 */
    readonly locked?: boolean;
    /** 主线阵容占用标记；缺失表示未同步，不等于未上阵。 */
    readonly deployed?: boolean;
}

/** 服务端最终容量和购买次数，容量已经包含 VIP；不在客户端计算消耗或上限。 */
export interface HeroRosterInfo {
    /** 最终总格数，已经包含扩容及 VIP 加成。 */
    readonly capacity: number;
    /** 已成功购买扩容的次数，不是额外格数。 */
    readonly buySpaceTimes: number;
}

/** 只读主线阵型，仍属于英雄模块统一状态；undefined表示旧快照未同步。 */
export interface MainFormation {
    /** 可选阵型及允许站位；未同步时不开放编辑，禁止自行推算。 */
    readonly options?: readonly Readonly<{
        formationId: number;
        openPositions: readonly number[];
    }>[];
    /** 服务端持久选中阵型。 */
    readonly formationId: number;
    /** 永久解锁阵型，包含默认1。 */
    readonly unlockedIds: readonly number[];
    /** true表示永久开放9号助战位，不根据当前名册自行撤销。 */
    readonly assistanceUnlocked: boolean;
    /** 阵容保存版本，与整包资产revision不同。 */
    readonly version: number;
    /** 持久站位和所属实例；本批只展示数据，不修改历史站位。 */
    readonly slots: readonly Readonly<{
        position: number;
        heroId: string;
    }>[];
}
