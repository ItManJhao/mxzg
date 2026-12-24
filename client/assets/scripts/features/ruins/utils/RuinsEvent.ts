/** 遗迹界面更新与跨模块入口意图，具体路由由应用层接管。 */
export const RuinsEvent = {
    Updated: "ruins.updated",
    Navigate: "ruins.navigate",
    Challenge: "ruins.challenge",
    Shortcut: "ruins.shortcut",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [RuinsEvent.Updated]: void;
        [RuinsEvent.Navigate]: "ancient-battlefield" | "ruins" | "ancient-shelter";
        [RuinsEvent.Challenge]: void;
        [RuinsEvent.Shortcut]: "draw" | "shop" | "catalog";
    }
}
