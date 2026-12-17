/** 秘境商城页面订阅货架及忙碌状态，购买确认窗按成交商品号关闭。 */
export const SecretShopEvent = {
    Changed: "commerce.secretShop.changed",
    BuyCompleted: "commerce.secretShop.buyCompleted",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [SecretShopEvent.Changed]: undefined;
        [SecretShopEvent.BuyCompleted]: number;
    }
}
