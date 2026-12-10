/** 权威礼包货架在查询、推送或本地倒计时到期后通知视图。 */
export const TriggerGiftEvent = {
    Changed: "commerce.triggerGift.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [TriggerGiftEvent.Changed]: undefined;
    }
}
