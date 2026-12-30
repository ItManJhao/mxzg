/** 浮空岛操作入口。补结在区服独立事务完成，角色锁下二次鉴权、优先重放并原子结算。 */
package com.funsgamex.mxzg.floating;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.floating.FloatingIslandsRepository.Entry;
import com.funsgamex.mxzg.floating.FloatingIslandsRepository.Progress;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.*;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.world.WorldLevelService;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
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
public class FloatingIslandsService {
    enum Action { CHALLENGE, BUY_COUNT }
    record Command(Action action, String requestId, String day, int bought, int price) {}

    record State(String roleId, String day, int stage, long stageEnd, long serverDamage, long total, long best,
                 int remaining, int bought, int maximum, int nextPrice, List<Entry> top, int level, int world,
                 long assetRevision) {
        FloatingIslandsState message() {
            return FloatingIslandsState.newBuilder().setRoleId(roleId).setSessionDay(day).setStage(stage)
                    .setStageEndAtSeconds(stageEnd).setServerTotalDamage(serverDamage).setOwnTotalDamage(total)
                    .setOwnBestDamage(best).setRemainingAttempts(remaining).setBoughtCount(bought).setMaxBuyCount(maximum)
                    .setNextBuyPrice(nextPrice).addAllTopThree(top.stream().map(Entry::message).toList())
                    .setRequiredRoleLevel(level).setRequiredWorldLevel(world).setAssetRevision(assetRevision).build();
        }
    }

    record Receipt(Command command, State state, long damage, List<Reward> rewards, @JsonIgnore BattleReplay report) {
        FloatingIslandsChallengeReceipt challenge() {
            return FloatingIslandsChallengeReceipt.newBuilder().setRequestId(command.requestId()).setSessionDay(state.day())
                    .setState(state.message()).setBestDamage(state.best()).setDamage(damage).setBattleReport(report)
                    .addAllRewards(rewards.stream().map(item -> SmithItemAmount.newBuilder()
                            .setItemId(item.itemId()).setQuantity(item.quantity()).build()).toList()).build();
        }

        FloatingIslandsBuyCountReceipt purchase() {
            return FloatingIslandsBuyCountReceipt.newBuilder().setRequestId(command.requestId()).setSessionDay(state.day())
                    .setState(state.message()).setBoughtCount(state.bought()).setPaidDiamonds(command.price()).build();
        }
    }

    private final SessionService sessions;
    private final RoleRepository roles;
    private final WorldLevelService worlds;
    private final FloatingIslandsRules rules;
    private final FloatingIslandsRepository repository;
    private final FloatingIslandsReceipts receipts;
    private final FloatingIslandsSettlementService settlement;
    private final HeroBattleInputService inputs;
    private final FloatingIslandsBattle battle;
    private final RewardGrantService grants;
    private final AssetSyncService assets;
    private final GameClock clock;
    private final TransactionTemplate transaction;

