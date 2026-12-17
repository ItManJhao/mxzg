/** 女神状态和在途操作刷新事件，供养成窗及阵容选择器订阅。 */
export const GoddessEvent = {
    ResetCompleted: "goddess.resetCompleted",
    Updated: "goddess.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [GoddessEvent.ResetCompleted]: undefined;
        [GoddessEvent.Updated]: undefined;
    }
}
