/**
 * 公会战开服条件、区服当地时间赛程与匹配常量。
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
    static long eligibleAt(Long openedAt, ZoneId zone) {
        return openedAt == null || openedAt <= 0 ? 0 : midnight(toDate(openedAt, zone).plusDays(3), zone);
    }

    /** 返回活动开始后的当日阶段以及阶段截止，休赛显示下一场匹配时间。 */
    static Window window(long now, long eligibleAt, ZoneId zone) {
        if (eligibleAt == 0 || now < eligibleAt) {
            return new Window(Stage.LOCKED, 0, eligibleAt);
        }
        return window(now, zone);
    }

    /** 返回全服日历所处的阶段，组队前另行过滤未开放区服。 */
    static Window window(long now, ZoneId zone) {
        LocalDate today = toDate(now, zone);
        if (!MATCH_DAYS.contains(today.getDayOfWeek())) {
            return new Window(Stage.REST, 0, nextMatch(today, zone));
        }
        long start = midnight(today, zone);
        long prepareEnd = today.atTime(19, 0).atZone(zone).toEpochSecond();
        long adjustEnd = battleStart(today, zone);
        if (now < prepareEnd) {
            return new Window(Stage.PREPARE, start, prepareEnd);
        }
        if (now < adjustEnd) {
            return new Window(Stage.ADJUST, start, adjustEnd);
        }
        return new Window(Stage.FIGHTING, start, midnight(today.plusDays(1), zone));
    }

    /** 返回自然日之后的第一个活动日零点，作为休赛地图的倒计时终点。 */
    private static long nextMatch(LocalDate today, ZoneId zone) {
        LocalDate next = today.plusDays(1);
        while (!MATCH_DAYS.contains(next.getDayOfWeek())) {
            next = next.plusDays(1);
        }
        return midnight(next, zone);
    }

    /** 从服务端秒数取得区服日历日期。 */
    private static LocalDate toDate(long seconds, ZoneId zone) {
        return Instant.ofEpochSecond(seconds).atZone(zone).toLocalDate();
    }

    /** 将区服自然日零点转为 Unix 秒。 */
    private static long midnight(LocalDate date, ZoneId zone) {
        return date.atStartOfDay(zone).toEpochSecond();
    }

    /** 三个活动日均在区服当地 20:00 开战。 */
    static long battleStart(LocalDate day, ZoneId zone) {
        return day.atTime(20, 0).atZone(zone).toEpochSecond();
    }
}
