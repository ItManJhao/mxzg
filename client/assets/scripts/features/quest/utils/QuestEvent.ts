/** 任务状态刷新和完成通知，供任务页面、应用红点和完成提示订阅。 */
import type { QuestCompletionData } from "../data/QuestState";

export const QuestEvent = {
    Updated: "quest.updated",
    Completed: "quest.completed",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [QuestEvent.Updated]: undefined;
        [QuestEvent.Completed]: readonly QuestCompletionData[];
    }
}
