/** H2 福利专项通过真实登录、订单和 V99 邮箱验证自然日进度、权利互斥和回执重放。 */
package com.funsgamex.mxzg.commerce.retention;

import static com.funsgamex.mxzg.commerce.retention.RetentionFixture.EIGHTEEN_YUAN;
import static com.funsgamex.mxzg.commerce.retention.RetentionFixture.SERVER;
import static com.funsgamex.mxzg.commerce.retention.RetentionFixture.SIX_YUAN;
import static com.funsgamex.mxzg.commerce.retention.RetentionFixture.id;
import static com.funsgamex.mxzg.commerce.retention.RetentionService.Kind.MONTHLY_SIGN_IN;
import static com.funsgamex.mxzg.commerce.retention.RetentionService.Kind.RECHARGE_DAYS_HIGH;
import static com.funsgamex.mxzg.commerce.retention.RetentionService.Kind.RECHARGE_DAYS_LOW;
import static com.funsgamex.mxzg.commerce.retention.RetentionService.Kind.SEVEN_DAY_LOGIN;
import static com.funsgamex.mxzg.commerce.retention.RetentionService.Slot.BONUS;
import static com.funsgamex.mxzg.commerce.retention.RetentionService.Slot.PRIMARY;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.commerce.CommerceOrders.OrderData;
import com.funsgamex.mxzg.commerce.retention.RetentionService.ClaimReceipt;
import com.funsgamex.mxzg.commerce.retention.RetentionService.Kind;
import com.funsgamex.mxzg.commerce.retention.RetentionService.Slot;
import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.network.GameSocketPresence;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:retention_v114;MODE=MySQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=9000",
        "spring.datasource.username=sa", "spring.datasource.password=",
        "mxzg.server.timezone=Asia/Shanghai", "mxzg.idle-activity-bootstrap.enabled=false"
})
@ActiveProfiles("local")
class RetentionServiceTest {
    private static final LocalDate FIRST = LocalDate.of(2030, 8, 1);

    @Autowired private ApplicationContext app;
    @Autowired private MailService mail;
    private RetentionFixture test;

    /** 仅切换独立测试库的开服日和游戏时钟，真实登录会话仍按系统时间验证。 */
    @BeforeEach
    void openServer() {
        test = new RetentionFixture(app);
        test.at(FIRST);
        test.jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", test.clock.epochSeconds(), SERVER);
    }

    @AfterEach
    void resetClock() {
        test.clock.reset();
    }

