/**
 * 通过正式装载入口核对留存活动全量奖励、签到双列与实付单位。仅执行内存发奖预检，不读写角色。
 */
package com.funsgamex.mxzg.commerce.retention;

import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.time.YearMonth;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

class RetentionRulesTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();

    /** 使用真实物品配置和数量上限，核对七登、签到与双轨去重后的全部 ID。 */
    @Test
    void checksEveryPlanIncludingUnreachableDaysInShortMonths() {
        var grants = spy(grants());
        var rules = new RetentionRules(MAPPER, grants);
        int plans = 7 + 12 * 31 * 2 + 15 * 2;
        verify(grants, times(plans)).requireSupported(anyList());
        verify(grants, times(plans)).requireSupportedPlan(anyList());
        assertEquals(7, rules.level("SEVEN_DAY_LOGIN"));
        assertEquals(6, rules.level("MONTHLY_SIGN_IN"));
        assertEquals(6, rules.level("RECHARGE_DAYS_LOW"));
        assertEquals(13, rules.level("RECHARGE_DAYS_HIGH"));
        assertEquals(99L, rules.threshold("RECHARGE_DAYS_LOW"));
        assertEquals(1499L, rules.threshold("RECHARGE_DAYS_HIGH"));

        var login = new HashSet<Integer>();
        var recharge = new HashSet<Integer>();
        var sign = new HashSet<Integer>();
        YearMonth january = YearMonth.of(2026, 1);
        for (int day = 1; day <= 7; day++) {
            collect(login, rules.rewards("SEVEN_DAY_LOGIN", day, january, false));
        }
        for (int day = 1; day <= 15; day++) {
            collect(recharge, rules.rewards("RECHARGE_DAYS_LOW", day, january, false));
            collect(recharge, rules.rewards("RECHARGE_DAYS_HIGH", day, january, false));
        }
        for (int month = 1; month <= 12; month++) {
            YearMonth period = YearMonth.of(2026, month);
            for (int day = 1; day <= 31; day++) {
                collect(sign, rules.rewards("MONTHLY_SIGN_IN", day, period, false));
                collect(sign, rules.rewards("MONTHLY_SIGN_IN", day, period, true));
            }
        }
        assertEquals(15, login.size());
        assertEquals(13, sign.size());
        assertEquals(11, recharge.size());
        assertEquals(new Reward(900001, 200000), rules.rewards("RECHARGE_DAYS_LOW", 1, january, false).getFirst());
        assertEquals(new Reward(900001, 220000), rules.rewards("RECHARGE_DAYS_HIGH", 1, january, false).getFirst());
    }

    /** 服务端 sign.xlsx 的常规月会在九月更换碎片，开服月第 22、27 格为光、暗系碎片。 */
    @Test
    void usesAuthoritativeMonthAndColumn() {
        var rules = new RetentionRules(MAPPER, grants());
        for (int month = 1; month <= 12; month++) {
            YearMonth period = YearMonth.of(2026, month);
            for (int day : List.of(7, 12, 17, 22, 27)) {
                assertEquals(List.of(new Reward(month <= 8 ? 20205022 : 20305015, 10)),
                        rules.rewards("MONTHLY_SIGN_IN", day, period, false));
                Reward opening = switch (day) {
                    case 22 -> new Reward(20405000, 20);
                    case 27 -> new Reward(20505000, 20);
                    default -> new Reward(20005000, 10);
                };
                assertEquals(List.of(opening), rules.rewards("MONTHLY_SIGN_IN", day, period, true));
            }
        }
    }

    /** 错误币种单位、未支持物品及最后一个单元格的错误数量均应拦截。 */
    @Test
    void rejectsInvalidThresholdAndUnsupportedPlansAtStartup() throws IOException {
        var source = readConfig();
        ((ObjectNode) source.path("thresholdMinor")).put("RECHARGE_DAYS_LOW", 9900);
        assertRejected(source, "人民币分");

        source = readConfig();
        ((ObjectNode) source.path("sevenDayLogin").get(0).path("rewards").get(0)).put("itemId", 99999999);
        assertRejected(source, "七登第 1 天");

        source = readConfig();
        var last = (ObjectNode) source.path("monthlySignIn").get(11).path("days").get(30).path("opening").get(0);
        last.put("quantity", 0);
        assertRejected(source, "12 月签到第 31 档开服月");
    }

    private static void collect(Set<Integer> ids, List<Reward> rewards) {
        rewards.forEach(reward -> ids.add(reward.itemId()));
    }

    private static RewardGrantService grants() {
        return new RewardGrantService(null, null, null, null, null, null, null, null, MAPPER);
    }

    private static ObjectNode readConfig() throws IOException {
        try (var input = new ClassPathResource("gameplay/commerce-retention-rules.json").getInputStream()) {
            return (ObjectNode) MAPPER.readTree(input);
        }
    }

    private static void assertRejected(ObjectNode source, String expected) {
        var resource = new ByteArrayResource(MAPPER.writeValueAsBytes(source));
        var failure = assertThrows(IllegalStateException.class, () -> new RetentionRules(MAPPER, grants(), resource));
        assertTrue(failure.getMessage().contains(expected), failure.getMessage());
    }
}
