/** 会话层交付的当前请求身份与推送入口，业务处理器无需接触原始连接。 */
package com.funsgamex.mxzg.network;

public record GameSocketContext(String token, String roleId, String serverId, String connectionId,
                                String requestId, GameSocketPushGateway pushes) {
    /** 诊断输出不携带认证凭证。 */
    @Override
    public String toString() {
        return "GameSocketContext[connectionId=" + connectionId + "]";
    }
}
