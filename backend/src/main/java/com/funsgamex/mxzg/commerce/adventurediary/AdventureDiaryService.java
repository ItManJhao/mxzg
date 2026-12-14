/** 029 冒险日记的任务、领奖和充值账本。所有写入先锁角色，奖品与领取凭据同事务提交。 */
package com.funsgamex.mxzg.commerce.adventurediary;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.commerce.adventurediary.AdventureDiaryRepository.Actor;
import com.funsgamex.mxzg.commerce.adventurediary.AdventureDiaryRepository.Key;
import com.funsgamex.mxzg.commerce.adventurediary.AdventureDiaryRepository.Progress;
import com.funsgamex.mxzg.commerce.adventurediary.AdventureDiaryRepository.RewardKey;
import com.funsgamex.mxzg.commerce.adventurediary.AdventureDiaryRepository.State;
import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.network.GameSocketPresence;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardFeedbackService.Notice;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AdventureDiaryService {
    public enum Kind { TASK, LEVEL, RECHARGE }

    public record Task(int taskId, String periodKey, String kind, int target, long goal, long progress,
                       int xp, boolean claimed) {
        boolean claimable() { return !claimed && progress >= goal; }
    }

    public record LevelTier(int level, int requiredXp, List<Reward> rewards, boolean claimed) {}
    public record RechargeTier(int tierId, long requiredMinor, List<Reward> rewards, boolean claimed) {}
    public record Status(String roleId, boolean active, boolean unlocked, int unlockLevel, long roundId,
                         int totalRounds, int dayIndex, Long startsAtMs, Long endsAtMs, Long dayEndsAtMs,
                         Long nextStartsAtMs, int level, int maxLevel, int xp, int nextLevelXp, String currency,
                         long accruedMinor, boolean hasClaimableTask, boolean hasClaimableLevel,
                         boolean hasClaimableRecharge, List<Task> tasks, List<LevelTier> levelTiers,
                         List<RechargeTier> rechargeTiers) {}
    public record ClaimReceipt(String receiptId, String roleId, int grantedXp, Notice notice, Status status) {}
    public record Changed(String roleId, Status status) {}

    /** 同一来源事务中的多次进度变化只推送最后一份状态。 */
    static final class PendingChange implements TransactionSynchronization {
        private Status latest;

        private PendingChange(Status status) { latest = status; }

        Changed frame() { return new Changed(latest.roleId(), latest); }
    }

    private record Round(Key key, AdventureDiaryCalendar calendar) {}

    private static final Logger LOG = LoggerFactory.getLogger(AdventureDiaryService.class);
    private static final int LEVEL_MAIL = 990000161;
    private static final int RECHARGE_MAIL = 990000171;

    private final AdventureDiaryRules rules;
    private final AdventureDiaryRepository repository;
    private final GameClock clock;
    private final RoleRepository roles;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final MailService mail;
    private final ApplicationEventPublisher events;
    private final TransactionTemplate transaction;

    AdventureDiaryService(AdventureDiaryRules rules, AdventureDiaryRepository repository, GameClock clock,
            RoleRepository roles, RewardGrantService grants, RewardFeedbackService feedback,
            RewardReceiptPayloads payloads, MailService mail, ApplicationEventPublisher events,
            PlatformTransactionManager manager) {
        this.rules = rules;
        this.repository = repository;
        this.clock = clock;
        this.roles = roles;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.mail = mail;
        this.events = events;
        transaction = new TransactionTemplate(manager);
        transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        transaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    /** 查询先尝试补信，再读取当前活动日的权威状态。 */
    public Status status(String server, String role) {
        retrySettlement(server, role);
        return transaction.execute(tx -> {
            var actor = requireActor(server, role);
            return current(actor, role, clock.millis());
        });
    }

    /** 在角色锁内校验轮次、当日任务或单个奖励档并冻结回执；历史请求先识别重放。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ClaimReceipt claim(String server, String role, long roundId, Kind kind, int key, String periodKey,
                              String requestId) {
        if (roundId < 1 || roundId > rules.totalRounds() || kind == null || key < 1
                || !RewardReceiptPayloads.validId(requestId)) {
            throw rejected("INVALID_MESSAGE");
        }
        String period = periodKey == null ? "" : periodKey;
        if (kind == Kind.TASK ? !period.matches("D-[0-9]{4}-[0-9]{2}-[0-9]{2}") : !period.isEmpty()) {
            throw rejected("INVALID_MESSAGE");
        }
        var actor = requireActor(server, role);
        String command = roundId + ":" + kind + ":" + key + ":" + period;
        var previous = repository.receipt(server, role, requestId);
        if (previous != null) {
            if (!previous.command().equals(command)) {
                throw rejected("ADVENTURE_DIARY_REQUEST_CONFLICT");
            }
            return payloads.read(previous.payload().json(), previous.payload().hash(), ClaimReceipt.class);
        }
        long now = clock.millis();
        var round = round(actor.serverId(), role, now);
        if (!round.calendar().active() || actor.level() < rules.unlockLevel()) {
            throw rejected("ADVENTURE_DIARY_UNAVAILABLE");
        }
        if (roundId != round.key().roundId()) {
            throw rejected("ADVENTURE_DIARY_ROUND_CHANGED");
        }
        String receiptId = UUID.randomUUID().toString();
        int grantedXp = 0;
        Notice notice = null;
        var state = repository.state(round.key());
        if (kind == Kind.TASK) {
            var task = tasks(round).stream()
                    .filter(row -> row.taskId() == key && row.periodKey().equals(period) && row.claimable())
                    .findFirst().orElseThrow(() -> rejected("ADVENTURE_DIARY_TASK_UNAVAILABLE"));
            repository.claimTask(round.key(), period, key);
            grantedXp = task.xp();
            state = new State(Math.addExact(state.xp(), grantedXp), state.accruedMinor(), null, false);
            repository.saveState(round.key(), state);
        } else {
            var rewardKey = rewardKey(kind, key);
            var tier = eligible(round.key(), state, kind, repository.claims(round.key())).stream()
                    .filter(row -> row.id() == key).findFirst()
                    .orElseThrow(() -> rejected("ADVENTURE_DIARY_REWARD_UNAVAILABLE"));
            repository.saveClaim(round.key(), rewardKey, null);
            var actual = grants.grant(role, tier.rewards(), new RewardGrantService.Context(now / 1_000, 0),
                    ThreadLocalRandom.current());
            if (actual.wallet().diamondsAfter() > 9_007_199_254_740_991L) {
                throw rejected("COMMERCE_ASSET_OVERFLOW");
            }
            notice = feedback.publish(receiptId, role, roles.revision(role), RewardFeedbackService.Mode.POPUP,
                    actual, null);
        }
        var status = view(actor, round, state);
        var receipt = new ClaimReceipt(receiptId, role, grantedXp, notice, status);
        repository.saveReceipt(round.key(), requestId, command, payloads.freeze(receipt));
        publish(status);
        return receipt;
    }

    /** 按可信 paidAt 在履约事务内记账，返回是否须在订单事务结束后补信。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean recordVerifiedPayment(String server, String role, long paidAt, long priceMinor, long now) {
        var paid = round(server, role, paidAt);
        if (!paid.calendar().active()) {
            return false;
        }
        var actor = requireActor(server, role);
        var state = repository.state(paid.key());
        boolean expired = now >= paid.calendar().endsAtMs();
        repository.saveState(paid.key(), new State(state.xp(), Math.addExact(state.accruedMinor(), priceMinor),
                state.settledAtMs(), expired));
        if (!expired) {
            publish(current(actor, role, now));
        }
        return expired;
    }

    /** 鉴权回包与连接、角色锁释放后恢复历史补信。 */
    @EventListener
    public void settleAfterAuthentication(GameSocketPresence.Authenticated event) {
        retrySettlement(event.serverId(), event.roleId());
    }

    /** 邮箱腾出空间或查询状态时重试；每种补信独立提交，单个空位亦可实际投递。 */
    public void retrySettlement(String server, String role) {
        try {
            var pending = transaction.execute(tx -> {
                var actor = repository.lockActor(role);
                if (actor == null || !actor.serverId().equals(server)) {
                    return List.<Integer>of();
                }
                int ended = calendar(server, clock.millis()).endedRounds();
                if (ended == 0) {
                    return List.<Integer>of();
                }
                return repository.states(server, role).entrySet().stream()
                        .filter(row -> row.getKey() <= ended && needsSettlement(row.getValue()))
                        .map(Map.Entry::getKey).toList();
            });
            for (int roundId : pending) {
                var key = new Key(server, role, roundId);
                settleKind(key, Kind.LEVEL);
                settleKind(key, Kind.RECHARGE);
            }
        } catch (RuntimeException failure) {
            LOG.warn("冒险日记补信扫描待重试：{}，{}", role, failure.getClass().getSimpleName());
        }
    }

    /** 复用战令发布的真实写操作；目标、来源时间及回执去重由玩法权威端给出。 */
    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void observe(HeroPassFact fact) {
        var kind = switch (fact.kind()) {
            case ACCEPT_TAVERN_TASK -> AdventureDiaryRules.Kind.ACCEPT_TAVERN_TASK_STAR_HIGH;
            case CHALLENGE_CLAN_DUNGEON, CLAN_DONATE, COMBINE_EQUIP, DAILY_DUNGEON_CHALLENGE,
                 FRIEND_GIFT, GET_HERO, GODDESS_LEVEL_UP, LOGIN, PROPHECY, QUICK_BATTLE, SUMMON, TOWER_CHALLENGE, WISH ->
                    AdventureDiaryRules.Kind.valueOf(fact.kind().name());
            default -> null;
        };
        if (kind != null) {
            recordFact(fact.roleId(), kind, fact.target(), fact.amount(), fact.occurredAtSeconds());
        }
    }

    /** 试炼节点使用真实首次通关增量；竞技场沿用每次新战报的事实信号，胜负均计。 */
    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void observe(QuestProgressEvent event) {
        switch (event.metric()) {
            case PASS_ADVEN -> recordFact(event.roleId(), AdventureDiaryRules.Kind.PASS_ADVEN, event.condition(),
                    event.amount(), event.occurredAtSeconds());
            case ARENA_CHALLENGE -> recordFact(event.roleId(), AdventureDiaryRules.Kind.ARENA_CHALLENGE, 0, 1,
                    event.occurredAtSeconds());
            default -> { }
        }
    }

    private void recordFact(String role, AdventureDiaryRules.Kind kind, int target, long amount, long occurredAt) {
        if (amount <= 0) {
            return;
        }
        var actor = repository.lockActor(role);
        if (actor == null || actor.level() < rules.unlockLevel()) {
            return;
        }
        long now = clock.millis();
        var round = round(actor.serverId(), role, occurredAt == 0 ? now : Math.multiplyExact(occurredAt, 1_000));
        if (!round.calendar().active() || now >= round.calendar().dayEndsAtMs()) {
            return;
        }
        var matches = taskRules(round).stream()
                .filter(task -> matches(task, kind, target)).toList();
        if (matches.isEmpty()) {
            return;
        }
        String period = round.calendar().periodKey();
        var progress = repository.progress(round.key(), period);
        boolean changed = false;
        for (var task : matches) {
            var before = progress.getOrDefault(task.id(), Progress.EMPTY);
            if (!before.claimed() && before.amount() < task.goal()) {
                repository.saveProgress(round.key(), period, task.id(),
                        before.amount() + Math.min(task.goal() - before.amount(), amount));
                changed = true;
            }
        }
        if (changed) {
            publish(view(actor, round, repository.state(round.key())));
        }
    }

    private static boolean matches(AdventureDiaryRules.Task task, AdventureDiaryRules.Kind kind, int target) {
        if (task.kind() != kind) {
            return false;
        }
        return switch (kind) {
            case ACCEPT_TAVERN_TASK_STAR_HIGH -> target >= task.target();
            case GET_HERO -> target == task.target();
            default -> true;
        };
    }

    /** 单类附件、手领共用唯一凭据。两类均无漏档才关闭本轮。 */
    private void settleKind(Key key, Kind kind) {
        try {
            transaction.executeWithoutResult(tx -> {
                requireActor(key.serverId(), key.roleId());
                long now = clock.millis();
                if (key.roundId() > calendar(key.serverId(), now).endedRounds()) {
                    return;
                }
                var state = repository.state(key);
                if (!needsSettlement(state)) {
                    return;
                }
                var claimed = repository.claims(key);
                var missing = eligible(key, state, kind, claimed);
                if (!missing.isEmpty()) {
                    int title = kind == Kind.LEVEL ? LEVEL_MAIL : RECHARGE_MAIL;
                    String description = kind == Kind.LEVEL ? "等级" : "累充";
                    var merged = new LinkedHashMap<Integer, Long>();
                    missing.forEach(tier -> tier.rewards().forEach(reward ->
                            merged.merge(reward.itemId(), reward.quantity(), Math::addExact)));
                    var attachments = merged.entrySet().stream()
                            .map(row -> new Reward(row.getKey(), row.getValue())).toList();
                    String mailId = mail.deliverTemplateMail(key.roleId(), title, title + 1, List.of(),
                            "冒险日记", "您在冒险日记活动中有未领取的" + description + "奖励，请注意查收！", attachments);
                    missing.forEach(tier -> repository.saveClaim(key, rewardKey(kind, tier.id()), mailId));
                }
                Kind other = kind == Kind.LEVEL ? Kind.RECHARGE : Kind.LEVEL;
                boolean pending = !eligible(key, state, other, claimed).isEmpty();
                Long settledAt = pending ? state.settledAtMs() : Long.valueOf(now);
                repository.saveState(key, new State(state.xp(), state.accruedMinor(), settledAt, pending));
            });
        } catch (RuntimeException failure) {
            if (failure instanceof ResponseStatusException rejected && "MAIL_FULL".equals(rejected.getReason())) {
                LOG.debug("冒险日记补信待邮箱腾出空间：{}，第 {} 轮 {}", key.roleId(), key.roundId(), kind);
                return;
            }
            LOG.warn("冒险日记补信待重试：{}，第 {} 轮 {}", key.roleId(), key.roundId(), kind, failure);
        }
    }

    private static boolean needsSettlement(State state) {
        return state.pendingSettlement() || state.settledAtMs() == null;
    }

    private List<AdventureDiaryRules.Tier> eligible(Key key, State state, Kind kind, Set<RewardKey> taken) {
        var tiers = kind == Kind.LEVEL ? rules.levelTiers(key.roundId()) : rules.rechargeTiers(key.roundId());
        long progress = kind == Kind.LEVEL ? state.xp() : state.accruedMinor();
        return tiers.stream().filter(tier -> progress >= tier.threshold()
                && !taken.contains(rewardKey(kind, tier.id()))).toList();
    }

    private static RewardKey rewardKey(Kind kind, int tierId) {
        return new RewardKey(kind.name(), tierId);
    }

    private Actor requireActor(String server, String role) {
        var actor = repository.lockActor(role);
        if (actor == null || !actor.serverId().equals(server)) {
            throw rejected("ROLE_UNAVAILABLE");
        }
        return actor;
    }

    private AdventureDiaryCalendar calendar(String server, long now) {
        return AdventureDiaryCalendar.at(repository.openedAt(server), now, clock.zone(), rules);
    }

    private Round round(String server, String role, long now) {
        var calendar = calendar(server, now);
        return new Round(new Key(server, role, calendar.roundId()), calendar);
    }

    private Status current(Actor actor, String role, long now) {
        var round = round(actor.serverId(), role, now);
        return view(actor, round, round.calendar().active() ? repository.state(round.key()) : State.EMPTY);
    }

    /** 同一轮的事实、展示和手领共用原目标，后续轮次按新表匹配。 */
    private List<AdventureDiaryRules.Task> taskRules(Round round) {
        var tasks = rules.tasks(round.key().roundId(), round.calendar().dayIndex());
        if (round.calendar().dayIndex() == 1 && repository.usesLegacySummon(round.key())) {
            return tasks.stream().map(AdventureDiaryRules.Task::forLegacyRound).toList();
        }
        return tasks;
    }

    private List<Task> tasks(Round round) {
        String period = round.calendar().periodKey();
        var progress = repository.progress(round.key(), period);
        return taskRules(round).stream().map(task -> {
            var value = progress.getOrDefault(task.id(), Progress.EMPTY);
            return new Task(task.id(), period, task.kind().name(), task.target(), task.goal(), value.amount(),
                    task.xp(), value.claimed());
        }).toList();
    }

    private Status view(Actor actor, Round round, State state) {
        var calendar = round.calendar();
        boolean unlocked = actor.level() >= rules.unlockLevel();
        boolean available = unlocked && calendar.active();
        int roundId = round.key().roundId();
        var levelRules = available ? rules.levelTiers(roundId) : List.<AdventureDiaryRules.Tier>of();
        var rechargeRules = available ? rules.rechargeTiers(roundId) : List.<AdventureDiaryRules.Tier>of();
        var claimed = available ? repository.claims(round.key()) : Set.<RewardKey>of();
        var levelTiers = levelRules.stream().map(tier -> new LevelTier(tier.id(), Math.toIntExact(tier.threshold()),
                tier.rewards(), claimed.contains(rewardKey(Kind.LEVEL, tier.id())))).toList();
        var rechargeTiers = rechargeRules.stream().map(tier -> new RechargeTier(tier.id(), tier.threshold(),
                tier.rewards(), claimed.contains(rewardKey(Kind.RECHARGE, tier.id())))).toList();
        var tasks = available ? tasks(round) : List.<Task>of();
        int level = (int) levelTiers.stream().filter(tier -> state.xp() >= tier.requiredXp()).count();
        int nextXp = level < levelTiers.size() ? levelTiers.get(level).requiredXp() : 0;
        return new Status(round.key().roleId(), calendar.active(), unlocked, rules.unlockLevel(), roundId,
                rules.totalRounds(), calendar.dayIndex(), optional(calendar.startsAtMs()),
                optional(calendar.endsAtMs()), optional(calendar.dayEndsAtMs()), optional(calendar.nextStartsAtMs()),
                level, rules.maxLevel(), state.xp(), nextXp, rules.currency(), state.accruedMinor(),
                tasks.stream().anyMatch(Task::claimable),
                levelTiers.stream().anyMatch(tier -> !tier.claimed() && state.xp() >= tier.requiredXp()),
                rechargeTiers.stream().anyMatch(tier -> !tier.claimed() && state.accruedMinor() >= tier.requiredMinor()),
                tasks, levelTiers, rechargeTiers);
    }

    private static Long optional(long timestamp) {
        return timestamp == 0 ? null : timestamp;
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
}
