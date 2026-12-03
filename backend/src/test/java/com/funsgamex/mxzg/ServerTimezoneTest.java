/** 在三个真实 Spring 区服时区下回归任务、期限物品、邮箱和商店日切。 */
package com.funsgamex.mxzg;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.blessingpool.BlessingPoolService;
import com.funsgamex.mxzg.inventory.TimedInventoryService;
import com.funsgamex.mxzg.inventory.TimedItemRules;
import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.market.MarketService;
import com.funsgamex.mxzg.quest.QuestService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest(properties = {"spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"})
@ActiveProfiles("local")
abstract class ServerTimezoneFixture {
    @Autowired private GameClock clock;
    @Autowired private DevelopmentLoginService login;
    @Autowired private QuestService quests;
    @Autowired private TimedInventoryService timed;
    @Autowired private TimedItemRules timedRules;
    @Autowired private RoleRepository roles;
    @Autowired private MailService mail;
    @Autowired private MarketService market;
    @Autowired private BlessingPoolService blessingPool;
    @Autowired private PlatformTransactionManager transactions;
    @Autowired private JdbcTemplate jdbc;

    abstract String expectedTimezone();

    /** 使用美国夏令时开始日，验证服务读到的时区及当地零点。 */
    @Test
    void dailyBoundariesAndExpiryUseConfiguredZone() {
        ZoneId zone = ZoneId.of(expectedTimezone());
        assertEquals(zone, clock.zone());
        var day = LocalDate.of(2026, 3, 8);
        var localStart = day.atTime(0, 30).atZone(zone);
        long now = localStart.toEpochSecond();
        long tomorrow = day.plusDays(1).atStartOfDay(zone).toEpochSecond();
        clock.setEpochSeconds(now);
        try {
            String account = "tz_" + UUID.randomUUID().toString().substring(0, 12);
            var player = login.login(account, "local-1");
            String roleId = player.role().id();
            String token = "Bearer " + player.session().accessToken();
            jdbc.update("UPDATE game_role SET role_level=30 WHERE id=?", roleId);

            assertEquals(day, clock.localDate());
            assertEquals(tomorrow, quests.snapshot(roleId).resetAt());
            assertEquals(tomorrow, market.list(token).nextPaidResetAt());
            assertEquals(tomorrow, blessingPool.shopList(token).nextRefreshAt());

            int itemId = 902025;
            int validDays = timedRules.require(itemId).validDays();
            var item = new TransactionTemplate(transactions).execute(status -> {
                roles.lock(roleId);
                return timed.grantOne(roleId, itemId, now);
            });
            assertEquals(day.plusDays(validDays).atStartOfDay(zone).toEpochSecond() - 1, item.expiresAtSeconds());

            String mailId = mail.deliver(roleId, "区服时间验证", "保留期验证", List.of(new Reward(900001, 1)));
            mail.change(roleId, new MailService.Command(UUID.randomUUID().toString(), MailService.Action.CLAIM, mailId));
            Instant retentionEnd = localStart.plusDays(7).toInstant();
            clock.setEpochSeconds(retentionEnd.minusSeconds(10).getEpochSecond());
            assertEquals(List.of(mailId), mail.list(roleId).entries().stream().map(MailService.MailEntry::id).toList());
            clock.setEpochSeconds(retentionEnd.plusSeconds(10).getEpochSecond());
            assertTrue(mail.list(roleId).entries().isEmpty());

            clock.setEpochSeconds(tomorrow + 10);
            long nextDay = day.plusDays(2).atStartOfDay(zone).toEpochSecond();
            assertEquals(nextDay, quests.snapshot(roleId).resetAt());
            assertEquals(nextDay, market.list(token).nextPaidResetAt());
            assertEquals(nextDay, blessingPool.shopList(token).nextRefreshAt());
        } finally {
            clock.reset();
        }
    }
}

/** 东京当地零点。 */
@TestPropertySource(properties = {"mxzg.server.timezone=Asia/Tokyo",
    "spring.datasource.url=jdbc:h2:mem:tz_tokyo;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"})
class TokyoServerTimezoneTest extends ServerTimezoneFixture {
    @Override String expectedTimezone() { return "Asia/Tokyo"; }
}

/** UTC 当地零点。 */
@TestPropertySource(properties = {"mxzg.server.timezone=UTC",
    "spring.datasource.url=jdbc:h2:mem:tz_utc;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"})
class UtcServerTimezoneTest extends ServerTimezoneFixture {
    @Override String expectedTimezone() { return "UTC"; }
}

/** 洛杉矶当地零点与夏令时。 */
@TestPropertySource(properties = {"mxzg.server.timezone=America/Los_Angeles",
    "spring.datasource.url=jdbc:h2:mem:tz_los_angeles;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"})
class LosAngelesServerTimezoneTest extends ServerTimezoneFixture {
    @Override String expectedTimezone() { return "America/Los_Angeles"; }
}
