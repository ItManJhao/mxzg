/** 女神状态和在途操作刷新事件，供养成窗及阵容选择器订阅。 */
export const GoddessEvent = {
    Updated: "goddess.updated",
} as const;

declare module "../../../framework/EventDispatcher" {
    interface EventPayloads {
        [GoddessEvent.Updated]: undefined;
    }
}
