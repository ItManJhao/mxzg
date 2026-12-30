/** 浮空岛只按上海自然日定位活动。关闭时返回上场日期及下一次开放时间，不按周回绕。 */
package com.funsgamex.mxzg.floating;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;

record FloatingIslandsSchedule(LocalDate day, int stage, long stageEnd) {
    static final ZoneId SHANGHAI = ZoneId.of("Asia/Shanghai");
    static final int CLOSED = 1;
    static final int OPEN = 2;
    static final int DISPLAY = 3;

    /** 阶段使用左闭右开区间。开场前和非活动日都可回看上一场。 */
    static FloatingIslandsSchedule at(ZonedDateTime time, FloatingIslandsRules rules) {
        var now = time.withZoneSameInstant(SHANGHAI);
        var today = now.toLocalDate();
        if (rules.isEventDay(today) && !now.toLocalTime().isBefore(rules.startTime())) {
            if (now.toLocalTime().isBefore(rules.endTime())) {
                return new FloatingIslandsSchedule(today, OPEN, today.atTime(rules.endTime()).atZone(SHANGHAI).toEpochSecond());
            }
            return new FloatingIslandsSchedule(today, DISPLAY, today.plusDays(1).atStartOfDay(SHANGHAI).toEpochSecond());
        }
        var next = today;
        while (!rules.isEventDay(next)) {
            next = next.plusDays(1);
        }
        var previous = today.minusDays(1);
        while (!rules.isEventDay(previous)) {
            previous = previous.minusDays(1);
        }
        return new FloatingIslandsSchedule(previous, CLOSED, next.atTime(rules.startTime()).atZone(SHANGHAI).toEpochSecond());
    }
}
