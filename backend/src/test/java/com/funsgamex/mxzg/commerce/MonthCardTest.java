/** 使用独立 H2 运行月卡真实发货、领取、到期信和角色资产事务，游戏时钟由用例固定。 */
package com.funsgamex.mxzg.commerce;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.monthcard.MonthCardService;
import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.network.GameSocketPresence;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.time.GameClock;
import java.io.IOException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:month_card;MODE=MySQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=4000",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false",
    "mxzg.server.timezone=Asia/Shanghai"
})
@ActiveProfiles("local")
class MonthCardTest {
    private static final Instant ACTIVATION = Instant.parse("2030-05-19T16:00:00Z");
    private static final String SERVER = "local-1";
    private static final String PRODUCT_6 = "recharge_gem_1";
    private static final String PRODUCT_30 = "recharge_gem_3";
    private static final String PRODUCT_68 = "recharge_gem_4";
    private static final String PRODUCT_98 = "test_recharge_98";
    private static final String PRODUCT_WITHOUT_CREDIT = "test_no_recharge_credit";
    private static final int HONOR = 1;
    private static final int SUPREME = 2;
    private static final int DIAMONDS = 900002;
    private static final int MAILBOX_CAPACITY = 256;

    @Autowired private MonthCardService cards;
    @Autowired private CommerceOrders orders;
    @Autowired private DevelopmentLoginService login;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private MailService mail;
    @Autowired private GameSocketPresence presence;
    @Autowired private FixedGameClock clock;
    @Autowired private Changes changes;

    private record Assets(long diamonds, long totalRecharge, int goddessVip, long version) {}
    private record Settlement(Long at, String mailId) {}
    private record PaidProof(String reference) implements PaymentVerifier.PaymentProof {}

    @BeforeEach
    void resetClock() {
        moveToDay(0);
    }

