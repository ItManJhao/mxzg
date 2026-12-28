/** 对服务端实际读取的圣龙规则做全域核对，覆盖升级索引、叠加消耗和鉴定保底。 */
package com.funsgamex.mxzg.dragon;

import static org.junit.jupiter.api.Assertions.*;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

class DragonRulesTest {
    /** 同等级升阶单独消耗，末阶不再收费。 */
    @Test
    void allGrowthRowsHaveSourceCostsAndStageBoundaries() {
        assertNull(DragonRules.level(0));
        assertNull(DragonRules.level(218));
        int gold = 0;
        int scales = 0;
        int hearts = 0;
        for (int index = 1; index <= 217; index++) {
            var row = DragonRules.level(index);
            assertEquals(index, row.index());
            assertEquals(74569 + row.relicUnlock(), row.nameKey());
            assertEquals(index - row.stage(), row.level());
            assertEquals(Math.min(4, row.stage() + 1), row.relicUnlock());
            assertEquals(Set.of(220, 224, 223, 101), row.ability().keySet());
            var costs = row.costs();
            gold += costs.getOrDefault(900001, 0);
            scales += costs.getOrDefault(902001, 0);
            hearts += costs.getOrDefault(902002, 0);
            if (index == 217) {
                assertEquals(210, row.level());
                assertTrue(costs.isEmpty());
            } else {
                var next = DragonRules.level(index + 1);
                assertEquals(row.level() + (costs.containsKey(902002) ? 0 : 1), next.level());
            }
        }
        assertEquals(236_100_000, gold);
        assertEquals(13_095, scales);
        assertEquals(430, hearts);
        assertThrows(UnsupportedOperationException.class, () -> DragonRules.level(1).costs().clear());
    }

    /** 鉴定只产一星，升星另扣同类一星副本，五档均要能按 ID 找回原种及技能。 */
    @Test
    void allFifteenFamiliesResolveAndUpgradeWithSeparateMaterialCosts() {
        var firstStars = new HashSet<Integer>();
        for (int group : List.of(1101, 1102, 1103)) {
            for (var reward : DragonRules.rewards(group)) {
                assertEquals(1000, reward.weight());
                assertTrue(firstStars.add(reward.itemId()));
                assertEquals(group - 1100, DragonRules.relic(reward.itemId()).rare());
            }
        }
        assertEquals(15, firstStars.size());
        for (int kind = 1; kind <= 15; kind++) {
            int base = 2011000 + kind;
            assertTrue(firstStars.contains(base));
            for (int star = 1; star <= 5; star++) {
                var row = DragonRules.relic(base + (star - 1) * 1000);
                assertEquals(kind, row.kind());
                assertEquals(base, row.iconId());
                assertEquals(74576 + kind, row.featureKey());
                assertEquals(star, row.star());
                assertEquals(400000001 + kind * 10000, row.skill());
                assertEquals(star == 5 ? 0 : row.id() + 1000, row.next());
                assertEquals(star == 5 ? Map.of() : Map.of(base, star,
                        902001, List.of(10, 38, 115, 355).get(star - 1)), row.costs());
                assertTrue(row.sell() > 0);
            }
        }
    }

    /** CNY 分、免费与付费加速道具、三档权重和隐藏日商需同源。 */
    @Test
    void roomThresholdsAndPoolsUseCurrentRegionAndSourceWeights() {
        var recharge = List.of(0L, 499L, 3000L, 15000L, 30000L, 0L);
        for (int i = 1; i <= 6; i++) {
            assertEquals(new DragonRules.Room(i, 8 + 2 * i, i == 6 ? 0 : i, recharge.get(i - 1)), DragonRules.room(i));
        }
        var guaranteed = List.of(new DragonRules.Chance(1101, 100, 50, 130),
                new DragonRules.Chance(1101, 300, 17, 40), new DragonRules.Chance(1101, 800, 3, 10));
        for (int tier = 1; tier <= 3; tier++) {
            var chances = DragonRules.chances(tier);
            assertEquals(10_000, chances.stream().mapToInt(DragonRules.Chance::weight).sum());
            assertEquals(guaranteed.get(tier - 1), chances.getFirst());
            assertEquals(1, DragonRules.remains(902020 + tier).type());
            var speed = DragonRules.remains(902010 + tier);
            assertEquals(2, speed.type());
            assertEquals(List.of(20, 100, 200).get(tier - 1), speed.price());
        }
        assertEquals(new DragonRules.Shop(902021, 1_800_000, 12), DragonRules.shop());
        assertThrows(UnsupportedOperationException.class, () -> DragonRules.chances(1).clear());
    }
}
