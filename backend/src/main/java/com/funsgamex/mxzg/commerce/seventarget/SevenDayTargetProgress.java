/** 整轮预记 018 事实。首次取变更前的存量快照，之后只更新本次命中的任务。 */
package com.funsgamex.mxzg.commerce.seventarget;

import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetFacts.Fact;
import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetRepository.Actor;
import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetRepository.Entry;
import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetRepository.Round;
import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetService.BoxState;
import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetService.State;
import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetService.TaskState;
import com.funsgamex.mxzg.time.GameClock;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Component
class SevenDayTargetProgress {
    record Changed(State status) {}

    private final SevenDayTargetRules rules;
    private final SevenDayTargetRepository repository;
    private final SevenDayTargetInitialFacts initial;
    private final GameClock clock;
    private final ApplicationEventPublisher events;

    SevenDayTargetProgress(SevenDayTargetRules rules, SevenDayTargetRepository repository,
                           SevenDayTargetInitialFacts initial, GameClock clock, ApplicationEventPublisher events) {
        this.rules = rules;
        this.repository = repository;
        this.initial = initial;
        this.clock = clock;
        this.events = events;
    }

    SevenDayTargetCalendar calendar(Actor actor) {
        return SevenDayTargetCalendar.at(repository.opened(actor.server()), clock.epochSeconds(), clock.zone(), rules);
    }

    /** 来源事务内同步计入。已过期的支付既不能开旧轮，也不能挪到新轮。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void record(String roleId, long occurredAtMs, Fact fact) {
        var actor = repository.lock(roleId);
        if (actor == null) {
            return;
        }
        var window = calendar(actor);
        if (!window.active() || (occurredAtMs > 0 &&
                (occurredAtMs < window.start() * 1000 || occurredAtMs >= window.end() * 1000))) {
            return;
        }
        update(actor, window, fact, false);
    }

    /** 状态查询与结算共用同一展示口径。领取后重读，包含发奖本身产生的英雄事实。 */
    State status(Actor actor, SevenDayTargetCalendar window, boolean claimed) {
        if (!window.active()) {
            return new State(actor.role(), rules.version(), 0, false, false, rules.unlockLevel(),
                    0, 0, 0, 0, window.next(), 0, 0, false, Collections.nCopies(7, false),
                    List.of(), List.of(), List.of());
        }
        return update(actor, window, null, claimed);
    }

    private State update(Actor actor, SevenDayTargetCalendar window, Fact fact, boolean claimed) {
        int round = window.round();
        var old = repository.round(actor, round);
        var plan = repository.plan(rules, round, old);
        String version = old == null ? rules.version() : old.version();
        boolean first = old == null || !old.initialized();
        boolean unlocked = actor.level() >= rules.unlockLevel();
        var seed = first && round == 1 ? initial.load(actor.role(), actor.level()) : null;
        var entries = repository.tasks(actor, round);
        var updates = new HashMap<Integer, Long>();
        long paid = old == null ? 0 : old.paid();
        if (fact != null) {
            paid = Math.addExact(paid, fact.rechargeMinor());
        }
        if (round == 1 || fact != null) {
            for (var task : plan.tasks()) {
                var entry = entries.getOrDefault(task.id(), Entry.EMPTY);
                if (entry.claimed() || entry.progress() >= task.target()) {
                    continue;
                }
                long value = seed == null ? entry.progress() : seed.apply(task, entry.progress());
                if (fact != null) {
                    value = fact.apply(task, value);
                }
                // 角色等级允许按现值补齐，GM 调级不制造升级事件。
                if (task.metric() == SevenDayTargetRules.Metric.ADVENTURE_LEVEL) {
                    value = Math.max(value, actor.level());
                }
                value = Math.min(task.target(), value);
                if (value > entry.progress()) {
                    updates.put(task.id(), value);
                    entries.put(task.id(), new Entry(value, false));
                }
            }
        }
        boolean changed = first || claimed || !updates.isEmpty() || paid != old.paid()
                || old.day() != window.day() || old.unlocked() != unlocked;
        long revision = old == null ? 0 : old.revision();
        if (changed) {
            revision = Math.incrementExact(revision);
            repository.save(actor, round, new Round(version, true, revision, paid, window.day(), unlocked));
            repository.advance(actor, round, updates);
        } else if (fact != null) {
            return null;
        }
        var state = view(actor, window, plan, version, entries, revision, unlocked);
        if (claimed || (changed && fact != null)) {
            events.publishEvent(new Changed(state));
        }
        return state;
    }

    /** 计分只取已领任务。正钻巨惠保持可购买，但永不产生红点。 */
    private State view(Actor actor, SevenDayTargetCalendar window, SevenDayTargetRules.Round plan,
                       String version, Map<Integer, Entry> entries, long revision, boolean unlocked) {
        int round = window.round();
        var dots = new ArrayList<>(Collections.nCopies(rules.activeDays(), false));
        var tasks = new ArrayList<TaskState>();
        int score = 0;
        for (var task : plan.tasks()) {
            var row = entries.getOrDefault(task.id(), Entry.EMPTY);
            boolean ready = unlocked && task.day() <= window.day() && row.progress() >= task.target();
            if (row.claimed()) {
                score++;
            } else if (ready && task.diamondCost() == 0) {
                dots.set(task.day() - 1, true);
            }
            tasks.add(new TaskState(task.id(), task.day(), task.tab(), task.tabTitleKey(), task.kind(),
                    task.descKey(), row.progress(), task.target(), task.diamondCost(), task.rewards(),
                    state(row.claimed(), ready), task.jumpType(), task.jumpArg(), task.metric().name(), task.condition()));
        }
        boolean red = dots.contains(true);
        var boxes = new ArrayList<BoxState>();
        var claimed = repository.boxes(actor, round);
        for (var box : plan.boxes()) {
            boolean ready = unlocked && score >= box.requiredScore();
            boolean taken = claimed.contains(box.id());
            red |= ready && !taken;
            boxes.add(new BoxState(box.id(), box.requiredScore(), box.rewards(), state(taken, ready)));
        }
        return new State(actor.role(), version, revision, true, unlocked, rules.unlockLevel(),
                round, window.day(), window.start(), window.end(), window.next(), score, tasks.size(), red,
                List.copyOf(dots), List.copyOf(tasks), List.copyOf(boxes), plan.icons());
    }

    private static String state(boolean claimed, boolean ready) {
        return claimed ? "CLAIMED" : ready ? "CLAIMABLE" : "LOCKED";
    }
}
