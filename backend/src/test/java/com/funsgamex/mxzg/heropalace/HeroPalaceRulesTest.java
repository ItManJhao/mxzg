/**
 * 英雄殿堂启动专项。直接加载随包规则、奖励物品与个人装饰表，单独篡改内存副本验证拒绝启动。
 * 不连接角色数据库，实际领奖、扣券和佩戴由服务集成测试覆盖。
 */
package com.funsgamex.mxzg.heropalace;

import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.role.RoleDecorationRules;
import java.io.IOException;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class HeroPalaceRulesTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final RewardGrantService GRANTS = new RewardGrantService(
            null, null, null, null, null, null, null, null, MAPPER);
    private static final RoleDecorationRules DECORATIONS = new RoleDecorationRules(MAPPER);

    /** 按源表逐一核对公告、名次与奖品方向，确保榜首和第三名不会发反。 */
    @Test
    void matchesAllBoardsAndPermanentTickets() {
        var rules = new HeroPalaceRules(MAPPER, GRANTS, DECORATIONS);
        assertEquals(20, rules.requiredLevel());
        assertEquals(new Reward(900001, 30_000), rules.worshipReward());
        int[][] byRank = {
                {1005014, 1005015, 1005016}, {1005017, 1005018, 1005019},
                {1005020, 1005021, 1005022}, {1005023, 1005024, 1005025},
                {1005026, 1005027, 1005028}, {1005029, 1005030, 1005031}
        };
        for (int type = 1; type <= 6; type++) {
            assertEquals(180 + type, rules.noticeId(type));
            for (int rank = 1; rank <= 3; rank++) {
                assertEquals(new Reward(byRank[type - 1][rank - 1], 1), rules.reward(type, rank));
            }
        }
        assertThrows(IllegalArgumentException.class, () -> rules.noticeId(0));
        assertThrows(IllegalArgumentException.class, () -> rules.reward(7, 1));
        assertThrows(IllegalArgumentException.class, () -> rules.reward(1, 0));
        assertThrows(IllegalArgumentException.class, () -> rules.reward(6, 4));
    }

    /** 越级、错误入榜条件、错榜公告或少榜均不可静默上线。 */
    @Test
    void rejectsGateBoardAndAnnouncementDrift() throws IOException {
        reject("", row -> row.put("requiredLevel", 19));
        reject("", row -> ((ArrayNode) row.get("palaces")).remove(5));
        reject("/palaces/1", row -> row.put("palaceType", 1));
        reject("/palaces/1", row -> row.put("noticeId", 181));
        reject("/palaces/2", row -> row.put("element", 4));
        reject("/palaces/3", row -> row.put("requiredStar", 11));
        reject("/palaces/5", row -> row.put("heroCount", 5));
        reject("/palaces/5", row -> row.remove("element"));
    }

    /** 同样受发奖系统支持的其他物品也不能顶替膜拜金币或对应名次的框券。 */
    @Test
    void rejectsDuplicateRanksWrongRewardsAndUnusableTickets() throws IOException {
        reject("/worshipReward", row -> row.put("itemId", 900002));
        reject("/worshipReward", row -> row.put("quantity", 30_001));
        reject("/palaces/0", row -> ((ArrayNode) row.get("rewards")).remove(2));
        reject("/palaces/1/rewards/1", row -> row.put("rankNo", 1));
        reject("/palaces/2/rewards/1", row -> row.put("quantity", 2));
        reject("/palaces/5/rewards/2", row -> row.put("itemId", 1005030));
        assertThrows(IllegalStateException.class, () -> DECORATIONS.requirePermanentBorderTicket(14, 1005015));
        assertThrows(IllegalStateException.class, () -> DECORATIONS.requirePermanentBorderTicket(0, 1005014));
        assertThrows(IllegalStateException.class, () -> DECORATIONS.requirePermanentBorderTicket(-1, 1005014));
    }

    /** 每次只改一个配置点，以免其他坏值先抛错而掩盖漏检。 */
    private static void reject(String path, Consumer<ObjectNode> mutate) throws IOException {
        var source = new ClassPathResource("gameplay/hero-palace-rules.json");
        var root = MAPPER.readTree(source.getContentAsByteArray());
        mutate.accept((ObjectNode) root.at(path));
        var corrupt = new ByteArrayResource(MAPPER.writeValueAsBytes(root));
        assertThrows(IllegalStateException.class, () -> new HeroPalaceRules(MAPPER, GRANTS, DECORATIONS, corrupt));
    }
}
