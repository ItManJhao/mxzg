/** 诸神遗迹唯一事务入口。角色锁内二次鉴权、按上海日历重置、结算并冻结写操作。 */
package com.funsgamex.mxzg.ruins;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.hero.GodEquipmentAccess;
import com.funsgamex.mxzg.hero.GodEquipmentRules;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.rank.RankService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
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
public class GodRelicService {
    private static final ZoneId SHANGHAI = ZoneId.of("Asia/Shanghai");

    public enum Action { CHALLENGE, BUY_COUNT, CLAIM_STAR_REWARD, SWEEP }
    public record Command(Action action, String requestId, int targetId) {}
    public record Level(int missionId, List<Integer> bestTargets) {}
    public record State(String roleId, int maxChapter, int maxLevel, int sumStar, int canChallengeCount,
                        int buyCount, int buyLimit, int buyPrice, List<Level> levels, List<Integer> claimedRewardIds,
                        int requiredRoleLevel, int requiredWorldLevel, long resetAtSeconds, long assetRevision) {}
    public record Rank(String roleId, List<RankService.Entry> entries, RankService.Entry own) {}
    public record Receipt(Command command, State state, boolean won, boolean firstClear,
                          List<Integer> completedTargets, List<Integer> bestTargets,
                          List<Reward> rewards, @JsonIgnore List<BattleReplay> battleReports) {
        Receipt withReports(List<BattleReplay> reports) {
            return new Receipt(command, state, won, firstClear, completedTargets, bestTargets, rewards, reports);
        }
    }

    private final SessionService sessions;
    private final RoleRepository roles;
    private final GodEquipmentAccess access;
    private final GodEquipmentRules equipment;
    private final GodRelicRules rules;
    private final GodRelicRepository repository;
    private final GodRelicBattle battle;
    private final GameClock clock;
    private final RewardGrantService grants;
    private final AssetSyncService assets;
    private final RewardFeedbackService feedback;

    GodRelicService(SessionService sessions, RoleRepository roles, GodEquipmentAccess access,
                    GodEquipmentRules equipment, GodRelicRules rules, GodRelicRepository repository,
                    GodRelicBattle battle, GameClock clock, RewardGrantService grants,
                    AssetSyncService assets, RewardFeedbackService feedback) {
        this.sessions = sessions;
        this.roles = roles;
        this.access = access;
        this.equipment = equipment;
        this.rules = rules;
        this.repository = repository;
        this.battle = battle;
        this.clock = clock;
        this.grants = grants;
        this.assets = assets;
        this.feedback = feedback;
    }

    /** 首次读取建档。日次重置不改历史进度、资产版本及榜单达成时间。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public State state(String token) {
        var role = lockRole(token);
        return snapshot(load(role, clock.instant().atZone(SHANGHAI)));
    }

    /** 本服正星前五十，未上榜也返回自身真实名次或零。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Rank rank(String token) {
        var role = lockRole(token);
        repository.resetDay(role.id(), clock.instant().atZone(SHANGHAI).toLocalDate(), rules.freeCount());
        var rows = repository.rank(role.serverId(), role.id());
        return new Rank(role.id(), rows.stream().filter(row -> row.rank() > 0 && row.rank() <= 50).toList(),
                rows.stream().filter(row -> row.id().equals(role.id())).findFirst().orElseThrow());
    }

    /** 写操作只接受协议目标。跨日重放返回原快照和战报，不再战斗、扣费或发奖。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt execute(String token, Command command) {
        if (command == null || command.action() == null || !RewardReceiptPayloads.validId(command.requestId())
                || (command.action() == Action.BUY_COUNT ? command.targetId() != 0 : command.targetId() <= 0)) {
            throw rejected("GOD_RELIC_INVALID");
        }
        var role = lockRole(token);
        var now = clock.instant().atZone(SHANGHAI);
        var progress = load(role, now);
        var replay = repository.replay(role.id(), command);
        if (replay != null) {
            return replay;
        }
        long seconds = now.toEpochSecond();
        var receipt = switch (command.action()) {
            case BUY_COUNT -> buy(progress, command);
            case CLAIM_STAR_REWARD -> claim(progress, command, seconds);
            case CHALLENGE, SWEEP -> challenge(token, progress, command, seconds);
        };
        repository.record(receipt);
        return receipt;
    }

    /** 先锁后再次确认角色，保证在排队期间切换身份不能操作原角色。 */
    private RoleProfile lockRole(String token) {
        String id = sessions.requireRole(token);
        roles.lock(id);
        if (!id.equals(sessions.requireRole(token))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
        }
        var role = roles.findById(id).orElseThrow();
        access.require(role);
        return role;
    }

