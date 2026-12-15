/** 从可信开服日推导 018 八轮窗口。边界按区服自然日计算，输出 Unix 秒。 */
package com.funsgamex.mxzg.commerce.seventarget;

import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

record SevenDayTargetCalendar(int round, int day, long start, long end, long next) {
    static SevenDayTargetCalendar at(Long opened, long now, ZoneId zone, SevenDayTargetRules rules) {
        if (opened == null || opened <= 0 || opened > 253_402_300_799L) {
            return inactive(0);
        }
        var first = Instant.ofEpochSecond(opened).atZone(zone).toLocalDate().plusDays(rules.opensOnServerDay() - 1L);
        long days = ChronoUnit.DAYS.between(first, Instant.ofEpochSecond(now).atZone(zone).toLocalDate());
        if (days < 0 || now < opened) {
            return inactive(Math.max(opened, first.atStartOfDay(zone).toEpochSecond()));
        }
        int cycle = rules.activeDays() + rules.restDays();
        if (days >= (rules.totalRounds() - 1L) * cycle + rules.activeDays()) {
            return inactive(0);
        }
        int round = (int) (days / cycle) + 1;
        int offset = (int) (days % cycle);
        var start = first.plusDays((round - 1L) * cycle);
        long next = round < rules.totalRounds() ? start.plusDays(cycle).atStartOfDay(zone).toEpochSecond() : 0;
        if (offset >= rules.activeDays()) {
            return inactive(next);
        }
        return new SevenDayTargetCalendar(round, offset + 1, Math.max(opened, start.atStartOfDay(zone).toEpochSecond()),
                start.plusDays(rules.activeDays()).atStartOfDay(zone).toEpochSecond(), next);
    }

    private static SevenDayTargetCalendar inactive(long next) {
        return new SevenDayTargetCalendar(0, 0, 0, 0, next);
    }

    boolean active() {
        return round > 0;
    }
}