    /** 低等级照常累计，跳日不补齐也不重置；七档乱序领取后隐藏，原请求仍能完整重放。 */
    @Test
    void loginCountsDistinctDaysBeforeUnlockAndSupportsOutOfOrderClaims() {
        String account = "login_" + id().substring(0, 12);
        String role = test.login.login(account, SERVER).role().id();
        test.level(role, 6);
        assertEquals(role, test.login.login(account, SERVER).role().id());
        assertEquals(1, loginDays(role));
        var dayOne = test.status(role);
        assertEquals(1, dayOne.sevenDayLogin().progress());
        assertEquals(7, dayOne.sevenDayLogin().requiredLevel());
        assertFalse(dayOne.sevenDayLogin().redDot());
        assertEquals(FIRST.plusDays(1).atStartOfDay(test.clock.zone()).toEpochSecond(), dayOne.nextResetAtSeconds());
        reject("RETENTION_LEVEL_REQUIRED", () -> primary(role, SEVEN_DAY_LOGIN, "LOGIN", 1));

        test.level(role, 7);
        assertTrue(test.status(role).sevenDayLogin().redDot());
        reject("RETENTION_NOT_CLAIMABLE", () -> primary(role, SEVEN_DAY_LOGIN, "LOGIN", 2));
        var first = primary(role, SEVEN_DAY_LOGIN, "LOGIN", 1);
        assertEquals(200, first.actual().wallet().diamondsAfter() - first.actual().wallet().diamondsBefore());
        test.at(FIRST.plusDays(1));
        var online = test.status(role);
        assertEquals(2, online.sevenDayLogin().progress());
        assertTrue(online.revision() > first.status().revision());
        assertEquals(online, test.status(role));
        test.at(FIRST.plusDays(17));
        test.login.login(account, SERVER);
        assertEquals(3, loginDays(role));
        for (int day = 4; day <= 7; day++) {
            test.at(FIRST.plusDays(day + 14));
            assertEquals(day, test.status(role).sevenDayLogin().progress());
        }
        for (int day : List.of(7, 3, 5, 6, 2, 4)) {
            var result = primary(role, SEVEN_DAY_LOGIN, "LOGIN", day);
            assertEquals("CLAIMED", result.status().sevenDayLogin().tiers().get(day - 1).state());
        }
        test.at(FIRST.plusDays(90));
        var done = test.status(role).sevenDayLogin();
        assertTrue(done.completed());
        assertFalse(done.visible());
        assertFalse(done.redDot());
        assertEquals(7, done.progress());
        long revision = test.revision(role);
        assertEquals(first, test.retention.claim(SERVER, role, SEVEN_DAY_LOGIN, "LOGIN", 1, PRIMARY, first.requestId()));
        reject("IDEMPOTENCY_CONFLICT",
                () -> test.retention.claim(SERVER, role, SEVEN_DAY_LOGIN, "LOGIN", 2, PRIMARY, first.requestId()));
        reject("RETENTION_ALREADY_CLAIMED", () -> primary(role, SEVEN_DAY_LOGIN, "LOGIN", 1));
        assertEquals(revision, test.revision(role));
        assertEquals(7, test.number("SELECT COUNT(*) FROM game_retention_request WHERE role_id=?", role));
        assertEquals(0, mailCount(role));
    }

    /** 从首日至月末逐日实领，闰月与跨年都按区服午夜切换。旧日期只能重放原回执。 */
    @ParameterizedTest
    @ValueSource(strings = {"2031-02-01", "2032-02-01", "2032-04-01", "2032-12-01"})
    void signsEveryValidDayThenResetsOnFirstOfNextMonth(String date) {
        LocalDate start = LocalDate.parse(date);
        test.at(start);
        String role = test.player(6);
        int length = start.lengthOfMonth();
        var first = sign(role, 1, PRIMARY);
        for (int day = 2; day <= length; day++) {
            test.at(start.withDayOfMonth(day));
            var signed = sign(role, day, PRIMARY).status().monthlySignIn();
            assertEquals(day, signed.progress());
            assertEquals(1, signed.signedToday());
        }
        var last = test.status(role).monthlySignIn();
        assertFalse(last.redDot());
        assertTrue(last.tiers().stream().limit(length).allMatch(tier -> "CLAIMED".equals(tier.state())));
        assertTrue(last.tiers().stream().skip(length).allMatch(tier -> "LOCKED".equals(tier.state())));
        test.at(start.plusMonths(1));
        var next = test.status(role);
        assertEquals(0, next.monthlySignIn().progress());
        assertEquals(0, next.monthlySignIn().signedToday());
        assertEquals("CLAIMABLE", next.monthlySignIn().tiers().getFirst().state());
        assertEquals(first, test.retention.claim(SERVER, role, MONTHLY_SIGN_IN, date, 1, PRIMARY, first.requestId()));
        reject("RETENTION_PERIOD_CHANGED", () -> primary(role, MONTHLY_SIGN_IN, date, 1));
        assertEquals(1, sign(role, 1, PRIMARY).status().monthlySignIn().progress());
    }

    /** sign.xlsx 第七档的首月与常规奖励不同，常规奖励在九月也会变化。 */
    @Test
    void selectsOpeningColumnOnlyDuringOriginalServerYearAndMonth() {
        String role = test.player(6);
        assertSeventhSignReward(role, FIRST, true, 20005000);
        assertSeventhSignReward(role, FIRST.plusMonths(1), false, 20305015);
        assertSeventhSignReward(role, FIRST.plusYears(1), false, 20205022);
    }

