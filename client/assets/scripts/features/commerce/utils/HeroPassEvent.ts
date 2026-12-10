/** 战令状态与操作反馈，经当前角色状态更新后分发。 */
export const HeroPassEvent = {
    Changed: "commerce.heroPass.changed",
    LevelsBought: "commerce.heroPass.levelsBought",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [HeroPassEvent.Changed]: undefined;
        [HeroPassEvent.LevelsBought]: undefined;
    }
}
