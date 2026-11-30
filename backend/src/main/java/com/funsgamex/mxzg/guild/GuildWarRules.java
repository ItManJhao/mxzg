/**
 * 公会战开服条件、上海时间赛程与匹配常量。
 * 由匹配事务和玩家只读状态共用，未来布阵也以这里的阶段边界为准。
 */
package com.funsgamex.mxzg.guild;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Set;

final class GuildWarRules {
    /** 原配置要求同公会有五名近期活跃成员进入优先匹配。 */
    static final int MINIMUM_ACTIVE_MEMBERS = 5;
    /** 在匹配时刻严格比近三天阈值更新的有效活动才计数。 */
    static final long ACTIVE_SECONDS = 3 * 24 * 60 * 60;
    /** 活动自然日、开服和成员准备时间统一在上海时区计算。 */
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    /** 原策划在周二、四、六零点自动匹配。 */
    private static final Set<DayOfWeek> MATCH_DAYS = Set.of(
            DayOfWeek.TUESDAY, DayOfWeek.THURSDAY, DayOfWeek.SATURDAY);

    /** 当前时间对应的活动阶段。 */
    enum Stage { LOCKED, REST, PREPARE, ADJUST, FIGHTING }

    /** stageEnd 为下一次状态变更的 Unix 秒，未知时为零；非活动日没有本轮键。 */
    record Window(Stage stage, long roundStart, long stageEnd) {}

    /** 静态赛程从可信区服时间计算，无需实例。 */
    private GuildWarRules() {}

    /** 缺失或无效的区服开服时间不参与匹配。 */
    static long eligibleAt(Long openedAt) {
        return openedAt == null || openedAt <= 0 ? 0 : midnight(toDate(openedAt).plusDays(3));
    }

    /** 返回活动开始后的当日阶段以及阶段截止，休赛显示下一场匹配时间。 */
    static Window window(long now, long eligibleAt) {
        if (eligibleAt == 0 || now < eligibleAt) {
            return new Window(Stage.LOCKED, 0, eligibleAt);
        }
        return window(now);
    }

    /** 返回全服日历所处的阶段，组队前另行过滤未开放区服。 */
    static Window window(long now) {
        LocalDate today = toDate(now);
        if (!MATCH_DAYS.contains(today.getDayOfWeek())) {
            return new Window(Stage.REST, 0, nextMatch(today));
        }
        long start = midnight(today);
        long prepareEnd = today.atTime(19, 0).atZone(ZONE).toEpochSecond();
        long adjustEnd = today.atTime(20, 0).atZone(ZONE).toEpochSecond();
        if (now < prepareEnd) {
            return new Window(Stage.PREPARE, start, prepareEnd);
        }
        if (now < adjustEnd) {
            return new Window(Stage.ADJUST, start, adjustEnd);
        }
        return new Window(Stage.FIGHTING, start, midnight(today.plusDays(1)));
    }

    /** 返回自然日之后的第一个活动日零点，作为休赛地图的倒计时终点。 */
    private static long nextMatch(LocalDate today) {
        LocalDate next = today.plusDays(1);
        while (!MATCH_DAYS.contains(next.getDayOfWeek())) {
            next = next.plusDays(1);
        }
        return midnight(next);
    }

    /** 从服务端秒数取得上海日历日期。 */
    private static LocalDate toDate(long seconds) {
        return Instant.ofEpochSecond(seconds).atZone(ZONE).toLocalDate();
    }

    /** 将上海自然日零点转为 Unix 秒。 */
    private static long midnight(LocalDate date) {
        return date.atStartOfDay(ZONE).toEpochSecond();
    }
}