    /** 回拨不能把角色挡在登录页，也不能重新领取已结算的日期。 */
    @Test
    void clockRollbackPreservesLoginAndSettledDays() {
        String account = "retention_" + id().substring(0, 12);
        String role = test.login.login(account, SERVER).role().id();
        test.level(role, 13);
        var first = sign(role, 1, PRIMARY);
        test.at(FIRST.minusDays(1));
        assertEquals(role, test.login.login(account, SERVER).role().id());
        app.getBean(GameSocketPresence.class).authenticated(role, SERVER);
        reject("RETENTION_PERIOD_CHANGED", () -> sign(role, 1, PRIMARY));
        var order = test.create(role, SIX_YUAN);
        var paid = test.pay(role, order);
        test.at(FIRST);
        assertEquals(paid, test.pay(role, order));
        assertProgress(role, 600, 1, 0);
        assertEquals(1, test.status(role).monthlySignIn().signedToday());
        assertEquals(first, test.retention.claim(SERVER, role, MONTHLY_SIGN_IN, FIRST.toString(), 1,
                PRIMARY, first.requestId()));
    }

    /** 损坏一条待寄快照不能阻断新履约或另一条完好的补信。 */
    @Test
    void brokenPendingMailIsIsolatedFromOtherRightsAndPayment() {
        String role = test.player(13);
        test.pay(role, test.create(role, EIGHTEEN_YUAN));
        test.jdbc.update("""
                UPDATE game_retention_entitlement SET reward_hash=?
                WHERE role_id=? AND kind='RECHARGE_DAYS_HIGH'
                """, "0".repeat(64), role);
        test.at(FIRST.plusDays(1));
        test.pay(role, test.create(role, SIX_YUAN));
        assertEquals(600, test.status(role).paidMinor());
        assertEquals(1, entitlementCount(role, "MAIL_PENDING"));
        assertEquals(1, entitlementCount(role, "MAIL_SENT"));
        assertEquals(1, mailCount(role));
    }

    /** 任意币种实付解锁二签，外币不能直接当成人民币分数推进积天。 */
    @Test
    void foreignPaymentUnlocksBonusWithoutAddingYuan() {
        String role = test.player(13);
        var order = test.create(role, SIX_YUAN);
        assertEquals(1, test.jdbc.update("""
                UPDATE payment_order SET currency='JPY' WHERE order_id=? AND status='PENDING'
                """, order.orderId()));
        test.pay(role, order);
        assertProgress(role, 0, 0, 0);
        sign(role, 1, PRIMARY);
        assertEquals(2, sign(role, 1, BONUS).status().monthlySignIn().signedToday());
        test.at(FIRST.plusDays(1));
        sign(role, 2, PRIMARY);
        reject("RETENTION_NOT_CLAIMABLE", () -> sign(role, 2, BONUS));
    }

    private void assertSeventhSignReward(String role, LocalDate start, boolean opening, int itemId) {
        for (int day = 1; day < 7; day++) {
            test.at(start.withDayOfMonth(day));
            sign(role, day, PRIMARY);
        }
        test.at(start.withDayOfMonth(7));
        var receipt = sign(role, 7, PRIMARY);
        assertEquals(opening, receipt.status().monthlySignIn().openingMonth());
        assertEquals(itemId, receipt.actual().items().getFirst().itemId());
        assertEquals(10, receipt.actual().items().getFirst().credited());
    }

