/** 背包界面事件名称表：由 Controller 在 Model 提交后派发，View 按目标订阅和释放。 */
import type { BagAddData, BagQuantityChangedData, BagRemoveData, BagSyncStateChangedData, BagUpdateData } from "../data/BagEventData";

export const BagEvent = {
    /** 完整提交后的汇总刷新，包括首次同步及会话清空。 */
    BagUpdate: "bag.update",
    /** 新增库存种类，不能据此判断奖励演出。 */
    BagAdd: "bag.add",
    /** 整个库存条目消失。 */
    BagRemove: "bag.remove",
    /** 已有条目的数量变化，既可能增加也可能扣除。 */
    BagQuantityChanged: "bag.quantity-changed",
    /** 角色归属或同步状态变化，与数量差异分开通知。 */
    BagSyncStateChanged: "bag.sync-state-changed",
    /** 礼盒使用状态刷新，成功时携带已交付的原请求编号。 */
    BoxUseChanged: "bag.box-use-changed",
    /** 升星材料共用来源入口，应用层处理黑市准入与切页。 */
    OpenItemStall: "bag.open-item-stall",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        /** 整批库存提交完成的汇总通知。 */
        [BagEvent.BagUpdate]: Readonly<BagUpdateData>;
        /** 新增种类通知，不是服务端奖励演出指令。 */
        [BagEvent.BagAdd]: Readonly<BagAddData>;
        /** 库存条目消失通知。 */
        [BagEvent.BagRemove]: Readonly<BagRemoveData>;
        /** 已有条目的数量变化通知。 */
        [BagEvent.BagQuantityChanged]: Readonly<BagQuantityChangedData>;
        /** 应用清空数据或完成同步后的状态通知。 */
        [BagEvent.BagSyncStateChanged]: Readonly<BagSyncStateChangedData>;
        [BagEvent.OpenItemStall]: void;
        [BagEvent.BoxUseChanged]: string | undefined;
    }
}
