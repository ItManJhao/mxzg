/** 控制器发送货架与操作状态变化，窗口按显示期订阅并读取唯一 Model。 */
export const TalentShopEvent = {
    Updated: "talentShop.updated",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [TalentShopEvent.Updated]: undefined;
    }
}
