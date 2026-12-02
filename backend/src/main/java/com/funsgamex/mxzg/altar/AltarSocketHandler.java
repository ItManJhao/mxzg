/**
 * 已鉴权的祭坛 WebSocket 路由。请求校验和角色事务分别由此入口及祭坛服务处理。
 */
package com.funsgamex.mxzg.altar;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationAmount;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class AltarSocketHandler implements GameMessageHandler {
    private final AltarService altar;
    private final AltarShopService shop;

    AltarSocketHandler(AltarService altar, AltarShopService shop) {
        this.altar = altar;
        this.shop = shop;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("altar.sacrifice", "altar.reborn", "altar.shop.list", "altar.shop.buy", "altar.shop.refresh");
    }

    /** 只把当前连接凭证和允许的命令字段传给服务，价格、奖励与归属由事务读取。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        try {
            return switch (protocol) {
                case "altar.sacrifice" -> {
                    fields(body, Set.of("requestId", "heroIds"));
                    yield altar.sacrifice(context.token(), requestId(body), heroIds(body));
                }
                case "altar.reborn" -> {
                    fields(body, Set.of("requestId", "heroId"));
                    yield altar.reborn(context.token(), requestId(body), body.path("heroId").asText(""));
                }
                case "altar.shop.list" -> {
                    fields(body, Set.of());
                    yield shop.list(context.token());
                }
                case "altar.shop.buy" -> {
                    fields(body, Set.of("requestId", "shelfVersion", "productId", "count"));
                    yield shop.buy(context.token(), requestId(body),
                            operationAmount(body, "shelfVersion", "ALTAR_STALE_SHELF"),
                            operationIndex(body, "productId", "ALTAR_PRODUCT_UNAVAILABLE"),
                            operationIndex(body, "count", "ALTAR_PURCHASE_LIMIT"));
                }
                case "altar.shop.refresh" -> {
                    fields(body, Set.of("requestId", "shelfVersion"));
                    yield shop.refresh(context.token(), requestId(body),
                            operationAmount(body, "shelfVersion", "ALTAR_STALE_SHELF"));
                }
                default -> throw rejected("UNKNOWN_MESSAGE");
            };
        } catch (PessimisticLockingFailureException | QueryTimeoutException error) {
            throw new SocketRejectedException("BUSY", "角色数据正忙，请稍后重试", true);
        }
    }

    private static String requestId(JsonNode body) {
        return text(body, "requestId", UUID_PATTERN);
    }

    /** 拒绝非法数组上限与非字符串实例，重复实例由遣散服务权威拒绝。 */
    private static List<String> heroIds(JsonNode body) {
        var ids = body.path("heroIds");
        if (!ids.isArray() || ids.isEmpty() || ids.size() > AltarRules.MAX_BATCH) {
            throw rejected("ALTAR_INVALID_HERO");
        }
        var heroes = new ArrayList<String>(ids.size());
        for (var id : ids) {
            if (!id.isString() || !RewardReceiptPayloads.validId(id.asString())) {
                throw rejected("ALTAR_INVALID_HERO");
            }
            heroes.add(id.asString());
        }
        return heroes;
    }
}
