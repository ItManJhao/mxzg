/** 单次角色事务的福利进度。累计登录、自然月签到和两条充值轮次各自换日。 */
package com.funsgamex.mxzg.commerce.retention;

import com.funsgamex.mxzg.commerce.retention.RetentionRepository.Actor;
import java.time.LocalDate;
import java.time.YearMonth;

final class RetentionProgress {
    final Actor actor;
    final Track low = new Track("LOW");
    final Track high = new Track("HIGH");
    long revision;
    LocalDate date;
    int loginDays;
    LocalDate lastLogin;
    int signedDays;
    int signedToday;
    boolean paidToday;
    int level;
    boolean opening;

    RetentionProgress(Actor actor) {
        this.actor = actor;
    }

    /** 付款本身不视为在线登录。角色实际进入或首次跨日活动再累计。 */
    boolean refresh(LocalDate today, boolean online, boolean openingMonth) {
        boolean changed = level != actor.level() || opening != openingMonth;
        level = actor.level();
        opening = openingMonth;
        if (!today.equals(date)) {
            if (date == null || !YearMonth.from(today).equals(YearMonth.from(date))) {
                signedDays = 0;
            }
            signedToday = 0;
            paidToday = false;
            low.resetDay();
            high.resetDay();
            date = today;
            changed = true;
        }
        if (online && !today.equals(lastLogin)) {
            lastLogin = today;
            loginDays = Math.min(7, loginDays + 1);
            changed = true;
        }
        return changed;
    }

    static final class Track {
        final String name;
        int round = 1;
        long amount;
        int days;
        LocalDate lastReached;

        Track(String name) {
            this.name = name;
        }

        String period() {
            return "R" + round;
        }

        void resetDay() {
            amount = 0;
            if (days == 15) {
                round++;
                days = 0;
                lastReached = null;
            }
        }

        /** 同日所有 CNY 实付都累加，只有第一次越过门槛产生新权利。 */
        boolean accrue(LocalDate today, long minor, long threshold) {
            amount = Math.addExact(amount, minor);
            if (amount < threshold || today.equals(lastReached)) {
                return false;
            }
            lastReached = today;
            days++;
            return true;
        }
    }
}
