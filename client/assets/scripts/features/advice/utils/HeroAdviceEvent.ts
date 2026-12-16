/** 当前推荐窗口的主阵评分已更新，关窗后不再交付。 */
export const HeroAdviceEvent = { Updated: "heroAdvice.updated" } as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [HeroAdviceEvent.Updated]: void;
    }
}
