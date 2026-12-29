/** 冥域魔都事务入口。角色锁内先恢复旧回执，再判断今日门禁、进度、费用并结算。 */
package com.funsgamex.mxzg.hades;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.hades.HadesRepository.Archive;
import com.funsgamex.mxzg.hades.HadesRepository.Progress;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.protocol.GameProtocol.*;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.world.WorldLevelService;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class HadesService {
    private static final ZoneId SHANGHAI = ZoneId.of("Asia/Shanghai");
    private static final int DIAMOND = 900002;

    enum Action { CHALLENGE, SWEEP }
    record Command(Action action, String requestId, int domain, int expected) {}
    record State(String roleId, Archive progress, int maxSweeps, long resetAt, int roleLevel,
                 int worldLevel, long assetRevision) {
        HadesState message() {
            var first = progress.first();
            var second = progress.second();
            return HadesState.newBuilder().setRoleId(roleId)
                    .setDomain1Floor(first.floor()).setDomain1ReachedAt(first.reachedAt()).setDomain1Power(first.power())
                    .setDomain2Floor(second.floor()).setDomain2ReachedAt(second.reachedAt()).setDomain2Power(second.power())
                    .setSweepCount(progress.sweeps()).setMaxSweepCount(maxSweeps).setResetAtSeconds(resetAt)
                    .setRequiredRoleLevel(roleLevel).setRequiredWorldLevel(worldLevel).setAssetRevision(assetRevision)
                    .build();
        }
    }

    record Receipt(Command command, State state, int floor, boolean won, List<Reward> rewards,
                   @JsonIgnore BattleReplay report) {
        List<SmithItemAmount> items() {
            return rewards.stream().map(item -> SmithItemAmount.newBuilder()
                    .setItemId(item.itemId()).setQuantity(item.quantity()).build()).toList();
        }
    }

    private final SessionService sessions;
    private final RoleRepository roles;
    private final WorldLevelService worlds;
    private final HadesRules rules;
    private final HadesRepository repository;
    private final HeroBattleInputService inputs;
    private final HeroMainPowerService power;
    private final HadesBattle battle;
    private final InventoryService inventory;
    private final RewardGrantService grants;
    private final AssetSyncService assets;
    private final RewardFeedbackService feedback;
    private final GameClock clock;

    HadesService(SessionService sessions, RoleRepository roles, WorldLevelService worlds, HadesRules rules,
                 HadesRepository repository, HeroBattleInputService inputs, HeroMainPowerService power,
                 HadesBattle battle, InventoryService inventory, RewardGrantService grants,
                 AssetSyncService assets, RewardFeedbackService feedback, GameClock clock) {
        this.sessions = sessions;
        this.roles = roles;
        this.worlds = worlds;
        this.rules = rules;
        this.repository = repository;
        this.inputs = inputs;
        this.power = power;
        this.battle = battle;
        this.inventory = inventory;
        this.grants = grants;
        this.assets = assets;
        this.feedback = feedback;
        this.clock = clock;
    }

    /** 入口可在未达标时读取双域进度与门槛。建档、跨日均不改资产。 */
    public HadesState info(String token) {
        var role = lockRole(token);
        var now = clock.instant().atZone(SHANGHAI);
        return snapshot(role.id(), repository.load(role.id(), now.toLocalDate()), now).message();
    }

    /** 分域本服榜。榜外本人使用档案战力，无通关记录时为零。 */
    public HadesRankState rank(String token, HadesRankRequest request) {
        if (request == null || !validDomain(request.getDomain())) {
            throw rejected("HADES_INVALID");
        }
        var role = lockRole(token);
        int domain = request.getDomain();
        var progress = repository.load(role.id(), clock.instant().atZone(SHANGHAI).toLocalDate()).domain(domain);
        var entries = repository.rank(role.serverId(), domain);
        var own = entries.stream().filter(entry -> role.id().equals(entry.getRoleId())).findFirst()
                .orElseGet(() -> HadesRankEntry.newBuilder().setRoleId(role.id()).setRank(0)
                        .setName(role.nickname()).setLevel(role.level()).setHeadId(role.basics().headId())
                        .setBorderId(role.basics().borderId()).setFloor(progress.floor())
                        .setReachedAt(progress.reachedAt()).setPower(progress.power()).build());
        return HadesRankState.newBuilder().setRoleId(role.id()).setDomain(domain)
                .addAllEntries(entries).setOwn(own).build();
    }

    /** 只允许挑战下一层，因此胜利必为首通。 */
    public HadesChallengeReceipt challenge(String token, HadesChallengeRequest request) {
        if (request == null || request.getExpectedFloor() < 1 || request.getExpectedFloor() > rules.maxFloor()) {
            throw rejected("HADES_INVALID");
        }
        var result = execute(token, new Command(Action.CHALLENGE, request.getRequestId(),
                request.getDomain(), request.getExpectedFloor()));
        return HadesChallengeReceipt.newBuilder().setRequestId(request.getRequestId()).setDomain(request.getDomain())
                .setFloor(result.floor()).setWon(result.won()).setFirstClear(result.won())
                .setState(result.state().message()).addAllRewards(result.items()).setBattleReport(result.report()).build();
    }

    /** 预期次数是扣费前的两域共享计数，防止连点跨入付费档。 */
    public HadesSweepReceipt sweep(String token, HadesSweepRequest request) {
        if (request == null || request.getExpectedSweepCount() < 0
                || request.getExpectedSweepCount() >= rules.maxSweepCount()) {
            throw rejected("HADES_INVALID");
        }
        var result = execute(token, new Command(Action.SWEEP, request.getRequestId(),
                request.getDomain(), request.getExpectedSweepCount()));
        return HadesSweepReceipt.newBuilder().setRequestId(request.getRequestId()).setDomain(request.getDomain())
                .setSweptFloor(result.floor()).setSweepCount(result.state().progress().sweeps())
                .setState(result.state().message()).addAllRewards(result.items()).build();
    }

    private static boolean validDomain(int domain) {
        return domain == 1 || domain == 2;
    }

    /** 获取锁后重新鉴权，排队期间会话切换立即中止。 */
    private RoleProfile lockRole(String token) {
        String role = sessions.requireRole(token);
        roles.lock(role);
        if (!role.equals(sessions.requireRole(token))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
        }
        return roles.findById(role).orElseThrow();
    }

    /** 跨日、满层、降级或材料耗尽后的同号重试仍返回原结果，不重复推送。 */
    private Receipt execute(String token, Command command) {
        if (!RewardReceiptPayloads.validId(command.requestId()) || !validDomain(command.domain())) {
            throw rejected("HADES_INVALID");
        }
        var role = lockRole(token);
        var previous = repository.replay(role.id(), command);
        if (previous != null) {
            return previous;
        }
        if (role.level() < rules.requiredRoleLevel()) {
            throw rejected("HADES_ROLE_LEVEL");
        }
        if (worlds.current(role.serverId()).level() < rules.requiredWorldLevel()) {
            throw rejected("HADES_WORLD_LEVEL");
        }
        var now = clock.instant().atZone(SHANGHAI);
        var progress = repository.load(role.id(), now.toLocalDate());
        var result = switch (command.action()) {
            case CHALLENGE -> fight(token, role, command, progress, now);
            case SWEEP -> sweepPassed(role, command, progress, now);
        };
        repository.record(result, now.toEpochSecond());
        return result;
    }

    private State snapshot(String role, Archive progress, ZonedDateTime now) {
        return new State(role, progress, rules.maxSweepCount(),
                now.toLocalDate().plusDays(1).atStartOfDay(SHANGHAI).toEpochSecond(),
                rules.requiredRoleLevel(), rules.requiredWorldLevel(), roles.revision(role));
    }

    /** 以同一份主队快照开战和计分。败战只扣券，不动上次通关档案。 */
    private Receipt fight(String token, RoleProfile role, Command cmd, Archive progress, ZonedDateTime now) {
        int cleared = progress.domain(cmd.domain()).floor();
        if (cleared >= rules.maxFloor()) {
            throw rejected("HADES_MAX_FLOOR");
        }
        if (cmd.expected() != cleared + 1) {
            throw rejected("HADES_FLOOR_MISMATCH");
        }
        var input = inputs.current(token);
        if (input.units().isEmpty()) {
            throw rejected("HADES_EMPTY_TEAM");
        }
        var floor = rules.floor(cmd.domain(), cmd.expected());
        pay(role, List.of(floor.cost()));
        var result = battle.fight(input, floor);
        List<Reward> rewards = List.of();
        if (result.won()) {
            int score = power.scoreFormation(input.units().stream().map(HeroBattleInputService.Unit::hero).toList(),
                    input.dragon());
            var win = new Progress(floor.floor(), now.toEpochSecond(), score);
            repository.advance(role.id(), cmd.domain(), win);
            progress = cmd.domain() == 1 ? new Archive(win, progress.second(), progress.sweeps())
                    : new Archive(progress.first(), win, progress.sweeps());
            rewards = grant(role.id(), cmd, floor.firstReward(), now.toEpochSecond());
        }
        return new Receipt(cmd, snapshot(role.id(), progress, now), floor.floor(), result.won(), rewards,
                result.battleReport());
    }

    /** 扫荡不接受预览层号，按当前选定域从第一层累加到最高通关层。 */
    private Receipt sweepPassed(RoleProfile role, Command cmd, Archive progress, ZonedDateTime now) {
        int floor = progress.domain(cmd.domain()).floor();
        if (floor == 0) {
            throw rejected("HADES_SWEEP_LOCKED");
        }
        if (progress.sweeps() >= rules.maxSweepCount()) {
            throw rejected("HADES_SWEEP_COUNT_MAX");
        }
        if (cmd.expected() != progress.sweeps()) {
            throw rejected("HADES_SWEEP_COUNT_MISMATCH");
        }
        int count = progress.sweeps() + 1;
        pay(role, rules.sweepCost(count));
        repository.sweep(role.id());
        var updated = new Archive(progress.first(), progress.second(), count);
        var rewards = grant(role.id(), cmd, rules.sweepRewards(cmd.domain(), floor), now.toEpochSecond());
        return new Receipt(cmd, snapshot(role.id(), updated, now), floor, false, rewards, null);
    }

    /** 角色锁内先校验全组，再按库存与钱包各自的条件更新扣款。失败抛出并回滚整笔事务。 */
    private void pay(RoleProfile role, List<Reward> costs) {
        for (var cost : costs) {
            long balance = cost.itemId() == DIAMOND ? role.diamonds()
                    : inventory.find(role.id(), cost.itemId()).map(InventoryService.Item::quantity).orElse(0L);
            if (balance < cost.quantity()) {
                throw rejected(cost.itemId() == DIAMOND ? "NOT_ENOUGH_DIAMONDS" : "HADES_TICKET_INSUFFICIENT");
            }
        }
        for (var cost : costs) {
            if (cost.itemId() == DIAMOND) {
                if (!roles.debitDiamonds(role.id(), cost.quantity())) {
                    throw rejected("NOT_ENOUGH_DIAMONDS");
                }
            } else if (!inventory.debit(role.id(), cost.itemId(), cost.quantity())) {
                throw rejected("HADES_TICKET_INSUFFICIENT");
            }
        }
        assets.changed(role.id());
    }

    /** 挑战走战后结算，只有扫荡发提交后奖励弹窗。 */
    private List<Reward> grant(String role, Command cmd, List<Reward> rewards, long seconds) {
        var actual = grants.grant(role, rewards, new RewardGrantService.Context(seconds, 0), ThreadLocalRandom.current());
        if (cmd.action() == Action.SWEEP) {
            feedback.publish(cmd.requestId(), role, roles.revision(role), RewardFeedbackService.Mode.POPUP,
                    actual, cmd.requestId());
        }
        return actual.items().stream().map(item -> new Reward(item.itemId(), item.credited())).toList();
    }
}
