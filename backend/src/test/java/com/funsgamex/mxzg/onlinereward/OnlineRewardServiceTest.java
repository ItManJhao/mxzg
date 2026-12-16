/** 独立 H2：走真实角色、月卡、发奖、资产版本及 V99 邮件，边界不依赖墙钟等待。 */
package com.funsgamex.mxzg.onlinereward;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.monthcard.MonthCardService;
import com.funsgamex.mxzg.network.GameSocketPresence;
import com.funsgamex.mxzg.onlinereward.OnlineRewardService.ClaimReceipt;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:online_grants;MODE=MySQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=5000",
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
class OnlineRewardServiceTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private OnlineRewardService rewards;
    @Autowired private OnlineRewardRules rules;
    @Autowired private RoleRepository roles;
    @Autowired private GameClock clock;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private MonthCardService cards;
    @Autowired private TransactionTemplate tx;
    @Autowired private OnlineRewardMail mail;

    private record Owner(String token, String role) {}

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private Owner player(long seconds) {
        var result = login.login("ore_" + id().substring(0, 12));
        var p = new Owner("Bearer " + result.session().accessToken(), result.role().id());
        jdbc.update("INSERT INTO game_online_reward(role_id,accumulated_seconds,updated_at) VALUES (?,?,?)",
                p.role(), seconds, clock.epochSeconds());
        return p;
    }

    private void credit(Owner p, int amount) {
        tx.executeWithoutResult(s -> {
            roles.lock(p.role());
            cards.recordFulfilledOrder("local-1", p.role(), id(), amount);
        });
    }

    private ClaimReceipt claim(Owner p, int tier, int track) {
        return rewards.claim(p.token(), p.role(), id(), tier, track);
    }

    private void except(Owner p, int last) {
        for (var row : rules.tiers()) {
            if (row.tierId() != last) {
                claim(p, row.tierId(), 1);
            }
        }
    }

    private int count(Owner p, String table) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + table + " WHERE role_id=?", Integer.class, p.role());
    }

    private static void rejects(String code, Executable action) {
        assertEquals(code, assertThrows(ResponseStatusException.class, action).getReason());
    }

    @Test
    void strictThresholdsSkipAheadFrozenReplayAndOwnerChecks() {
        var p = player(60);
        assertEquals(12, rewards.status(p.token(), p.role()).tiers().size());
        rejects("ONLINE_REWARD_NOT_READY", () -> claim(p, 100100, 1));
        var other = player(61);
        rejects("UNAUTHENTICATED", () -> rewards.status(other.token(), p.role()));
        rejects("UNAUTHENTICATED", () -> rewards.claim(other.token(), p.role(), id(), 100100, 1));
        rejects("INVALID_MESSAGE", () -> claim(other, 100200, 2));
        rejects("INVALID_MESSAGE", () -> claim(other, 100100, 3));
        rejects("INVALID_MESSAGE", () -> claim(other, 100000, 1));
        var first = claim(other, 100100, 1);
        assertEquals(50, first.actual().items().getFirst().credited());
        var end = player(14240);
        rejects("ONLINE_REWARD_NOT_READY", () -> claim(end, 101200, 1));
        var skip = player(14241);
        long before = roles.revision(skip.role());
        var last = claim(skip, 101200, 1);
        assertFalse(last.state().completed());
        assertEquals(before + 1, last.assetRevision());
        claim(skip, 100200, 1);
        assertEquals(last, rewards.claim(skip.token(), skip.role(), last.requestId(), 101200, 1));
        rejects("IDEMPOTENCY_CONFLICT", () -> rewards.claim(skip.token(), skip.role(), last.requestId(), 101200, 2));
        rejects("IDEMPOTENCY_CONFLICT", () -> rewards.claim(skip.token(), skip.role(), last.requestId(), 100100, 1));
        rejects("ONLINE_REWARD_ALREADY_CLAIMED", () -> claim(skip, 101200, 1));
        assertEquals(before + 2, roles.revision(skip.role()));
    }

    @Test
    void eligibilityIsRecheckedAtClaimAndReplayRemainsFrozen() {
        var p = player(14241);
        rejects("ONLINE_REWARD_NORMAL_REQUIRED", () -> claim(p, 100100, 2));
        claim(p, 100100, 1);
        rejects("ONLINE_REWARD_CARD_REQUIRED", () -> claim(p, 100100, 2));
        credit(p, 600);
        assertFalse(rewards.status(p.token(), p.role()).hasActiveMonthCard());
        credit(p, 2400);
        assertTrue(rewards.status(p.token(), p.role()).hasActiveMonthCard());
        var second = claim(p, 100100, 2);
        assertTrue(second.state().tiers().getFirst().doubleClaimed());
        rejects("ONLINE_REWARD_ALREADY_CLAIMED", () -> claim(p, 100100, 2));
        claim(p, 100500, 1);
        jdbc.update("UPDATE commerce_month_card_cycle SET starts_on=?, ends_on_exclusive=? WHERE role_id=? AND card_type=1",
                clock.localDate().minusDays(30), clock.localDate(), p.role());
        assertFalse(rewards.status(p.token(), p.role()).hasActiveMonthCard());
        rejects("ONLINE_REWARD_CARD_REQUIRED", () -> claim(p, 100500, 2));
        assertEquals(second, rewards.claim(p.token(), p.role(), second.requestId(), 100100, 2));
    }

    @Test
    void fullRosterRejectsBothHeroTiersIncludingTheClosingClaim() {
        var p = player(14241);
        credit(p, 9800);
        jdbc.update("UPDATE game_role SET hero_capacity=1 WHERE id=?", p.role());
        if (count(p, "game_hero") == 0) {
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10105008,1,5)",
                    id(), p.role());
        }
        rejects("ONLINE_REWARD_HERO_FULL", () -> claim(p, 100400, 1));
        jdbc.update("UPDATE game_role SET hero_capacity=? WHERE id=?", count(p, "game_hero") + 1, p.role());
        except(p, 100800);
        var r = roles.revision(p.role());
        String request = id();
        rejects("ONLINE_REWARD_HERO_FULL", () -> rewards.claim(p.token(), p.role(), request, 100800, 1));
        assertEquals(r, roles.revision(p.role()));
        assertEquals(11, count(p, "game_online_reward_claim"));
        assertEquals(11, count(p, "game_online_reward_receipt"));
        assertFalse(rewards.status(p.token(), p.role()).completed());
        assertEquals(0, count(p, "game_online_reward_mail_outbox"));
        jdbc.update("UPDATE game_role SET hero_capacity=hero_capacity+1 WHERE id=?", p.role());
        var end = rewards.claim(p.token(), p.role(), request, 100800, 1);
        assertTrue(end.bonusMailQueued());
        assertTrue(end.state().completed());
        assertEquals(4, end.actual().heroes().getFirst().star());
        assertEquals(10404002, end.actual().heroes().getFirst().templateId());
        assertEquals(List.of(10104005, 10404002), jdbc.queryForList("""
                SELECT template_id FROM game_hero WHERE role_id=? AND star=4 AND template_id IN (10104005,10404002)
                ORDER BY template_id
                """, Integer.class, p.role()));
        assertMail(p, 350);
        assertEquals(end, rewards.claim(p.token(), p.role(), request, 100800, 1));
        assertMail(p, 350);
    }

    private void assertMail(Owner p, int diamonds) {
        var mailId = jdbc.queryForObject("""
                SELECT mail_id FROM game_online_reward_mail_outbox WHERE role_id=? AND diamonds=?
                """, String.class, p.role(), diamonds);
        assertNotNull(mailId);
        assertEquals(List.of(mailId), jdbc.queryForList("""
                SELECT id FROM game_mail WHERE role_id=? AND title_lang_id=990000921 AND content_lang_id=990000922
                    AND attachment_count=1 AND attachments_json LIKE '%900002%' AND attachments_json LIKE ?
                """, String.class, p.role(), "%" + diamonds + "%"));
    }

    @Test
    void noRetroactiveBonusAfterCompletionAndNoMailForFullyClaimedDoubles() {
        var p = player(14241);
        except(p, 100100);
        var end = claim(p, 100100, 1);
        assertFalse(end.bonusMailQueued());
        credit(p, 9800);
        assertNull(rewards.afterActivation(p.role()));
        rejects("ONLINE_REWARD_ALREADY_CLAIMED", () -> claim(p, 100100, 2));
        assertEquals(0, count(p, "game_online_reward_mail_outbox"));
        var all = player(14241);
        credit(all, 9800);
        except(all, 100300);
        for (int tier : List.of(100100, 100500, 100900)) {
            claim(all, tier, 2);
        }
        var finalReceipt = claim(all, 100300, 1);
        assertTrue(finalReceipt.state().completed());
        assertFalse(finalReceipt.bonusMailQueued());
        assertEquals(0, count(all, "game_online_reward_mail_outbox"));
    }

    @Test
    void mailboxFailureLeavesOneFrozenJobEvenWhenCardExpiresBeforeLoginRetry() {
        var p = player(14241);
        credit(p, 3000);
        except(p, 100300);
        for (int i = 0; i < 256; i++) {
            jdbc.update("""
                    INSERT INTO game_mail(id,role_id,title,content,created_at_seconds,is_read,is_claimed,
                        attachment_count,attachments_json) VALUES (?,?,'full','full',?,FALSE,FALSE,0,'[]')
                    """, id(), p.role(), clock.epochSeconds());
        }
        var receipt = claim(p, 100300, 1);
        assertTrue(receipt.bonusMailQueued());
        assertNull(jdbc.queryForObject("SELECT mail_id FROM game_online_reward_mail_outbox WHERE role_id=?",
                String.class, p.role()));
        jdbc.update("DELETE FROM game_mail WHERE role_id=? AND title='full'", p.role());
        jdbc.update("UPDATE commerce_month_card_cycle SET starts_on=?, ends_on_exclusive=? WHERE role_id=? AND card_type=1",
                clock.localDate().minusDays(30), clock.localDate(), p.role());
        mail.authenticated(new GameSocketPresence.Authenticated(p.role(), "local-1"));
        mail.retry(p.role());
        assertMail(p, 350);
    }

    @Test
    void concurrentLastNormalAndDoubleCanCreditTheFiftyDiamondsOnlyOnce() throws Exception {
        var p = player(14241);
        credit(p, 9800);
        except(p, 100200);
        var barrier = new CyclicBarrier(2);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var end = pool.submit(() -> {
                barrier.await(10, TimeUnit.SECONDS);
                return claim(p, 100200, 1);
            });
            var bonus = pool.submit(() -> {
                barrier.await(10, TimeUnit.SECONDS);
                try {
                    return claim(p, 100100, 2).actual().items().getFirst().credited();
                } catch (ResponseStatusException denied) {
                    assertEquals("ONLINE_REWARD_ALREADY_CLAIMED", denied.getReason());
                    return 0L;
                }
            });
            assertTrue(end.get(15, TimeUnit.SECONDS).state().completed());
            assertMail(p, 350 - Math.toIntExact(bonus.get(15, TimeUnit.SECONDS)));
        }
        assertEquals(15, count(p, "game_online_reward_claim"));
    }
}
