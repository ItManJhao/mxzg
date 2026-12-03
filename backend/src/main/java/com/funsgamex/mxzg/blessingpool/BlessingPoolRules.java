/**
 * 从祈福工作簿投影读取配置，按原权重生成盘面、选择有效格位并无放回补充货架。
 */
package com.funsgamex.mxzg.blessingpool;

import com.funsgamex.mxzg.blessingpool.BlessingPoolData.LuckyReward;
import com.funsgamex.mxzg.blessingpool.BlessingPoolData.ProductState;
import com.funsgamex.mxzg.blessingpool.BlessingPoolData.SlotState;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.ToIntFunction;
import java.util.random.RandomGenerator;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
class BlessingPoolRules {
    enum PoolType {
        NORMAL(1, 10),
        ADVANCED(2, 30);

        final int id;
        final int minimumLevel;

        PoolType(int id, int minimumLevel) {
            this.id = id;
            this.minimumLevel = minimumLevel;
        }
    }

    record Draw(int count, Reward cost, long luckyValue) {}
    record Pool(int poolType, long refreshCost, Reward fixedReward, List<Draw> draws, List<LuckyReward> luckyRewards) {
        Draw draw(int count) {
            return draws.stream().filter(draw -> draw.count() == count).findFirst().orElseThrow();
        }

        long cycleLength() {
            return luckyRewards.getLast().threshold();
        }
    }
    record Product(int productId, int itemId, long quantity, long price, int limit, int weight) {}
    record Shop(int shopType, int size, int currencyItemId, long refreshCost, List<Product> products) {}
    record LuckyClaim(PoolType pool, LuckyReward reward) {}
    record DrawResult(List<SlotState> slots, int firstHitSlot, List<Reward> rewards) {}
    private record Candidate(int itemId, long quantity, int weight) {}
    private record Slot(int slotIndex, int rowIdx, int weight, int gainLimit, boolean rare, List<Candidate> rewards) {}
    private record Board(int poolType, int minLevel, int maxLevel, List<Slot> slots) {}
    private record Configuration(long freeCooldownSeconds, List<Pool> pools, List<Board> boards, Shop shop) {}

    private final Configuration configuration;

    /** 应用启动时核对投影结构及所有可能发放的物品 ID。 */
    BlessingPoolRules(ObjectMapper mapper, RewardGrantService grants) {
        try (var input = getClass().getResourceAsStream("/gameplay/blessing-pool-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("祈福池规则配置缺失");
            }
            configuration = mapper.readValue(input, Configuration.class);
        } catch (IOException error) {
            throw new IllegalStateException("祈福池规则读取失败", error);
        }
        validate(grants);
    }

    Pool pool(PoolType type) {
        return configuration.pools().get(type.ordinal());
    }

    Shop shop() {
        return configuration.shop();
    }

    long freeCooldownSeconds() {
        return configuration.freeCooldownSeconds();
    }

    /** 通过原全局幸运奖励编号定位池型及奖品。 */
    LuckyClaim lucky(int rewardId) {
        for (var type : PoolType.values()) {
            for (var reward : pool(type).luckyRewards()) {
                if (reward.rewardId() == rewardId) {
                    return new LuckyClaim(type, reward);
                }
            }
        }
        return null;
    }

    /** 按角色当前等级选整盘，再为八格独立抽取候选奖品。 */
    List<SlotState> board(PoolType type, int level, RandomGenerator random) {
        var source = configuration.boards().stream()
                .filter(board -> board.poolType() == type.id && level >= board.minLevel() && level <= board.maxLevel())
                .findFirst().orElseThrow(() -> new IllegalStateException("角色等级没有对应的祈福盘面：" + level));
        return source.slots().stream().map(slot -> {
            var item = pick(slot.rewards(), Candidate::weight, random);
            return new SlotState(slot.slotIndex(), slot.rowIdx(), item.itemId(), item.quantity(), slot.weight(),
                    slot.gainLimit(), 0, slot.rare());
        }).toList();
    }

