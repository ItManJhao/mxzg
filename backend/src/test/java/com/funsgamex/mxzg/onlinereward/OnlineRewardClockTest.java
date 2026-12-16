/** 真实 H2 角色与中立会话事件验证在线段接管、异常离线、跨日延续和事务回滚。 */
package com.funsgamex.mxzg.onlinereward;

import static com.funsgamex.mxzg.network.GameSocketPresence.Phase.ACTIVE;
import static com.funsgamex.mxzg.network.GameSocketPresence.Phase.CLOSED;
import static com.funsgamex.mxzg.network.GameSocketPresence.Phase.INTERRUPTED;
import static com.funsgamex.mxzg.network.GameSocketPresence.Phase.OPEN;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.network.GameSocketPresence;
import com.funsgamex.mxzg.network.GameSocketPresence.Phase;
import com.funsgamex.mxzg.network.GameSocketPresence.Session;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:online_clock;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.idle-activity-bootstrap.enabled=false"
})
@ActiveProfiles("local")
class OnlineRewardClockTest {
    @Autowired DevelopmentLoginService login;
    @Autowired GameSocketPresence presence;
    @Autowired OnlineRewardClock clock;
    @Autowired JdbcTemplate jdbc;
    @Autowired TransactionTemplate tx;
    private String role;

    @BeforeEach
    void player() {
        role = login.login("timer_" + UUID.randomUUID().toString().substring(0, 12), "local-1").role().id();
    }

    @Test
    void countsOnlyAuthenticatedTimeThroughTakeoverAndLateClose() {
        assertEquals(0, clock.seconds(role, 10_000));
        assertFalse(clock.completed(role));
        send("a", OPEN, 10_000);
        send("a", OPEN, 10_003);
        assertEquals(0, clock.seconds(role, 9_000));
        assertEquals(60, clock.seconds(role, 10_060));
        send("b", OPEN, 10_061);
        send("a", ACTIVE, 50_000);
        send("a", CLOSED, 60_000);
        assertEquals(61, clock.seconds(role, 10_061));
        assertEquals(10_061, trusted());
        send("b", CLOSED, 10_081);
        send("b", CLOSED, 40_000);
        assertEquals(81, clock.seconds(role, 100_000));
        send("c", OPEN, 100_000);
        assertEquals(82, clock.seconds(role, 100_001));
    }

    @Test
    void interruptedSessionSettlesAtLatestTrustedSampleOnly() {
        send("a", OPEN, 100);
        send("a", ACTIVE, 140);
        send("a", ACTIVE, 120);
        assertEquals(140, trusted());
        send("a", INTERRUPTED, 220);
        assertEquals(40, clock.seconds(role, 90_000));
        send("b", OPEN, 90_000);
        send("b", INTERRUPTED, 90_120);
        assertEquals(40, clock.seconds(role, 190_000));
    }

    @Test
    void orphanedSessionDoesNotAccrueDuringDowntime() {
        jdbc.update("""
            INSERT INTO game_online_reward
                (role_id, accumulated_seconds, active_session_id, session_started_at, last_trusted_at, updated_at)
            VALUES (?, 21, 'crashed', 100, 140, 140)
            """, role);
        assertEquals(61, clock.seconds(role, 90_000));
        send("b", OPEN, 90_000);
        send("crashed", CLOSED, 90_500);
        assertEquals(62, clock.seconds(role, 90_001));
        send("b", CLOSED, 90_060);
        assertEquals(121, clock.seconds(role, 190_000));
    }

    @Test
    void stopsOnlyWhenCompletionCommits() {
        send("a", OPEN, 100);
        tx.executeWithoutResult(status -> {
            clock.complete(role, 15_000);
            assertTrue(clock.completed(role));
            status.setRollbackOnly();
        });
        assertFalse(clock.completed(role));
        assertEquals(15_000, clock.seconds(role, 15_100));
        tx.executeWithoutResult(status -> clock.complete(role, 15_101));
        send("a", ACTIVE, 15_600);
        send("a", CLOSED, 15_800);
        send("b", OPEN, 15_900);
        assertTrue(clock.completed(role));
        assertEquals(15_001, clock.seconds(role, 20_000));
        assertEquals(1, jdbc.queryForObject("""
            SELECT COUNT(*) FROM game_online_reward WHERE role_id=? AND active_session_id IS NULL
                AND session_started_at IS NULL AND last_trusted_at IS NULL
            """, Integer.class, role));
    }

    private long trusted() {
        return jdbc.queryForObject("SELECT last_trusted_at FROM game_online_reward WHERE role_id=?", Long.class, role);
    }

    private void send(String id, Phase phase, long now) {
        presence.recordSession(new Session(role, id, phase, now));
    }
}
