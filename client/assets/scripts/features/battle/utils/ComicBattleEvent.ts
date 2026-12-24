/** 漫画战场的显示期通知。首页接收后让出顶栏与聊天按钮，保留底部导航。 */
export const ComicBattleEvent = {
    Visible: "comic-battle.visible",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [ComicBattleEvent.Visible]: { owner: object; visible: boolean };
    }
}
