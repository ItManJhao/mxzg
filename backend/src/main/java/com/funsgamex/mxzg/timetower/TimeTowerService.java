/** 时空魔塔角色事务入口。周结在角色事务外准备，挑战只结算一次真实战报。 */
package com.funsgamex.mxzg.timetower;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroBattleRoundUtils;
import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.*;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.timetower.TimeTowerRepository.Progress;
import com.funsgamex.mxzg.world.WorldLevelService;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.BiFunction;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@Service
public class TimeTowerService {
    record Command(String requestId, String week, int mission) {}

    record State(String roleId, String week, int stage, long end, long next, int layer, int maximum, int remaining,
                 int hearts, int weekPass, List<Integer> marks, int level, int world, int stars, int needed,
                 long assetRevision) {
        TimeTowerState message() {
            return TimeTowerState.newBuilder().setRoleId(roleId).setSeasonWeek(week).setStage(stage)
                    .setStageEndAtSeconds(end).setNextStartAtSeconds(next).setCurrentLayer(layer).setMaxLayer(maximum)
                    .setRemainingHearts(remaining).setMaxHearts(hearts).setWeekPass(weekPass).addAllMarks(marks)
                    .setRequiredRoleLevel(level).setRequiredWorldLevel(world).setTeamJewelStars(stars)
                    .setNextRequiredJewelStars(needed).setAssetRevision(assetRevision).build();
        }
    }

    record Receipt(Command command, State state, boolean won, int mark, int jumped, List<Reward> rewards,
                   List<Reward> jumpRewards, @JsonIgnore BattleReplay report) {
        TimeTowerChallengeReceipt message() {
            return TimeTowerChallengeReceipt.newBuilder().setRequestId(command.requestId()).setSeasonWeek(command.week())
                    .setMission(command.mission()).setWon(won).setMark(mark).setJumpedToMission(state.layer())
                    .setJumpedCount(jumped).setState(state.message()).addAllRewards(items(rewards))
                    .addAllJumpRewards(items(jumpRewards)).setBattleReport(report).build();
        }

        private static List<SmithItemAmount> items(List<Reward> values) {
            return values.stream().map(item -> SmithItemAmount.newBuilder()
                    .setItemId(item.itemId()).setQuantity(item.quantity()).build()).toList();
        }
    }

    private final SessionService sessions;
    private final RoleRepository roles;
    private final WorldLevelService worlds;
    private final TimeTowerRules rules;
    private final TimeTowerRepository repository;
    private final TimeTowerReceipts receipts;
    private final TimeTowerSettlementService settlement;
    private final HeroBattleInputService inputs;
    private final HeroMainPowerService power;
    private final TimeTowerBattle battle;
    private final RewardGrantService grants;
    private final AssetSyncService assets;
    private final GameClock clock;
    private final TransactionTemplate transaction;

    TimeTowerService(SessionService sessions, RoleRepository roles, WorldLevelService worlds, TimeTowerRules rules,
                     TimeTowerRepository repository, TimeTowerReceipts receipts, TimeTowerSettlementService settlement,
                     HeroBattleInputService inputs, HeroMainPowerService power, TimeTowerBattle battle,
                     RewardGrantService grants, AssetSyncService assets, GameClock clock, PlatformTransactionManager manager) {
        this.sessions = sessions;
        this.roles = roles;
        this.worlds = worlds;
        this.rules = rules;
        this.repository = repository;
        this.receipts = receipts;
        this.settlement = settlement;
        this.inputs = inputs;
        this.power = power;
        this.battle = battle;
        this.grants = grants;
        this.assets = assets;
        this.clock = clock;
        this.transaction = new TransactionTemplate(manager);
        transaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        rules.validateRewards(grants);
    }

    /** 读取权威主队的宝石总星，跨日和跨周均只投影已生效的计数。 */
    public TimeTowerState info(String token) {
        return withRole(token, (role, phase) -> {
            requireLevel(role);
            int stars = battle.teamJewelStars(inputs.current(token));
            return snapshot(role, phase, repository.load(role, phase), stars).message();
        });
    }

    /** 本服永久进度榜仅接受当前周，展示期仍可访问。 */
    public TimeTowerRankState rank(String token, TimeTowerRankRequest request) {
        if (request == null) {
            throw rejected("TIME_TOWER_INVALID");
        }
        return withRole(token, (role, phase) -> {
            requireLevel(role);
            requireWeek(phase, request.getSeasonWeek());
            return repository.rank(role, phase);
        });
    }

    /** 原单在所有玩法条件之前重放，令牌归属始终在角色锁内复验。 */
    public TimeTowerChallengeReceipt challenge(String token, TimeTowerChallengeRequest request) {
        if (request == null || !RewardReceiptPayloads.validId(request.getRequestId())) {
            throw rejected("TIME_TOWER_INVALID");
        }
        var command = new Command(request.getRequestId(), request.getExpectedSeasonWeek(), request.getExpectedMission());
        return withRole(token, (role, phase) -> {
            var previous = receipts.replay(role.id(), command);
            if (previous != null) {
                return previous.message();
            }
            requireLevel(role);
            requireWeek(phase, command.week());
            requireOpen(phase);
            var before = repository.load(role, phase);
            if (before.layer() == rules.limit()) {
                throw rejected("TIME_TOWER_FINISHED");
            }
            if (command.mission() != before.layer() + 1) {
                throw rejected("TIME_TOWER_MISSION_CHANGED");
            }
            if (before.failures() >= rules.maxHearts()) {
                throw rejected("TIME_TOWER_HEARTS_EXHAUSTED");
            }
            return fight(token, role, command, phase, before);
        });
    }

