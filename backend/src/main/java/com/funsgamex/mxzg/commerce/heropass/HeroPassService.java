/** 053 英雄战令：权威自然日进度、分轨领取与进阶权益。所有资产和回执与调用事务一起提交。 */
package com.funsgamex.mxzg.commerce.heropass;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.commerce.heropass.HeroPassRepository.Actor;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRepository.Key;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRepository.Progress;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRepository.RewardKey;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRepository.State;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRepository.TaskKey;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardFeedbackService.Notice;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.stream.Stream;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
public class HeroPassService {
    public enum Track { FREE, PREMIUM }

    public record Tier(int level, List<Reward> freeRewards, List<Reward> premiumRewards,
                       boolean freeClaimed, boolean premiumClaimed) {}

    public record Task(int taskId, String periodKey, String kind, int target, long goal, long progress,
                       int xp, boolean claimed) {
        boolean claimable() { return !claimed && progress >= goal; }
    }

    public record Status(String roleId, boolean active, boolean unlocked, int unlockLevel, int seasonId, int turnIndex,
                         Long startsAtMs, Long endsAtMs, boolean premiumUnlocked, String premiumProductId,
                         long premiumPriceMinor, String premiumCurrency, int premiumBonusXp,
                         List<Reward> premiumImmediateRewards, List<Reward> premiumPreviewRewards,
                         int level, int maxLevel, int xp, int xpPerLevel, int diamondPerLevel, int dailyBonusXp,
                         boolean hasClaimableReward, boolean hasClaimableTask, List<Tier> tiers,
                         List<Task> dailyTasks, List<Task> weeklyTasks, List<Task> seasonTasks,
                         Long dailyEndsAtMs, Long weeklyEndsAtMs) {}

    public record RewardReceipt(String receiptId, String roleId, Notice notice, Status status) {}
    public record TaskReceipt(String receiptId, String roleId, int grantedXp, Status status) {}
    public record BuyReceipt(String receiptId, String roleId, int diamondsSpent, int newLevel, Status status) {}
    public record Changed(String roleId, Status status) {}
    public record CashOffer(long seasonId, long startsAtMs, long endsAtMs, String rulesVersion,
                            int bonusXp, int dailyBonusXp, List<Reward> immediateRewards) {}

    private record Season(Key key, HeroPassCalendar calendar) {}
    private record Period(String key, List<HeroPassRules.Task> tasks) {}
    private record Claim(RewardKey key, List<Reward> rewards) {}

    /** 同一外层事务只交付本角色最后一次状态，回滚时由 Spring 丢弃事件。 */
    static final class PendingChange implements TransactionSynchronization {
        private Status latest;

        private PendingChange(Status status) { latest = status; }

        Changed frame() { return new Changed(latest.roleId(), latest); }
    }

    private final HeroPassRules rules;
    private final HeroPassRepository repository;
    private final GameClock clock;
    private final RoleRepository roles;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final ApplicationEventPublisher events;

    HeroPassService(HeroPassRules rules, HeroPassRepository repository, GameClock clock, RoleRepository roles,
            RewardGrantService grants, RewardFeedbackService feedback, RewardReceiptPayloads payloads,
            ApplicationEventPublisher events) {
        this.rules = rules;
        this.repository = repository;
        this.clock = clock;
        this.roles = roles;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.events = events;
    }

    /** 状态查询补发当前自然日尚未领取的自动进阶 XP，并冻结同次读取使用的区服时间。 */
    @Transactional
    public Status status(String server, String role) {
        var actor = requireActor(server, role);
        var season = season(actor, role, clock.millis());
        var state = canPlay(actor, season) ? repository.state(season.key()) : State.EMPTY;
        var updated = applyDaily(season, state, rules.dailyBonusXp());
        var status = view(actor, season, updated);
        if (updated != state) {
            publish(status);
        }
        return status;
    }