    /** 先签后充的二签槽独立校验，首签重试不能多领或消耗当日二签。 */
    @Test
    void paymentAfterFirstSignUnlocksOnlyBonusForThatTier() {
        String role = test.player(6);
        long initial = test.inventory(role, 900102);
        var first = sign(role, 1, PRIMARY);
        reject("RETENTION_NOT_CLAIMABLE", () -> sign(role, 1, BONUS));
        test.pay(role, test.create(role, SIX_YUAN));
        assertEquals(first, test.retention.claim(SERVER, role, MONTHLY_SIGN_IN, FIRST.toString(), 1,
                PRIMARY, first.requestId()));
        reject("IDEMPOTENCY_CONFLICT", () -> test.retention.claim(SERVER, role, MONTHLY_SIGN_IN,
                FIRST.toString(), 1, BONUS, first.requestId()));
        reject("RETENTION_ALREADY_CLAIMED", () -> sign(role, 1, PRIMARY));
        var paid = test.status(role).monthlySignIn();
        assertEquals(1, paid.signedToday());
        assertTrue(paid.redDot());
        assertEquals("CLAIMABLE", paid.tiers().getFirst().bonusState());
        var second = sign(role, 1, BONUS);
        assertEquals(first.actual().items(), second.actual().items());
        assertEquals(1, second.status().monthlySignIn().progress());
        assertEquals(2, second.status().monthlySignIn().signedToday());
        assertFalse(second.status().monthlySignIn().redDot());
        reject("RETENTION_ALREADY_CLAIMED", () -> sign(role, 1, BONUS));
        assertEquals(initial + 200, test.inventory(role, 900102));
        test.at(FIRST.plusDays(3));
        var next = test.status(role);
        assertEquals(0, next.paidMinor());
        assertEquals(0, next.monthlySignIn().signedToday());
        assertEquals(2, sign(role, 2, PRIMARY).status().monthlySignIn().progress());
        reject("RETENTION_NOT_CLAIMABLE", () -> sign(role, 2, BONUS));
    }

    /** 低级角色的有效实付不丢；升级后才允许首签再二签、低档和高档手领。 */
    @Test
    void paymentBeforeUnlockSurvivesIndependentLevelGates() {
        String role = test.player(5);
        test.pay(role, test.create(role, EIGHTEEN_YUAN));
        var locked = test.status(role);
        assertEquals(1800, locked.paidMinor());
        assertEquals(1, locked.rechargeDaysLow().progress());
        assertEquals(1, locked.rechargeDaysHigh().progress());
        reject("RETENTION_LEVEL_REQUIRED", () -> sign(role, 1, PRIMARY));
        reject("RETENTION_LEVEL_REQUIRED", () -> primary(role, RECHARGE_DAYS_LOW, "R1", 1));
        test.level(role, 6);
        reject("RETENTION_NOT_CLAIMABLE", () -> sign(role, 1, BONUS));
        var first = sign(role, 1, PRIMARY);
        assertEquals("CLAIMABLE", first.status().monthlySignIn().tiers().getFirst().bonusState());
        assertEquals(first.actual().items(), sign(role, 1, BONUS).actual().items());
        primary(role, RECHARGE_DAYS_LOW, "R1", 1);
        test.level(role, 12);
        reject("RETENTION_LEVEL_REQUIRED", () -> primary(role, RECHARGE_DAYS_HIGH, "R1", 1));
        test.level(role, 13);
        primary(role, RECHARGE_DAYS_HIGH, "R1", 1);
        test.at(FIRST.plusDays(1));
        test.status(role);
        assertEquals(0, mailCount(role));
    }

    /** 模拟最后写回执失败，确认同一事务内已经写入的资产和权利都会撤销，原请求可安全重试。 */
    @Test
    void receiptFailureRollsBackGrantAndEntitlement() {
        String role = test.player(13);
        test.pay(role, test.create(role, SIX_YUAN));
        long revision = test.revision(role);
        long balance = test.inventory(role, 900102);
        String request = id();
        test.jdbc.execute("ALTER TABLE game_retention_request ADD CONSTRAINT block_retention_request "
                + "CHECK (request_id <> '" + request + "')");
        try {
            assertThrows(DataIntegrityViolationException.class, () ->
                    test.retention.claim(SERVER, role, RECHARGE_DAYS_LOW, "R1", 1, PRIMARY, request));
            assertEquals(revision, test.revision(role));
            assertEquals(balance, test.inventory(role, 900102));
            assertEquals(1, entitlementCount(role, "AVAILABLE"));
        } finally {
            test.jdbc.execute("ALTER TABLE game_retention_request DROP CONSTRAINT block_retention_request");
        }
        var result = test.retention.claim(SERVER, role, RECHARGE_DAYS_LOW, "R1", 1, PRIMARY, request);
        assertEquals(revision + 1, result.assetRevision());
        assertEquals(balance + 250, test.inventory(role, 900102));
        assertEquals(1, entitlementCount(role, "CLAIMED"));
    }

