/** 召唤祈愿的现金权益。商业化在角色行锁内预占、释放和激活，召唤与兑换只按同一时点读取。 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.network.SocketRejectedException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Component
public class HeroPrayerEntitlement {
    private final JdbcTemplate jdbc;
    private final HeroPrayerRules rules;

    public HeroPrayerEntitlement(JdbcTemplate jdbc, HeroPrayerRules rules) {
        this.jdbc = jdbc;
        this.rules = rules;
    }

    /** 到期当秒仍生效，未购或过期不向快照暴露历史时间。 */
    public long activeUntil(String roleId, long nowSeconds) {
        long end = jdbc.queryForObject("""
                SELECT COALESCE(MAX(ends_at_seconds), 0) FROM game_hero_prayer WHERE role_id=?
                """, Long.class, roleId);
        return end >= nowSeconds ? end : 0;
    }

    public boolean isActive(String roleId, long nowSeconds) {
        return activeUntil(roleId, nowSeconds) > 0;
    }

    /** 已验付待补单仍占槽，但不能再引导支付。 */
    public boolean orderPending(String roleId) {
        return jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_hero_prayer p JOIN payment_order o
                    ON o.order_id=p.pending_order_id AND o.role_id=p.role_id
                WHERE p.role_id=? AND o.status='PENDING'
                """, Integer.class, roleId) > 0;
    }

    /** 首购和过期重购共用同一个角色槽，已付款待补单也不能被新订单覆盖。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void reserveCash(String roleId, String orderId, long nowMs) {
        var slots = jdbc.query("SELECT ends_at_seconds FROM game_hero_prayer WHERE role_id=? FOR UPDATE",
                (row, index) -> row.getLong(1), roleId);
        if (slots.isEmpty()) {
            jdbc.update("INSERT INTO game_hero_prayer(role_id,pending_order_id,updated_at) VALUES(?,?,?)",
                    roleId, orderId, nowMs);
        } else if (slots.getFirst() >= nowMs / 1000) {
            throw new SocketRejectedException("HERO_PRAYER_ALREADY_ACTIVE", "召唤祈愿仍在有效期内", false);
        } else if (jdbc.update("""
                UPDATE game_hero_prayer SET pending_order_id=?,updated_at=?
                WHERE role_id=? AND pending_order_id IS NULL
                """, orderId, nowMs, roleId) != 1) {
            throw new SocketRejectedException("HERO_PRAYER_ORDER_PENDING", "已有未完成的召唤祈愿订单", false);
        }
    }

    /** 只有当前已核验失败或取消的订单可以释放自己的预占。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void releaseCash(String roleId, String orderId, long nowMs) {
        jdbc.update("""
                UPDATE game_hero_prayer SET pending_order_id=NULL,updated_at=?
                WHERE role_id=? AND pending_order_id=?
                """, nowMs, roleId, orderId);
    }

    /** 按履约时刻起算，重放由已封存的订单拦截。预占不匹配时回滚发货，保留 PAID。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void fulfillCash(String roleId, String orderId, long nowMs) {
        long now = nowMs / 1000;
        if (isActive(roleId, now)) {
            throw new SocketRejectedException("HERO_PRAYER_ALREADY_ACTIVE", "召唤祈愿仍在有效期内", false);
        }
        long end = Math.addExact(now, rules.durationDays() * 86400L);
        if (jdbc.update("""
                UPDATE game_hero_prayer SET ends_at_seconds=?,source_order_id=?,pending_order_id=NULL,updated_at=?
                WHERE role_id=? AND pending_order_id=? AND (source_order_id IS NULL OR source_order_id<>?)
                """, end, orderId, nowMs, roleId, orderId, orderId) != 1) {
            throw new IllegalStateException("召唤祈愿已激活或缺少原订单预占");
        }
    }
}
