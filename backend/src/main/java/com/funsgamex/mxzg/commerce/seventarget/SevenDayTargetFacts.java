/**
 * 七日目标的同步事实入口。原玩法在角色锁内去重并发布，目标进度随来源事务提交或回滚。
 * 每类行为只选一个信号，轮次、初始化标记、封顶与变更通知由 SevenDayTargetProgress 统一处理。
 */
package com.funsgamex.mxzg.commerce.seventarget;

import com.funsgamex.mxzg.commerce.CommerceOrders;
import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetRules.Metric;
import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetRules.Task;
import com.funsgamex.mxzg.dreamland.DreamlandService;
import com.funsgamex.mxzg.goddess.GoddessService;
import com.funsgamex.mxzg.hero.HeroRosterChange;
import com.funsgamex.mxzg.hero.HeroSummonService;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.role.GameplayTriggerFact;
import com.funsgamex.mxzg.tavern.TavernDispatchService;
import com.funsgamex.mxzg.tower.TowerService;
import com.funsgamex.mxzg.vip.VipService;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Component
@Transactional(propagation = Propagation.MANDATORY)
class SevenDayTargetFacts {
    /** 同一事实可能命中多个任务。返回未封顶的进度，未命中时保留原值。 */
    @FunctionalInterface
    interface Fact {
        long apply(Task task, long prior);

        default long rechargeMinor() {
            return 0;
        }
    }

    /** 累充总额独立于各档任务的进度上限，只有已履约的实付金额可以推进。 */
    private record Payment(long rechargeMinor) implements Fact {
        @Override
        public long apply(Task task, long prior) {
            return task.metric() == Metric.TOTAL_RECHARGE ? Math.addExact(prior, rechargeMinor) : prior;
        }
    }

    private final SevenDayTargetProgress progress;
    private final GoddessService goddesses;

    SevenDayTargetFacts(SevenDayTargetProgress progress, GoddessService goddesses) {
        this.progress = progress;
        this.goddesses = goddesses;
    }

    /** 首次实付按订单的验单时间归轮，不读取终身充值或钻石。 */
    @EventListener
    public void observe(CommerceOrders.OrderFulfilled event) {
        if ("CNY".equals(event.currency()) && event.priceMinor() > 0) {
            progress.record(event.receipt().roleId(), event.paidAtMs(), new Payment(event.priceMinor()));
        }
    }

    /** 登录和在线跨日共用 LOGIN。试炼取已胜关号，接取同时匹配普通和高星任务。 */
    @EventListener
    public void observe(HeroPassFact event) {
        long amount = event.amount();
        if (amount <= 0) {
            return;
        }
        Fact fact = switch (event.kind()) {
            case LOGIN -> maximum(Metric.LOGIN, 1);
            case ADVEN_LEVEL -> maximum(Metric.ADVEN_LEVEL, amount);
            case ACCEPT_TAVERN_TASK -> (task, prior) -> switch (task.metric()) {
                case ACCEPT_TAVERN_TASK -> Math.addExact(prior, amount);
                case ACCEPT_TAVERN_TASK_STAR_HIGH -> event.target() >= task.condition()
                        ? Math.addExact(prior, amount) : prior;
                default -> prior;
            };
            case COMBINE_HERO -> exact(Metric.COMBINE_HERO, event.target(), amount);
            case GODDESS_LEVEL_UP -> training(event.roleId(), amount);
            case CLAN_DONATE, CHALLENGE_CLAN_DUNGEON, QUICK_BATTLE, TOWER_CHALLENGE,
                 DAILY_DUNGEON_CHALLENGE, PROPHECY -> increment(Metric.valueOf(event.kind().name()), amount);
            default -> null;
        };
        if (fact != null) {
            record(event.roleId(), event.occurredAtSeconds(), fact);
        }
    }

    /** 竞技场每个新结算只计一次，胜负均计。祈愿取全池的原抽数。 */
    @EventListener
    public void observe(QuestProgressEvent event) {
        switch (event.metric()) {
            case ARENA_CHALLENGE -> record(event.roleId(), event.occurredAtSeconds(),
                    increment(Metric.ARENA_CHALLENGE, 1));
            case WISH, COMBINE_RUNE, INFINITE_CHALLENGE -> {
                if (event.amount() > 0) {
                    record(event.roleId(), event.occurredAtSeconds(),
                            increment(Metric.valueOf(event.metric().name()), event.amount()));
                }
            }
            default -> { }
        }
    }