    FloatingIslandsService(SessionService sessions, RoleRepository roles, WorldLevelService worlds,
                           FloatingIslandsRules rules, FloatingIslandsRepository repository,
                           FloatingIslandsReceipts receipts, FloatingIslandsSettlementService settlement,
                           HeroBattleInputService inputs, FloatingIslandsBattle battle, RewardGrantService grants,
                           AssetSyncService assets, GameClock clock, PlatformTransactionManager manager) {
        this.sessions = sessions;
        this.roles = roles;
        this.worlds = worlds;
        this.rules = rules;
        this.repository = repository;
        this.receipts = receipts;
        this.settlement = settlement;
        this.inputs = inputs;
        this.battle = battle;
        this.grants = grants;
        this.assets = assets;
        this.clock = clock;
        this.transaction = new TransactionTemplate(manager);
        transaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    /** 未达门槛也能读活动时间、门槛和本服榜首。 */
    public FloatingIslandsState info(String token) {
        return withRole(token, (role, current) -> snapshot(role, current).message());
    }

    /** 默认同首页场次。只允许回看本服已到来的活动日。 */
    public FloatingIslandsRankState rank(String token, FloatingIslandsRankRequest request) {
        if (request == null) {
            throw rejected("FLOATING_INVALID");
        }
        return withRole(token, (role, current) -> {
            var day = request.hasSessionDay() ? parseDay(request.getSessionDay()) : current.day();
            if (day.isAfter(current.day()) || !rules.isEventDay(day)) {
                throw rejected("FLOATING_INVALID");
            }
            var board = repository.board(role, day, true);
            return FloatingIslandsRankState.newBuilder().setRoleId(role.id()).setSessionDay(day.toString())
                    .setServerTotalDamage(board.total()).setOwn(board.own().message())
                    .addAllEntries(board.entries().stream().map(Entry::message).toList()).build();
        });
    }

    /** 每个有效战报结算一次。不依赖胜负，原单连同历史战报一起恢复。 */
    public FloatingIslandsChallengeReceipt challenge(String token, FloatingIslandsChallengeRequest request) {
        if (request == null) {
            throw rejected("FLOATING_INVALID");
        }
        return execute(token, new Command(Action.CHALLENGE, request.getRequestId(),
                request.getExpectedSessionDay(), 0, 0)).challenge();
    }

    /** 已购次数和报价都是指纹的一部分，允许免费次数用完前购买。 */
    public FloatingIslandsBuyCountReceipt buyCount(String token, FloatingIslandsBuyCountRequest request) {
        if (request == null) {
            throw rejected("FLOATING_INVALID");
        }
        return execute(token, new Command(Action.BUY_COUNT, request.getRequestId(), request.getExpectedSessionDay(),
                request.getExpectedBoughtCount(), request.getExpectedPrice())).purchase();
    }

    /** 区服补结绝不持有角色锁。等锁跨阶段时退出无写入事务，重新创场或补结再读。 */
    private <T> T withRole(String token, BiFunction<RoleProfile, FloatingIslandsSchedule, T> work) {
        String id = sessions.requireRole(token);
        String server = roles.findById(id).orElseThrow().serverId();
        for (int attempt = 0; attempt < 2; attempt++) {
            var before = schedule(clock.instant());
            settlement.settleDue(server);
            T result = transaction.execute(status -> {
                roles.lock(id);
                if (!id.equals(sessions.requireRole(token))) {
                    throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
                }
                var current = schedule(clock.instant());
                if (!current.equals(before)) {
                    return null;
                }
                var role = roles.findById(id).orElseThrow();
                if (!server.equals(role.serverId())) {
                    throw rejected("FLOATING_SESSION_CHANGED");
                }
                if (current.stage() == FloatingIslandsSchedule.CLOSED) {
                    current = new FloatingIslandsSchedule(repository.latestSettled(server, current.day()),
                            current.stage(), current.stageEnd());
                }
                return work.apply(role, current);
            });
            if (result != null) {
                return result;
            }
        }
        throw rejected("FLOATING_SESSION_CHANGED");
    }

    private FloatingIslandsSchedule schedule(Instant instant) {
        return FloatingIslandsSchedule.at(instant.atZone(FloatingIslandsSchedule.SHANGHAI), rules);
    }

    /** 余次和下一笔报价只在挑战期可用，关闭或展示期保留原成绩和已购次数。 */
    private State snapshot(RoleProfile role, FloatingIslandsSchedule phase) {
        var day = phase.day();
        var progress = repository.load(role, day);
        var board = repository.board(role, day, false);
        // 战报单体和个人累计可准确表示，极端全服累加仍须与 TS 的精确整数边界一致。
        if (board.total() > 9_007_199_254_740_991L) {
            throw rejected("FLOATING_DAMAGE_OVERFLOW");
        }
        boolean open = phase.stage() == FloatingIslandsSchedule.OPEN && !board.settled();
        int next = open && progress.bought() < rules.maxBuyCount() ? rules.buyPrice(progress.bought() + 1) : 0;
        return new State(role.id(), day.toString(), phase.stage(), phase.stageEnd(), board.total(), progress.total(),
                progress.best(), open ? progress.remaining(rules) : 0, progress.bought(), rules.maxBuyCount(), next,
                board.entries(), rules.requiredRoleLevel(), rules.requiredWorldLevel(), roles.revision(role.id()));
    }

    /** 已成交的请求按完整快照返回，不能因跨日、降级、商店价格变化或余次为零而被拒。 */
    private Receipt execute(String token, Command command) {
        if (!RewardReceiptPayloads.validId(command.requestId())) {
            throw rejected("FLOATING_INVALID");
        }
        return withRole(token, (role, current) -> {
            var previous = receipts.replay(role.id(), command);
            if (previous != null) {
                return previous;
            }
            if (role.level() < rules.requiredRoleLevel()) {
                throw rejected("FLOATING_ROLE_LEVEL");
            }
            if (worlds.current(role.serverId()).level() < rules.requiredWorldLevel()) {
                throw rejected("FLOATING_WORLD_LEVEL");
            }
            var day = parseDay(command.day());
            requireOpen(day, current);
            var before = repository.load(role, day);
            return switch (command.action()) {
                case CHALLENGE -> fight(token, role, day, command, before);
                case BUY_COUNT -> buy(role, day, command, before);
            };
        });
    }

    private static LocalDate parseDay(String text) {
        try {
            if (text.length() != 10 || !text.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) {
                throw rejected("FLOATING_INVALID");
            }
            var day = LocalDate.parse(text);
            if (day.getYear() < 1000) {
                throw rejected("FLOATING_INVALID");
            }
            return day;
        } catch (DateTimeParseException error) {
            throw rejected("FLOATING_INVALID");
        }
    }

    private FloatingIslandsSchedule requireOpen(LocalDate day, FloatingIslandsSchedule phase) {
        if (phase.stage() != FloatingIslandsSchedule.OPEN) {
            throw rejected("FLOATING_NOT_OPEN");
        }
        if (!day.equals(phase.day())) {
            throw rejected("FLOATING_SESSION_CHANGED");
        }
        return phase;
    }

    /** 战斗不占场次锁。等锁后重读时间，若已过 22 点，连局内计分也不落库。 */
    private Receipt fight(String token, RoleProfile role, LocalDate day, Command command, Progress before) {
        if (before.remaining(rules) <= 0) {
            throw rejected("FLOATING_ATTEMPTS_EXHAUSTED");
        }
        var input = inputs.current(token);
        if (input.units().isEmpty()) {
            throw rejected("FLOATING_EMPTY_TEAM");
        }
        var result = battle.fight(input, day);
        settlement.lockSession(role.serverId(), day);
        var instant = clock.instant();
        var phase = requireOpen(day, schedule(instant));
        long now = instant.getEpochSecond();
        repository.score(role, day, before, result.damage(), now);
        var granted = grants.grant(role.id(), rules.challengeRewards(),
                new RewardGrantService.Context(now, 0), ThreadLocalRandom.current());
        assets.changed(role.id());
        var items = granted.items().stream().map(item -> new Reward(item.itemId(), item.credited())).toList();
        var receipt = new Receipt(command, snapshot(role, phase), result.damage(), items, result.battleReport());
        // 帧还要容纳请求号、连接号与协议名。不可交付的战报在事务提交前回滚。
        if (receipt.challenge().getSerializedSize() > GameProtocolCodec.FRAME_LIMIT - 512) {
            throw rejected("FLOATING_REPORT_TOO_LARGE");
        }
        receipts.record(receipt, now);
        return receipt;
    }

    /** 次数与钻石在同一角色事务扣写，压秒购次和挑战使用相同场次锁。 */
    private Receipt buy(RoleProfile role, LocalDate day, Command command, Progress before) {
        if (before.bought() >= rules.maxBuyCount()) {
            throw rejected("FLOATING_BUY_LIMIT");
        }
        int price = rules.buyPrice(before.bought() + 1);
        if (before.bought() != command.bought() || price != command.price()) {
            throw rejected("FLOATING_PRICE_CHANGED");
        }
        settlement.lockSession(role.serverId(), day);
        var instant = clock.instant();
        var phase = requireOpen(day, schedule(instant));
        if (!roles.debitDiamonds(role.id(), price)) {
            throw rejected("NOT_ENOUGH_DIAMONDS");
        }
        repository.purchase(role, day, before);
        assets.changed(role.id());
        var receipt = new Receipt(command, snapshot(role, phase), 0, List.of(), null);
        receipts.record(receipt, instant.getEpochSecond());
        return receipt;
    }
}
