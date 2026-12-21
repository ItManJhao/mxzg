/** 殿堂页面与主城红点在快照或操作等待状态变化时重读同一份 Model。 */
export const HeroPalaceEvent = {
    Updated: "heroPalace.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [HeroPalaceEvent.Updated]: undefined;
    }
}