    /** 角色锁内领取已解锁的非空分轨，以一次可信发奖写入所有领取标记和冻结回执。 */
    @Transactional
    public RewardReceipt claimReward(String server, String role, long seasonId, boolean all, int level, Track track,
                                     String requestId) {
        if (all ? level != 0 || track != null : level < 1 || track == null) {
            throw rejected("INVALID_MESSAGE");
        }
        var actor = requireActor(server, role);
        String command = "reward:" + seasonId + ":" + (all ? "all" : level + ":" + track);
        var replay = replay(server, role, requestId, command, RewardReceipt.class);
        if (replay != null) {
            return replay;
        }
        long now = clock.millis();
        var season = requireSeason(actor, role, seasonId, now);
        var state = applyDaily(season, repository.state(season.key()), rules.dailyBonusXp());
        var claims = claimable(season, state, repository.claims(season.key())).stream()
                .filter(claim -> all || claim.key().level() == level && claim.key().track() == track).toList();
        if (claims.isEmpty()) {
            throw rejected("HERO_PASS_REWARD_UNAVAILABLE");
        }
        var rewards = new ArrayList<Reward>();
        for (var claim : claims) {
            repository.claimReward(season.key(), claim.key());
            rewards.addAll(claim.rewards());
        }
        String id = UUID.randomUUID().toString();
        var notice = grant(role, id, rewards, new RewardGrantService.Context(now / 1_000, 0));
        var status = view(actor, season, repository.state(season.key()));
        var receipt = new RewardReceipt(id, role, notice, status);
        return save(season, requestId, command, receipt, status);
    }

    /** 仅手领当前自然日、开季周或整季有效的已达标任务，历史请求可重放原回执。 */
    @Transactional
    public TaskReceipt claimTask(String server, String role, long seasonId, int taskId, String periodKey,
                                 String requestId) {
        var actor = requireActor(server, role);
        String command = "task:" + seasonId + ":" + periodKey + ":" + taskId;
        var replay = replay(server, role, requestId, command, TaskReceipt.class);
        if (replay != null) {
            return replay;
        }
        var season = requireSeason(actor, role, seasonId, clock.millis());
        var state = applyDaily(season, repository.state(season.key()), rules.dailyBonusXp());
        var progress = repository.progress(season.key(), season.calendar());
        var task = periods(season).stream().filter(period -> period.key().equals(periodKey))
                .flatMap(period -> tasks(period, progress).stream())
                .filter(row -> row.taskId() == taskId && row.claimable()).findFirst()
                .orElseThrow(() -> rejected("HERO_PASS_TASK_UNAVAILABLE"));
        repository.claimTask(season.key(), new TaskKey(periodKey, taskId));
        var updated = addXp(state, task.xp());
        repository.saveState(season.key(), updated);
        var status = view(actor, season, updated);
        var receipt = new TaskReceipt(UUID.randomUUID().toString(), role, updated.xp() - state.xp(), status);
        return save(season, requestId, command, receipt, status);
    }

    /** 原版买级直接写目标等级的累计门槛 XP，旧进度条的零头不结转。 */
    @Transactional
    public BuyReceipt buyLevels(String server, String role, long seasonId, int levels, String requestId) {
        var actor = requireActor(server, role);
        String command = "buy:" + seasonId + ":" + levels;
        var replay = replay(server, role, requestId, command, BuyReceipt.class);
        if (replay != null) {
            return replay;
        }
        var season = requireSeason(actor, role, seasonId, clock.millis());
        var state = applyDaily(season, repository.state(season.key()), rules.dailyBonusXp());
        int current = level(state);
        if (levels < 1 || levels > rules.maxLevel() - current) {
            throw rejected("HERO_PASS_LEVEL_LIMIT");
        }
        int cost = Math.multiplyExact(levels, rules.diamondPerLevel());
        if (!roles.debitDiamonds(role, cost)) {
            throw rejected("HERO_PASS_DIAMONDS_INSUFFICIENT");
        }
        int target = current + levels;
        var updated = new State(target * rules.xpPerLevel(), state.premium(), state.lastDaily());
        repository.saveState(season.key(), updated);
        var status = view(actor, season, updated);
        var receipt = new BuyReceipt(UUID.randomUUID().toString(), role, cost, target, status);
        return save(season, requestId, command, receipt, status);
    }