    /** 区服锁和补结投递均不持有本次角色锁。等锁期间若跨阶段，释放后重新准备。 */
    private <T> T withRole(String token, BiFunction<RoleProfile, TimeTowerSchedule, T> operation) {
        String id = sessions.requireRole(token);
        String server = roles.findById(id).orElseThrow().serverId();
        for (int attempt = 0; attempt < 2; attempt++) {
            var phase = schedule(clock.instant());
            settlement.prepare(server, phase);
            T result = transaction.execute(status -> {
                roles.lock(id);
                if (!id.equals(sessions.requireRole(token))) {
                    throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
                }
                if (!phase.equals(schedule(clock.instant()))) {
                    return null;
                }
                var role = roles.findById(id).orElseThrow();
                if (!server.equals(role.serverId())) {
                    throw rejected("TIME_TOWER_SESSION_CHANGED");
                }
                return operation.apply(role, phase);
            });
            if (result != null) {
                return result;
            }
        }
        throw rejected("TIME_TOWER_SEASON_CHANGED");
    }

    private TimeTowerSchedule schedule(Instant instant) {
        return TimeTowerSchedule.at(instant.atZone(TimeTowerSchedule.SHANGHAI), rules);
    }

    private void requireLevel(RoleProfile role) {
        if (role.level() < rules.requiredRoleLevel()) {
            throw rejected("TIME_TOWER_ROLE_LEVEL");
        }
        if (worlds.current(role.serverId()).level() < rules.requiredWorldLevel()) {
            throw rejected("TIME_TOWER_WORLD_LEVEL");
        }
    }

    private static void requireWeek(TimeTowerSchedule phase, String week) {
        if (!phase.week().toString().equals(week)) {
            throw rejected("TIME_TOWER_SEASON_CHANGED");
        }
    }

    private static void requireOpen(TimeTowerSchedule phase) {
        if (phase.stage() != TimeTowerSchedule.OPEN) {
            throw rejected("TIME_TOWER_NOT_OPEN");
        }
    }

    /** 战斗在赛季锁外完成。等锁后跨午夜或已闭塔的战斗不扣心、不结算。 */
    private TimeTowerChallengeReceipt fight(String token, RoleProfile role, Command command,
                                           TimeTowerSchedule phase, Progress before) {
        var input = inputs.current(token);
        if (input.units().isEmpty()) {
            throw rejected("TIME_TOWER_EMPTY_TEAM");
        }
        int stars = battle.teamJewelStars(input);
        if (stars < rules.requiredJewelStars(command.mission())) {
            throw rejected("TIME_TOWER_JEWEL_STAR");
        }
        var report = battle.fight(input, command.mission());
        boolean won = HeroBattleRoundUtils.Outcome.ATTACKER_WIN.name().equals(report.getOutcome());
        settlement.lockSeason(role.serverId(), phase.week());
        var instant = clock.instant();
        var current = schedule(instant);
        requireOpen(current);
        requireWeek(current, command.week());
        if (!phase.day().equals(current.day())) {
            throw rejected("TIME_TOWER_DAY_CHANGED");
        }
        long now = instant.getEpochSecond();
        Receipt receipt;
        if (won) {
            var result = rules.advance(command.mission(), report.getRounds(), before.marks());
            int score = power.scoreFormation(input.units().stream().map(HeroBattleInputService.Unit::hero).toList(),
                    input.dragon());
            var after = before.advanced(result, now, score, role.basics().lastLoginAtSeconds());
            repository.save(role, phase, before, after);
            grants.grant(role.id(), result.totalRewards(), new RewardGrantService.Context(now, 0),
                    ThreadLocalRandom.current());
            assets.changed(role.id());
            receipt = new Receipt(command, snapshot(role, phase, after, stars), true, result.mark(),
                    result.jumpedCount(), result.rewards(), result.jumpRewards(), report);
        } else {
            var after = before.failed();
            repository.save(role, phase, before, after);
            assets.changed(role.id());
            receipt = new Receipt(command, snapshot(role, phase, after, stars), false, 0, 0, List.of(), List.of(), report);
        }
        var message = receipt.message();
        if (message.getSerializedSize() > GameProtocolCodec.FRAME_LIMIT - 512) {
            throw rejected("TIME_TOWER_REPORT_TOO_LARGE");
        }
        receipts.record(receipt, now);
        return message;
    }

    private State snapshot(RoleProfile role, TimeTowerSchedule phase, Progress progress, int stars) {
        return new State(role.id(), phase.week().toString(), phase.stage(), phase.stageEnd(), phase.nextStart(),
                progress.layer(), progress.maximum(), rules.maxHearts() - progress.failures(), rules.maxHearts(),
                progress.weekPass(), progress.marks(), rules.requiredRoleLevel(), rules.requiredWorldLevel(),
                stars, rules.requiredJewelStars(progress.layer() + 1), roles.revision(role.id()));
    }
}