    /** 同请求号跨角色独立，错误区服不能读取回执。修改累计充值和钻石不产生任何实付权益。 */
    @Test
    void rejectsWrongServerAndIgnoresUnrelatedWalletChanges() {
        String owner = test.player(13);
        String other = test.player(13);
        test.jdbc.update("UPDATE game_role SET total_recharge=8000, diamonds=7000 WHERE id=?", other);
        var first = sign(owner, 1, PRIMARY);
        reject("ROLE_UNAVAILABLE", () -> test.retention.claim("local-2", owner, MONTHLY_SIGN_IN,
                FIRST.toString(), 1, PRIMARY, first.requestId()));
        var second = test.retention.claim(SERVER, other, MONTHLY_SIGN_IN, FIRST.toString(), 1, PRIMARY, first.requestId());
        assertEquals(other, second.actual().roleId());
        assertProgress(other, 0, 0, 0);
        reject("RETENTION_NOT_CLAIMABLE", () -> sign(other, 1, BONUS));
    }

    /** 不修改商品配置。给测试订单准备不同于 SKU 和充值信用的冻结报价，再走正式验单与发货。 */
    @Test
    void verifiedPriceAloneDrivesBothTracksAndDuplicateFulfillmentIsIgnored() {
        String role = test.player(13);
        var six = test.create(role, SIX_YUAN);
        assertProgress(role, 0, 0, 0);
        var first = test.pay(role, six);
        assertProgress(role, 600, 1, 0);
        long revision = test.status(role).revision();
        assertEquals(first, test.pay(role, six));
        assertEquals(revision, test.status(role).revision());
        var nine = payQuote(role, 900);
        assertEquals(900, nine.priceMinor());
        assertEquals(0, nine.rechargeCredit());
        assertProgress(role, 1500, 1, 1);
        test.pay(role, test.create(role, EIGHTEEN_YUAN));
        assertProgress(role, 3300, 1, 1);

        test.at(FIRST.plusDays(1));
        assertEquals(first, test.pay(role, six));
        assertProgress(role, 0, 1, 1);
        payQuote(role, 98);
        assertProgress(role, 98, 1, 1);
        test.at(FIRST.plusDays(4));
        payQuote(role, 1);
        assertProgress(role, 1, 1, 1);
        payQuote(role, 98);
        assertProgress(role, 99, 2, 1);
        payQuote(role, 1399);
        assertProgress(role, 1498, 2, 1);
        payQuote(role, 1);
        assertProgress(role, 1499, 2, 2);
    }

    /** 前一日已付款、次日首次履约，进度只归首次成功发货日；重放不再解锁新日二签。 */
    @Test
    void lateFulfillmentBelongsToFulfillmentDate() {
        String role = test.player(13);
        var early = test.create(role, SIX_YUAN);
        test.at(FIRST.plusDays(1));
        var fulfilled = test.pay(role, early);
        assertEquals(early.createdAt(), fulfilled.paidAt());
        assertProgress(role, 600, 1, 0);
        assertEquals("CLAIMABLE", test.status(role).rechargeDaysLow().tiers().getFirst().state());
        primary(role, RECHARGE_DAYS_LOW, "R1", 1);
        test.at(FIRST.plusDays(2));
        assertEquals(fulfilled, test.pay(role, early));
        assertProgress(role, 0, 1, 0);
        sign(role, 1, PRIMARY);
        reject("RETENTION_NOT_CLAIMABLE", () -> sign(role, 1, BONUS));
        assertEquals(0, mailCount(role));
    }

