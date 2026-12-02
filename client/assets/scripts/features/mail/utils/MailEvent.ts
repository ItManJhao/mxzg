/** 邮件列表与领奖状态刷新事件，供邮件页面和应用红点订阅。 */
export const MailEvent = {
    Updated: "mail.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [MailEvent.Updated]: undefined;
    }
}