    /** 订单创建事务内冻结当期有效窗口与即得奖励，数据库订单槽负责同季防重复。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public CashOffer quoteCash(String server, String role, int roleLevel, long now) {
        var actor = requireActor(server, role);
        var season = season(actor, role, now);
        if (roleLevel < rules.unlockLevel() || !canPlay(actor, season)) {
            throw rejected("HERO_PASS_UNAVAILABLE");
        }
        if (repository.state(season.key()).premium()) {
            throw rejected("HERO_PASS_ALREADY_PREMIUM");
        }
        return new CashOffer(season.key().seasonId(), season.calendar().startsAtMs(), season.calendar().endsAtMs(),
                rules.version(), rules.premiumBonusXp(), rules.dailyBonusXp(), rules.premiumImmediateRewards());
    }

    /** 履约恢复只信冻结内容。确认在原赛季的真实付款仍到账，但绝不使下一季进阶。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public Notice fulfillCash(String server, String role, String receiptId, CashOffer offer, long paidAt, long now) {
        if (paidAt < offer.startsAtMs() || paidAt >= offer.endsAtMs()) {
            throw rejected("HERO_PASS_PAYMENT_OUTSIDE_WINDOW");
        }
        var actor = requireActor(server, role);
        var season = season(actor, role, now);
        boolean current = season.calendar().active() && season.key().seasonId() == offer.seasonId()
                && season.calendar().startsAtMs() == offer.startsAtMs()
                && season.calendar().endsAtMs() == offer.endsAtMs();
        if (current) {
            var previous = repository.state(season.key());
            if (previous.premium()) {
                throw new IllegalStateException("战令原赛季的进阶权益已绑定其他订单");
            }
            var premium = addXp(new State(previous.xp(), true, season.calendar().today()),
                    Math.addExact(offer.bonusXp(), offer.dailyBonusXp()));
            repository.saveState(season.key(), premium);
        }
        var notice = grant(role, receiptId, offer.immediateRewards(),
                new RewardGrantService.Context(now / 1_000, 0, current));
        var currentState = canPlay(actor, season) ? repository.state(season.key()) : State.EMPTY;
        publish(view(actor, season, currentState));
        return notice;
    }

    /** 同步接收真实事务事实。目标已完成、未开放和非当前周期的任务不写进度。 */
    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void observe(HeroPassFact fact) {
        var actor = repository.lockActor(fact.roleId());
        if (actor == null || actor.level() < rules.unlockLevel()) {
            return;
        }
        long now = clock.millis();
        long occurredAt = fact.occurredAtSeconds() == 0 ? now : Math.multiplyExact(fact.occurredAtSeconds(), 1_000);
        var season = season(actor, fact.roleId(), occurredAt);
        if (!season.calendar().active()) {
            return;
        }
        var state = repository.state(season.key());
        var updated = fact.kind() == HeroPassRules.Kind.LOGIN ? applyDaily(season, state, rules.dailyBonusXp()) : state;
        var periods = periods(season);
        boolean matches = periods.stream().flatMap(period -> period.tasks().stream()).anyMatch(task -> matches(task, fact));
        if (!matches) {
            if (updated != state) {
                publishAfterFact(actor, season, updated, now);
            }
            return;
        }
        var progress = repository.progress(season.key(), season.calendar());
        boolean changed = updated != state;
        for (var period : periods) {
            for (var task : period.tasks()) {
                if (!matches(task, fact)) {
                    continue;
                }
                var key = new TaskKey(period.key(), task.id());
                var before = progress.getOrDefault(key, Progress.EMPTY);
                if (before.claimed() || before.amount() >= task.goal()) {
                    continue;
                }
                long next = nextProgress(task, fact, before.amount());
                if (next > before.amount()) {
                    repository.saveProgress(season.key(), key, next);
                    changed = true;
                }
            }
        }
        if (changed) {
            publishAfterFact(actor, season, updated, now);
        }
    }