    private GodRelicProgress load(RoleProfile role, ZonedDateTime now) {
        repository.resetDay(role.id(), now.toLocalDate(), rules.freeCount());
        return repository.load(role.id());
    }

    private State snapshot(GodRelicProgress p) {
        var levels = p.best.entrySet().stream().map(e -> new Level(e.getKey(), e.getValue())).toList();
        return new State(p.roleId, p.chapter, p.level, p.stars, p.remaining, p.bought, rules.buyLimit(),
                rules.buyPrice(), levels, List.copyOf(p.claimed), equipment.requiredRoleLevel(),
                equipment.requiredWorldLevel(), p.day.plusDays(1).atStartOfDay(SHANGHAI).toEpochSecond(),
                roles.revision(p.roleId));
    }

    /** 购次完全由服务端价格表扣钻，失败不得消耗购买额度。 */
    private Receipt buy(GodRelicProgress p, Command command) {
        if (p.bought >= rules.buyLimit()) {
            throw rejected("GOD_RELIC_BUY_LIMIT");
        }
        if (!roles.debitDiamonds(p.roleId, rules.buyPrice())) {
            throw rejected("NOT_ENOUGH_DIAMONDS");
        }
        p.bought++;
        p.remaining++;
        repository.save(p);
        assets.changed(p.roleId);
        return new Receipt(command, snapshot(p), false, false, List.of(), List.of(), List.of(), List.of());
    }

    /** 星箱按章独立计算，角色锁与唯一键共同保证只能领取一次。 */
    private Receipt claim(GodRelicProgress p, Command command, long seconds) {
        var chest = rules.chest(command.targetId());
        if (chest == null) {
            throw rejected("GOD_RELIC_INVALID");
        }
        if (p.claimed.contains(chest.rewardId())) {
            throw rejected("GOD_RELIC_CLAIMED");
        }
        if (p.chapterStars(chest.chapter()) < chest.needStar()) {
            throw rejected("GOD_RELIC_STARS");
        }
        repository.claim(p.roleId, chest.rewardId(), seconds);
        p.claimed.add(chest.rewardId());
        var rewards = grant(p.roleId, command, chest.rewards(), seconds);
        return new Receipt(command, snapshot(p), false, false, List.of(), List.of(), rewards, List.of());
    }

    /** 扫荡只用历史满星记录，实战全波胜利才扣一次。失败也冻结已发生的战报。 */
    private Receipt challenge(String token, GodRelicProgress p, Command command, long seconds) {
        var mission = rules.mission(command.targetId());
        if (mission == null) {
            throw rejected("GOD_RELIC_INVALID");
        }
        if (p.remaining <= 0) {
            throw rejected("GOD_RELIC_NO_COUNT");
        }
        boolean first = p.firstClear(mission, rules.unlockStars(mission.chapter()));
        var previous = p.best.getOrDefault(mission.missionId(), List.of());
        if (command.action() == Action.SWEEP) {
            if (first || previous.size() != 3) {
                throw rejected("GOD_RELIC_NOT_PERFECT");
            }
            p.remaining--;
            repository.save(p);
            var rewards = grant(p.roleId, command, mission.reward(), seconds);
            return new Receipt(command, snapshot(p), false, false, List.of(), previous, rewards, List.of());
        }
        var result = battle.fight(token, mission);
        if (!result.won()) {
            return new Receipt(command, snapshot(p), false, false, List.of(), previous, List.of(), result.battleReports());
        }
        if (p.recordWin(mission, first, result.completedTargets(), seconds)) {
            repository.saveBest(p.roleId, mission, result.completedTargets(), first);
        }
        repository.save(p);
        var rewards = grant(p.roleId, command, first ? mission.firstReward() : mission.reward(), seconds);
        return new Receipt(command, snapshot(p), true, first, result.completedTargets(), p.best.get(mission.missionId()),
                rewards, result.battleReports());
    }

    /** 发奖明细取实际入账。挑战由结算窗展示，扫荡和星箱走提交后的统一反馈。 */
    private List<Reward> grant(String roleId, Command command, List<Reward> plan, long seconds) {
        var actual = grants.grant(roleId, plan, new RewardGrantService.Context(seconds, 0), ThreadLocalRandom.current());
        assets.changed(roleId);
        if (command.action() != Action.CHALLENGE) {
            feedback.publish(command.requestId(), roleId, roles.revision(roleId), RewardFeedbackService.Mode.POPUP,
                    actual, command.requestId());
        }
        return actual.items().stream().map(item -> new Reward(item.itemId(), item.credited())).toList();
    }
}
