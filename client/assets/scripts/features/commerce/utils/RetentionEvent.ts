/** 留存福利状态及操作占用变化，供主城入口、福利页和红点订阅。 */
export const RetentionEvent = {
    Changed: "retention.changed",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [RetentionEvent.Changed]: undefined;
    }
}
