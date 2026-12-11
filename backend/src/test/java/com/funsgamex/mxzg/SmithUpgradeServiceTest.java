/** 使用隔离 H2、真实角色锁与事务验证精灵合成、神装升星以及冻结回执。 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRules.Kind;
import com.funsgamex.mxzg.hero.GodEquipmentRepository;
import com.funsgamex.mxzg.hero.HeroGodEquipmentService;
import com.funsgamex.mxzg.hero.HeroGodEquipmentService.AffixRef;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.SocketRejectedException;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.smith.SmithUpgradeService;
import com.funsgamex.mxzg.smith.SmithUpgradeService.ItemAmount;
import com.funsgamex.mxzg.spirit.SpiritInventoryService;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:smith_upgrades;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
@RecordApplicationEvents
class SmithUpgradeServiceTest {
    private static final int SPIRIT = 2000001;
    private static final int REFUND = 901401;
    private static final int ESSENCE = 901813;
    private static final int STONE = 901816;
    private static final int COMMON = 1040101;
    private static final int EXCELLENT = 1041101;
    private static final int RARE = 1042101;

    @Autowired private DevelopmentLoginService login;
    @Autowired private SmithUpgradeService smith;
    @Autowired private SpiritInventoryService spirits;
    @Autowired private HeroGodEquipmentService godEquipment;
    @Autowired private GodEquipmentRepository equipment;
    @Autowired private InventoryService inventory;
    @Autowired private RoleRepository roles;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private PlatformTransactionManager transactions;
    @Autowired private ApplicationEvents events;

    private record Player(String id, String token) {}

    @Test
    void spiritFollowsEveryTierKeepsIdentityAndChargesEachSuccessOnce() {
        var player = player(70, 20_000_000);
        var base = grantSpirits(player, SPIRIT, 1).getFirst();
        assertTrue(base.skills().isEmpty());
        long[] costs = {16_000, 80_000, 400_000, 2_000_000, 10_000_000};
        for (int tier = 0; tier < costs.length; tier++) {
            int template = SPIRIT + tier;
            var materials = ids(grantSpirits(player, template, 4));
            long version = roles.revision(player.id());
            String request = uuid();
            var receipt = smith.combineSpirit(player.token(), request, base.instanceId(), materials, template);
            assertEquals(base.instanceId(), receipt.result().instanceId());
            assertEquals(template + 1, receipt.result().itemId());
            assertEquals(version + 1, receipt.assetRevision());
            assertEquals(List.of(new ItemAmount(900001, costs[tier])), receipt.spent());
            assertEquals(List.of(), receipt.refunded());
            assertEquals(List.of(receipt.result()), spiritItems(player));
            var reordered = new ArrayList<>(materials);
            Collections.reverse(reordered);
            assertEquals(receipt, smith.combineSpirit(player.token(), request, base.instanceId(), reordered, template));
            assertEquals(version + 1, roles.revision(player.id()));
            assertEquals(tier + 1, lifetimeCombines(player));
            assertCode("SMITH_REQUEST_CONFLICT", () -> smith.combineSpirit(player.token(), request,
                    base.instanceId(), materials, template + 1));
        }
        assertEquals(7_504_000, roles.findById(player.id()).orElseThrow().gold());
        assertEquals(0, quantity(player, REFUND));
        var extra = ids(grantSpirits(player, SPIRIT, 1));
        assertCode("SMITH_SPIRIT_MAX_RARITY", () -> smith.combineSpirit(player.token(), uuid(),
                base.instanceId(), extra, SPIRIT + 5));
        var facts = events.stream(HeroPassFact.class).filter(fact -> fact.roleId().equals(player.id())).toList();
        assertEquals(Arrays.stream(costs).mapToObj(cost -> new HeroPassFact(player.id(), Kind.GOLD_CONSUME, cost))
                .toList(), facts.stream().filter(fact -> fact.kind() == Kind.GOLD_CONSUME).toList());
        assertFalse(facts.stream().anyMatch(fact -> fact.kind() == Kind.COMBINE_EQUIP));
    }

    @Test
    void mixedPointsRefundOverflowAndRejectInvalidOrStaleChoices() {
        var player = player(5, 200_000);
        var lowLevel = player(4, 200_000);
        var poor = player(5, 1);
        var base = grantSpirits(player, SPIRIT + 1, 1).getFirst().instanceId();
        var full = new ArrayList<>(ids(grantSpirits(player, SPIRIT + 1, 4)));
        var small = ids(grantSpirits(player, SPIRIT, 1)).getFirst();
        full.add(small);
        var higher = ids(grantSpirits(player, SPIRIT + 2, 1));
        var foreign = ids(grantSpirits(lowLevel, SPIRIT + 1, 5));
        var poorItems = ids(grantSpirits(poor, SPIRIT, 5));

        assertCode("SMITH_LOCKED", () -> smith.combineSpirit(lowLevel.token(), uuid(), foreign.getFirst(),
                foreign.subList(1, 5), SPIRIT + 1));
        assertCode("INVALID_SMITH_UPGRADE_REQUEST", () -> smith.combineSpirit(player.token(), uuid(), base,
                List.of(), SPIRIT + 1));
        assertCode("INVALID_SMITH_UPGRADE_REQUEST", () -> smith.combineSpirit(player.token(), uuid(), base,
                List.of(base), SPIRIT + 1));
        assertCode("INVALID_SMITH_UPGRADE_REQUEST", () -> smith.combineSpirit(player.token(), uuid(), base,
                List.of(small, small), SPIRIT + 1));
        assertCode("INVALID_SMITH_UPGRADE_REQUEST", () -> smith.combineSpirit(player.token(), uuid(), base,
                List.of("bad-id"), SPIRIT + 1));
        assertCode("SMITH_SPIRIT_POINTS_LACK", () -> smith.combineSpirit(player.token(), uuid(), base,
                List.of(small), SPIRIT + 1));
        assertCode("SMITH_SPIRIT_MATERIAL_RARITY", () -> smith.combineSpirit(player.token(), uuid(), base,
                higher, SPIRIT + 1));
        assertCode("SMITH_SPIRIT_NOT_FOUND", () -> smith.combineSpirit(player.token(), uuid(), base,
                foreign, SPIRIT + 1));
        assertCode("SMITH_SPIRIT_STALE_BASE", () -> smith.combineSpirit(player.token(), uuid(), base, full, SPIRIT));
        assertCode("SMITH_SPIRIT_GOLD_LACK", () -> smith.combineSpirit(poor.token(), uuid(), poorItems.getFirst(),
                poorItems.subList(1, 5), SPIRIT));
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                "UPDATE game_spirit SET place=1 WHERE instance_id=?", base));

        var receipt = smith.combineSpirit(player.token(), uuid(), base, full, SPIRIT + 1);
        assertEquals(List.of(new ItemAmount(REFUND, 6)), receipt.refunded());
        assertEquals(6, quantity(player, REFUND));
        assertEquals(2, spiritItems(player).size());
        assertEquals(1, lifetimeCombines(player));
    }

    @Test
    void godEquipmentPreservesSelectedAffixOrderAndClimbsToFiveStars() {
        var player = player(70, 0);
        creditCosts(player, 1_000);
        for (int start : List.of(COMMON, EXCELLENT, RARE)) {
            int template = start;
            for (int star = 1; star <= 4; star++) {
                var supplied = grantEquipment(player, template, 3);
                var ids = supplied.stream().map(GodEquipmentRepository.Item::instanceId).toList();
                var affixes = new ArrayList<AffixRef>();
                var expected = new ArrayList<>(supplied.getFirst().modifiers());
                Collections.reverse(expected);
                for (int position = expected.size(); position > 0; position--) {
                    affixes.add(new AffixRef(ids.getFirst(), position));
                }
                assertEquals((start - COMMON) / 1_000, affixes.size());
                String request = uuid();
                long revision = roles.revision(player.id());
                var receipt = smith.upgradeGodEquipment(player.token(), request, ids, affixes);
                assertEquals(revision + 1, receipt.assetRevision());
                assertEquals(star + 1, receipt.result().star());
                assertEquals(expected, receipt.result().modifiers());
                assertFalse(ids.contains(receipt.result().instanceId()));
                assertNull(receipt.result().heroId());
                assertEquals(List.of(ESSENCE, STONE), receipt.spent().stream().map(ItemAmount::itemId).sorted().toList());
                var originalAttributes = supplied.getFirst().attributes();
                assertTrue(receipt.result().attributes().stream().anyMatch(target -> originalAttributes.stream()
                        .anyMatch(original -> original.type() == target.type() && target.value() > original.value())));
                assertEquals(0, jdbc.queryForObject(
                        "SELECT COUNT(*) FROM game_god_equipment_modifier WHERE equipment_id=?",
                        Integer.class, ids.getFirst()));
                assertEquals(receipt, smith.upgradeGodEquipment(player.token(), request, ids.reversed(), affixes));
                if (affixes.size() == 2) {
                    assertCode("SMITH_REQUEST_CONFLICT", () -> smith.upgradeGodEquipment(player.token(), request,
                            ids, affixes.reversed()));
                }
                template = receipt.result().templateId();
            }
            var capped = grantEquipment(player, template, 3).stream().map(GodEquipmentRepository.Item::instanceId)
                    .toList();
            assertCode("GOD_EQUIPMENT_UPGRADE_MAX_STAR", () -> smith.upgradeGodEquipment(player.token(), uuid(),
                    capped, List.of()));
        }
    }

    @Test
    void godEquipmentRejectsForeignMixedWornInvalidAffixesAndInsufficientCost() {
        var player = player(70, 0);
        var lowLevel = player(69, 0);
        var common = grantEquipment(player, COMMON, 3).stream().map(GodEquipmentRepository.Item::instanceId).toList();
        var lowLevelIds = grantEquipment(lowLevel, COMMON, 3).stream()
                .map(GodEquipmentRepository.Item::instanceId).toList();
        var rare = grantEquipment(player, RARE, 3);
        var rareIds = rare.stream().map(GodEquipmentRepository.Item::instanceId).toList();

        assertCode("GOD_EQUIPMENT_ROLE_LEVEL", () -> smith.upgradeGodEquipment(lowLevel.token(), uuid(),
                lowLevelIds, List.of()));
        assertCode("INVALID_SMITH_UPGRADE_REQUEST", () -> smith.upgradeGodEquipment(player.token(), uuid(),
                common.subList(1, 3), List.of()));
        assertCode("INVALID_SMITH_UPGRADE_REQUEST", () -> smith.upgradeGodEquipment(player.token(), uuid(),
                List.of(common.getFirst(), common.getFirst(), common.getLast()), List.of()));
        assertCode("GOD_EQUIPMENT_UPGRADE_TEMPLATE_MISMATCH", () -> smith.upgradeGodEquipment(player.token(), uuid(),
                List.of(common.getFirst(), common.getLast(), rareIds.getFirst()), List.of()));
        assertCode("GOD_EQUIPMENT_UPGRADE_MATERIAL_NOT_FOUND", () -> smith.upgradeGodEquipment(player.token(), uuid(),
                lowLevelIds, List.of()));
        assertCode("GOD_EQUIPMENT_UPGRADE_AFFIX_COUNT", () -> smith.upgradeGodEquipment(player.token(), uuid(),
                rareIds, List.of()));
        assertCode("GOD_EQUIPMENT_UPGRADE_AFFIX_INVALID", () -> smith.upgradeGodEquipment(player.token(), uuid(),
                rareIds, List.of(new AffixRef(rareIds.getFirst(), 9), new AffixRef(rareIds.getFirst(), 1))));
        var repeated = new AffixRef(rareIds.getFirst(), 1);
        assertCode("GOD_EQUIPMENT_UPGRADE_AFFIX_DUPLICATE", () -> smith.upgradeGodEquipment(player.token(), uuid(),
                rareIds, List.of(repeated, repeated)));

        var hero = uuid();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10101001,1,5)",
                hero, player.id());
        jdbc.update("UPDATE game_god_equipment SET hero_id=? WHERE id=?", hero, common.getFirst());
        assertCode("GOD_EQUIPMENT_UPGRADE_MATERIAL_WORN", () -> smith.upgradeGodEquipment(player.token(), uuid(),
                common, List.of()));
        jdbc.update("UPDATE game_god_equipment SET hero_id=NULL WHERE id=?", common.getFirst());
        inRoleTransaction(player, () -> inventory.credit(player.id(), ESSENCE, 10));
        long version = roles.revision(player.id());
        assertCode("GOD_EQUIPMENT_UPGRADE_INSUFFICIENT", () -> smith.upgradeGodEquipment(player.token(), uuid(),
                common, List.of()));
        assertEquals(10, quantity(player, ESSENCE));
        assertEquals(version, roles.revision(player.id()));
        assertEquals(6, equipment.list(player.id()).size());
    }

    @Test
    void writesRollBackTogetherAndConcurrentConsumersOnlyWinOnce() throws Exception {
        var player = player(70, 50_000);
        var spiritsForRecipe = ids(grantSpirits(player, SPIRIT, 5));
        var base = spiritsForRecipe.getFirst();
        var materials = spiritsForRecipe.subList(1, 5);
        var godIds = grantEquipment(player, RARE, 3).stream().map(GodEquipmentRepository.Item::instanceId).toList();
        var affixes = List.of(new AffixRef(godIds.getFirst(), 1), new AffixRef(godIds.getFirst(), 2));
        creditCosts(player, 20);
        long version = roles.revision(player.id());
        String spiritRequest = uuid();
        String godRequest = uuid();
        assertThrows(IllegalStateException.class, () -> new TransactionTemplate(transactions).executeWithoutResult(tx -> {
            smith.combineSpirit(player.token(), spiritRequest, base, materials, SPIRIT);
            smith.upgradeGodEquipment(player.token(), godRequest, godIds, affixes);
            throw new IllegalStateException("模拟提交前故障");
        }));
        assertEquals(version, roles.revision(player.id()));
        assertEquals(5, spiritItems(player).size());
        assertEquals(3, equipment.list(player.id()).size());
        assertEquals(20, quantity(player, ESSENCE));
        assertEquals(50_000, roles.findById(player.id()).orElseThrow().gold());
        assertEquals(0, lifetimeCombines(player));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_smith_upgrade_request WHERE role_id=?",
                Integer.class, player.id()));

        assertEquals(1, race(() -> smith.combineSpirit(player.token(), uuid(), base, materials, SPIRIT),
                "SMITH_SPIRIT_NOT_FOUND", "SMITH_SPIRIT_STALE_BASE"));
        assertEquals(1, race(() -> smith.upgradeGodEquipment(player.token(), uuid(), godIds, affixes),
                "GOD_EQUIPMENT_UPGRADE_MATERIAL_NOT_FOUND"));
        assertEquals(version + 2, roles.revision(player.id()));
        assertEquals(1, lifetimeCombines(player));
    }

    private Player player(int level, long gold) {
        var session = login.login("sm_" + uuid().replace("-", "").substring(0, 18));
        var player = new Player(session.role().id(), "Bearer " + session.session().accessToken());
        jdbc.update("UPDATE game_role SET role_level=?,gold=? WHERE id=?", level, gold, player.id());
        return player;
    }

    private List<SpiritInventoryService.Item> grantSpirits(Player player, int itemId, int count) {
        return inRoleTransaction(player, () -> spirits.grant(player.id(), itemId, count, new Random(11)));
    }

    private List<SpiritInventoryService.Item> spiritItems(Player player) {
        return inRoleTransaction(player, () -> spirits.current(player.id()).items());
    }

    private List<GodEquipmentRepository.Item> grantEquipment(Player player, int template, int count) {
        var prior = equipment.list(player.id()).stream().map(GodEquipmentRepository.Item::instanceId).toList();
        inRoleTransaction(player, () -> {
            godEquipment.grant(player.id(), template, count);
            return null;
        });
        return equipment.list(player.id()).stream().filter(item -> !prior.contains(item.instanceId())).toList();
    }

    private void creditCosts(Player player, int quantity) {
        inRoleTransaction(player, () -> {
            inventory.credit(player.id(), ESSENCE, quantity);
            return inventory.credit(player.id(), STONE, quantity);
        });
    }

    private <T> T inRoleTransaction(Player player, Supplier<T> action) {
        return new TransactionTemplate(transactions).execute(tx -> {
            roles.lock(player.id());
            return action.get();
        });
    }

    private long quantity(Player player, int itemId) {
        return inventory.find(player.id(), itemId).map(InventoryService.Item::quantity).orElse(0L);
    }

    private long lifetimeCombines(Player player) {
        return jdbc.queryForObject("""
                SELECT COALESCE(SUM(amount),0) FROM game_quest_counter WHERE role_id=? AND metric='COMBINE_RUNE'
                """, Long.class, player.id());
    }

    private static List<String> ids(List<SpiritInventoryService.Item> items) {
        return items.stream().map(SpiritInventoryService.Item::instanceId).toList();
    }

    private static int race(Runnable action, String... expectedRejection) throws Exception {
        var start = new CountDownLatch(1);
        try (var threads = Executors.newFixedThreadPool(2)) {
            var first = threads.submit(() -> attempt(start, action, expectedRejection));
            var second = threads.submit(() -> attempt(start, action, expectedRejection));
            start.countDown();
            return first.get(15, TimeUnit.SECONDS) + second.get(15, TimeUnit.SECONDS);
        }
    }

    private static int attempt(CountDownLatch start, Runnable action, String[] expectedRejection)
            throws InterruptedException {
        assertTrue(start.await(5, TimeUnit.SECONDS));
        try {
            action.run();
            return 1;
        } catch (SocketRejectedException | ResponseStatusException rejected) {
            String code = rejected instanceof SocketRejectedException socket ? socket.code()
                    : ((ResponseStatusException) rejected).getReason();
            assertTrue(List.of(expectedRejection).contains(code), code);
            return 0;
        }
    }

    private static void assertCode(String code, Runnable action) {
        var rejected = assertThrows(RuntimeException.class, action::run);
        switch (rejected) {
            case SocketRejectedException socket -> assertEquals(code, socket.code());
            case ResponseStatusException response -> assertEquals(code, response.getReason());
            default -> throw rejected;
        }
    }

    private static String uuid() {
        return UUID.randomUUID().toString();
    }
}
