/** 任务消息入口：读取角色任务快照，按期次与业务流水领取奖励。 */
package com.funsgamex.mxzg.quest;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationAmount;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;
import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;

@Component
public class QuestSocketHandler implements GameMessageHandler {
    private final QuestService quests;

    public QuestSocketHandler(QuestService quests) {
        this.quests = quests;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("quest.list", "quest.claim");
    }

    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        try {
            if (protocol.equals("quest.list")) {
                fields(body, Set.of());
                return quests.snapshot(context.roleId());
            }
            fields(body, Set.of("requestId", "kind", "id", "resetAt"));
            var requestId = text(body, "requestId", UUID_PATTERN);
            var kind = QuestService.QuestKind.valueOf(text(body, "kind", "DAILY|ACHIEVEMENT|MILESTONE"));
            var id = operationIndex(body, "id", "QUEST_REQUEST_INVALID");
            var resetAt = operationAmount(body, "resetAt", "QUEST_REQUEST_INVALID");
            var result = quests.claim(context.roleId(), kind, id, resetAt, requestId, context.requestId());
            return Map.of("requestId", requestId, "snapshot", result.snapshot(),
                    "notice", result.rewardNotice());
        } catch (org.springframework.dao.PessimisticLockingFailureException
                | org.springframework.dao.QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "任务数据正忙，请稍后重试", true);
        }
    }
}
