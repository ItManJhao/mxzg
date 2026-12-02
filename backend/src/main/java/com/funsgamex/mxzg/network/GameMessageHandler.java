/** 已认证业务请求的协议注册入口；会话层负责角色锁与回包信封。 */
package com.funsgamex.mxzg.network;

import java.util.Set;
import tools.jackson.databind.JsonNode;

public interface GameMessageHandler {
    /** 声明精确协议名，同一名称只允许一个处理器注册。 */
    Set<String> protocols();

    /** 在当前身份的角色锁内执行请求，返回成功回包的载荷。 */
    Object handle(GameSocketContext context, String protocol, JsonNode body);

    /** 跨角色写入可在当前角色解锁后集中交付通知。 */
    default boolean deferRoleNotifications(String protocol) {
        return false;
    }

    /** 保留协议族对未登记扩展名的拒绝语义；精确路由始终优先。 */
    default String fallbackProtocolPrefix() {
        return "";
    }

    /** 需要兼容特定拒绝码的入口可转换回包阶段的非法参数错误。 */
    default RuntimeException responseRejected(String protocol, IllegalArgumentException error) {
        return error;
    }
}