    /** 主线首通和角色升级分别取各自的最大值，英雄触发礼包不计入名册。 */
    @EventListener
    public void observe(GameplayTriggerFact event) {
        switch (event.source()) {
            case MAIN_FIRST_WIN -> progress.record(event.roleId(), 0, maximum(Metric.PASS_MAIN_LEVEL, event.newValue()));
            case ROLE_LEVEL_UP -> progress.record(event.roleId(), 0, maximum(Metric.ADVENTURE_LEVEL, event.newValue()));
            default -> { }
        }
    }

    /** 获得按恰好星级累计，升级按跨过门槛累计。首次事件在名册变更前取基数。 */
    @EventListener
    public void observe(HeroRosterChange event) {
        Fact fact = switch (event) {
            case HeroRosterChange.Acquired gain -> exact(Metric.HAD_HIGH_STAR_HERO, gain.star(), gain.quantity());
            case HeroRosterChange.Leveled level -> (task, prior) -> task.metric() == Metric.HAD_HIGH_LEVEL_HERO
                    && level.fromLevel() < task.condition() && level.toLevel() >= task.condition()
                    ? Math.incrementExact(prior) : prior;
        };
        progress.record(event.roleId(), 0, fact);
    }

    /** 原任务池号与召唤报价编号不同，普通为 1、高级为 3。 */
    @EventListener
    public void observe(HeroSummonService.Summoned event) {
        int pool = switch (event.pool()) {
            case NORMAL -> 1;
            case ADVANCED -> 3;
            case FRIENDSHIP, POINTS -> 0;
        };
        if (pool != 0) {
            record(event.roleId(), event.occurredAtSeconds(), exact(Metric.SUMMON, pool, event.count()));
        }
    }

    /** 免费、券和钻石刷新各计一次，不读每天重置的任务板计数。 */
    @EventListener
    public void observe(TavernDispatchService.Refreshed event) {
        record(event.roleId(), event.occurredAtSeconds(), increment(Metric.REFRESH_TAVERN_TASK, 1));
    }

    /** 塔的挑战、扫荡次数走战令信号，最高层只收胜利推进。 */
    @EventListener
    public void observe(TowerService.LevelReached event) {
        record(event.roleId(), event.occurredAtSeconds(), maximum(Metric.TOWER_LEVEL, event.highestCleared()));
    }

    /** 梦境在确认胜场后才提高最高层，观看战报没有事实。 */
    @EventListener
    public void observe(DreamlandService.LevelReached event) {
        record(event.roleId(), event.occurredAtSeconds(), maximum(Metric.INFINITE_LEVEL, event.highestFloor()));
    }

    /** 同一套女神持有条件下，只有新跨过解锁档位的成员计入本轮。 */
    @EventListener
    public void observe(VipService.TierRaised event) {
        var state = goddesses.current(event.roleId());
        long unlocked = state.goddesses().stream()
                .filter(g -> g.unlocked() && g.requiredVip() > event.previousVip() && g.requiredVip() <= event.currentVip())
                .count();
        if (unlocked > 0) {
            progress.record(event.roleId(), 0, (task, prior) -> switch (task.metric()) {
                case UNLOCK_GODDESS -> Math.addExact(prior, unlocked);
                case GODDESS_LEVEL -> Math.max(prior, state.level());
                default -> prior;
            });
        }
    }

    /** 培养成功即计操作次数，等级只读取实际持有女神的共享等级。 */
    private Fact training(String role, long amount) {
        int level = ownedLevel(goddesses.current(role));
        return (task, prior) -> switch (task.metric()) {
            case GODDESS_LEVEL_UP -> Math.addExact(prior, amount);
            case GODDESS_LEVEL -> Math.max(prior, level);
            default -> prior;
        };
    }

    static int ownedLevel(GoddessService.State state) {
        return state.goddesses().stream().anyMatch(GoddessService.Goddess::unlocked) ? state.level() : 0;
    }

    private void record(String role, long seconds, Fact fact) {
        progress.record(role, Math.multiplyExact(seconds, 1_000L), fact);
    }

    private static Fact increment(Metric metric, long amount) {
        return (task, prior) -> task.metric() == metric ? Math.addExact(prior, amount) : prior;
    }

    private static Fact exact(Metric metric, int condition, long amount) {
        return (task, prior) -> task.metric() == metric && task.condition() == condition
                ? Math.addExact(prior, amount) : prior;
    }

    private static Fact maximum(Metric metric, long value) {
        return (task, prior) -> task.metric() == metric ? Math.max(prior, value) : prior;
    }
}
