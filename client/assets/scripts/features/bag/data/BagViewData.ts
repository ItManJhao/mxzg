/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { BagFaceData } from "./BagItemData";
import type { BagTabKind } from "./BagTabKind";

/** 库存只传条目键与分类；奖励和产物只传只读内容，不能冒充当前库存。 */
export type BagInfoArgs =
    | {
        source: "inventory";
        key: string;
        tab: BagTabKind;
        /** 背包父页拥有数量窗，详情关闭不取消新窗，切页仍会撤销未发送选择。 */
        onSelectPieceQuantity?: (itemId: number) => void;
        /** 背包父页承接自选窗，使关详情和切出背包的清理各自生效。 */
        onUseHeroChoice?: (itemId: number) => void;
    }
    | { source: "description"; face: BagFaceData };

/** 打开背包时的可选展示参数，不携带角色身份或库存。 */
export interface BagOpenArgs {
    /** 显示分类；打开参数可覆盖默认道具分类，点击页签只改变展示。 */
    tab?: BagTabKind;
}

/** 背包以稳定库存键打开，英雄以实例和槽位打开，更换入口由所属英雄页提供。 */
export type EquipmentInfoArgs = { readonly key: string } | {
    readonly heroId: string;
    readonly slot: number;
    readonly onReplace: () => void;
};

/** 只传物品配置 ID，页面根据当前库存计算可选次数。 */
export interface HeroPieceComposeArgs {
    /** 精英碎片配置ID，不是英雄模板ID或持久记录ID。 */
    readonly itemId: number;
}

/** 库存入口只传实例投影键；不传角色归属或可过期的属性副本。 */
export interface SpiritInfoArgs {
    /** 与背包格子一致的spirit:实例ID键，始终保留字符串精度。 */
    readonly key: string;
}
