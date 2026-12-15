/** 先知之树的角色事务。抽数、幸运值、置换结果和资产在同一把角色锁下提交。 */
package com.funsgamex.mxzg.prophet;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRules.Kind;
import com.funsgamex.mxzg.hero.HeroRosterChange;
import com.funsgamex.mxzg.hero.HeroSwapService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.prophet.ProphetRepository.Command;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class ProphetService {
    public record Pending(String beginRequestId, String sourceInstanceId, int sourceTemplateId,
                          int sourceStar, int targetTemplateId, int paidCount) {}
    public record State(String roleId, long revision, long totalDraws, boolean firstDrawAvailable,
                        List<Integer> poolMiss, Pending pending) {
        State next(long total, List<Integer> miss, Pending swap) {
            return new State(roleId, Math.incrementExact(revision), total, total == 0, List.copyOf(miss), swap);
        }
    }
    public record Receipt(String requestId, State state, long assetRevision, RewardGrantResult actual) {}
    public enum Decision { ACCEPT, DISCARD }

    private final SessionService sessions;
    private final RoleRepository roles;
    private final ProphetRepository repository;
    private final ProphetRules rules;
    private final InventoryService inventory;
    private final RewardGrantService grants;
    private final HeroSwapService heroes;
    private final AssetSyncService sync;
    private final GameClock clock;
    private final ApplicationEventPublisher events;

    ProphetService(SessionService sessions, RoleRepository roles, ProphetRepository repository, ProphetRules rules,
            InventoryService inventory, RewardGrantService grants, HeroSwapService heroes, AssetSyncService sync,
            GameClock clock, ApplicationEventPublisher events) {
        this.sessions = sessions;
        this.roles = roles;
        this.repository = repository;
        this.rules = rules;
        this.inventory = inventory;
        this.grants = grants;
        this.heroes = heroes;
        this.sync = sync;
        this.clock = clock;
        this.events = events;
    }

    /** 重登查询不受等级回调影响，允许找回待确认命令。 */
    public State state(String token) {
        return repository.state(lockRole(token));
    }

    /** 仅首次成功结算推进所选池并投递一次永久成就和限时活动事实。 */
    public Receipt draw(String token, String requestId, int pool) {
        String role = lockRole(token);
        requireId(requestId);
        if (pool < 1 || pool > 4) {
            throw rejected("PROPHET_INVALID_POOL");
        }
        var command = new Command(requestId, "DRAW", Integer.toString(pool));
        var saved = repository.replay(role, command);
        if (saved != null) {
            return saved;
        }
        requireLevel(role);
        State state = repository.state(role);
        debit(role, rules.drawCost(), "PROPHET_INSUFFICIENT_ORBS");
        long now = clock.epochSeconds();
        var random = ThreadLocalRandom.current();
        var miss = new ArrayList<>(state.poolMiss());
        var draw = rules.draw(pool, state.totalDraws(), miss.get(pool - 1), random);
        miss.set(pool - 1, draw.nextMiss());
        var rewards = new ArrayList<Reward>();
        rewards.add(draw.reward());
        rewards.addAll(rules.bonuses());
        var actual = grants.grant(role, rewards, new RewardGrantService.Context(now, 0), random);
        sync.changed(role);
        var result = save(command, state.next(Math.incrementExact(state.totalDraws()), miss, state.pending()), actual);
        events.publishEvent(new QuestProgressEvent(role, QuestMetric.PROPHECY, 0, 1, now));
        events.publishEvent(new HeroPassFact(role, Kind.PROPHECY, 0, 1, now));
        return result;
    }

    /** 收费按当前星，目标池按模板原星。已挂起的结果只能确认或放弃。 */
    public Receipt swapBegin(String token, String requestId, String heroId, int expectedTemplateId, int expectedStar) {
        String role = lockRole(token);
        requireId(requestId);
        requireId(heroId);
        var command = new Command(requestId, "BEGIN", heroId + ":" + expectedTemplateId + ":" + expectedStar);
        var saved = repository.replay(role, command);
        if (saved != null) {
            return saved;
        }
        requireLevel(role);
        State state = repository.state(role);
        if (state.pending() != null) {
            throw rejected("PROPHET_SWAP_PENDING");
        }
        long now = clock.epochSeconds();
        var source = heroes.requireSource(role, heroId, expectedTemplateId, expectedStar, now);
        if (!rules.canSwap(source.templateId(), source.star())) {
            throw rejected("PROPHET_HERO_UNSUPPORTED");
        }
        Reward cost = rules.swapCost(source.star());
        debit(role, cost, "PROPHET_INSUFFICIENT_ESSENCE");
        int target = rules.swapTarget(source.templateId(), ThreadLocalRandom.current());
        var pending = new Pending(requestId, source.id(), source.templateId(), source.star(), target,
                Math.toIntExact(cost.quantity()));
        repository.begin(role, pending, now);
        sync.changed(role);
        return save(command, state.next(state.totalDraws(), state.poolMiss(), pending), null);
    }

    /** 绑定原申请号，迟到的决定不能影响下一笔。放弃只释放挂起，不退款也不改变资产版本。 */
    public Receipt swapResolve(String token, String requestId, String beginRequestId, Decision decision) {
        String role = lockRole(token);
        requireId(requestId);
        requireId(beginRequestId);
        if (decision == null) {
            throw rejected("PROPHET_INVALID_DECISION");
        }
        var command = new Command(requestId, "RESOLVE", beginRequestId + ":" + decision);
        var saved = repository.replay(role, command);
        if (saved != null) {
            return saved;
        }
        State state = repository.state(role);
        Pending pending = state.pending();
        if (pending == null) {
            throw rejected("PROPHET_SWAP_NOT_FOUND");
        }
        if (!pending.beginRequestId().equals(beginRequestId)) {
            throw rejected("PROPHET_SWAP_MISMATCH");
        }
        if (decision == Decision.ACCEPT) {
            requireLevel(role);
            long now = clock.epochSeconds();
            var source = heroes.requireSource(role, pending.sourceInstanceId(), pending.sourceTemplateId(),
                    pending.sourceStar(), now);
            events.publishEvent(new HeroRosterChange.Acquired(role, source.star(), 1));
            heroes.replace(role, source, pending.targetTemplateId());
            sync.changed(role);
            events.publishEvent(new HeroPassFact(role, Kind.GET_HERO, source.star(), 1, now));
        }
        repository.resolve(role, beginRequestId);
        return save(command, state.next(state.totalDraws(), state.poolMiss(), null), null);
    }

    private Receipt save(Command command, State state, RewardGrantResult actual) {
        var result = new Receipt(command.requestId(), state, roles.revision(state.roleId()), actual);
        repository.save(state, command, result);
        return result;
    }

    /** 等待并发事务释放行锁后再次确认凭证，禁止旧会话操作。 */
    private String lockRole(String token) {
        String role = sessions.requireRole(token);
        roles.lock(role);
        if (!role.equals(sessions.requireRole(token))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
        }
        return role;
    }

    private void requireLevel(String role) {
        if (roles.findById(role).orElseThrow().level() < rules.minimumLevel()) {
            throw rejected("PROPHET_LEVEL");
        }
    }

    private void debit(String role, Reward cost, String error) {
        if (!inventory.debit(role, cost.itemId(), cost.quantity())) {
            throw rejected(error);
        }
    }

    private static void requireId(String id) {
        if (!RewardReceiptPayloads.validId(id)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "INVALID_MESSAGE");
        }
    }

    private static ResponseStatusException rejected(String code) {
        return new ResponseStatusException(HttpStatus.CONFLICT, code);
    }
}
