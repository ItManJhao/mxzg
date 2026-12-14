/**
 * 接收排行榜请求，按认证角色查询榜单并提交带幂等编号的点赞。
 */
package com.funsgamex.mxzg.rank;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationAmount;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

@Component
public class RankSocketHandler implements GameMessageHandler {
    private final RankService rankings;

    public RankSocketHandler(RankService rankings) {
        this.rankings = rankings;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("ranking.overview", "ranking.list",
                "ranking.like");
    }

    /** 按连接角色读取排行榜，点赞只提交看到的榜首和当日期次。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        try {
            if (protocol.equals("ranking.overview")) {
                fields(body, Set.of());
                return rankings.overview(context.roleId());
            }
            var kind = RankService.BoardKind.valueOf(text(body, "kind",
                    "CHAPTER|TOWER|GUILD|ARENA|POWER|CROSS_GUILD|CROSS_POWER"));
            if (protocol.equals("ranking.list")) {
                fields(body, Set.of("kind"));
                return rankings.list(context.roleId(), kind);
            }
            fields(body, Set.of("kind", "requestId", "targetId", "resetAt"));
            var requestId = text(body, "requestId", UUID_PATTERN);
            var targetId = text(body, "targetId", UUID_PATTERN);
            var resetAt = operationAmount(body, "resetAt", "RANK_INVALID");
            var result = rankings.like(context.roleId(), new RankService.LikeCommand(requestId, kind, targetId, resetAt));
            return Map.of("requestId", requestId, "overview", result.overview(), "notice", result.rewardNotice());
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "排行榜数据正忙，请稍后重试", true);
        }
    }
}
