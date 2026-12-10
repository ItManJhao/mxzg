/** 验证冒险日记从区服 D8 开始、逐日切换、按轮休赛以及第八轮永久停止的边界。 */
package com.funsgamex.mxzg.commerce.adventurediary;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import com.funsgamex.mxzg.reward.RewardPlanValidator;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class AdventureDiaryCalendarTest {
    private static final ZoneId SHANGHAI = ZoneId.of("Asia/Shanghai");
    private static final LocalDate OPEN_DATE = LocalDate.of(2026, 12, 8);
    private static final long OPENED_AT = OPEN_DATE.atTime(21, 30).atZone(SHANGHAI).toEpochSecond();
    private static final AdventureDiaryRules RULES = new AdventureDiaryRules(new ObjectMapper(),
            mock(RewardPlanValidator.class));

    @Test
    void missingOpenTimeHasNoKnownStart() {
        assertThat(AdventureDiaryCalendar.at(null, OPENED_AT * 1000, SHANGHAI, RULES))
                .isEqualTo(new AdventureDiaryCalendar(0, 0, "", 0, 0, 0, 0, 0));
        assertThat(AdventureDiaryCalendar.at(0L, OPENED_AT * 1000, SHANGHAI, RULES))
                .isEqualTo(new AdventureDiaryCalendar(0, 0, "", 0, 0, 0, 0, 0));
    }

    @Test
    void opensAtServerMidnightOnDayEight() {
        var first = OPEN_DATE.plusDays(7);
        long starts = midnight(first, SHANGHAI);
        assertThat(at(starts - 1))
                .isEqualTo(new AdventureDiaryCalendar(0, 0, "", 0, 0, 0, starts, 0));

        var active = at(starts);
        assertThat(active.active()).isTrue();
        assertThat(active.startsAtMs()).isEqualTo(starts);
        assertThat(active.dayIndex()).isEqualTo(1);
        assertThat(active.periodKey()).isEqualTo("D-2026-12-15");
    }

    @Test
    void allEightRoundsHaveSevenActiveDaysAndOnlySevenHaveCooldowns() {
        var first = OPEN_DATE.plusDays(7);
        for (int round = 1; round <= 8; round++) {
            var starts = first.plusDays((round - 1) * 21L);
            var ends = starts.plusDays(7);
            long next = round < 8 ? midnight(starts.plusDays(21), SHANGHAI) : 0;
            for (int day = 1; day <= 7; day++) {
                var today = starts.plusDays(day - 1L);
                long dayEnds = midnight(today.plusDays(1), SHANGHAI);
                var expected = new AdventureDiaryCalendar(round, day, "D-" + today, midnight(starts, SHANGHAI),
                        midnight(ends, SHANGHAI), dayEnds, next, round - 1);
                assertThat(at(midnight(today, SHANGHAI))).isEqualTo(expected);
                assertThat(at(dayEnds - 1)).isEqualTo(expected);
            }
            var inactive = new AdventureDiaryCalendar(0, 0, "", 0, 0, 0, next, round);
            assertThat(at(midnight(ends, SHANGHAI))).isEqualTo(inactive);
            assertThat(at(midnight(ends.plusDays(14), SHANGHAI) - 1)).isEqualTo(inactive);
        }
        assertThat(at(midnight(first.plusYears(10), SHANGHAI)))
                .isEqualTo(new AdventureDiaryCalendar(0, 0, "", 0, 0, 0, 0, 8));
    }

    @Test
    void dayBoundaryUsesLocalMidnightAcrossDaylightSaving() {
        var zone = ZoneId.of("America/New_York");
        var openDate = LocalDate.of(2026, 3, 1);
        long openedAt = openDate.atTime(12, 0).atZone(zone).toEpochSecond();
        long starts = midnight(openDate.plusDays(7), zone);
        var calendar = AdventureDiaryCalendar.at(openedAt, starts, zone, RULES);
        assertThat(calendar.periodKey()).isEqualTo("D-2026-03-08");
        assertThat(calendar.dayEndsAtMs() - starts).isEqualTo(Duration.ofHours(23).toMillis());
        assertThat(AdventureDiaryCalendar.at(openedAt, calendar.dayEndsAtMs(), zone, RULES).dayIndex()).isEqualTo(2);
    }

    private static AdventureDiaryCalendar at(long time) {
        return AdventureDiaryCalendar.at(OPENED_AT, time, SHANGHAI, RULES);
    }

    private static long midnight(LocalDate date, ZoneId zone) {
        return date.atStartOfDay(zone).toInstant().toEpochMilli();
    }
}
