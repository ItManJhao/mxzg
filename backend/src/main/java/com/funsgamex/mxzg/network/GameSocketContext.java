/** 会话层交付的当前请求身份与推送入口，业务处理器无需接触原始连接。 */
package com.funsgamex.mxzg.network;

import java.util.function.Consumer;

public record GameSocketContext(String token, String roleId, String serverId, String connectionId,
                                String requestId, GameSocketPushGateway pushes,
                                Consumer<Runnable> afterUnlock) {
    /** 支持独立调用的上下文直接执行收尾，因为调用方没有持有会话锁。 */
    public GameSocketContext(String token, String roleId, String serverId, String connectionId,
                             String requestId, GameSocketPushGateway pushes) {
        this(token, roleId, serverId, connectionId, requestId, pushes, Runnable::run);
    }

    /** 已启用延迟交付的处理器可安排回包和角色锁释放后的收尾。 */
    public void afterRoleUnlock(Runnable action) {
        afterUnlock.accept(action);
    }

    /** 诊断输出不携带认证凭证。 */
    @Override
    public String toString() {
        return "GameSocketContext[connectionId=" + connectionId + "]";
    }
}
