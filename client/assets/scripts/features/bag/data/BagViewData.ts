/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { GodEquipmentAttribute, GodEquipmentItem } from "../../hero/data/HeroUtilityData";
import type { BagSpiritItem, BagFaceData } from "./BagItemData";
import type { BagTabKind } from "./BagTabKind";

/** 背包父页持有详情之后的数量或兑换弹窗。 */
export type BagItemAction = "piece-compose" | "random-box" | "choice";

/** 库存只传条目键与分类；奖励和产物只传只读内容，不能冒充当前库存。 */
export type BagInfoArgs =
    | {
        source: "inventory";
        key: string;
        tab: BagTabKind;
        openTalentShop?: () => boolean;
        onUseItem?: (itemId: number, action: BagItemAction) => void;
    }
    | { source: "material"; itemId: number }
    | { source: "description"; face: BagFaceData };

/** 打开背包时的可选展示参数，不携带角色身份或库存。 */
export interface BagOpenArgs {
    /** 显示分类；打开参数可覆盖默认道具分类，点击页签只改变展示。 */
    tab?: BagTabKind;
    readonly openSmith?: (tab: "spirit" | "god") => boolean;
    readonly openHero?: () => boolean;
    readonly openTalentShop?: () => boolean;
}

/** 背包以稳定库存键打开，英雄以实例和槽位打开，更换入口由所属英雄页提供。 */
export type EquipmentInfoArgs = { readonly key: string } | {
    readonly heroId: string;
    readonly slot: number;
    readonly onReplace: () => void;
};

/** 只传物品配置 ID，页面根据当前库存计算可选次数。 */
export interface HeroPieceComposeArgs {
    readonly itemId: number;
    readonly randomBox?: true;
}

/** 背包通过实例键读快照；铁匠铺结果只展示本次结算的精灵。 */
export type SpiritInfoArgs =
    | { readonly key: string; readonly onCombine?: () => boolean }
    | { readonly result: BagSpiritItem };

/** 背包和英雄按实例与穿戴者读快照；铁匠铺传真实回执或只读升星预览。 */
export type BagGodEquipmentInfoArgs =
    | {
        readonly instanceId: string;
        readonly heroId?: string;
        readonly onReplace?: () => void;
        readonly onEquip?: () => boolean;
        readonly onUpgrade?: () => boolean;
    }
    | { readonly result: GodEquipmentItem }
    | { readonly preview: Pick<GodEquipmentItem, "templateId" | "star" | "quality" | "attributes"> & {
        readonly modifierAttributes: readonly GodEquipmentAttribute[];
    } };
