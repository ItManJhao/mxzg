/**
 * 公会战赛程和自动匹配，为本库启用的同组区服冻结对阵和成员名册。
 * 玩家查询按真实会籍一并读取本方布阵、三路战况和领奖入口。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.guild.GuildWarRepository.Entry;
import com.funsgamex.mxzg.guild.GuildWarRepository.Member;
import com.funsgamex.mxzg.guild.GuildWarRepository.Profile;
import com.funsgamex.mxzg.guild.GuildWarRepository.RoundKey;
import com.funsgamex.mxzg.guild.GuildWarRules.Stage;
import com.funsgamex.mxzg.server.ServerCatalog;
import com.funsgamex.mxzg.time.GameClock;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@Service
public class GuildWarService {
    /** 对手名称、徽章与总主阵战力以本轮首次提交的快照为准。 */
    public record Opponent(String guildId, String name, String serverId, int badgeId, long power) {}

    /** 公会战地图快照。休赛时可保留最近一轮战况，箱子入口只指向当日未过期奖励。 */
    public record State(String guildId, String stage, long nextStageTime, long roundStartSeconds, String matchStatus,
                        int activeMembers, int minimumActiveMembers, boolean eligibleMember, Opponent opponent,
                        GuildWarLineupService.Lineup lineup, GuildWarBattleService.Summary battle,
                        boolean rewardAvailable, boolean rewardClaimable) {}

    /** 一次匹配从同一查询时点取得对方公开资料、全体成员和有效活跃人数。 */
    private record Candidate(Profile guild, long power, int activeMembers, List<String> members) {}

    /** 阶段内失败的区组可以单独补跑；同一区组连续失败只记录一次。 */
    private static final Logger LOG = LoggerFactory.getLogger(GuildWarService.class);
    /** 原规则先匹配最高战力；同战力使用公会编号形成可重复顺序。 */
    private static final Comparator<Candidate> MATCH_ORDER = Comparator.comparingLong(Candidate::power).reversed()
            .thenComparing(candidate -> candidate.guild().guildId());

    /** 已有公会功能的等级准入。 */
    private final GuildService guildAccess;
    /** 读取角色当前会籍并验证只能查询自己的公会。 */
    private final GuildRepository guilds;
    /** 本玩法的对阵和成员快照。 */
    private final GuildWarRepository repository;
    /** 仅在实际配对时投影本方三路与布阵权限。 */
    private final GuildWarLineupService lineups;
    /** 读取本会当轮三路进度或休赛时最近一轮战况。 */
    private final GuildWarBattleService battles;
    /** 宝箱存在与本人红点均直接读取服务端共享奖池。 */
    private final GuildWarRewardService rewards;
    /** 仅当前实例真实承载、启用的区服可形成匹配组。 */
    private final ServerCatalog servers;
    /** 与日历和成员活跃采样同源的服务端时间。 */
    private final GameClock clock;
    /** 每个区组匹配、成员冻结和完成标记必须原子提交。 */
    private final TransactionTemplate matchingTransaction;
    /** 后台区组的未恢复故障，键为本轮区组，下一场活动日清空。 */
    private final Set<String> matchingFailures = new HashSet<>();
    /** 后台最近扫描的活动日，切日后重置错误去重集合。 */
    private long observedRoundStart;

    /** 装配公会赛程、布阵、战报和宝箱的权威查询入口。 */
    GuildWarService(GuildService guildAccess, GuildRepository guilds, GuildWarRepository repository,
                    GuildWarLineupService lineups, GuildWarBattleService battles, GuildWarRewardService rewards,
                    ServerCatalog servers, GameClock clock,
                    PlatformTransactionManager transactions) {
        this.guildAccess = guildAccess;
        this.guilds = guilds;
        this.repository = repository;
        this.lineups = lineups;
        this.battles = battles;
        this.rewards = rewards;
        this.servers = servers;
        this.clock = clock;
        this.matchingTransaction = new TransactionTemplate(transactions);
        this.matchingTransaction.setIsolationLevel(TransactionTemplate.ISOLATION_READ_COMMITTED);
    }

    /** 在一致的查询快照中取得本会赛程、阵容、战况和宝箱资格。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public State info(String roleId) {
        var role = guildAccess.requireAccess(roleId);
        var guild = guilds.memberGuild(roleId);
        if (guild == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "GUILD_NOT_MEMBER");
        }
        var server = servers.list().stream()
                .filter(candidate -> candidate.enabled() && candidate.id().equals(role.serverId()))
                .findFirst().orElse(null);
        long now = clock.epochSeconds();
        long eligibleAt = server == null ? 0 : GuildWarRules.eligibleAt(repository.openedAt(server.id()), clock.zone());
        var window = GuildWarRules.window(now, eligibleAt, clock.zone());
        String status = "NONE";
        int activeMembers;
        boolean memberEligible = false;
        Opponent opponent = null;
        GuildWarLineupService.Lineup lineup = null;
        RoundKey key = window.roundStart() == 0 ? null : new RoundKey(server.regionId(), window.roundStart());
        var entry = key == null ? null : repository.entry(key, guild.id());
        if (entry == null) {
            activeMembers = repository.activeMembers(guild.id(), now - GuildWarRules.ACTIVE_SECONDS);
            if (window.stage() == Stage.PREPARE && !repository.matched(key)) {
                status = "MATCHING";
            }
        } else {
            activeMembers = entry.activeMembers();
            status = entry.status();
            if (entry.opponentId() != null) {
                opponent = readOpponent(key, guild.id(), entry.opponentId());
                memberEligible = repository.memberEligible(key, guild.id(), roleId);
                lineup = lineups.view(roleId, guild, key, window.stage(), memberEligible);
            }
        }
        GuildWarBattleService.Summary battle = null;
        if (window.stage() == Stage.REST || (window.stage() == Stage.FIGHTING && opponent != null)) {
            battle = battles.current(guild.id(), server.regionId(), window.roundStart());
        }
        if (window.stage() == Stage.REST && battle != null && !battle.status().equals("SETTLED")) {
            battle = null;
        }
        var chest = battle != null && battle.status().equals("SETTLED") && window.stage() == Stage.FIGHTING
                ? rewards.chests(roleId, guild.id()) : null;
        boolean rewardAvailable = chest != null && chest.boxCount() > 0;
        return new State(guild.id(), window.stage().name(), window.stageEnd(), window.roundStart(), status,
                activeMembers, GuildWarRules.MINIMUM_ACTIVE_MEMBERS, memberEligible, opponent, lineup, battle,
                rewardAvailable, rewardAvailable && chest.eligible() && !chest.claimed());
    }

    /** 校验另一侧冻结对阵存在且仍指向本人公会，再投影展示字段。 */
    private Opponent readOpponent(RoundKey key, String guildId, String opponentId) {
        var target = repository.entry(key, opponentId);
        if (target == null || !guildId.equals(target.opponentId())) {
            throw new IllegalStateException("公会战双侧已冻结的对阵不一致");
        }
        var profile = target.guild();
        return new Opponent(profile.guildId(), profile.name(), profile.serverId(), profile.badgeId(), target.power());
    }

    /** 在备战窗口内补齐本日未创建轮次，避免停机错过备战后补造历史对阵。 */
    synchronized void matchCurrentRound() {
        long now = clock.epochSeconds();
        var window = GuildWarRules.window(now, clock.zone());
        if (window.stage() != Stage.PREPARE) {
            return;
        }
        if (observedRoundStart != window.roundStart()) {
            matchingFailures.clear();
            observedRoundStart = window.roundStart();
        }
        var groups = servers.list().stream().filter(ServerCatalog.Server::enabled)
                .collect(Collectors.groupingBy(ServerCatalog.Server::regionId, TreeMap::new, Collectors.toList()));
        groups.forEach((groupId, members) -> {
            RoundKey key = new RoundKey(groupId, window.roundStart());
            try {
                if (!repository.matched(key)) {
                    matchingTransaction.executeWithoutResult(transaction -> matchGroup(key, members));
                }
                matchingFailures.remove(groupId);
            } catch (RuntimeException failure) {
                if (matchingFailures.add(groupId)) {
                    LOG.warn("公会战区组 {} 本轮匹配尚未完成", groupId, failure);
                }
            }
        });
    }

    /** 持有轮次锁后读取实际成员与交手历史，备战结束后不再启动新匹配。 */
    private void matchGroup(RoundKey key, List<ServerCatalog.Server> members) {
        long now = clock.epochSeconds();
        var window = GuildWarRules.window(now, clock.zone());
        if (window.stage() != Stage.PREPARE || window.roundStart() != key.startAt()) {
            return;
        }
        var openServers = members.stream().map(ServerCatalog.Server::id)
                .filter(serverId -> {
                    long eligibleAt = GuildWarRules.eligibleAt(repository.openedAt(serverId), clock.zone());
                    return eligibleAt > 0 && eligibleAt <= key.startAt();
                }).toList();
        if (openServers.isEmpty() || !repository.claimRound(key)) {
            return;
        }
        long matchedAt = clock.epochSeconds();
        if (matchedAt < key.startAt() || matchedAt >= window.stageEnd()) {
            // 等锁期间已越过备战截止。未标记完成的锁行没有对阵或名单，读取会忽略它。
            return;
        }
        // 全量名册由单次读取取得。迟于零点重启时，在备战窗口内以首次成功匹配时点冻结。
        var candidates = repository.members(key.groupId(), openServers, matchedAt).stream().collect(Collectors.groupingBy(
                member -> member.guild().guildId())).values().stream()
                .map(rows -> candidate(rows, matchedAt - GuildWarRules.ACTIVE_SECONDS))
                .sorted(MATCH_ORDER).toList();
        saveMatches(key, candidates);
        repository.finishRound(key, matchedAt);
    }

    /** 总战力包含活跃和非活跃成员；活跃人数仅在严格三天阈值内计数。 */
    private static Candidate candidate(List<Member> rows, long cutoff) {
        long power = rows.stream().mapToLong(Member::power).sum();
        int active = Math.toIntExact(rows.stream()
                .filter(member -> member.lastActiveAt() > cutoff && member.lastActiveAt() > 0).count());
        return new Candidate(rows.getFirst().guild(), power, active, rows.stream().map(Member::roleId).toList());
    }

    /** 依日服优先顺序配对，依次处理同组低活跃补配与轮空，最后保存剩余未参赛公会。 */
    private void saveMatches(RoundKey key, List<Candidate> candidates) {
        if (candidates.isEmpty()) {
            return;
        }
        var ids = candidates.stream().map(candidate -> candidate.guild().guildId()).collect(Collectors.toSet());
        var played = new HashMap<String, Set<String>>();
        for (var rival : repository.rivals(ids, key.startAt())) {
            played.computeIfAbsent(rival.guildId(), guildId -> new HashSet<>()).add(rival.opponentId());
        }
        var active = new ArrayList<Candidate>();
        var inactive = new ArrayList<Candidate>();
        for (Candidate candidate : candidates) {
            (candidate.activeMembers() >= GuildWarRules.MINIMUM_ACTIVE_MEMBERS ? active : inactive).add(candidate);
        }
        while (!active.isEmpty()) {
            Candidate attacker = active.removeFirst();
            Candidate defender = takeOpponent(active, inactive, played.getOrDefault(attacker.guild().guildId(), Set.of()));
            if (defender == null) {
                repository.addEntry(key, new Entry(attacker.guild(), attacker.power(), attacker.activeMembers(),
                        "BYE", null, false), List.of());
                continue;
            }
            savePair(key, attacker, defender, true);
            savePair(key, defender, attacker, false);
        }
        for (Candidate remaining : inactive) {
            repository.addEntry(key, new Entry(remaining.guild(), remaining.power(), remaining.activeMembers(),
                    "INACTIVE", null, false), List.of());
        }
    }

    /** 先找未遇对手，再允许重赛，最后一名活跃公会才可与低活跃公会补配。 */
    private static Candidate takeOpponent(List<Candidate> active, List<Candidate> inactive, Set<String> played) {
        // 原策略从 50% 战力下限扩大到 0%。列表已按战力降序，最终等价于取首个未遇对手。
        for (int i = 0; i < active.size(); i++) {
            if (!played.contains(active.get(i).guild().guildId())) {
                return active.remove(i);
            }
        }
        if (!active.isEmpty()) {
            return active.removeFirst();
        }
        return inactive.isEmpty() ? null : inactive.removeFirst();
    }

    /** 保存匹配一侧真实公会资料、主攻标记与当时完整可参赛名册。 */
    private void savePair(RoundKey key, Candidate own, Candidate opponent, boolean mainAttacker) {
        repository.addEntry(key, new Entry(own.guild(), own.power(), own.activeMembers(),
                "MATCHED", opponent.guild().guildId(), mainAttacker), own.members());
    }
}
