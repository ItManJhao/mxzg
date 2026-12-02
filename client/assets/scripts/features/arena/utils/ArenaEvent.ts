/** 竞技场状态刷新事件，由界面读取当前挑战和历史进度。 */
export const ArenaEvent = {
    Updated: "arena.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [ArenaEvent.Updated]: void;
    }
}
