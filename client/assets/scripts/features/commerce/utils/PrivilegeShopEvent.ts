/** 特权目录变更及现金权益到账事件，连接、支付和显示分别由对应模块处理。 */
export const PrivilegeShopEvent = {
    Updated: "commerce.privilegeShop.updated",
    CashChanged: "commerce.privilegeShop.cashChanged",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [PrivilegeShopEvent.Updated]: undefined;
        [PrivilegeShopEvent.CashChanged]: undefined;
    }
}
