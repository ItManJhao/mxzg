/**
 * 背包碎片合成的 WebSocket 入口，合成与持久回执归英雄碎片事务服务。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

@Component
public final class HeroFragmentSocketHandler implements GameMessageHandler {
    private static final Set<String> PROTOCOLS = Set.of(
            "bag.fragment.combine", "bag.fragment.combine.status");

    private final HeroFragmentCombineService fragments;

    /** 注入本模块的事务及查询入口。 */
    public HeroFragmentSocketHandler(HeroFragmentCombineService fragments) {
        this.fragments = fragments;
    }

    @Override
    public Set<String> protocols() {
        return PROTOCOLS;
    }

    /** 按已登记协议处理当前鉴权角色的请求。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        return switch (protocol) {
            case "bag.fragment.combine" -> combineFragment(context, body, true);
            case "bag.fragment.combine.status" -> combineFragment(context, body, false);
            default -> throw rejected("UNKNOWN_MESSAGE");
        };
    }

    /** 合成只传消耗物品、次数与业务键；恢复只传原业务键，不接受发奖结果或角色ID。 */
    private Object combineFragment(GameSocketContext context, JsonNode body, boolean combine) {
        fields(body, combine ? Set.of("requestId", "itemId", "quantity") : Set.of("requestId"));
        String requestId = body.path("requestId").asString();
        try {
            Object result;
            if (combine) {
                var parameters = new HeroFragmentCombineService.Request(requestId,
                        body.path("itemId").asInt(), body.path("quantity").asInt());
                result = fragments.combine(context.token(), parameters);
            } else {
                result = fragments.status(context.token(), requestId);
            }
            return result;
        } catch (HeroFragmentCombineService.Rejected error) {
            throw new SocketRejectedException(error.code(), error.getMessage(), false);
        } catch (PessimisticLockingFailureException
                | QueryTimeoutException error) {
            throw new SocketRejectedException("FRAGMENT_BUSY", "角色数据正忙，请稍后重试", true);
        }
    }
}
