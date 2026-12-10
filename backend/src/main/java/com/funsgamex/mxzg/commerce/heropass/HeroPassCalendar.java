/** 053 战令周期按区服自然日计算。周组从开季滚动，第五个短周回到第一组。 */
package com.funsgamex.mxzg.commerce.heropass;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

record HeroPassCalendar(int seasonId, int turnIndex, LocalDate starts, LocalDate ends,
                        LocalDate today, ZoneId zone, int elapsed) {

    /** 开服日期可信且满 D8 才有赛季，开服日按 D1 计。 */
    static HeroPassCalendar at(Long openedAtSeconds, long now, ZoneId zone, HeroPassRules rules) {
        var today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate();
        if (openedAtSeconds == null || openedAtSeconds <= 0) {
            return new HeroPassCalendar(0, 0, null, null, today, zone, 0);
        }
        var first = Instant.ofEpochSecond(openedAtSeconds).atZone(zone).toLocalDate()
                .plusDays(rules.opensOnServerDay() - 1L);
        long days = ChronoUnit.DAYS.between(first, today);
        if (days < 0) {
            return new HeroPassCalendar(0, 0, first, null, today, zone, 0);
        }
        int season = Math.toIntExact(days / rules.seasonDays() + 1);
        int elapsed = (int) (days % rules.seasonDays());
        var starts = today.minusDays(elapsed);
        return new HeroPassCalendar(season, Math.min(season, 2), starts, starts.plusDays(rules.seasonDays()),
                today, zone, elapsed);
    }

    boolean active() { return seasonId > 0; }
    int dailyGroup() { return elapsed % 10 + 1; }
    int weeklyGroup() { return elapsed / 7 % 4 + 1; }
    String dailyKey() { return "D-" + today; }
    String weeklyKey() { return "W-" + weekStart(); }
    String seasonKey() { return "S-" + starts; }
    Long startsAtMs() { return atMidnight(starts); }
    Long endsAtMs() { return atMidnight(ends); }
    Long dailyEndsAtMs() { return active() ? atMidnight(today.plusDays(1)) : null; }

    Long weeklyEndsAtMs() {
        if (!active()) {
            return null;
        }
        var next = weekStart().plusDays(7);
        return atMidnight(next.isBefore(ends) ? next : ends);
    }

    private LocalDate weekStart() { return today.minusDays(elapsed % 7); }

    private Long atMidnight(LocalDate date) {
        return date == null ? null : date.atStartOfDay(zone).toInstant().toEpochMilli();
    }
}
