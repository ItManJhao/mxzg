/** 成长礼包控制器发布快照或忙碌状态变化，页面与主城红点按需重读。 */
export const GrowthGiftEvent = {
    Updated: "commerce.growthGift.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [GrowthGiftEvent.Updated]: undefined;
    }
}