    /** 事件按来源时间计账；跨日提交时只推送当前可见周期。 */
    private void publishAfterFact(Actor actor, Season occurred, State state, long now) {
        if (now < occurred.calendar().dailyEndsAtMs()) {
            publish(view(actor, occurred, state));
            return;
        }
        var current = season(actor, occurred.key().roleId(), now);
        publish(view(actor, current, canPlay(actor, current) ? repository.state(current.key()) : State.EMPTY));
    }

    private static boolean matches(HeroPassRules.Task task, HeroPassFact fact) {
        return task.kind() == fact.kind() && (task.target() == 0 || task.target() == fact.target());
    }

    private static long nextProgress(HeroPassRules.Task task, HeroPassFact fact, long previous) {
        return switch (task.kind()) {
            case ADVEN_LEVEL, LOGIN -> Math.min(task.goal(), Math.max(previous, fact.amount()));
            default -> previous + Math.min(task.goal() - previous, fact.amount());
        };
    }

    private Status view(Actor actor, Season season, State state) {
        var calendar = season.calendar();
        String role = season.key().roleId();
        boolean unlocked = actor.level() >= rules.unlockLevel();
        boolean available = calendar.active() && unlocked;
        Set<RewardKey> claimed = available ? repository.claims(season.key()) : Set.of();
        List<Tier> tiers = available ? rules.tiers(calendar.turnIndex()).stream()
                .map(tier -> new Tier(tier.level(), tier.freeRewards(), tier.premiumRewards(),
                        claimed.contains(new RewardKey(tier.level(), Track.FREE)),
                        claimed.contains(new RewardKey(tier.level(), Track.PREMIUM)))).toList() : List.of();
        List<Task> daily = List.of();
        List<Task> weekly = List.of();
        List<Task> full = List.of();
        if (available) {
            var progress = repository.progress(season.key(), calendar);
            var periods = periods(season);
            daily = tasks(periods.get(0), progress);
            weekly = tasks(periods.get(1), progress);
            full = tasks(periods.get(2), progress);
        }
        boolean taskRedDot = Stream.of(daily, weekly, full).flatMap(List::stream).anyMatch(Task::claimable);
        return new Status(role, calendar.active(), unlocked, rules.unlockLevel(), calendar.seasonId(),
                calendar.turnIndex(), calendar.startsAtMs(), calendar.endsAtMs(), state.premium(),
                rules.premiumProductId(), rules.premiumPriceMinor(), rules.premiumCurrency(), rules.premiumBonusXp(),
                rules.premiumImmediateRewards(), available ? rules.premiumPreviewRewards(calendar.turnIndex()) : List.of(),
                level(state), rules.maxLevel(), state.xp(), rules.xpPerLevel(), rules.diamondPerLevel(),
                rules.dailyBonusXp(), available && !claimable(season, state, claimed).isEmpty(), taskRedDot,
                tiers, daily, weekly, full, calendar.dailyEndsAtMs(), calendar.weeklyEndsAtMs());
    }

    /** 展示、事实匹配和领奖使用同一份赛季任务，只有含先知任务的日组需要读取历史标记。 */
    private List<Period> periods(Season season) {
        var calendar = season.calendar();
        int turn = calendar.turnIndex();
        var daily = rules.dailyTasks(turn, calendar.dailyGroup());
        if (daily.stream().anyMatch(task -> task.kind() == HeroPassRules.Kind.PROPHECY)
                && repository.usesLegacySummon(season.key())) {
            daily = daily.stream().map(HeroPassRules.Task::forLegacySeason).toList();
        }
        return List.of(
                new Period(calendar.dailyKey(), daily),
                new Period(calendar.weeklyKey(), rules.weeklyTasks(turn, calendar.weeklyGroup())),
                new Period(calendar.seasonKey(), rules.seasonTasks(turn)));
    }

    private static List<Task> tasks(Period period, Map<TaskKey, Progress> values) {
        return period.tasks().stream().map(task -> {
            var progress = values.getOrDefault(new TaskKey(period.key(), task.id()), Progress.EMPTY);
            return new Task(task.id(), period.key(), task.kind().name(), task.target(), task.goal(),
                    progress.amount(), task.xp(), progress.claimed());
        }).toList();
    }