    /** 逐次更新可抽位置，十连后续掷点立即排除已经抽空的有限格。 */
    DrawResult draw(List<SlotState> current, Pool pool, int count, RandomGenerator random) {
        var slots = new ArrayList<>(current);
        var rewards = new ArrayList<Reward>(count + 1);
        var fixed = pool.fixedReward();
        rewards.add(new Reward(fixed.itemId(), Math.multiplyExact(fixed.quantity(), count)));
        int firstHit = 0;
        for (int index = 0; index < count; index++) {
            var available = slots.stream().filter(SlotState::available).toList();
            var hit = pick(available, SlotState::weight, random);
            slots.set(hit.slotIndex() - 1, hit.hit());
            rewards.add(new Reward(hit.itemId(), hit.quantity()));
            if (index == 0) {
                firstHit = hit.slotIndex();
            }
        }
        return new DrawResult(List.copyOf(slots), firstHit, List.copyOf(rewards));
    }

    /** 按剩余商品权重无放回抽取货架。货架价格随格位保存。 */
    List<ProductState> shelf(RandomGenerator random) {
        var candidates = new ArrayList<>(shop().products());
        var shelf = new ArrayList<ProductState>(shop().size());
        for (int index = 0; index < shop().size(); index++) {
            var product = pick(candidates, Product::weight, random);
            candidates.remove(product);
            shelf.add(new ProductState(product.productId(), product.itemId(), product.quantity(), product.price(),
                    0, product.limit()));
        }
        return List.copyOf(shelf);
    }

    /** 在正权重和内选取整数，使用半开区间避免百分比取整和尾项偏置。 */
    private static <T> T pick(List<T> candidates, ToIntFunction<T> weight, RandomGenerator random) {
        long total = candidates.stream().mapToLong(weight::applyAsInt).sum();
        long offset = random.nextLong(total);
        for (var candidate : candidates) {
            offset -= weight.applyAsInt(candidate);
            if (offset < 0) {
                return candidate;
            }
        }
        throw new IllegalStateException("祈福加权配置无有效结果");
    }

    /** 拒绝配置外的行结构与不支持的奖励，避免在玩家操作后才发现坏配置。 */
    private void validate(RewardGrantService grants) {
        var shop = shop();
        if (configuration.pools().size() != PoolType.values().length || configuration.boards().size() != 5
                || freeCooldownSeconds() <= 0 || shop.shopType() != 100200 || shop.size() != 8
                || shop.products().size() != 23 || shop.refreshCost() <= 0 || shop.currencyItemId() != 900703) {
            throw new IllegalStateException("祈福配置目录无效");
        }
        Set<Integer> items = new HashSet<>();
        for (var type : PoolType.values()) {
            var pool = pool(type);
            if (pool.poolType() != type.id || pool.refreshCost() <= 0 || pool.fixedReward().quantity() <= 0
                    || pool.fixedReward().itemId() != shop.currencyItemId() || pool.luckyRewards().size() != 5
                    || pool.draws().size() != 2 || pool.draws().getFirst().count() != 1 || pool.draws().getLast().count() != 10
                    || pool.draws().stream().anyMatch(draw -> draw.cost().itemId() != 900700 + type.id
                    || draw.cost().quantity() <= 0 || draw.luckyValue() <= 0)) {
                throw new IllegalStateException("祈福池配置无效：" + type.id);
            }
            items.add(pool.fixedReward().itemId());
            pool.luckyRewards().stream().flatMap(row -> row.items().stream()).map(Reward::itemId).forEach(items::add);
        }
        for (var board : configuration.boards()) {
            if (board.slots().size() != 8) {
                throw new IllegalStateException("祈福盘面格数无效");
            }
            for (int index = 0; index < board.slots().size(); index++) {
                var slot = board.slots().get(index);
                if (slot.slotIndex() != index + 1 || slot.weight() <= 0 || slot.gainLimit() != (index + 1) % 2
                        || slot.rewards().isEmpty()
                        || slot.rewards().stream().anyMatch(row -> row.weight() <= 0 || row.quantity() <= 0)) {
                    throw new IllegalStateException("祈福格位配置无效：" + slot.rowIdx());
                }
                slot.rewards().stream().map(Candidate::itemId).forEach(items::add);
            }
        }
        Set<Integer> products = new HashSet<>();
        for (var product : shop.products()) {
            if (!products.add(product.productId()) || product.weight() <= 0
                    || product.quantity() <= 0 || product.price() <= 0 || product.limit() != 1) {
                throw new IllegalStateException("祈福货架商品配置无效：" + product.productId());
            }
            items.add(product.itemId());
        }
        grants.requireSupported(items);
    }
}
