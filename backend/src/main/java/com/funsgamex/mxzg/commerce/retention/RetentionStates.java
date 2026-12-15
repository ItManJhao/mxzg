/** 统一构建下发与手领判定所用的档位。已获得的付费权利和当日二签取原奖励快照。 */
package com.funsgamex.mxzg.commerce.retention;

import com.funsgamex.mxzg.commerce.retention.RetentionRepository.Key;
import com.funsgamex.mxzg.commerce.retention.RetentionRepository.Right;
import com.funsgamex.mxzg.commerce.retention.RetentionService.Awards;
import com.funsgamex.mxzg.commerce.retention.RetentionService.Kind;
import com.funsgamex.mxzg.commerce.retention.RetentionService.ModuleState;
import com.funsgamex.mxzg.commerce.retention.RetentionService.Slot;
import com.funsgamex.mxzg.commerce.retention.RetentionService.State;
import com.funsgamex.mxzg.commerce.retention.RetentionService.Tier;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

final class RetentionStates {
    private final RetentionRules rules;
    private final RewardReceiptPayloads payloads;

    RetentionStates(RetentionRules rules, RewardReceiptPayloads payloads) {
        this.rules = rules;
        this.payloads = payloads;
    }

    State build(RetentionProgress p, Map<Key, Right> rights, long reset) {
        return new State(p.actor.role(), p.date.toString(), p.revision, reset, p.low.amount,
                module(p, Kind.SEVEN_DAY_LOGIN, rights), module(p, Kind.MONTHLY_SIGN_IN, rights),
                module(p, Kind.RECHARGE_DAYS_LOW, rights), module(p, Kind.RECHARGE_DAYS_HIGH, rights));
    }

    ModuleState module(RetentionProgress p, Kind kind, Map<Key, Right> rights) {
        boolean login = kind == Kind.SEVEN_DAY_LOGIN;
        boolean sign = kind == Kind.MONTHLY_SIGN_IN;
        var track = kind == Kind.RECHARGE_DAYS_LOW ? p.low : p.high;
        String period = login ? "LOGIN" : sign ? p.date.toString() : track.period();
        int progress = login ? p.loginDays : sign ? p.signedDays : track.days;
        int count = login ? 7 : sign ? 31 : 15;
        int level = rules.level(kind.name());
        boolean unlocked = p.level >= level;
        var tiers = new ArrayList<Tier>(count);
        for (int i = 1; i <= count; i++) {
            var right = rights.get(new Key(kind, period, i, Slot.PRIMARY));
            // 待寄只展示配置，损坏的旧信快照在独立投递事务中隔离，不影响新支付。
            var rewards = right == null || "MAIL_PENDING".equals(right.state())
                    ? rules.rewards(kind.name(), i, YearMonth.from(p.date), p.opening) : awards(right);
            String state = "LOCKED";
            String bonus = null;
            if (sign) {
                if (i <= p.signedDays) {
                    state = "CLAIMED";
                } else if (unlocked && p.signedToday == 0 && i == p.signedDays + 1) {
                    state = "CLAIMABLE";
                }
                bonus = "LOCKED";
                if (i == p.signedDays && p.signedToday > 0) {
                    if (p.signedToday == 2) {
                        bonus = "CLAIMED";
                    } else if (unlocked && p.paidToday) {
                        bonus = "CLAIMABLE";
                    }
                }
            } else if (right != null) {
                state = switch (right.state()) {
                    case "CLAIMED" -> "CLAIMED";
                    case "MAIL_SENT" -> "MAILED";
                    case "AVAILABLE" -> unlocked ? "CLAIMABLE" : "LOCKED";
                    default -> "LOCKED";
                };
            } else if (login && unlocked && i <= progress) {
                state = "CLAIMABLE";
            }
            tiers.add(new Tier(i, rewards, state, bonus));
        }
        boolean completed = login && tiers.stream().allMatch(t -> "CLAIMED".equals(t.state()));
        boolean dot = tiers.stream().anyMatch(t -> "CLAIMABLE".equals(t.state()) || "CLAIMABLE".equals(t.bonusState()));
        return new ModuleState(level, period, progress, unlocked && !completed, dot, completed, List.copyOf(tiers),
                login || sign ? null : rules.threshold(kind.name()), sign ? p.signedToday : 0, sign && p.opening);
    }

    List<Reward> awards(Right right) {
        return payloads.read(right.reward().json(), right.reward().hash(), Awards.class).items();
    }
}