    private List<Claim> claimable(Season season, State state, Set<RewardKey> taken) {
        var claims = new ArrayList<Claim>();
        for (var tier : rules.tiers(season.calendar().turnIndex())) {
            if (tier.level() > level(state)) {
                break;
            }
            addClaim(claims, taken, tier.level(), Track.FREE, tier.freeRewards());
            if (state.premium()) {
                addClaim(claims, taken, tier.level(), Track.PREMIUM, tier.premiumRewards());
            }
        }
        return claims;
    }

    private static void addClaim(List<Claim> claims, Set<RewardKey> taken, int level, Track track, List<Reward> rewards) {
        var key = new RewardKey(level, track);
        if (!rewards.isEmpty() && !taken.contains(key)) {
            claims.add(new Claim(key, rewards));
        }
    }

    private Actor requireActor(String server, String role) {
        var actor = repository.lockActor(role);
        if (actor == null || !actor.serverId().equals(server)) {
            throw rejected("ROLE_UNAVAILABLE");
        }
        return actor;
    }

    private Season season(Actor actor, String role, long now) {
        var calendar = HeroPassCalendar.at(repository.openedAt(actor.serverId()), now, clock.zone(), rules);
        return new Season(new Key(actor.serverId(), role, calendar.seasonId()), calendar);
    }

    private boolean canPlay(Actor actor, Season season) {
        return actor.level() >= rules.unlockLevel() && season.calendar().active();
    }

    private Season requireSeason(Actor actor, String role, long expected, long now) {
        var season = season(actor, role, now);
        if (!canPlay(actor, season)) {
            throw rejected("HERO_PASS_UNAVAILABLE");
        }
        if (season.key().seasonId() != expected) {
            throw rejected("HERO_PASS_SEASON_CHANGED");
        }
        return season;
    }

    private State applyDaily(Season season, State state, int bonus) {
        var today = season.calendar().today();
        if (!state.premium() || state.lastDaily() != null && !today.isAfter(state.lastDaily())) {
            return state;
        }
        var next = addXp(new State(state.xp(), true, today), bonus);
        repository.saveState(season.key(), next);
        return next;
    }

    private int level(State state) { return state.xp() / rules.xpPerLevel(); }

    private State addXp(State state, int xp) {
        return new State(Math.min(rules.maxLevel() * rules.xpPerLevel(), Math.addExact(state.xp(), xp)),
                state.premium(), state.lastDaily());
    }

    private Notice grant(String role, String receipt, List<Reward> rewards, RewardGrantService.Context context) {
        var actual = grants.grant(role, rewards, context, ThreadLocalRandom.current());
        if (actual.wallet().diamondsAfter() > 9_007_199_254_740_991L) {
            throw rejected("COMMERCE_ASSET_OVERFLOW");
        }
        return feedback.publish(receipt, role, roles.revision(role), RewardFeedbackService.Mode.POPUP, actual, null);
    }

    private void publish(Status status) {
        for (var synchronization : TransactionSynchronizationManager.getSynchronizations()) {
            if (synchronization instanceof PendingChange pending && pending.latest.roleId().equals(status.roleId())) {
                pending.latest = status;
                return;
            }
        }
        var pending = new PendingChange(status);
        TransactionSynchronizationManager.registerSynchronization(pending);
        events.publishEvent(pending);
    }

    private <T> T replay(String server, String role, String requestId, String command, Class<T> type) {
        if (!RewardReceiptPayloads.validId(requestId)) {
            throw rejected("INVALID_MESSAGE");
        }
        var row = repository.receipt(server, role, requestId);
        if (row == null) {
            return null;
        }
        if (!row.command().equals(command)) {
            throw rejected("HERO_PASS_REQUEST_CONFLICT");
        }
        return payloads.read(row.payload().json(), row.payload().hash(), type);
    }

    private <T> T save(Season season, String request, String command, T receipt, Status status) {
        repository.saveReceipt(season.key(), request, command, payloads.freeze(receipt));
        publish(status);
        return receipt;
    }
}
