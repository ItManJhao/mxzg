/** 按会话归属交付二进制事件，调用方提供协议名、收件范围与消息载荷。 */
package com.funsgamex.mxzg.network;

import java.util.Set;

public interface GameSocketPushGateway {
    /** 向现行连接交付角色事件；跨角色请求可按优先级延迟，并按角色和协议去重。 */
    void pushRole(String roleId, String protocol, Object body, int priority, boolean coalesce);

    /** 立即向凭证仍有效的现行连接交付角色事件。 */
    void pushAuthenticatedRole(String roleId, String protocol, Object body);

    /** 已认证请求表明当前连接支持新增的事件，重连后重新确认。 */
    void acceptAuthenticatedEvent(String roleId, String connectionId, String protocol);

    /** 仅向已确认支持该事件的同角色现行连接发送。 */
    void pushAcceptedRoleEvent(String roleId, String protocol, Object body);

    /** 通过线程安全发送队列广播给指定区服或角色，不获取其他角色的请求锁。 */
    void broadcast(Set<String> roleIds, Set<String> serverIds, String protocol, Object body);

    /** 获取当前已就绪且未到期的在线角色候选。 */
    Set<String> onlineRoleIds();
}
