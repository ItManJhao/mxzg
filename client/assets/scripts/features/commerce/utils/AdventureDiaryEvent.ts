/** 029 权威状态或当前领取请求变化后的界面通知。 */
export const AdventureDiaryEvent = {
    Changed: "commerce.adventureDiary.stateUpdated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [AdventureDiaryEvent.Changed]: undefined;
    }
}
