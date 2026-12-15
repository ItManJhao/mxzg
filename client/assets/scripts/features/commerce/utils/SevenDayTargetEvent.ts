/** 七日目标快照与操作状态通知。主城、红点和页面从同一 Model 重读。 */
export const SevenDayTargetEvent = {
    Changed: "sevenTarget.changed",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [SevenDayTargetEvent.Changed]: undefined;
    }
}
