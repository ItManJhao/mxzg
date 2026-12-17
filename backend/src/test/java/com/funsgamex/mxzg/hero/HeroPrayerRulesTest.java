/** 以整数落点穷举祈愿奖组，再在独立 H2 角色上逐个验证碎片入包与五星合成。 */
package com.funsgamex.mxzg.hero;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.time.GameClock;
import java.util.Arrays;
import java.util.HashMap;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.random.RandomGenerator;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:hero_prayer_rules;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class HeroPrayerRulesTest {
    // 与原 rewardgroup 162–187 行逐条对应，保留水池同一碎片的两个区间和一个零权条目。
    private static final int[][] ITEMS = {
        {20105006, 20105009, 20105010, 20105013, 20105014, 20105015, 20105018, 20105019},
        {20205006, 20205007, 20205008, 20205009, 20205010, 20205010, 20204013, 20205014, 20205018},
        {20305006, 20305009, 20305010, 20305011, 20305013, 20305015, 20305018, 20305019, 20305021}
    };
    private static final int[][] WEIGHTS = {
        {50, 35, 50, 50, 35, 35, 50, 50},
        {50, 50, 35, 35, 50, 1, 50, 0, 50},
        {50, 35, 35, 50, 50, 5, 50, 50, 50}
    };

    @Autowired private HeroPrayerRules rules;
    @Autowired private DevelopmentLoginService login;
    @Autowired private HeroFragmentCombineService fragments;
    @Autowired private InventoryService inventory;
    @Autowired private RewardGrantService grants;
    @Autowired private PlatformTransactionManager transactions;
    @Autowired private GameClock clock;

    private record Ticket(int total, int value) implements RandomGenerator {
        @Override
        public int nextInt(int bound) {
            assertEquals(total, bound);
            return value;
        }

        @Override
        public long nextLong() {
            throw new AssertionError("应在奖组分母内取一次有界整数");
        }
    }

    @Test
    void all1051TicketsKeepSourceWeights() {
        assertEquals(30, rules.cost());
        assertEquals(30, rules.durationDays());
        int[] totals = {355, 321, 375};
        var hits = new HashMap<Integer, Integer>();
        for (int i = 0; i < ITEMS.length; i++) {
            int ticket = 0;
            for (int j = 0; j < ITEMS[i].length; j++) {
                for (int n = 0; n < WEIGHTS[i][j]; n++) {
                    int item = rules.draw(i + 1, new Ticket(totals[i], ticket++));
                    assertEquals(ITEMS[i][j], item);
                    hits.merge(item, 1, Integer::sum);
                }
            }
            assertEquals(totals[i], ticket);
        }
        assertEquals(51, hits.get(20205010));
        assertFalse(hits.containsKey(20205014));
        assertEquals(24, hits.size());
        for (int invalid : new int[] {0, 4, 5}) {
            assertThrows(IllegalArgumentException.class, () -> rules.draw(invalid));
        }
    }

    /** 包括不会被抽中的零权重碎片。20204013 真实产出 10204013，初星取模板的 5。 */
    @Test
    void all25FragmentsGrantAndCombineAtLevelOne() {
        var player = login.login("prayer_pool_" + UUID.randomUUID().toString().substring(0, 12));
        var role = player.role().id();
        var token = "Bearer " + player.session().accessToken();
        var plan = Arrays.stream(ITEMS).flatMapToInt(Arrays::stream).distinct()
                .mapToObj(id -> new RewardGrantService.Reward(id, 50)).toList();
        assertEquals(25, plan.size());
        new TransactionTemplate(transactions).executeWithoutResult(tx ->
                grants.grant(role, plan, new RewardGrantService.Context(clock.epochSeconds(), 0),
                        ThreadLocalRandom.current()));
        for (var reward : plan) {
            int item = reward.itemId();
            assertEquals(50, inventory.find(role, item).orElseThrow().quantity());
            var receipt = fragments.combine(token,
                    new HeroFragmentCombineService.Request(UUID.randomUUID().toString(), item, 1));
            assertEquals(50, receipt.costQuantity());
            assertEquals(0L, inventory.find(role, item).map(InventoryService.Item::quantity).orElse(0L));
            assertEquals(1, receipt.actual().heroes().size());
            var hero = receipt.actual().heroes().getFirst();
            assertEquals(item - 10_000_000, hero.templateId());
            assertEquals(5, hero.star());
        }
    }
}