    /** 精确 ¥98 用测试目录下单，一笔发货同时激活两卡，并保留首购与 V101 发放。 */
    @Test
    void oneOrderAtSupremeThresholdActivatesBothCards() {
        String role = newRole();
        jdbc.update("UPDATE game_role SET goddess_vip=13 WHERE id=?", role);
        Assets before = assets(role);
        var order = create(role, PRODUCT_98);
        var initial = cards.getStatus(SERVER, role);
        assertTrue(initial.open());
        assertEquals(SERVER, initial.serverId());
        assertEquals(role, initial.roleId());
        assertEquals(ACTIVATION.plus(1, ChronoUnit.DAYS).toEpochMilli(), initial.nextResetAtEpochMillis());
        assertEquals(List.of(HONOR, SUPREME), initial.cards().stream().map(MonthCardService.CardState::cardType).toList());
        assertTrue(initial.cards().stream().noneMatch(MonthCardService.CardState::active));
        assertTrue(initial.cards().stream().allMatch(card -> card.cycleCredit() == 0 && card.claimableDays() == 0));
        assertEquals(0, changes.count(role));

        var proof = new PaidProof(id());
        var fulfilled = pay(role, order, proof);
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, fulfilled.status());
        assertEquals(9800, fulfilled.receipt().rechargeCredit());
        assertEquals(980, fulfilled.receipt().actualBonusDiamonds());
        assertEquals(new Assets(before.diamonds() + 1960, before.totalRecharge() + 9800, 13, before.version() + 1),
                assets(role));
        var status = cards.getStatus(SERVER, role);
        assertActive(status.cards().getFirst(), 3000, 120, "2030-05-20", "2030-06-19");
        assertActive(status.cards().getLast(), 9800, 380, "2030-05-20", "2030-06-19");
        assertEquals(List.of(HONOR, SUPREME), jdbc.queryForList("""
                SELECT card_type FROM commerce_month_card_cycle
                WHERE role_id=? AND cycle_no=1 AND activated_order_id=? ORDER BY card_type
                """, Integer.class, role, order.orderId()));
        assertEquals(2, number("SELECT COUNT(*) FROM first_recharge_tier_progress WHERE role_id=? AND qualified_order_id=?",
                role, order.orderId()));
        assertEquals(1, changes.count(role));
        assertEquals(fulfilled, pay(role, order, proof));
        assertEquals(status, cards.getStatus(SERVER, role));
        assertEquals(1, changes.count(role));
    }

    /** 活跃的荣耀跳过后续订单，至尊继续累计。旧周期的溢出不能成为下一期进度。 */
    @Test
    void splitOrdersSkipAnActiveCardAndNeverCarryOverOverflow() {
        String role = newRole();
        buy(role, PRODUCT_6);
        var partial = cards.getStatus(SERVER, role);
        assertFalse(partial.cards().getFirst().active());
        assertFalse(partial.cards().getLast().active());
        assertEquals(List.of(600L, 600L), partial.cards().stream().map(MonthCardService.CardState::cycleCredit).toList());

        var honorOrder = buy(role, PRODUCT_30);
        assertActive(card(role, HONOR), 3000, 120, "2030-05-20", "2030-06-19");
        assertEquals(3600, card(role, SUPREME).cycleCredit());
        assertFalse(card(role, SUPREME).active());

        moveToDay(1);
        buy(role, PRODUCT_68);
        var honor = card(role, HONOR);
        assertEquals(3000, honor.cycleCredit());
        assertEquals("2030-05-20", honor.startsOn());
        assertEquals("2030-06-19", honor.endsOnExclusive());
        assertEquals(honorOrder.orderId(), jdbc.queryForObject("""
                SELECT activated_order_id FROM commerce_month_card_cycle
                WHERE role_id=? AND card_type=1 AND cycle_no=1
                """, String.class, role));
        assertActive(card(role, SUPREME), 9800, 380, "2030-05-21", "2030-06-20");

        buy(role, PRODUCT_6);
        assertEquals(3, changes.count(role));
        moveToDay(30);
        buy(role, PRODUCT_6);
        var newHonor = card(role, HONOR);
        assertFalse(newHonor.active());
        assertEquals(600, newHonor.cycleCredit());
        assertEquals(2, number("SELECT MAX(cycle_no) FROM commerce_month_card_cycle WHERE role_id=? AND card_type=1", role));
        assertEquals(1, number("SELECT MAX(cycle_no) FROM commerce_month_card_cycle WHERE role_id=? AND card_type=2", role));
        assertTrue(card(role, SUPREME).active());
        assertEquals(4, changes.count(role));
    }

    /** 日领补齐漏登天数，跨日跨期复用请求会恢复原回执且保持钱包和推送次数。 */
    @Test
    void claimsMakeUpSkippedDaysAndReplayAcrossDatesAndCycles() {
        String role = newRole();
        buy(role, PRODUCT_98);
        String request = id();
        var dayOne = assertGrant(role, HONOR, request, 1, 120);
        var claimedToday = card(role, HONOR);
        assertTrue(claimedToday.todayClaimed());
        assertEquals(1, claimedToday.claimedDays());
        assertEquals(0, claimedToday.claimableDays());
        reject("MONTH_CARD_NOTHING_CLAIMABLE", () -> cards.claim(SERVER, role, HONOR, id()));
        String otherRole = newRole();
        reject("MONTH_CARD_NOT_ACTIVE", () -> cards.claim(SERVER, otherRole, HONOR, request));
        reject("UNAUTHENTICATED", () -> cards.claim("local-2", role, HONOR, request));

        moveToDay(3);
        assertEquals(3, card(role, HONOR).claimableDays());
        Assets beforeReplay = assets(role);
        assertEquals(dayOne, cards.claim(SERVER, role, HONOR, request));
        reject("MONTH_CARD_REQUEST_CONFLICT", () -> cards.claim(SERVER, role, SUPREME, request));
        assertEquals(beforeReplay, assets(role));
        assertEquals(2, changes.count(role));
        assertGrant(role, HONOR, id(), 3, 360);
        assertEquals(4, card(role, HONOR).claimedDays());
        assertEquals(2, number("SELECT COUNT(*) FROM commerce_month_card_claim_receipt WHERE role_id=?", role));

        moveToDay(30);
        buy(role, PRODUCT_30);
        assertEquals(1, card(role, HONOR).claimableDays());
        var beforeSecondCycleReplay = assets(role);
        long changesBeforeReplay = changes.count(role);
        assertEquals(dayOne, cards.claim(SERVER, role, HONOR, request));
        assertEquals(beforeSecondCycleReplay, assets(role));
        assertEquals(changesBeforeReplay, changes.count(role));
        assertEquals(1, card(role, HONOR).claimableDays());
        assertGrant(role, HONOR, id(), 1, 120);
        assertEquals(3, number("SELECT COUNT(*) FROM commerce_month_card_claim_receipt WHERE role_id=?", role));
    }

    /** D+29 最后一秒仍可补齐全部天数。D+30 的区服零点后仅发送有附件的到期邮件。 */
    @Test
    void expirationAtLocalMidnightSettlesFullyClaimedWithoutMail() {
        String role = newRole();
        buy(role, PRODUCT_98);
        assertGrant(role, HONOR, id(), 1, 120);
        assertGrant(role, SUPREME, id(), 1, 380);

        clock.moveTo(ACTIVATION.plus(30, ChronoUnit.DAYS).minusSeconds(1));
        assertEquals(29, card(role, HONOR).claimableDays());
        assertGrant(role, HONOR, id(), 29, 3480);
        assertEquals(30, card(role, HONOR).claimedDays());
        assertTrue(card(role, SUPREME).active());

        moveToDay(30);
        reject("MONTH_CARD_NOT_ACTIVE", () -> cards.claim(SERVER, role, SUPREME, id()));
        var beforeSettlement = assets(role);
        var expired = cards.getStatus(SERVER, role);
        assertTrue(expired.cards().stream().noneMatch(MonthCardService.CardState::active));
        assertTrue(expired.cards().stream().allMatch(card -> card.claimableDays() == 0 && card.pendingSettlementDays() == 0));
        assertEquals(beforeSettlement, assets(role));
        assertNotNull(settlement(role, HONOR).at());
        assertNull(settlement(role, HONOR).mailId());
        assertNotNull(settlement(role, SUPREME).at());
        assertTemplateMail(role, settlement(role, SUPREME).mailId(), 990000281, 990000282, 11020);
        cards.getStatus(SERVER, role);
        assertEquals(1, mail.list(role).entries().size());
    }

    /** 满邮箱保留旧周期待补数，支付可独立开启新周期，腾出位置后旧周期仅补寄一次。 */
    @Test
    void fullMailboxDoesNotBlockNewOrderAndRetriesOneTemplateMail() {
        String role = newRole();
        buy(role, PRODUCT_30);
        moveToDay(3);
        assertGrant(role, HONOR, id(), 4, 480);

        moveToDay(30);
        String removable = fillMailbox(role);
        assertEquals(MAILBOX_CAPACITY, mail.list(role).entries().size());
        var beforeOrder = assets(role);
        var replacement = buy(role, PRODUCT_30);
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, replacement.status());
        assertEquals(new Assets(beforeOrder.diamonds() + 300, beforeOrder.totalRecharge() + 3000,
                beforeOrder.goddessVip(), beforeOrder.version() + 1), assets(role));
        assertEquals(2, number("SELECT MAX(cycle_no) FROM commerce_month_card_cycle WHERE role_id=? AND card_type=1", role));
        assertNull(settlement(role, HONOR).at());
        var waiting = card(role, HONOR);
        assertActive(waiting, 3000, 120, "2030-06-19", "2030-07-19");
        assertEquals(26, waiting.pendingSettlementDays());
        assertNull(settlement(role, HONOR).at());
        assertNull(settlement(role, HONOR).mailId());

        mail.change(role, new MailService.Command(id(), MailService.Action.DELETE, removable));
        assertEquals(MAILBOX_CAPACITY - 1, mail.list(role).entries().size());
        assertEquals(0, card(role, HONOR).pendingSettlementDays());
        var oldCycle = settlement(role, HONOR);
        assertNotNull(oldCycle.at());
        assertTemplateMail(role, oldCycle.mailId(), 990000271, 990000272, 3120);
        assertEquals(0, card(role, HONOR).pendingSettlementDays());
        assertEquals(oldCycle, settlement(role, HONOR));
        assertEquals(MAILBOX_CAPACITY, mail.list(role).entries().size());
        assertEquals(1, number("SELECT COUNT(*) FROM game_mail WHERE role_id=? AND title_lang_id=990000271", role));
    }

    /** 使用正式游戏凭证接管入口，验证满箱时可重连，腾出空间后重连在查询状态前完成补信。 */
    @Test
    void reconnectRetriesExpiredSettlementBeforeStatusQuery() {
        var player = login.login("month_card_" + id().substring(0, 12), SERVER);
        String role = player.role().id();
        String token = "Bearer " + player.session().accessToken();
        assertEquals(role, presence.claim(token));
        presence.authenticated(role, SERVER);
        buy(role, PRODUCT_30);
        assertGrant(role, HONOR, id(), 1, 120);

        moveToDay(30);
        String removable = fillMailbox(role);
        assertEquals(role, presence.claim(token));
        presence.authenticated(role, SERVER);
        assertNull(settlement(role, HONOR).at());
        mail.change(role, new MailService.Command(id(), MailService.Action.DELETE, removable));

        assertEquals(role, presence.claim(token));
        presence.authenticated(role, SERVER);
        var settled = settlement(role, HONOR);
        assertNotNull(settled.at());
        assertTemplateMail(role, settled.mailId(), 990000271, 990000272, 3480);
        assertEquals(role, presence.claim(token));
        presence.authenticated(role, SERVER);
        assertEquals(settled, settlement(role, HONOR));
        assertEquals(1, number("SELECT COUNT(*) FROM game_mail WHERE role_id=? AND title_lang_id=990000271", role));
    }

    /** 权益查询不累计存量累充或钱包余额，也不写待结算周期或发邮件。 */
    @Test
    void activityQueriesAreReadOnlyAndDoNotBackfill() {
        String role = newRole();
        jdbc.update("UPDATE game_role SET total_recharge=9800,diamonds=50000 WHERE id=?", role);
        var before = assets(role);
        assertFalse(cards.isActive(SERVER, role, HONOR));
        assertFalse(cards.isAnyActive(SERVER, role));
        assertTrue(cards.getStatus(SERVER, role).cards().stream().allMatch(card -> card.cycleCredit() == 0));
        assertEquals(0, number("SELECT COUNT(*) FROM commerce_month_card_cycle WHERE role_id=?", role));
        assertEquals(before, assets(role));

        var delivered = buy(role, PRODUCT_WITHOUT_CREDIT);
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, delivered.status());
        assertEquals(new Assets(before.diamonds() + 10, before.totalRecharge(), before.goddessVip(), before.version() + 1),
                assets(role));
        assertFalse(cards.isAnyActive(SERVER, role));
        assertEquals(0, number("SELECT COUNT(*) FROM commerce_month_card_cycle WHERE role_id=?", role));
        assertEquals(0, changes.count(role));

        buy(role, PRODUCT_30);
        var afterOrder = assets(role);
        assertTrue(cards.isActive(SERVER, role, HONOR));
        assertFalse(cards.isActive(SERVER, role, SUPREME));
        assertTrue(cards.isAnyActive(SERVER, role));
        assertEquals(3000, card(role, SUPREME).cycleCredit());

        moveToDay(30);
        assertFalse(cards.isActive(SERVER, role, HONOR));
        assertFalse(cards.isAnyActive(SERVER, role));
        assertNull(settlement(role, HONOR).at());
        assertTrue(mail.list(role).entries().isEmpty());
        assertEquals(2, number("SELECT COUNT(*) FROM commerce_month_card_cycle WHERE role_id=?", role));
        assertEquals(afterOrder, assets(role));
        assertEquals(1, changes.count(role));
    }

    /** 第二张卡更新失败时整笔发货回滚，保留已验资订单，订单同步后可发货一次。 */
    @Test
    void monthCardWriteFailureRollsBackOrderFulfillment() {
        String role = newRole();
        var order = create(role, PRODUCT_98);
        var before = assets(role);
        jdbc.execute("ALTER TABLE commerce_month_card_cycle ADD CONSTRAINT test_block_supreme "
                + "CHECK (card_type <> 2 OR role_id <> '" + role + "')");
        try {
            assertThrows(DataIntegrityViolationException.class, () -> pay(role, order, new PaidProof(id())));
            assertEquals("PAID", jdbc.queryForObject("SELECT status FROM payment_order WHERE order_id=?",
                    String.class, order.orderId()));
            assertEquals(0, number("SELECT COUNT(*) FROM commerce_month_card_cycle WHERE role_id=?", role));
            assertEquals(0, number("SELECT COUNT(*) FROM first_recharge_tier_progress WHERE role_id=?", role));
            assertEquals(0, number("SELECT COUNT(*) FROM payment_product_history WHERE role_id=?", role));
            assertEquals(before, assets(role));
            assertEquals(0, changes.count(role));
        } finally {
            jdbc.execute("ALTER TABLE commerce_month_card_cycle DROP CONSTRAINT test_block_supreme");
        }
        var recovered = orders.syncOrders(SERVER, role, order.orderId(), 1, null).orders().getFirst();
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, recovered.status());
        assertEquals(2, number("SELECT COUNT(*) FROM commerce_month_card_cycle WHERE role_id=?", role));
        assertEquals(before.version() + 1, assets(role).version());
        assertEquals(1, changes.count(role));
    }

    private static void assertActive(MonthCardService.CardState card, long threshold, long daily, String start, String end) {
        assertTrue(card.active());
        assertEquals(threshold, card.thresholdCredit());
        assertEquals(threshold, card.cycleCredit());
        assertEquals(30, card.durationDays());
        assertEquals(daily, card.dailyDiamonds());
        assertEquals(start, card.startsOn());
        assertEquals(end, card.endsOnExclusive());
        assertEquals(1, card.claimableDays());
        assertFalse(card.todayClaimed());
    }

    /** 对同一操作核对实际到账回执及事务提交后的资产版本。 */
    private MonthCardService.Receipt assertGrant(String role, int cardType, String request, int days, long diamonds) {
        var before = assets(role);
        var receipt = cards.claim(SERVER, role, cardType, request);
        assertEquals(request, receipt.requestId());
        assertEquals(SERVER, receipt.serverId());
        assertEquals(role, receipt.roleId());
        assertEquals(cardType, receipt.cardType());
        assertEquals(days, receipt.claimedDaysDelta());
        assertEquals(before.version() + 1, receipt.assetVersion());
        assertEquals(receipt.assetVersion(), receipt.rewards().assetRevision());
        assertEquals(receipt.receiptId(), receipt.rewards().receiptId());
        assertEquals(1, receipt.rewards().items().size());
        assertEquals(DIAMONDS, receipt.rewards().items().getFirst().itemId());
        assertEquals(diamonds, receipt.rewards().items().getFirst().credited());
        assertEquals(new Assets(before.diamonds() + diamonds, before.totalRecharge(), before.goddessVip(), before.version() + 1),
                assets(role));
        return receipt;
    }

    /** 通过邮件的正常入口核对 V99 模板键和真实附件。 */
    private void assertTemplateMail(String role, String mailId, int titleLang, int contentLang, long diamonds) {
        assertNotNull(mailId);
        var entry = mail.list(role).entries().stream()
                .filter(message -> message.id().equals(mailId)).findFirst().orElseThrow();
        assertEquals(titleLang, entry.titleLangId());
        var detail = mail.change(role, new MailService.Command(id(), MailService.Action.OPEN, mailId)).detail();
        assertEquals(contentLang, detail.contentLangId());
        assertEquals(List.of(new Reward(DIAMONDS, diamonds)), detail.attachments());
    }

    /** 在到期当天填入 256 封可删除的已读测试邮件，避免原邮件清理规则释放测试容量。 */
    private String fillMailbox(String role) {
        var entries = new ArrayList<Object[]>(MAILBOX_CAPACITY);
        for (int index = 0; index < MAILBOX_CAPACITY; index++) {
            entries.add(new Object[] {id(), role, clock.epochSeconds()});
        }
        jdbc.batchUpdate("""
                INSERT INTO game_mail (id,role_id,created_at_seconds,title,content,is_read,is_claimed,attachment_count,attachments_json)
                VALUES (?, ?, ?, '占位邮件', '', TRUE, TRUE, 0, '[]')
                """, entries);
        return (String) entries.getFirst()[0];
    }

    private Settlement settlement(String role, int cardType) {
        return jdbc.queryForObject("""
                SELECT settled_at,settlement_mail_id FROM commerce_month_card_cycle WHERE role_id=? AND card_type=? AND cycle_no=1
                """, (row, index) -> new Settlement(row.getObject(1, Long.class), row.getString(2)), role, cardType);
    }

    private MonthCardService.CardState card(String role, int cardType) {
        return cards.getStatus(SERVER, role).cards().stream().filter(card -> card.cardType() == cardType)
                .findFirst().orElseThrow();
    }

    private CommerceOrders.OrderData buy(String role, String product) {
        return pay(role, create(role, product), new PaidProof(id()));
    }

    private CommerceOrders.OrderData create(String role, String product) {
        var version = orders.catalog(SERVER, role, false).catalogVersion();
        return orders.createOrder(SERVER, role, product, version, id(), false);
    }

    private CommerceOrders.OrderData pay(String role, CommerceOrders.OrderData order, PaidProof proof) {
        return orders.applyVerifiedPayment(SERVER, role, order.orderId(),
                (expected, paid) -> new PaymentVerifier.VerifiedPayment(expected.orderId(), expected.channelScope(),
                        expected.channelSku(), expected.currency(), expected.priceMinor(), PaymentVerifier.PaymentOutcome.PAID,
                        ((PaidProof) paid).reference(), clock.millis()), proof);
    }

    private Assets assets(String role) {
        return jdbc.queryForObject("SELECT diamonds,total_recharge,goddess_vip,state_revision FROM game_role WHERE id=?",
                (row, index) -> new Assets(row.getLong(1), row.getLong(2), row.getInt(3), row.getLong(4)), role);
    }

    private String newRole() {
        return login.login("month_card_" + id().substring(0, 12), SERVER).role().id();
    }

    private long number(String sql, Object... args) {
        return jdbc.queryForObject(sql, Long.class, args);
    }

    private void moveToDay(int offset) {
        clock.moveTo(ACTIVATION.plus(offset, ChronoUnit.DAYS));
    }

    private static void reject(String reason, Executable action) {
        assertEquals(reason, assertThrows(ResponseStatusException.class, action).getReason());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class Fixtures {
        @Bean @Primary
        FixedGameClock monthCardTestClock() {
            return new FixedGameClock();
        }

        /** 隔离目录补充精确 ¥98 及不计入累充的订单报价，常规七档继续使用正式配置。 */
        @Bean @Primary
        CommerceCatalog monthCardTestCatalog(ObjectMapper mapper) throws IOException {
            var resource = new ClassPathResource("gameplay/commerce-catalog.json");
            try (var input = resource.getInputStream()) {
                var catalog = mapper.readTree(input);
                var products = (ArrayNode) catalog.get("products");
                products.add(mapper.readTree("""
                        {"productId":"test_recharge_98","category":"RECHARGE_DIAMOND","currency":"CNY","priceMinor":9800,
                         "baseDiamonds":980,"firstBonusDiamonds":980,"rechargeCredit":9800,"minLevel":1,
                         "channelSkus":[{"channelScope":"standard","channelSku":"test_recharge_98"}]}
                        """));
                products.add(mapper.readTree("""
                        {"productId":"test_no_recharge_credit","category":"RECHARGE_DIAMOND","currency":"CNY","priceMinor":100,
                         "baseDiamonds":10,"firstBonusDiamonds":0,"rechargeCredit":0,"minLevel":1,
                         "channelSkus":[{"channelScope":"standard","channelSku":"test_no_recharge_credit"}]}
                        """));
                return new CommerceCatalog(mapper, new ByteArrayResource(mapper.writeValueAsBytes(catalog)));
            }
        }

        @Bean
        Changes monthCardTestChanges() {
            return new Changes();
        }
    }

    static class FixedGameClock extends GameClock {
        private volatile Instant current = ACTIVATION;

        FixedGameClock() {
            super("Asia/Shanghai");
        }

        void moveTo(Instant instant) {
            current = instant;
        }

        @Override
        public Instant instant() {
            return current;
        }
    }

    static class Changes {
        private final List<String> roles = new CopyOnWriteArrayList<>();

        /** 只记录已提交的月卡变化，便于确认回滚和重放不发通知。 */
        @TransactionalEventListener
        public void onChanged(MonthCardService.Changed event) {
            roles.add(event.roleId());
        }

        long count(String role) {
            return roles.stream().filter(role::equals).count();
        }
    }
}
