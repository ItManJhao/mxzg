/**
 * 酒馆派遣的正常玩家入口。角色行锁下保存任务、余额、时间与成功回执，派遣计数和领取资产随同一事务提交。
 */
package com.funsgamex.mxzg.tavern;

import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.hero.HeroOccupancy;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRules.Kind;
import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.campaign.MainChapterRules;
import com.funsgamex.mxzg.campaign.MainChapterService;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.hero.HeroSkillPanelRules;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.privilege.PrivilegeGiftService;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.tavern.TavernDispatchRules.Requirement;
import com.funsgamex.mxzg.tavern.TavernDispatchRules.TaskRule;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.regex.Pattern;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class TavernDispatchService {
    /** 主动刷新成功，排除换日、任务板初始化和旧命令重放。 */
    public record Refreshed(String roleId, long occurredAtSeconds) {}

    /** 请求和派遣任务的规范持久 UUID 格式。 */
    private static final Pattern UUID_FORMAT = Pattern.compile("[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}");
    private static final int ADVANCED_CAFE_GIFT_ID = 100700;
    private static final int LUXURY_CAFE_GIFT_ID = 100800;

    /** endsAt 为零表示待派遣，非零为可领取的服务器 Unix 秒。heroLimit 是允许选择的上限。 */
    public record Task(String taskId, int configId, int stars, int durationSeconds, int pointCost, int heroLimit,
                       List<Requirement> requirements, List<Reward> rewards, List<String> heroIds, long endsAt) {}

    /** 当前角色货架、免费刷新数、余额与刷新报价所对应的资产版本。resetAt 使用服务器 Unix 秒。 */
    public record State(String roleId, long assetRevision, long adventurePoints, int freeRefreshes, long resetAt,
                        List<Task> tasks, long adventurePointLimit, int refreshItemId, int refreshGemCost) {}

    /** 冻结的原操作回执，断线和幂等重试恢复相同 ID、版本与实际奖励。 */
    public record Receipt(String requestId, String receiptId, String roleId, long assetRevision,
                          State state, RewardFeedbackService.Notice rewardNotice) {}

    /** 回执保留动作、任务身份与规范化参数，防止相同请求号转作其他操作。 */
    record Command(String requestId, String operation, String taskId, String arguments) {}

    /** 持久化任务信息，通过策划 ID 装配投影。 */
    record Dispatch(String taskId, int configId, int order, long endsAt, List<String> heroIds) {}

    /** 刷新状态。history 跨日保留，计次、特殊任务限制和两项特权触发标记在区服零点重置。 */
    record Board(long resetAt, int refreshCount, Map<Integer, Integer> history, Map<Integer, Integer> daily,
                 boolean advancedPrivilegeGuaranteed, boolean luxuryPrivilegeGuaranteed) {}

    /** 校验时只使用模板元素、职业和真实星级。 */
    private record EligibleHero(int stars, int element, int profession) {
        /** 零为通配，按正常选择流程用精确元素和职业匹配。 */
        private boolean fulfills(Requirement condition) {
            return stars >= condition.minStar() && (condition.element() == 0 || element == condition.element())
                    && (condition.profession() == 0 || profession == condition.profession());
        }
    }

    /** Spring 注入的登录状态，会话按初次获取及角色锁后分别复核。 */
    private final SessionService sessions;
    private final HeroOccupancy occupancy;
    /** 唯一角色资产锁、扣钻与版本入口。 */
    private final RoleRepository roles;
    /** 派遣货架与持久成功回执的 SQL 入口。 */
    private final TavernDispatchRepository repository;
    /** 角色实际英雄实例的归属与星级入口。 */
    private final HeroRepository heroes;
    /** 查模板元素与职业，选英雄不可由客户端提供这两项。 */
    private final HeroSkillPanelRules heroRules;
    /** 生成任务、选池和开放条件的策划规则。 */
    private final TavernDispatchRules rules;
    /** 唯一冒险点余额读写入口。 */
    private final TavernPointService points;
    /** 主线状态用于计算同一角色的冒险点上限。 */
    private final MainChapterService chapters;
    /** 依据最高通关推导冒险点上限。 */
    private final MainChapterRules chapterRules;
    /** 免费次数用完后，从背包扣唯一刷新券。 */
    private final InventoryService inventory;
    /** 奖励根据配置由通用发奖服务发放，预览奖励不可直接写资产。 */
    private final RewardGrantService grants;
    /** 奖励展示随同一发放提交，重放恢复原 notice。 */
    private final RewardFeedbackService feedback;
    /** 游戏服务时钟，派遣端和客户端共享同一 Unix 时间。 */
    private final GameClock clock;
    /** 角色提交后的资产版本与快照通知出口。 */
    private final AssetSyncService sync;
    /** 派遣时间固定后在原事务同步提交每日接取计数。 */
    private final ApplicationEventPublisher events;
    private final PrivilegeGiftService gifts;

    /** 注入现行身份、事务、角色与资产服务，不建立第二套库存或客户端可改的时钟。 */
    public TavernDispatchService(SessionService sessions, RoleRepository roles, TavernDispatchRepository repository,
            HeroRepository heroes, HeroSkillPanelRules heroRules, TavernDispatchRules rules, TavernPointService points,
            MainChapterService chapters, MainChapterRules chapterRules, InventoryService inventory,
            RewardGrantService grants, RewardFeedbackService feedback, GameClock clock, AssetSyncService sync,
            ApplicationEventPublisher events, PrivilegeGiftService gifts, HeroOccupancy occupancy) {
        this.sessions = sessions;
        this.occupancy = occupancy;
        this.roles = roles;
        this.repository = repository;
        this.heroes = heroes;
        this.heroRules = heroRules;
        this.rules = rules;
        this.points = points;
        this.chapters = chapters;
        this.chapterRules = chapterRules;
        this.inventory = inventory;
        this.grants = grants;
        this.feedback = feedback;
        this.clock = clock;
        this.sync = sync;
        this.events = events;
        this.gifts = gifts;
        grants.requireSupported(rules.rewardIds());
    }

    /** 首次打开懒建固定任务，重登读取原任务和倒计时，状态中只公开当前角色数据。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public State state(String token) {
        String role = authorizedRole(token);
        return present(token, role, loadBoard(role, clock.epochSeconds()));
    }

    /** 按本次确认见到的资产版本刷新：免费、刷新券、钻石。已派遣任务与英雄列表保留。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt refresh(String token, String requestId, long expectedRevision) {
        requireUuid(requestId, "INVALID_REQUEST_ID");
        if (expectedRevision < 0 || expectedRevision > TavernPointRules.MAX_SAFE_INTEGER) {
            throw reject(HttpStatus.BAD_REQUEST, "TAVERN_INVALID_REVISION");
        }
        String role = authorizedRole(token);
        var command = new Command(requestId, "REFRESH", "", Long.toString(expectedRevision));
        var saved = repository.replay(role, command);
        if (saved != null) {
            return saved;
        }
        if (roles.revision(role) != expectedRevision) {
            throw reject(HttpStatus.CONFLICT, "TAVERN_STALE_STATE");
        }
        long now = clock.epochSeconds();
        var board = loadBoard(role, now);
        long free = rules.freeRefreshes();
        if (board.refreshCount() >= free && !inventory.debit(role, rules.refreshItemId(), 1)
                && !roles.debitDiamonds(role, rules.refreshGemCost())) {
            throw reject(HttpStatus.CONFLICT, "TAVERN_INSUFFICIENT_REFRESH_COST");
        }
        int count = Math.incrementExact(board.refreshCount());
        // 特权只在当日指定序号生效；购买沿用免费、券、钻石共用的成功刷新序号。
        boolean guaranteeFour = count == 1 && !board.advancedPrivilegeGuaranteed()
                && gifts.live(role, ADVANCED_CAFE_GIFT_ID, now);
        boolean guaranteeFive = count == 3 && !board.luxuryPrivilegeGuaranteed()
                && gifts.live(role, LUXURY_CAFE_GIFT_ID, now);
        var draw = rules.draw(count, board.history(), board.daily(), guaranteeFour, guaranteeFive,
                ThreadLocalRandom.current());
        repository.removeOffers(role);
        repository.addOffers(role, draw.tasks());
        var next = new Board(board.resetAt(), count, draw.history(), draw.daily(),
                board.advancedPrivilegeGuaranteed() || guaranteeFour, board.luxuryPrivilegeGuaranteed() || guaranteeFive);
        repository.updateBoard(role, next);
        var receipt = commit(token, role, command, next, 0, null);
        events.publishEvent(new Refreshed(role, now));
        return receipt;
    }

    /** 校验可选英雄和任务状态，原子扣冒险点、保存结束时间与当日接取次数。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt dispatch(String token, String requestId, String taskId, List<String> heroIds) {
        requireUuid(requestId, "INVALID_REQUEST_ID");
        requireUuid(taskId, "TAVERN_INVALID_TASK_ID");
        if (heroIds == null || heroIds.isEmpty() || heroIds.size() > 8
                || heroIds.stream().anyMatch(id -> id == null || id.isBlank() || id.length() > 36)
                || new HashSet<>(heroIds).size() != heroIds.size()) {
            throw reject(HttpStatus.BAD_REQUEST, "TAVERN_INVALID_HERO_LIST");
        }
        var selected = heroIds.stream().sorted().toList();
        var command = new Command(requestId, "START", taskId, repository.encodeHeroes(selected));
        String role = authorizedRole(token);
        var saved = repository.replay(role, command);
        if (saved != null) {
            return saved;
        }
        long now = clock.epochSeconds();
        var board = loadBoard(role, now);
        var tasks = repository.tasks(role);
        var task = requireTask(tasks, taskId);
        if (task.endsAt() != 0) {
            throw reject(HttpStatus.CONFLICT, "TAVERN_ALREADY_STARTED");
        }
        var rule = rules.task(task.configId());
        occupancy.requireMutable(role, selected);
        verifyTeam(role, selected, tasks, rule);
        if (!points.debit(role, rule.pointCost())) {
            throw reject(HttpStatus.CONFLICT, "TAVERN_INSUFFICIENT_POINTS");
        }
        repository.assign(role, taskId, Math.addExact(now, rule.durationSeconds()), selected);
        events.publishEvent(new QuestProgressEvent(role, QuestMetric.ACCEPT_TAVERN_TASK, 0, 1, now));
        events.publishEvent(new HeroPassFact(role, Kind.ACCEPT_TAVERN_TASK, rule.stars(), 1, now));
        return commit(token, role, command, board, rule.stars(), null);
    }

    /** 倒计时完成后领取并释放英雄。到账、任务销账和同请求重放在一个提交里。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt claim(String token, String requestId, String taskId) {
        requireUuid(requestId, "INVALID_REQUEST_ID");
        requireUuid(taskId, "TAVERN_INVALID_TASK_ID");
        var command = new Command(requestId, "CLAIM", taskId, "");
        String role = authorizedRole(token);
        var saved = repository.replay(role, command);
        if (saved != null) {
            return saved;
        }
        long now = clock.epochSeconds();
        var board = loadBoard(role, now);
        var task = requireTask(repository.tasks(role), taskId);
        if (task.endsAt() == 0 || task.endsAt() > now) {
            throw reject(HttpStatus.CONFLICT, "TAVERN_NOT_READY");
        }
        var rule = rules.task(task.configId());
        var actual = grants.grant(role, rule.rewards(), new RewardGrantService.Context(now, pointLimit(token)),
                ThreadLocalRandom.current());
        repository.remove(role, taskId);
        events.publishEvent(new HeroPassFact(role, Kind.COMPLETE_TAVERN_TASK, 0, 1, now));
        return commit(token, role, command, board, rule.stars(), actual);
    }

    /** 角色锁后复核当前连接令牌和等级，低于门槛不能读写货架及冒险点。 */
    private String authorizedRole(String token) {
        String role = sessions.requireRole(token);
        roles.lock(role);
        if (!role.equals(sessions.requireRole(token))) {
            throw reject(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
        }
        if (roles.findById(role).orElseThrow().level() < rules.minimumLevel()) {
            throw reject(HttpStatus.FORBIDDEN, "TAVERN_LOCKED");
        }
        return role;
    }

    /** 新角色领取初始货架，跨日清刷新次数、特殊任务当日限制和特权触发标记。 */
    private Board loadBoard(String role, long now) {
        var board = repository.board(role);
        if (board != null && now < board.resetAt()) {
            return board;
        }
        long resetAt = Instant.ofEpochSecond(now).atZone(clock.zone()).toLocalDate().plusDays(1)
                .atStartOfDay(clock.zone()).toEpochSecond();
        var next = new Board(resetAt, 0, board == null ? Map.of() : board.history(), Map.of(), false, false);
        if (board == null) {
            repository.createBoard(role, next);
            repository.addOffers(role, rules.initialTasks());
        } else {
            repository.updateBoard(role, next);
        }
        return next;
    }

    /** 查询角色内的任务，其他角色任务和已领取任务返回同一个业务错误。 */
    private static Dispatch requireTask(List<Dispatch> tasks, String taskId) {
        return tasks.stream().filter(task -> task.taskId().equals(taskId)).findFirst()
                .orElseThrow(() -> reject(HttpStatus.NOT_FOUND, "TAVERN_TASK_MISSING"));
    }

    /** 用真实英雄模板与星级验证无序小队，英雄领取结算后才能再次派遣。 */
    private void verifyTeam(String role, List<String> selected, List<Dispatch> tasks, TaskRule rule) {
        if (selected.size() > rule.heroLimit()) {
            throw reject(HttpStatus.BAD_REQUEST, "TAVERN_TOO_MANY_HEROES");
        }
        var occupied = new HashSet<String>();
        tasks.forEach(task -> occupied.addAll(task.heroIds()));
        var team = new ArrayList<EligibleHero>(selected.size());
        for (String id : selected) {
            if (occupied.contains(id)) {
                throw reject(HttpStatus.CONFLICT, "TAVERN_HERO_BUSY");
            }
            HeroProfile hero = heroes.find(role, id).orElseThrow(
                    () -> reject(HttpStatus.BAD_REQUEST, "TAVERN_HERO_MISSING"));
            if (!hero.id().equals(id)) {
                throw reject(HttpStatus.BAD_REQUEST, "TAVERN_HERO_MISSING");
            }
            var identity = heroRules.battleIdentity(hero.templateId());
            team.add(new EligibleHero(hero.star(), identity.element(), identity.job()));
        }
        for (var condition : rule.requirements()) {
            if (team.stream().noneMatch(hero -> hero.fulfills(condition))) {
                throw reject(HttpStatus.BAD_REQUEST, "TAVERN_HERO_REQUIREMENTS");
            }
        }
    }

    /** 依据本角色真实最高已通关关卡计算酒馆余额上限。 */
    private long pointLimit(String token) {
        return chapterRules.tavernLimit(chapters.current(token).maxCleared());
    }

    /** 用可信配置解释持久任务，按同一资产版本返回余额和刷新次序。 */
    private State present(String token, String role, Board board) {
        long limit = pointLimit(token);
        var balance = points.current(role, limit);
        var tasks = repository.tasks(role).stream().map(this::presentTask).toList();
        int free = Math.max(0, rules.freeRefreshes() - board.refreshCount());
        return new State(role, roles.revision(role), balance.adventureCount(), free, board.resetAt(), tasks,
                limit, rules.refreshItemId(), rules.refreshGemCost());
    }

    /** 按任务配置主键组装玩家列表条目，英雄与完成时间从角色任务状态读取。 */
    private Task presentTask(Dispatch task) {
        var rule = rules.task(task.configId());
        return new Task(task.taskId(), rule.id(), rule.stars(), rule.durationSeconds(), rule.pointCost(),
                rule.heroLimit(), rule.requirements(), rule.rewards(), task.heroIds(), task.endsAt());
    }

    /** 一次事务统一递增版本，保存可重放回执并登记可选的真实发奖通知。 */
    private Receipt commit(String token, String role, Command command, Board board, int stars,
                           RewardGrantResult actual) {
        sync.changed(role);
        var state = present(token, role, board);
        String receiptId = UUID.randomUUID().toString();
        var notice = actual == null ? null : feedback.publish(receiptId, role, state.assetRevision(),
                RewardFeedbackService.Mode.POPUP, actual, command.requestId());
        var receipt = new Receipt(command.requestId(), receiptId, role, state.assetRevision(), state, notice);
        repository.saveReceipt(role, command, stars, receipt);
        return receipt;
    }

    /** 拒绝不符合持久协议形状的请求或任务 ID。 */
    private static void requireUuid(String value, String code) {
        if (value == null || !UUID_FORMAT.matcher(value).matches()) {
            throw reject(HttpStatus.BAD_REQUEST, code);
        }
    }

    /** 在统一 WebSocket 业务错误边界交付稳定错误码。 */
    private static ResponseStatusException reject(HttpStatus status, String code) {
        return new ResponseStatusException(status, code);
    }
}
