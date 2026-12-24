/** 应用层响应英雄评价入口，显示中的评论窗订阅列表更新和发布确认。 */
import type { HeroCommentArgs } from "../data/HeroCommentData";

export const HeroCommentEvent = {
    Open: "hero.comment.open",
    Updated: "hero.comment.updated",
    Posted: "hero.comment.posted",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [HeroCommentEvent.Open]: HeroCommentArgs;
        [HeroCommentEvent.Updated]: void;
        [HeroCommentEvent.Posted]: number;
    }
}
