/** 共鸣魔方的 WebSocket 协议入口。只受理操作参数，榜单、冷却与费用由服务器确定。 */
package com.funsgamex.mxzg.magiccube;

import static com.funsgamex.mxzg.magiccube.MagicCubeService.*;
import static com.funsgamex.mxzg.network.SocketFieldUtils.*;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class MagicCubeSocketHandler implements GameMessageHandler {
    private final MagicCubeService service;

    MagicCubeSocketHandler(MagicCubeService service) {
        this.service = service;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(STATE, PLACE, REMOVE, UNLOCK, CLEAR);
    }

    /** 查询不接收角色参数。四种写操作各自限定请求字段，禁止越过认证身份。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String token = context.token();
        if (protocol.equals(STATE)) {
            fields(body, Set.of());
            return service.state(token);
        }
        String id = text(body, "requestId", UUID_PATTERN);
        if (protocol.equals(UNLOCK)) {
            fields(body, Set.of("requestId", "expectedOpenCount"));
            return service.unlock(token, id, operationIndex(body, "expectedOpenCount", "MAGIC_CUBE_CHANGED"));
        }
        int slot = operationIndex(body, "slotIndex", "MAGIC_CUBE_INVALID_SLOT");
        if (protocol.equals(PLACE)) {
            fields(body, Set.of("requestId", "slotIndex", "heroId"));
            return service.place(token, id, slot, text(body, "heroId", UUID_PATTERN));
        }
        fields(body, Set.of("requestId", "slotIndex"));
        return switch (protocol) {
            case REMOVE -> service.remove(token, id, slot);
            case CLEAR -> service.clearCooldown(token, id, slot);
            default -> throw rejected("INVALID_MESSAGE");
        };
    }
}
