/** 在独立 H2 验证神装特权日领、实际可穿戴实例、V99 补信与满箱后的历史周期重试。 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.GodEquipmentRepository;
import com.funsgamex.mxzg.hero.GodEquipmentRules;
import com.funsgamex.mxzg.hero.HeroGodEquipmentService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.mail.MailSocketHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.GameSocketPresence;
import com.funsgamex.mxzg.privilege.GodEquipmentPrivilegeService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:god_equipment_privilege;MODE=MySQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=5000",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false",
    "mxzg.server.timezone=Asia/Shanghai"
})
@ActiveProfiles("local")
class GodEquipmentPrivilegeServiceTest {
    private static final Instant FIRST_DAY = Instant.parse("2030-05-19T16:00:00Z");
    private static final String SERVER = "local-1";
    private static final int MAILBOX_CAPACITY = 256;

    @Autowired private DevelopmentLoginService login;
    @Autowired private GodEquipmentPrivilegeService privilege;
    @Autowired private GodEquipmentRepository equipment;
    @Autowired private GodEquipmentRules equipmentRules;
    @Autowired private HeroGodEquipmentService heroes;
    @Autowired private InventoryService inventory;
    @Autowired private RoleRepository roles;
    @Autowired private MailService mail;
    @Autowired private MailSocketHandler mailSocket;
    @Autowired private ObjectMapper json;
    @Autowired private GameClock clock;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private PlatformTransactionManager transactions;

    private record Player(String roleId, String bearer) {}
    private record Cycle(String id, long purchasedAt, long endsAt) {}

    @BeforeEach
    void setClock() {
        moveTo(0);
    }

    @AfterEach
    void restoreClock() {
        clock.reset();
    }

    /** 原兑换池合计 2880 点，质量概率为 60%、30%、10%，模板均为一星。 */
    @Test
    void dropReplicatesTheOriginalExchangeWeights() {
        var qualityWeights = new HashMap<Integer, Integer>();
        var templateWeights = new HashMap<Integer, Integer>();
        for (long ticket = 0; ticket < 2_880; ticket++) {
            long current = ticket;
            var definition = equipmentRules.randomEquipmentDrop(new Random() {
                @Override
                public long nextLong(long bound) {
                    assertEquals(2_880, bound);
                    return current;
                }
            });
            assertEquals(1, definition.star());
            qualityWeights.merge(definition.quality(), 1, Integer::sum);
            templateWeights.merge(definition.templateId(), 1, Integer::sum);
        }
        assertEquals(144, templateWeights.size());
        assertEquals(List.of(288, 864, 1_728), qualityWeights.values().stream().sorted().toList());
        assertEquals(48, templateWeights.get(1040101));
        assertEquals(2, templateWeights.get(1042413));
    }

    /** 同请求并发只发一次。七天均可领取，过期与跨区请求无法改变原结果。 */
    @Test
    void dailyClaimsAreDurableAndTheRewardCanBeEquipped() throws Exception {
        var player = player();
        var cycle = openCycle(player, 0);
        assertTrue(state(player, cycle).claimable());
        long before = roles.revision(player.roleId());
        String requestId = id();
        GodEquipmentPrivilegeService.Receipt first;
        try (var executor = Executors.newFixedThreadPool(2)) {
            var left = executor.submit(() -> privilege.claim(SERVER, player.roleId(), requestId));
            var right = executor.submit(() -> privilege.claim(SERVER, player.roleId(), requestId));
            first = left.get(10, TimeUnit.SECONDS);
            assertEquals(first, right.get(10, TimeUnit.SECONDS));
        }
        assertEquals(before + 1, first.assetRevision());
        assertEquals(1, state(player, cycle).claimedDays());
        assertFalse(state(player, cycle).claimable());
        assertClaimError(player, SERVER, "GOD_EQUIPMENT_PRIVILEGE_NOT_CLAIMABLE");
        assertClaimError(player, "local-2", "UNAUTHENTICATED");
        assertTrue(inventory.find(player.roleId(), 910200).isEmpty());

        var earned = equipment.list(player.roleId()).getFirst();
        assertTrue(first.rewards().items().stream().anyMatch(reward -> reward.itemId() == earned.templateId()));
        String heroId = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105010,1,6,0)",
                heroId, player.roleId());
        heroes.change(player.bearer(), new HeroGodEquipmentService.Request(id(), heroId, earned.slot(),
                HeroGodEquipmentService.Action.EQUIP, earned.instanceId(), null));
        assertEquals(earned.instanceId(), equipment.equipped(player.roleId()).get(heroId).getFirst().instanceId());

        for (int day = 1; day < 7; day++) {
            moveTo(day);
            privilege.settle(SERVER, player.roleId());
            assertTrue(state(player, cycle).claimable());
            privilege.claim(SERVER, player.roleId(), id());
        }
        moveTo(7);
        privilege.settle(SERVER, player.roleId());
        assertEquals(new GodEquipmentPrivilegeService.State(7, false, false), state(player, cycle));
        assertClaimError(player, SERVER, "GOD_EQUIPMENT_PRIVILEGE_NOT_ACTIVE");
        assertEquals(first, privilege.claim(SERVER, player.roleId(), requestId));
        assertEquals(7, equipment.list(player.roleId()).size());
        assertEquals(21, inventory.find(player.roleId(), 901815).orElseThrow().quantity());
        assertTrue(mail.list(player.roleId()).entries().isEmpty());
    }

    /** 满箱保留漏领。继续手领和续购后，旧周期仍按缺失自然日补发且一共只有七份。 */
    @Test
    void aFullMailboxRetainsTheOldCycleAcrossRenewalAndRetriesOnce() {
        var player = player();
        var old = openCycle(player, 0);
        for (int slot = 0; slot < MAILBOX_CAPACITY; slot++) {
            jdbc.update("""
                    INSERT INTO game_mail(id,role_id,title,content,created_at_seconds,is_read,is_claimed,attachment_count,attachments_json)
                    VALUES (?,?,?,?,?,TRUE,TRUE,0,'[]')
                    """, id(), player.roleId(), "占满信箱", "", clock.epochSeconds());
        }
        var original = privilege.claim(SERVER, player.roleId(), id());
        moveTo(3);
        var second = privilege.claim(SERVER, player.roleId(), id());
        assertEquals(2, equipment.list(player.roleId()).size());
        assertEquals(original.assetRevision() + 1, second.assetRevision());
        assertEquals(new GodEquipmentPrivilegeService.State(2, false, true), state(player, old));
        assertEquals(MAILBOX_CAPACITY, mail.list(player.roleId()).entries().size());

        moveTo(7);
        var renewed = openCycle(player, 7);
        privilege.settleAfterAuthentication(new GameSocketPresence.Authenticated(player.roleId(), SERVER));
        assertEquals(new GodEquipmentPrivilegeService.State(0, true, true), state(player, renewed));
        var context = new GameSocketContext(player.bearer(), player.roleId(), SERVER, id(), id(), null);
        mailSocket.handle(context, "mail.change", json.createObjectNode().put("requestId", id()).put("action", "DELETE_READ"));
        assertEquals(1, mail.list(player.roleId()).entries().size());
        var mailbox = (MailService.MailboxState) mailSocket.handle(context, "mail.list", json.createObjectNode());
        assertEquals(new GodEquipmentPrivilegeService.State(0, true, false), state(player, renewed));
        assertEquals(new GodEquipmentPrivilegeService.State(7, false, false), state(player, old));
        assertEquals(original, privilege.claim(SERVER, player.roleId(), original.requestId()));
        assertEquals(2, equipment.list(player.roleId()).size());

        var entries = mailbox.entries();
        assertEquals(1, entries.size());
        var entry = entries.getFirst();
        assertEquals(990000471, entry.titleLangId());
        var detail = mail.change(player.roleId(), new MailService.Command(id(), MailService.Action.OPEN, entry.id())).detail();
        assertEquals(990000472, detail.contentLangId());
        assertEquals(List.of(new Reward(910200, 5), new Reward(901815, 15), new Reward(901814, 5)), detail.attachments());
        var claim = new MailService.Command(id(), MailService.Action.CLAIM, entry.id());
        var first = mail.change(player.roleId(), claim);
        assertEquals(first.notice(), mail.change(player.roleId(), claim).notice());
        assertEquals(7, equipment.list(player.roleId()).size());
        assertEquals(21, inventory.find(player.roleId(), 901815).orElseThrow().quantity());
        assertTrue(inventory.find(player.roleId(), 910200).isEmpty());
    }

    /** 有效期内，只把今天以前漏领的天数补到邮件，今天仍可手领。 */
    @Test
    void activeSettlementMailsOnlyPreviousDays() {
        var player = player();
        var cycle = openCycle(player, 0);
        moveTo(2);
        var context = new GameSocketContext(player.bearer(), player.roleId(), SERVER, id(), id(), null);
        var mailbox = (MailService.MailboxState) mailSocket.handle(context, "mail.list", json.createObjectNode());
        assertEquals(new GodEquipmentPrivilegeService.State(2, true, false), state(player, cycle));
        var entry = mailbox.entries().getFirst();
        var details = mail.change(player.roleId(), new MailService.Command(id(), MailService.Action.OPEN, entry.id())).detail();
        assertEquals(List.of(new Reward(910200, 2), new Reward(901815, 6), new Reward(901814, 2)), details.attachments());
        privilege.claim(SERVER, player.roleId(), id());
        privilege.settle(SERVER, player.roleId());
        assertEquals(new GodEquipmentPrivilegeService.State(3, false, false), state(player, cycle));
        assertEquals(1, mail.list(player.roleId()).entries().size());
    }

    private Player player() {
        var signed = login.login("god_priv_" + id().substring(0, 18), SERVER);
        jdbc.update("UPDATE game_role SET role_level=70 WHERE id=?", signed.role().id());
        return new Player(signed.role().id(), "Bearer " + signed.session().accessToken());
    }

    /** 商城付款有独立验收，这里在生产 V103 事务入口准备实际 V20 周期和管理指针。 */
    private Cycle openCycle(Player player, int firstDay) {
        var cycle = new Cycle(id(), FIRST_DAY.plus(firstDay, ChronoUnit.DAYS).getEpochSecond(),
                FIRST_DAY.plus(firstDay + 7, ChronoUnit.DAYS).getEpochSecond());
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            roles.lock(player.roleId());
            jdbc.update("""
                    INSERT INTO game_privilege_gift(id,role_id,gift_id,purchased_at_seconds,ends_at_seconds,purchase_count,active)
                    VALUES (?,?,100210,?,?,1,1)
                    """, cycle.id(), player.roleId(), cycle.purchasedAt(), cycle.endsAt());
            if (jdbc.update("""
                    UPDATE game_privilege_shop_slot SET gift_record_id=? WHERE server_id=? AND role_id=? AND gift_id=100210
                    """, cycle.id(), SERVER, player.roleId()) == 0) {
                jdbc.update("""
                        INSERT INTO game_privilege_shop_slot(server_id,role_id,gift_id,gift_record_id) VALUES (?,?,100210,?)
                        """, SERVER, player.roleId(), cycle.id());
            }
            privilege.openCycle(cycle.id());
        });
        return cycle;
    }

    private GodEquipmentPrivilegeService.State state(Player player, Cycle cycle) {
        return privilege.state(player.roleId(), cycle.id(), cycle.purchasedAt(), cycle.endsAt(), clock.epochSeconds());
    }

    private void moveTo(int day) {
        clock.setEpochSeconds(FIRST_DAY.plus(day, ChronoUnit.DAYS).getEpochSecond());
    }

    private void assertClaimError(Player player, String server, String reason) {
        assertEquals(reason, assertThrows(ResponseStatusException.class,
                () -> privilege.claim(server, player.roleId(), id())).getReason());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