    /** 登录后的鉴权通知须完成昨日漏领补发。在查询福利状态前先检查信件、模板参数和附件实领。 */
    @Test
    void loginMailsOnlyUnclaimedTrackAndNeverDuplicatesManualRewards() {
        String account = "mail_" + id().substring(0, 12);
        String role = test.login.login(account, SERVER).role().id();
        test.level(role, 13);
        test.pay(role, test.create(role, EIGHTEEN_YUAN));
        var low = primary(role, RECHARGE_DAYS_LOW, "R1", 1);
        test.at(FIRST.plusDays(1));
        test.login.login(account, SERVER);
        app.getBean(GameSocketPresence.class).authenticated(role, SERVER);
        assertEquals(1, mailCount(role));
        var entry = mail.list(role).entries().stream().filter(item -> Integer.valueOf(990000911).equals(item.titleLangId()))
                .findFirst().orElseThrow();
        assertEquals(List.of("1", "1"), entry.templateParams());
        var detail = mail.change(role, new MailService.Command(id(), MailService.Action.OPEN, entry.id())).detail();
        assertEquals(990000912, detail.contentLangId());
        assertEquals(List.of(new Reward(900001, 220000), new Reward(900101, 110000), new Reward(900102, 500)),
                detail.attachments());
        var next = test.status(role);
        assertEquals("CLAIMED", next.rechargeDaysLow().tiers().getFirst().state());
        assertEquals("MAILED", next.rechargeDaysHigh().tiers().getFirst().state());
        reject("RETENTION_ALREADY_CLAIMED", () -> primary(role, RECHARGE_DAYS_HIGH, "R1", 1));
        assertEquals(low, test.retention.claim(SERVER, role, RECHARGE_DAYS_LOW, "R1", 1, PRIMARY, low.requestId()));
        long before = test.inventory(role, 900102);
        var command = new MailService.Command(id(), MailService.Action.CLAIM, entry.id());
        mail.change(role, command);
        mail.change(role, command);
        assertEquals(before + 500, test.inventory(role, 900102));
        test.login.login(account, SERVER);
        app.getBean(GameSocketPresence.class).authenticated(role, SERVER);
        test.status(role);
        assertEquals(1, mailCount(role));
    }

    /** 邮箱装满时次日付款仍到账；每次腾一格只补一封，已转待寄的档位永远不能手领。 */
    @Test
    void fullMailboxPreservesBothPendingRightsAndDoesNotBlockPayment() {
        String role = test.player(13);
        test.pay(role, test.create(role, EIGHTEEN_YUAN));
        var filler = new ArrayList<Object[]>();
        for (int i = 0; i < 256; i++) {
            filler.add(new Object[]{id(), role, test.clock.epochSeconds()});
        }
        test.jdbc.batchUpdate("""
                INSERT INTO game_mail(id,role_id,title,content,created_at_seconds,is_read,is_claimed,attachment_count,
                    attachments_json) VALUES (?,?,'满箱夹具','',?,TRUE,TRUE,0,'[]')
                """, filler);
        test.at(FIRST.plusDays(1));
        var order = test.create(role, SIX_YUAN);
        var paid = test.pay(role, order);
        assertEquals(2400, paid.receipt().totalRecharge());
        assertProgress(role, 600, 2, 1);
        assertEquals(2, entitlementCount(role, "MAIL_PENDING"));
        assertEquals(0, mailCount(role));
        reject("RETENTION_NOT_CLAIMABLE", () -> primary(role, RECHARGE_DAYS_LOW, "R1", 1));
        for (int i = 0; i < 2; i++) {
            test.jdbc.update("DELETE FROM game_mail WHERE id=?", filler.get(i)[0]);
            test.status(role);
            assertEquals(i + 1, mailCount(role));
            assertEquals(i + 1, entitlementCount(role, "MAIL_SENT"));
            assertEquals(1 - i, entitlementCount(role, "MAIL_PENDING"));
        }
        assertEquals(paid, test.pay(role, order));
        test.status(role);
        assertEquals(List.of(990000901, 990000911), test.jdbc.queryForList("""
                SELECT title_lang_id FROM game_mail WHERE role_id=? AND title_lang_id IS NOT NULL ORDER BY title_lang_id
                """, Integer.class, role));
        assertEquals(2, mailCount(role));
    }

