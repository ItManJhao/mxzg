/** 按区服自然日计算冒险日记的活跃轮次、每日键和已结束轮次。显示、事实和付费归期共用这份日历。 */
package com.funsgamex.mxzg.commerce.adventurediary;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

record AdventureDiaryCalendar(int roundId, int dayIndex, String periodKey, long startsAtMs, long endsAtMs,
                              long dayEndsAtMs, long nextStartsAtMs, int endedRounds) {
    /** 开服日按 D1 计。只在活跃半开区间返回轮次和任务键，时间均为毫秒。 */
    static AdventureDiaryCalendar at(Long openedAtSeconds, long nowMs, ZoneId zone, AdventureDiaryRules rules) {
        if (openedAtSeconds == null || openedAtSeconds <= 0) {
            return inactive(0, 0);
        }
        var first = Instant.ofEpochSecond(openedAtSeconds).atZone(zone).toLocalDate()
                .plusDays(rules.opensOnServerDay() - 1L);
        var today = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate();
        long days = ChronoUnit.DAYS.between(first, today);
        if (days < 0) {
            return inactive(atMidnight(first, zone), 0);
        }
        int activeDays = rules.activeDays();
        int cycleDays = activeDays + rules.restDays();
        int totalRounds = rules.totalRounds();
        if (days >= (totalRounds - 1L) * cycleDays + activeDays) {
            return inactive(0, totalRounds);
        }

        int round = (int) (days / cycleDays) + 1;
        var starts = first.plusDays((round - 1L) * cycleDays);
        long next = round < totalRounds ? atMidnight(starts.plusDays(cycleDays), zone) : 0;
        int elapsed = (int) (days % cycleDays);
        if (elapsed >= activeDays) {
            return inactive(next, round);
        }
        return new AdventureDiaryCalendar(round, elapsed + 1, "D-" + today, atMidnight(starts, zone),
                atMidnight(starts.plusDays(activeDays), zone), atMidnight(today.plusDays(1), zone), next, round - 1);
    }

    boolean active() {
        return roundId > 0;
    }

    private static AdventureDiaryCalendar inactive(long nextStartsAtMs, int endedRounds) {
        return new AdventureDiaryCalendar(0, 0, "", 0, 0, 0, nextStartsAtMs, endedRounds);
    }

    private static long atMidnight(LocalDate date, ZoneId zone) {
        return date.atStartOfDay(zone).toInstant().toEpochMilli();
    }
}
