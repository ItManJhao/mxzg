/** 技能店认证消息入口。只接收货架版本和格位，刷新方式由服务端按次数决定。 */
package com.funsgamex.mxzg.talent;

import static com.funsgamex.mxzg.network.SocketFieldUtils.*;
import static com.funsgamex.mxzg.talent.TalentShopService.INVALID;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
final class TalentShopSocketHandler implements GameMessageHandler {
    private static final String STATUS = "talentShop.status";
    private static final String REFRESH = "talentShop.refresh";
    private static final String BUY = "talentShop.buy";
    private final TalentShopService shop;

    TalentShopSocketHandler(TalentShopService shop) {
        this.shop = shop;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(STATUS, REFRESH, BUY);
    }

    /** 购买和刷新共享请求编号与货架版本，角色取自当前连接。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        if (STATUS.equals(protocol)) {
            fields(body, Set.of());
            return shop.status(context.token());
        }
        if (!REFRESH.equals(protocol) && !BUY.equals(protocol)) {
            throw rejected("PROTOCOL_UNKNOWN");
        }
        boolean buy = BUY.equals(protocol);
        fields(body, buy ? Set.of("requestId", "expectedShelfVersion", "slotIndex")
                : Set.of("requestId", "expectedShelfVersion"));
        String requestId = text(body, "requestId", UUID_PATTERN);
        long version = operationAmount(body, "expectedShelfVersion", INVALID);
        return buy ? shop.buy(context.token(), requestId, version, operationIndex(body, "slotIndex", INVALID))
                : shop.refresh(context.token(), requestId, version);
    }
}
