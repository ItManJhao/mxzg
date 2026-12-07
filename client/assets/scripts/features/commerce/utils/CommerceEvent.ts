/** 充值报价、沙盒入口和超值首充的展示事件。 */
export const CommerceEvent = {
    Updated: "commerce.updated",
    SandboxReady: "commerce.sandboxReady",
    FirstRechargeUpdated: "commerce.firstRecharge.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [CommerceEvent.Updated]: undefined;
        [CommerceEvent.SandboxReady]: undefined;
        [CommerceEvent.FirstRechargeUpdated]: undefined;
    }
}
