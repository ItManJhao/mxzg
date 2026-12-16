/** 在线奖励累计：只承认当前进程已接管的角色连接，跨日保留，崩溃残段按末次可信活动封顶。 */
package com.funsgamex.mxzg.onlinereward;

import com.funsgamex.mxzg.network.GameSocketPresence.Phase;
import com.funsgamex.mxzg.network.GameSocketPresence.Session;
import com.funsgamex.mxzg.role.RoleRepository;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

@Component
public class OnlineRewardClock {
    private record Span(long accumulated, String session, long started, long trusted, boolean completed) {
        long through(long end) {
            return session == null ? accumulated : accumulated + Math.max(0, end - started);
        }
    }

    private final RoleRepository roles;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate sessionTx;
    private final ConcurrentMap<String, String> live = new ConcurrentHashMap<>();

    OnlineRewardClock(RoleRepository roles, JdbcTemplate jdbc, PlatformTransactionManager manager) {
        this.roles = roles;
        this.jdbc = jdbc;
        sessionTx = new TransactionTemplate(manager);
        sessionTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        sessionTx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    /** 不回溯注册和登录时间。只有接管过的连接才可推进或结转当前在线段。 */
    @EventListener
    public void onSession(Session event) {
        String role = event.roleId();
        String session = event.sessionId();
        if (event.phase() != Phase.OPEN && !session.equals(live.get(role))) {
            return;
        }
        try {
            sessionTx.executeWithoutResult(status -> record(event));
        } finally {
            // 数据库断连或锁超时也必须移除本机活跃标记，重登只能结转末次可信采样。
            if (event.phase() == Phase.CLOSED || event.phase() == Phase.INTERRUPTED) {
                live.remove(role, session);
            }
        }
    }

    private void record(Session event) {
        String role = event.roleId();
        String session = event.sessionId();
        long now = event.nowSeconds();
        roles.lock(role);
        switch (event.phase()) {
            case OPEN -> open(role, session, now);
            case ACTIVE -> jdbc.update("""
                UPDATE game_online_reward SET last_trusted_at=?, updated_at=?
                WHERE role_id=? AND active_session_id=? AND last_trusted_at<?
                """, now, now, role, session, now);
            case CLOSED, INTERRUPTED -> {
                Span span = read(role);
                if (span != null && session.equals(span.session())) {
                    long end = event.phase() == Phase.CLOSED ? now : span.trusted();
                    finish(role, span.through(end), false, now);
                }
            }
        }
    }

    /** 角色行锁内先结转再换段，同一连接重复通知不重置起点。 */
    private void open(String role, String session, long now) {
        Span span = read(role);
        if (span == null) {
            jdbc.update("""
                INSERT INTO game_online_reward
                    (role_id, accumulated_seconds, active_session_id, session_started_at, last_trusted_at, updated_at)
                VALUES (?, 0, ?, ?, ?, ?)
                """, role, session, now, now, now);
        } else {
            if (span.completed() || session.equals(span.session()) && session.equals(live.get(role))) {
                return;
            }
            jdbc.update("""
                UPDATE game_online_reward SET accumulated_seconds=?, active_session_id=?, session_started_at=?,
                    last_trusted_at=?, updated_at=? WHERE role_id=?
                """, effective(role, span, now), session, now, now, now, role);
        }
        // 鉴权仍持有角色连接锁，写入成功后再接管本进程的计时权。
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCommit() {
                live.put(role, session);
            }
        });
    }

    /** 状态与领奖共用同一事务时点的有效在线秒数。 */
    public long seconds(String roleId, long now) {
        Span span = read(roleId);
        return span == null ? 0 : effective(roleId, span, now);
    }

    private long effective(String role, Span span, long now) {
        boolean active = span.session() != null && span.session().equals(live.get(role));
        return span.through(active ? now : span.trusted());
    }

    public boolean completed(String roleId) {
        Span span = read(roleId);
        return span != null && span.completed();
    }

    /** 普通奖全收齐后随发奖事务停表。回滚时保留在线段，允许再次领取。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void complete(String roleId, long now) {
        roles.lock(roleId);
        Span span = read(roleId);
        finish(roleId, effective(roleId, span, now), true, now);
        if (span.session() != null) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() {
                    live.remove(roleId, span.session());
                }
            });
        }
    }

    private void finish(String role, long accumulated, boolean completed, long now) {
        jdbc.update("""
            UPDATE game_online_reward SET accumulated_seconds=?, completed=?, active_session_id=NULL,
                session_started_at=NULL, last_trusted_at=NULL, updated_at=? WHERE role_id=?
            """, accumulated, completed, now, role);
    }

    private Span read(String role) {
        return jdbc.query("""
            SELECT accumulated_seconds, active_session_id, session_started_at, last_trusted_at, completed
            FROM game_online_reward WHERE role_id=?
            """, rs -> rs.next() ? new Span(rs.getLong(1), rs.getString(2), rs.getLong(3), rs.getLong(4),
                rs.getBoolean(5)) : null, role);
    }
}
