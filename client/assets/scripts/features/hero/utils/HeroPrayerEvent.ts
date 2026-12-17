/** 召唤页入口与祈愿窗共同订阅状态和请求进度。 */
export const HeroPrayerEvent = {
    Changed: "hero.prayer.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [HeroPrayerEvent.Changed]: undefined;
    }
}