    /** 低轨率先满轮，仅手领第 1 档。跨日先付款，旧轮余下 14 档及高轨第 1 档都须有可追溯邮件。 */
    @Test
    void eachTrackRollsIndependentlyWithoutLosingOldRewards() {
        String role = test.player(13);
        test.pay(role, test.create(role, EIGHTEEN_YUAN));
        var manual = primary(role, RECHARGE_DAYS_LOW, "R1", 1);
        for (int tier = 2; tier <= 15; tier++) {
            test.at(FIRST.plusDays(tier - 1));
            test.pay(role, test.create(role, SIX_YUAN));
            assertProgress(role, 600, tier, 1);
        }
        var end = test.status(role).rechargeDaysLow();
        assertEquals("R1", end.periodKey());
        assertEquals("CLAIMABLE", end.tiers().getLast().state());
        test.at(FIRST.plusDays(15));
        test.pay(role, test.create(role, EIGHTEEN_YUAN));
        assertProgress(role, 1800, 1, 2);
        var next = test.status(role);
        assertEquals("R2", next.rechargeDaysLow().periodKey());
        assertEquals("R1", next.rechargeDaysHigh().periodKey());
        assertEquals("CLAIMABLE", next.rechargeDaysLow().tiers().getFirst().state());
        assertEquals(15, mailCount(role));
        assertEquals(15, test.number("""
                SELECT COUNT(DISTINCT e.mail_id) FROM game_retention_entitlement e JOIN game_mail m
                ON m.id=e.mail_id AND m.role_id=e.role_id WHERE e.role_id=? AND e.period_key='R1' AND e.state='MAIL_SENT'
                """, role));
        assertEquals(manual, test.retention.claim(SERVER, role, RECHARGE_DAYS_LOW, "R1", 1, PRIMARY, manual.requestId()));
        reject("RETENTION_PERIOD_CHANGED", () -> primary(role, RECHARGE_DAYS_LOW, "R1", 15));
        primary(role, RECHARGE_DAYS_LOW, "R2", 1);
        assertEquals(15, mailCount(role));
    }

    /** 专项隔离库内准备未支付的历史报价，SKU 保持相同、充值信用清零，实付分走正式验单。 */
    private OrderData payQuote(String role, long priceMinor) {
        var order = test.create(role, SIX_YUAN);
        assertEquals(1, test.jdbc.update("""
                UPDATE payment_order SET price_minor=?, recharge_credit=0 WHERE order_id=? AND status='PENDING'
                """, priceMinor, order.orderId()));
        return test.pay(role, order);
    }

    private void assertProgress(String role, long paidMinor, int lowDays, int highDays) {
        var state = test.status(role);
        assertEquals(paidMinor, state.paidMinor());
        assertEquals(lowDays, state.rechargeDaysLow().progress());
        assertEquals(highDays, state.rechargeDaysHigh().progress());
    }

    private long loginDays(String role) {
        return test.number("SELECT login_days FROM game_retention_progress WHERE role_id=?", role);
    }

    private long entitlementCount(String role, String state) {
        return test.number("SELECT COUNT(*) FROM game_retention_entitlement WHERE role_id=? AND state=?", role, state);
    }

    private long mailCount(String role) {
        return test.number("SELECT COUNT(*) FROM game_mail WHERE role_id=? AND title_lang_id IN (990000901,990000911)", role);
    }

    private ClaimReceipt primary(String role, Kind kind, String period, int tier) {
        return test.retention.claim(SERVER, role, kind, period, tier, PRIMARY, id());
    }

    private ClaimReceipt sign(String role, int tier, Slot slot) {
        return test.retention.claim(SERVER, role, MONTHLY_SIGN_IN, test.clock.localDate().toString(), tier, slot, id());
    }

    private static void reject(String reason, Executable action) {
        assertEquals(reason, assertThrows(ResponseStatusException.class, action).getReason());
    }
}
