/** 时空魔塔周历。服务入口和维护任务共用上海自然周，截止秒已属于展示期。 */
package com.funsgamex.mxzg.timetower;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.TemporalAdjusters;

record TimeTowerSchedule(LocalDate week, LocalDate day, int stage, long stageEnd, long nextStart) {
    static final ZoneId SHANGHAI = ZoneId.of("Asia/Shanghai");
    static final int OPEN = 2;
    static final int DISPLAY = 3;

    /** 两个阶段均左闭右开，倒计时统一返回绝对 Unix 秒。 */
    static TimeTowerSchedule at(ZonedDateTime time, TimeTowerRules rules) {
        var day = time.withZoneSameInstant(SHANGHAI).toLocalDate();
        var week = day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        var end = week.plusDays(6).atTime(rules.closingTime()).atZone(SHANGHAI);
        long next = week.plusWeeks(1).atStartOfDay(SHANGHAI).toEpochSecond();
        boolean open = time.isBefore(end);
        return new TimeTowerSchedule(week, day, open ? OPEN : DISPLAY, open ? end.toEpochSecond() : next, next);
    }
}
