/** 基金状态、请求可用性和当前角色变化的展示事件。 */
export const FundEvent = {
    Changed: "commerce.fund.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [FundEvent.Changed]: undefined;
    }
}
