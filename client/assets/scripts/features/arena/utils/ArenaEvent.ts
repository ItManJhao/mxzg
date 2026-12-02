/** 竞技场状态刷新事件，由界面读取当前挑战和历史进度。 */
export const ArenaEvent = {
    Updated: "arena.updated",
} as const;

declare module "../../../framework/EventDispatcher" {
    interface EventPayloads {
        [ArenaEvent.Updated]: void;
    }
}
