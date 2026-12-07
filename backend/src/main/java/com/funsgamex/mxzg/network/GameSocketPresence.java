/** 游戏长连接需要的权威角色状态端口，快照结构由项目装配提供。 */
package com.funsgamex.mxzg.network;

public interface GameSocketPresence {
    /** 接管角色当前的有效凭证。 */
    String claim(String token);

    /** 返回给连接建立与恢复使用的区服标识和业务快照。 */
    Snapshot readSocketSnapshot(String token);

    /** 持久记录当前角色的在线活动，时间使用 Unix 秒。 */
    void recordActivity(String roleId, long nowSeconds);

    /** 成功发送鉴权回包并释放连接锁和角色锁后通知本次接管。 */
    default void authenticated(String roleId, String serverId) {}

    record Snapshot(String serverId, Object body) {}

    record Authenticated(String roleId, String serverId) {}
}
