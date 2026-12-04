/** 报价、等待状态和沙盒入口的统一展示事件。 */
export const CommerceEvent = {
    Updated: "commerce.updated",
    SandboxReady: "commerce.sandboxReady",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [CommerceEvent.Updated]: undefined;
        [CommerceEvent.SandboxReady]: undefined;
    }
}
