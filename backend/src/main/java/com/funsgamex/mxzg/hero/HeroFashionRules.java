/** 皮肤有效定义、整行属性和两档沙盒报价。导表与启动双重核对，未开放券不进入索引。 */
package com.funsgamex.mxzg.hero;

import java.io.IOException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
public class HeroFashionRules {
    static final int FRAGMENT = 906201;
    static final int MAX_LEVEL = 10;
    private static final Map<Integer, List<Integer>> RELEASED = Map.of(
            30101001, List.of(10105008, 906202, 906203), 30305001, List.of(10305007, 906211, 906212),
            30201211, List.of(10205021, 906231, 906232), 30205221, List.of(10205022, 906291, 906292));

    private record Config(int minimumLevel, int minimumDay, int fragmentId, List<Definition> fashions,
                          List<Shop> shops) {}
    private record Definition(int fashionId, int templateId, int nameKey, int descriptionKey, int skill,
                              List<Ticket> tickets, List<Level> levels) {}
    private record Ticket(int itemId, int seconds, int fragments) {}
    private record Level(int level, int cost, Map<Integer, Integer> attributes) {}
    record Voucher(int fashionId, int templateId, int seconds, int fragments) {}
    public record Shop(int fashionId, int productId, int itemId, int diamonds, int priceCents, int element, int order) {}

    private final Map<Integer, Definition> definitions = new HashMap<>();
    private final Map<Integer, Voucher> vouchers = new HashMap<>();
    private final Config config;

    /** 只装配完整的四款、八券、四十四档。属性包含 0 级，不能按购买的等级数累加。 */
    HeroFashionRules(ObjectMapper mapper) {
        try (var file = getClass().getResourceAsStream("/gameplay/hero-fashion-rules.json")) {
            require(file != null);
            config = mapper.readValue(file, Config.class);
        } catch (IOException error) {
            throw new IllegalStateException("英雄皮肤配置读取失败", error);
        }
        require(config.minimumLevel() == 24 && config.minimumDay() == 8 && config.fragmentId() == FRAGMENT);
        for (var fashion : config.fashions()) {
            register(fashion);
        }
        require(definitions.keySet().equals(RELEASED.keySet()) && vouchers.size() == 8);
        require(config.shops().size() == 2);
        requireShop(30201211, 3303, 906231);
        requireShop(30305001, 3308, 906211);
    }

    private void register(Definition fashion) {
        int id = fashion.fashionId();
        var expected = RELEASED.get(id);
        require(expected != null && definitions.put(id, fashion) == null && fashion.skill() == 0
                && fashion.nameKey() > 0 && fashion.descriptionKey() > 0 && fashion.templateId() == expected.get(0)
                && fashion.tickets().size() == 2 && fashion.levels().size() == MAX_LEVEL + 1);
        for (int i = 0; i < 2; i++) {
            var ticket = fashion.tickets().get(i);
            require(ticket.itemId() == expected.get(i + 1) && ticket.seconds() == i * 604800
                    && ticket.fragments() == (i == 0 ? 48 : 10));
            vouchers.put(ticket.itemId(), new Voucher(id, fashion.templateId(), ticket.seconds(), ticket.fragments()));
        }
        var keys = Set.of(101, 102, 201, id == 30201211 ? 207 : 208);
        for (int i = 0; i <= MAX_LEVEL; i++) {
            var row = fashion.levels().get(i);
            require(row.level() == i && row.cost() == (i == MAX_LEVEL ? 0 : 10 + i * 2)
                    && row.attributes().keySet().equals(keys)
                    && row.attributes().values().stream().allMatch(x -> x > 0 && x <= 10000));
        }
    }

    private void requireShop(int id, int productId, int itemId) {
        var row = shop(id);
        require(row != null && row.productId() == productId && row.itemId() == itemId
                && row.priceCents() == 4999 && row.diamonds() == 2880);
    }

    private static void require(boolean valid) {
        if (!valid) {
            throw new IllegalStateException("英雄皮肤生效表或商店档位不匹配");
        }
    }

    /** 通用发奖只允许本次已开放的两类激活券，不能按物品大类放行旧券。 */
    public static boolean supportsTicket(int itemId) {
        return RELEASED.values().stream().anyMatch(row -> row.get(1) == itemId || row.get(2) == itemId);
    }

    Voucher voucher(int itemId) {
        return vouchers.get(itemId);
    }

    int template(int fashionId) {
        var row = definitions.get(fashionId);
        return row == null ? 0 : row.templateId();
    }

    int cost(int fashionId, int level) {
        return definitions.get(fashionId).levels().get(level).cost();
    }

    /** 名册计算只读取当前等级的四项属性。 */
    public Map<Integer, Integer> attributes(int fashionId, int level) {
        return Map.copyOf(definitions.get(fashionId).levels().get(level).attributes());
    }

    public int minimumLevel() { return config.minimumLevel(); }

    public int minimumDay() { return config.minimumDay(); }

    public List<Shop> shops() { return List.copyOf(config.shops()); }

    /** 只有两款具有永久店报价，其余有效外观返回空。 */
    public Shop shop(int fashionId) {
        return config.shops().stream().filter(row -> row.fashionId() == fashionId).findFirst().orElse(null);
    }
}
