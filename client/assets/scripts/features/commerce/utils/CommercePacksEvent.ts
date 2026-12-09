/** 每日首充与周期礼包共享更新通知，界面和主城红点只读当前快照。 */
export const CommercePacksEvent = {
    Changed: "commerce.packs.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [CommercePacksEvent.Changed]: undefined;
    }
}
