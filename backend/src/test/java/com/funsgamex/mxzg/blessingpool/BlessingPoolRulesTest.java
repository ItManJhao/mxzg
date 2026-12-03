/**
 * 使用生效工作簿投影和可控权重掷点验证祈福盘面、互斥、费用、幸运档与货架。
 */
package com.funsgamex.mxzg.blessingpool;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

import com.funsgamex.mxzg.blessingpool.BlessingPoolData.LuckyReward;
import com.funsgamex.mxzg.blessingpool.BlessingPoolData.ProductState;
import com.funsgamex.mxzg.blessingpool.BlessingPoolData.SlotState;
import com.funsgamex.mxzg.blessingpool.BlessingPoolRules.PoolType;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.util.List;
import java.util.function.LongUnaryOperator;
import java.util.random.RandomGenerator;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class BlessingPoolRulesTest {
    private final BlessingPoolRules rules = new BlessingPoolRules(JsonMapper.builder().build(),
            mock(RewardGrantService.class));

    /** 五种闭区间各读八个连续源行，候选掷点独立于格位权重。 */
    @Test
    void selectsExactLevelBandsAndUsesCandidateWeights() {
        assertBand(PoolType.NORMAL, 1, 1, 10);
        assertBand(PoolType.NORMAL, 29, 1, 10);
        assertBand(PoolType.NORMAL, 30, 9, 15);
        assertBand(PoolType.NORMAL, 49, 9, 15);
        assertBand(PoolType.NORMAL, 50, 17, 15);
        assertBand(PoolType.NORMAL, 999, 17, 15);
        assertBand(PoolType.ADVANCED, 1, 25, 13);
        assertBand(PoolType.ADVANCED, 49, 25, 13);
        assertBand(PoolType.ADVANCED, 50, 33, 10);
        assertBand(PoolType.ADVANCED, 999, 33, 10);
        var first = rules.board(PoolType.NORMAL, 10, roll(bound -> 499 % bound)).getFirst();
        var second = rules.board(PoolType.NORMAL, 10, roll(bound -> 500 % bound)).getFirst();
        assertEquals(new Reward(20004000, 30), new Reward(first.itemId(), first.quantity()));
        assertEquals(new Reward(20404000, 30), new Reward(second.itemId(), second.quantity()));
    }

    /** 首格只能命中一次，随后最小权重掷点会连续九次命中不限次的第二格。 */
    @Test
    void tenDrawRemovesExhaustedOddSlotAndKeepsTheSameBoard() {
        var normal = rules.pool(PoolType.NORMAL);
        var board = rules.board(PoolType.NORMAL, 10, roll(bound -> 0));
        var drawn = rules.draw(board, normal, 10, roll(bound -> 0));
        assertEquals(1, drawn.firstHitSlot());
        assertEquals(List.of(1, 9, 0, 0, 0, 0, 0, 0), drawn.slots().stream().map(SlotState::drawnCount).toList());
        assertEquals(board.stream().map(SlotState::itemId).toList(),
                drawn.slots().stream().map(SlotState::itemId).toList());
        assertEquals(0, board.getFirst().drawnCount());
        assertEquals(new Reward(900703, 100), drawn.rewards().getFirst());
        assertEquals(11, drawn.rewards().size());
        var tail = rules.draw(drawn.slots(), normal, 1, roll(bound -> bound - 1));
        assertEquals(8, tail.firstHitSlot());
        assertEquals(new Reward(900703, 10), tail.rewards().getFirst());
    }

    /** 抽价、固定产出、幸运档和无放回商品配置均取生成物。 */
    @Test
    void readsBothPoolPricesLuckAndTwentyThreeWeightedShopOffers() {
        var normal = rules.pool(PoolType.NORMAL);
        var advanced = rules.pool(PoolType.ADVANCED);
        assertEquals(new Reward(900701, 1), normal.draw(1).cost());
        assertEquals(new Reward(900701, 8), normal.draw(10).cost());
        assertEquals(new Reward(900702, 1), advanced.draw(1).cost());
        assertEquals(new Reward(900702, 10), advanced.draw(10).cost());
        for (var pool : List.of(normal, advanced)) {
            assertEquals(10, pool.draw(1).luckyValue());
            assertEquals(100, pool.draw(10).luckyValue());
            assertEquals(new Reward(900703, 10), pool.fixedReward());
            assertEquals(30, pool.refreshCost());
            assertEquals(List.of(100L, 300L, 500L, 700L, 1000L),
                    pool.luckyRewards().stream().map(LuckyReward::threshold).toList());
        }
        assertEquals(PoolType.NORMAL, rules.lucky(5).pool());
        assertEquals(PoolType.ADVANCED, rules.lucky(6).pool());
        assertNull(rules.lucky(11));
        assertEquals(10_800, rules.freeCooldownSeconds());
        assertEquals(100200, rules.shop().shopType());
        assertEquals(900703, rules.shop().currencyItemId());
        assertEquals(50, rules.shop().refreshCost());
        assertEquals(23, rules.shop().products().size());
        assertEquals(List.of(1, 2, 3, 4, 5, 6, 7, 8),
                rules.shelf(roll(bound -> 0)).stream().map(ProductState::productId).toList());
        assertEquals(List.of(23, 22, 21, 20, 19, 18, 17, 16),
                rules.shelf(roll(bound -> bound - 1)).stream().map(ProductState::productId).toList());
    }

    /** 核对同一个等级档的盘面位置、源行和稀有标记。 */
    private void assertBand(PoolType pool, int level, int firstRow, int weight) {
        var slots = rules.board(pool, level, roll(bound -> 0));
        assertEquals(8, slots.size());
        assertEquals(weight, slots.getFirst().weight());
        assertTrue(slots.getFirst().rare());
        for (int slot = 0; slot < slots.size(); slot++) {
            assertEquals(slot + 1, slots.get(slot).slotIndex());
            assertEquals(firstRow + slot, slots.get(slot).rowIdx());
            assertEquals((slot + 1) % 2, slots.get(slot).gainLimit());
        }
    }

    /** 让每次抽样直接使用指定的半开区间内偏移。 */
    private static RandomGenerator roll(LongUnaryOperator bounded) {
        return new RandomGenerator() {
            @Override
            public long nextLong() {
                return 0;
            }

            @Override
            public long nextLong(long bound) {
                return bounded.applyAsLong(bound);
            }
        };
    }
}
