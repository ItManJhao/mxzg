/**
 * 公会战开战后按分钟推进三路、生成真实逐场战报，并按占领道路数结算。
 * 读取已冻结队伍和上场生命状态，单次事务提交两侧结果，调度重试不会重复计算同一刻。
 * 实时队列和同公会成员详情按登录角色独立查询，不增加地图轮询数据。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.hero.HeroBattleDragon;

import com.funsgamex.mxzg.goddess.GoddessService.BattleGoddess;
import com.funsgamex.mxzg.guild.GuildWarBattleRepository.Candidate;
import com.funsgamex.mxzg.guild.GuildWarBattleRepository.Count;
import com.funsgamex.mxzg.guild.GuildWarBattleRepository.Pair;
import com.funsgamex.mxzg.guild.GuildWarBattleRepository.PairKey;
import com.funsgamex.mxzg.guild.GuildWarBattleRepository.QueueTeam;
import com.funsgamex.mxzg.guild.GuildWarBattleRepository.RoadResult;
import com.funsgamex.mxzg.guild.GuildWarBattleRepository.Team;
import com.funsgamex.mxzg.guild.GuildWarRepository.RoundKey;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.ContinuedHealth;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.GoddessCombatant;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Unit;
import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.server.ServerCatalog;
import com.funsgamex.mxzg.time.GameClock;
import com.google.protobuf.InvalidProtocolBufferException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Service
public class GuildWarBattleService {
    /** 原 clanwarstage 的每次战斗间隔，单位秒。 */
    private static final long BATTLE_INTERVAL_SECONDS = 60;
    /** 按配对记录实际推进失败的原因，修复后原进度可继续。 */
    private static final Logger LOG = LoggerFactory.getLogger(GuildWarBattleService.class);
    /** 续战剩余生命以原站位为键，非本场单位 ID。 */
    private static final TypeReference<Map<Integer, Long>> HEALTH = new TypeReference<>() {};

    /** 续战生命、站位、上限和加成均按初始格位索引，兼容旧存档。 */
    private record TeamHealth(Map<Integer, Long> hp, Map<Integer, Integer> positions, Map<Integer, Long> maxHp,
                              Map<Integer, Long> bonusRate) {
        /** 反序列化旧对象时缺少的上限及加成按空表读取。 */
        private TeamHealth {
            hp = Map.copyOf(hp);
            positions = positions == null ? Map.of() : Map.copyOf(positions);
            maxHp = maxHp == null ? Map.of() : Map.copyOf(maxHp);
            bonusRate = bonusRate == null ? Map.of() : Map.copyOf(bonusRate);
            if (!hp.keySet().containsAll(maxHp.keySet()) || !maxHp.keySet().containsAll(bonusRate.keySet())) {
                throw new IllegalStateException("公会战续战生命档案缺少对应英雄");
            }
        }
    }

    /** 冻结开战的英雄、继承的生命及选中女神；原格位映射用于连战。 */
    private record CombatTeam(List<Unit> units, Map<Integer, ContinuedHealth> health, Map<Integer, Integer> frozenPositions,
                              BattleGoddess goddess, HeroBattleDragon dragon) {}

    /** 每家从自己一侧看相同结果。settledAtSeconds 为零表示尚未结算。 */
    public record Summary(long roundStartSeconds, String status, String result, long nextBattleSeconds,
                          long settledAtSeconds, List<RoadStatus> roads) {}

    /** 地图使用的道路人数和结果，包含本分钟仍在展示的双方队伍。 */
    public record RoadStatus(int road, String result, int ownAlive, int ownTotal, int opponentAlive, int opponentTotal) {}

    /** 路况与战报窗口：相同回放从两家公会视角显示各自结果。 */
    public record View(String guildId, String opponentGuildId, long roundStartSeconds, String status, String result,
                       long nextBattleSeconds, long settledAtSeconds, List<Road> roads) {}

    /** 某一路的当时人数、胜负与按发生顺序保存的战报。 */
    public record Road(int road, String result, int ownAlive, int ownTotal, int opponentAlive, int opponentTotal,
                       List<Duel> duels) {}

    /** 当时的双方初始名册和胜方，battleId 也是同一份真实回放的读取键。 */
    public record Duel(String battleId, int order, long foughtAtSeconds, String winnerGuildId,
                       BattleSide attacker, BattleSide defender) {}

    /** 一场开战时冻结的队伍简介，明星英雄和女神均取自原报名。 */
    public record BattleSide(String guildId, String roleId, String nickname, long power, List<BattleHero> heroes,
                             GoddessProfile goddess) {}

    /** 女神的冻结展示信息，实际战斗伤害仅使用服务端快照。 */
    public record GoddessProfile(int type, int level, int skillId, int skillLevel, int breakLevel, int skin,
                                 Integer fashionId) {}

    /** 战报中的 alive 表示进本场还有生命；冻结阵容详情展示报名时的英雄。 */
    public record BattleHero(int templateId, int level, int star, int position, boolean alive, int portraitIconId) {}

    /** 同一条战路的实时双方队列与本分钟对抗，没有正在交手的队伍时 currentDuel 为空。 */
    public record ActiveRoad(String guildId, String opponentGuildId, long roundStartSeconds, int road,
                             List<ActiveTeam> ownTeams, List<ActiveTeam> opponentTeams, Duel currentDuel) {
        /** 冻结同一次有效查询中读取的队伍次序。 */
        public ActiveRoad {
            ownTeams = List.copyOf(ownTeams);
            opponentTeams = List.copyOf(opponentTeams);
        }
    }

    /** 一支仍显示在战场上的队伍，sort 保留原一基路线序号，头像取报名时站位最前的英雄。 */
    public record ActiveTeam(String roleId, String nickname, int sort, long power,
                             int templateId, int heroLevel, int star, int portraitIconId) {}

    /** 本公会成员提交的原始阵型、英雄和女神，提交后的养成及伤害都不改变此明细。 */
    public record MemberFormation(String guildId, long roundStartSeconds, String roleId, String nickname, String serverId,
                                  int level, int avatarId, int frameId, int road, int sort, int formationId,
                                  long power, List<BattleHero> heroes, GoddessProfile goddess) {
        /** 固化报名时的队伍明细。 */
        public MemberFormation {
            heroes = List.copyOf(heroes);
        }
    }

    /** 战况摘要随战报提交，列表只读取更小的摘要。 */
    private record Sides(BattleSide attacker, BattleSide defender) {}

    /** 已通过准入的真实公会，与服务器当前区组绑定。 */
    private record Access(String roleId, String guildId, String groupId) {}

    /** 自动对抗、列表和真实回放共用同一份数据库记录。 */
    private final GuildWarBattleRepository repository;
    /** 校验是否冻结在原活动日的本会参赛名册中。 */
    private final GuildWarRepository matching;
    /** 校验登录角色的公会开启门槛。 */
    private final GuildService guildAccess;
    /** 查询当前公会关系和可收到刷新通知的成员。 */
    private final GuildRepository guilds;
    /** 确认角色仍属于该数据库承载的实际区组。 */
    private final ServerCatalog servers;
    /** 计算区服活动日、分钟步进和历史查询资格。 */
    private final GameClock clock;
    /** 读取备战时已持久化的属性、站位和技能。 */
    private final GuildWarLineupService lineups;
    /** 当前所有自动对抗共用既有真实战斗规则。 */
    private final HeroLineupBattleService battles;
    /** 轻量战况摘要和续战生命的持久序列化器。 */
    private final ObjectMapper mapper;
    /** 结算同事务冻结奖品接收范围，状态刷新在提交后分发。 */
    private final ApplicationEventPublisher events;
    /** 每组对阵按一分钟一个独立事务，单组失败不阻塞其他公会。 */
    private final TransactionTemplate stepTransaction;
    /** 连续失败按持久配对键去重，修复后从下一次成功推进开始清理。 */
    private final Set<PairKey> failures = new HashSet<>();

    /** 装配对战记录、阵容快照、已有引擎及公会权限。 */
    GuildWarBattleService(GuildWarBattleRepository repository, GuildWarRepository matching,
                          GuildService guildAccess, GuildRepository guilds, ServerCatalog servers, GameClock clock,
                          GuildWarLineupService lineups, HeroLineupBattleService battles, ObjectMapper mapper,
                          ApplicationEventPublisher events, PlatformTransactionManager transactions) {
        this.repository = repository;
        this.matching = matching;
        this.guildAccess = guildAccess;
        this.guilds = guilds;
        this.servers = servers;
        this.clock = clock;
        this.lineups = lineups;
        this.battles = battles;
        this.mapper = mapper;
        this.events = events;
        this.stepTransaction = new TransactionTemplate(transactions);
        this.stepTransaction.setIsolationLevel(TransactionTemplate.ISOLATION_READ_COMMITTED);
    }

    /** 按当前公会和区组读取真实战况。roundStartSeconds 为 0 时取最近已开的对阵。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Summary current(String guildId, String regionId, long roundStartSeconds) {
        var pair = repository.find(regionId, guildId, roundStartSeconds);
        return pair == null ? null : summary(guildId, pair);
    }

    /** 读取已归档战况，当前分钟仍在战况页播放的对局于下一次推进后入历史。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public View results(String roleId, long roundStartSeconds, int road) {
        if (roundStartSeconds < 0 || road < 0 || road > 3) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "GUILD_WAR_BATTLE_INVALID");
        }
        var access = access(roleId);
        var pair = repository.find(access.groupId(), access.guildId(), roundStartSeconds);
        requireView(access, pair);
        var status = summary(access.guildId(), pair);
        long showingAt = pair.settledAt() == 0 ? pair.nextAt() - BATTLE_INTERVAL_SECONDS : Long.MAX_VALUE;
        var duels = repository.duels(pair.key(), road).stream().filter(duel -> duel.foughtAt() < showingAt)
                .collect(Collectors.groupingBy(GuildWarBattleRepository.Duel::road));
        var roads = status.roads().stream().filter(row -> road == 0 || road == row.road()).map(row -> new Road(row.road(),
                row.result(), row.ownAlive(), row.ownTotal(), row.opponentAlive(), row.opponentTotal(),
                duels.getOrDefault(row.road(), List.of()).stream().map(this::duel).toList())).toList();
        return new View(access.guildId(), pair.opponent(access.guildId()), status.roundStartSeconds(), status.status(),
                status.result(), status.nextBattleSeconds(), status.settledAtSeconds(), roads);
    }

    /** 只有当前已开打的配对方能读一路未退场队伍，本分钟败方仍留在战况中。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public ActiveRoad activeRoad(String roleId, long roundStartSeconds, int road) {
        if (roundStartSeconds <= 0 || road < 1 || road > 3) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "GUILD_WAR_BATTLE_INVALID");
        }
        var access = access(roleId);
        var window = GuildWarRules.window(clock.epochSeconds(), clock.zone());
        if (window.stage() != GuildWarRules.Stage.FIGHTING || window.roundStart() != roundStartSeconds) {
            throw unavailable();
        }
        var pair = repository.find(access.groupId(), access.guildId(), roundStartSeconds);
        requireView(access, pair);
        if (pair.settledAt() != 0) {
            throw unavailable();
        }
        long showingAt = pair.nextAt() - BATTLE_INTERVAL_SECONDS;
        String opponent = pair.opponent(access.guildId());
        var queues = repository.visibleTeams(pair, road, showingAt).stream()
                .collect(Collectors.groupingBy(QueueTeam::guildId, Collectors.mapping(this::activeTeam, Collectors.toList())));
        var current = repository.currentDuel(pair.key(), road, showingAt);
        return new ActiveRoad(access.guildId(), opponent, roundStartSeconds, road,
                queues.getOrDefault(access.guildId(), List.of()), queues.getOrDefault(opponent, List.of()),
                current == null ? null : duel(current));
    }

    /** 读取当前配对中已报名的本会指定成员，交付报名时冻结的英雄和女神。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public MemberFormation memberFormation(String roleId, long roundStartSeconds, String memberRoleId) {
        if (roundStartSeconds <= 0 || !RewardReceiptPayloads.validId(memberRoleId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "GUILD_WAR_BATTLE_INVALID");
        }
        var access = access(roleId);
        var window = GuildWarRules.window(clock.epochSeconds(), clock.zone());
        if (window.roundStart() != roundStartSeconds) {
            throw unavailable();
        }
        var key = new RoundKey(access.groupId(), roundStartSeconds);
        var entry = matching.entry(key, access.guildId());
        if (entry == null || !"MATCHED".equals(entry.status())) {
            throw unavailable();
        }
        var member = repository.submitted(key, access.guildId(), memberRoleId);
        if (member == null) {
            throw unavailable();
        }
        var formation = lineups.battleFormation(member.battleJson(), member.battleHash());
        var heroes = formation.units().stream()
                .sorted(Comparator.comparingInt(Unit::position)).map(GuildWarBattleService::submittedHero).toList();
        return new MemberFormation(access.guildId(), roundStartSeconds, member.roleId(), member.nickname(),
                entry.guild().serverId(), member.level(), member.avatarId(), member.frameId(), member.road(), member.sort(),
                member.formationId(), member.power(), heroes, goddessProfile(formation.goddess()));
    }

    /** 公开队列只投影首位代表英雄，当前战斗余血及技能保留在独立战报。 */
    private ActiveTeam activeTeam(QueueTeam team) {
        var hero = lineups.battleUnits(team.battleJson(), team.battleHash()).stream()
                .min(Comparator.comparingInt(Unit::position)).map(GuildWarBattleService::submittedHero).orElseThrow();
        return new ActiveTeam(team.roleId(), team.nickname(), team.sort(), team.power(), hero.templateId(),
                hero.level(), hero.star(), hero.portraitIconId());
    }

    /** 从冻结输入提取界面所需公开字段，历史未带专属头像时允许界面使用模板头像。 */
    private static BattleHero submittedHero(Unit unit) {
        return new BattleHero(unit.template(), unit.level(), unit.star(), unit.position(), true,
                unit.portraitIconId() == null ? 0 : unit.portraitIconId());
    }

    /** 玩家只能读取自己公会参与的战报，重连时仍读取同一份原二进制内容。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public BattleReplay replay(String roleId, String battleId) {
        if (!RewardReceiptPayloads.validId(battleId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "GUILD_WAR_BATTLE_INVALID");
        }
        var access = access(roleId);
        var row = repository.duel(battleId);
        var pair = row == null ? null : repository.pair(row.pair());
        requireView(access, pair);
        try {
            var replay = BattleReplay.parseFrom(row.replay());
            if (!replay.getScenario().equals("guild-war:" + battleId)) {
                throw new IllegalStateException("公会战持久战报身份与请求不同");
            }
            return replay;
        } catch (InvalidProtocolBufferException failure) {
            throw new IllegalStateException("公会战持久战报损坏", failure);
        }
    }

    /** 由维护任务扫描到期的对阵，已经开始的分钟进度允许停机恢复。 */
    synchronized void runDue() {
        long now = clock.epochSeconds();
        var zone = clock.zone();
        var day = Instant.ofEpochSecond(now).atZone(zone).toLocalDate();
        var latestStart = now < GuildWarRules.battleStart(day, zone) ? day.minusDays(1) : day;
        var due = repository.due(now, day.atStartOfDay(zone).toEpochSecond(),
                latestStart.atStartOfDay(zone).toEpochSecond());
        for (var candidate : due) {
            try {
                stepTransaction.executeWithoutResult(status -> step(candidate));
                failures.remove(candidate.key());
            } catch (RuntimeException failure) {
                if (failures.add(candidate.key())) {
                    LOG.error("公会战对阵推进失败，区组={} 活动日={} 主攻公会={}",
                            candidate.key().round().groupId(), candidate.key().round().startAt(),
                            candidate.key().mainGuildId(), failure);
                }
            }
        }
    }

    /** 持有双方对阵锁后读实际分钟位置。每路在这次仅交手一场或确定终局。 */
    private void step(Candidate candidate) {
        repository.lockEntries(candidate);
        var key = candidate.key();
        long actualNow = clock.epochSeconds();
        var pair = repository.pair(key);
        if (pair == null) {
            var zone = clock.zone();
            var day = Instant.ofEpochSecond(key.round().startAt()).atZone(zone).toLocalDate();
            long first = GuildWarRules.battleStart(day, zone);
            if (actualNow < first || actualNow >= roundEnd(key.round().startAt())) {
                return;
            }
            repository.create(candidate, first);
            pair = new Pair(key, candidate.targetGuildId(), first, 0, null);
        }
        if (pair.nextAt() == 0 || pair.nextAt() > actualNow) {
            return;
        }
        advancePair(pair);
    }

    /** 首个仍存活队伍按原队列出场，空路判定完成后不再更新。 */
    private void advancePair(Pair pair) {
        var key = pair.key();
        var results = repository.roads(key).stream().collect(Collectors.toMap(GuildWarBattleRepository.Road::road,
                GuildWarBattleRepository.Road::result));
        var teams = repository.teams(pair);
        for (int road = 1; road <= 3; road++) {
            if (results.containsKey(road)) {
                continue;
            }
            var attacker = firstAlive(teams, key.mainGuildId(), road);
            var defender = firstAlive(teams, pair.targetGuildId(), road);
            if (attacker == null || defender == null) {
                var result = attacker != null ? RoadResult.MAIN : defender != null ? RoadResult.TARGET : RoadResult.BOTH_LOSE;
                repository.finishRoad(key, road, result);
                results.put(road, result);
            } else {
                fight(pair, road, attacker, defender);
            }
        }
        if (results.size() == 3) {
            settle(pair, teams, results);
            return;
        }
        repository.advance(key, pair.nextAt() + BATTLE_INTERVAL_SECONDS);
        var affected = new HashSet<>(guilds.memberIds(key.mainGuildId()));
        affected.addAll(guilds.memberIds(pair.targetGuildId()));
        events.publishEvent(new GuildChanged(affected));
    }

    /** 取当前公会道路队列中的第一个存活队伍。 */
    private static Team firstAlive(List<Team> teams, String guildId, int road) {
        return teams.stream().filter(team -> team.road() == road && team.guildId().equals(guildId)
                && team.defeatedAt() == 0).findFirst().orElse(null);
    }

    /** 使用继承的英雄生命及冻结女神执行对抗，原战报和新队伍状态同时提交。 */
    private void fight(Pair pair, int road, Team attacker, Team defender) {
        var key = pair.key();
        int order = repository.nextOrder(key, road);
        String identity = String.join("/", key.round().groupId(), Long.toString(key.round().startAt()),
                key.mainGuildId(), Integer.toString(road), Integer.toString(order));
        var identifier = UUID.nameUUIDFromBytes(identity.getBytes(StandardCharsets.UTF_8));
        String battleId = identifier.toString();
        var attackTeam = combatTeam(attacker);
        var defenseTeam = combatTeam(defender);
        var result = battles.guildWar("guild-war:" + battleId,
                attackTeam.units(), defenseTeam.units(), attackTeam.health(), defenseTeam.health(),
                goddessCombatant(attackTeam.goddess()), goddessCombatant(defenseTeam.goddess()),
                identifier.getMostSignificantBits() ^ identifier.getLeastSignificantBits(),
                attackTeam.dragon(), defenseTeam.dragon());
        var report = HeroBattleReplayProtocolUtils.encode(result).toBuilder()
                .setAttackerName(attacker.nickname()).setDefenderName(defender.nickname()).build();
        boolean won = report.getOutcome().equals("ATTACKER_WIN");
        saveTeam(pair, attacker, attackTeam, report, result.continuedHealth(), 1, !won);
        saveTeam(pair, defender, defenseTeam, report, result.continuedHealth(), 2, won);
        var sides = new Sides(side(attacker, report, 1, attackTeam.goddess()),
                side(defender, report, 2, defenseTeam.goddess()));
        repository.addDuel(new GuildWarBattleRepository.Duel(key, battleId, road, order, pair.nextAt(),
                attacker.roleId(), defender.roleId(), won ? attacker.guildId() : defender.guildId(),
                mapper.writeValueAsString(sides), report.toByteArray()));
    }

    /** 每场公会对抗的女神从零能量入场，并复用报名时冻结的属性。 */
    private static GoddessCombatant goddessCombatant(BattleGoddess goddess) {
        return goddess == null ? null : new GoddessCombatant(goddess, 0);
    }

    /** 首战满血、女神零能量，后续返回冻结的女神和每个英雄的实际生命。 */
    private CombatTeam combatTeam(Team team) {
        var state = health(team);
        var continuation = new HashMap<Integer, ContinuedHealth>();
        var origins = new HashMap<Integer, Integer>();
        var formation = lineups.battleFormation(team.battleJson(), team.battleHash());
        var units = formation.units().stream().map(unit -> {
            int original = unit.position();
            int current = state.positions().getOrDefault(original, original);
            if (origins.putIfAbsent(current, original) != null) {
                throw new IllegalStateException("公会战续战格位存档重叠");
            }
            if (state.hp().containsKey(original)) {
                continuation.put(current, new ContinuedHealth(state.hp().get(original), state.maxHp().get(original),
                        state.bonusRate().getOrDefault(original, 0L)));
            }
            return current == original ? unit : new Unit(unit.id(), unit.faction(), unit.template(), unit.level(),
                    unit.star(), unit.stage(), current, unit.attributes(), unit.opening(), unit.skills(), unit.portraitIconId(), unit.fashionId());
        }).toList();
        return new CombatTeam(units, continuation, origins, formation.goddess(), formation.dragon());
    }

    /** 识别旧扁平余血、换位对象及附带生命上限与加成的新存档。 */
    private TeamHealth health(Team team) {
        if (team.hpJson() == null) {
            return new TeamHealth(Map.of(), Map.of(), Map.of(), Map.of());
        }
        var source = mapper.readTree(team.hpJson());
        if (source.has("hp")) {
            return mapper.treeToValue(source, TeamHealth.class);
        }
        return new TeamHealth(mapper.readValue(team.hpJson(), HEALTH), Map.of(), Map.of(), Map.of());
    }

    /** 保存真实血量、上限和换位。按旧公会战规则，后续对局女神从零能量开始。 */
    private void saveTeam(Pair pair, Team team, CombatTeam begun, BattleReplay report,
                          Map<Integer, ContinuedHealth> continuation, int faction, boolean defeat) {
        var units = report.getUnitsList().stream().filter(unit -> unit.getFaction() == faction).toList();
        var current = units.stream().collect(Collectors.toMap(unit -> unit.getUnitId(), unit -> unit.getPosition()));
        for (var phase : report.getPhasesList()) {
            for (var event : phase.getEventsList()) {
                if (event.getKind().equals("helper-enter") && current.containsKey(event.getSourceId())) {
                    int sourcePosition = current.get(event.getSourceId());
                    current.put(event.getSourceId(), current.get(event.getTargetId()));
                    current.put(event.getTargetId(), sourcePosition);
                }
            }
        }
        var hp = new HashMap<Integer, Long>();
        var maxHp = new HashMap<Integer, Long>();
        var bonusRate = new HashMap<Integer, Long>();
        var positions = new HashMap<Integer, Integer>();
        for (var unit : units) {
            int original = begun.frozenPositions().get(unit.getPosition());
            int finalPosition = current.get(unit.getUnitId());
            var health = continuation.get(unit.getUnitId());
            hp.put(original, health.hp());
            maxHp.put(original, health.maxHp());
            if (health.bonusRate() != 0) {
                bonusRate.put(original, health.bonusRate());
            }
            if (original != finalPosition) {
                positions.put(original, finalPosition);
            }
        }
        boolean out = defeat || hp.values().stream().noneMatch(value -> value > 0);
        String json = mapper.writeValueAsString(new TeamHealth(hp, positions, maxHp, bonusRate));
        repository.saveTeam(pair.key(), team, json, out ? pair.nextAt() : null);
    }

    /** 战况列表只携带开战摘要，技能由同一场权威战报独立读取。 */
    private static BattleSide side(Team team, BattleReplay report, int faction, BattleGoddess goddess) {
        var heroes = report.getUnitsList().stream().filter(unit -> unit.getFaction() == faction)
                .map(unit -> new BattleHero(unit.getTemplateId(), unit.getLevel(), unit.getStar(), unit.getPosition(),
                        unit.getInitialHp() > 0, unit.getPortraitIconId())).toList();
        return new BattleSide(team.guildId(), team.roleId(), team.nickname(), team.power(), heroes, goddessProfile(goddess));
    }

    /** 从冻结输入投影公开女神外观；没有派上女神的队伍保持空。 */
    private static GoddessProfile goddessProfile(BattleGoddess value) {
        return value == null ? null : new GoddessProfile(value.type(), value.level(), value.skillId(), value.skillLevel(),
                value.breakLevel(), value.skin(), value.fashionId());
    }

    /** 占领道路较多者胜出，相同则双方失败；两家的报名者包含已被击败的队伍。 */
    private void settle(Pair pair, List<Team> teams, Map<Integer, RoadResult> results) {
        String main = pair.key().mainGuildId();
        String target = pair.targetGuildId();
        long mainWins = results.values().stream().filter(RoadResult.MAIN::equals).count();
        long targetWins = results.values().stream().filter(RoadResult.TARGET::equals).count();
        String winner = mainWins == targetWins ? null : mainWins > targetWins ? main : target;
        repository.settle(pair.key(), pair.nextAt(), winner);
        publishSettlement(pair, main, target, winner, teams);
        publishSettlement(pair, target, main, winner, teams);
    }

    /** 奖励服务在同一次提交中保存这场对局和最终可发奖身份。 */
    private void publishSettlement(Pair pair, String guildId, String opponent, String winner, List<Team> teams) {
        events.publishEvent(new GuildWarRewardService.SettledSide(pair.key().round(), guildId, opponent,
                guildId.equals(winner), pair.nextAt(), teams.stream().filter(team -> team.guildId().equals(guildId))
                        .map(Team::roleId).toList()));
    }

    /** 将同一份公开配对投影为各自公会看到的结果，包含三路空态。 */
    private Summary summary(String guildId, Pair pair) {
        var key = pair.key();
        boolean fighting = pair.settledAt() == 0;
        String opponent = pair.opponent(guildId);
        long showingAt = fighting ? pair.nextAt() - BATTLE_INTERVAL_SECONDS : 0;
        var counts = repository.counts(pair, showingAt);
        var outcomes = repository.roads(key).stream().collect(Collectors.toMap(GuildWarBattleRepository.Road::road,
                GuildWarBattleRepository.Road::result));
        var roads = IntStream.rangeClosed(1, 3).mapToObj(road -> {
            var own = count(counts, guildId, road);
            var rival = count(counts, opponent, road);
            var outcome = outcomes.get(road);
            var ownWin = guildId.equals(key.mainGuildId()) ? RoadResult.MAIN : RoadResult.TARGET;
            String result = outcome == null ? "NONE" : outcome == ownWin ? "WIN" : "LOSE";
            return new RoadStatus(road, result, own.alive(), own.total(), rival.alive(), rival.total());
        }).toList();
        return new Summary(key.round().startAt(), fighting ? "FIGHTING" : "SETTLED",
                fighting ? "NONE" : guildId.equals(pair.winnerGuildId()) ? "WIN" : "LOSE",
                pair.nextAt(), pair.settledAt(), roads);
    }

    /** 一路未报名时人数为零；比赛也可能由另一侧队列直接胜出。 */
    private static Count count(List<Count> rows, String guildId, int road) {
        return rows.stream().filter(row -> row.road() == road && row.guildId().equals(guildId)).findFirst()
                .orElseGet(() -> new Count(guildId, road, 0, 0));
    }

    /** 还原与原战报同时保存的双方开战摘要。 */
    private Duel duel(GuildWarBattleRepository.Duel row) {
        var sides = mapper.readValue(row.sidesJson(), Sides.class);
        return new Duel(row.battleId(), row.order(), row.foughtAt(), row.winnerGuildId(), sides.attacker(), sides.defender());
    }

    /** 从已认证角色取得真实会员关系和所在区组，禁止跨服读入他会数据。 */
    private Access access(String roleId) {
        var role = guildAccess.requireAccess(roleId);
        var guild = guilds.memberGuild(roleId);
        var server = servers.list().stream().filter(candidate -> candidate.enabled()
                && candidate.id().equals(role.serverId())).findFirst().orElse(null);
        if (guild == null || server == null) {
            throw unavailable();
        }
        return new Access(roleId, guild.id(), server.regionId());
    }

    /** 支持当天迟入成员只读，历史轮次需同时拥有本会的原冻结资格。 */
    private void requireView(Access access, Pair pair) {
        if (pair == null || !access.groupId().equals(pair.key().round().groupId())
                || (!access.guildId().equals(pair.key().mainGuildId()) && !access.guildId().equals(pair.targetGuildId()))
                || (clock.epochSeconds() >= roundEnd(pair.key().round().startAt())
                    && !matching.memberEligible(pair.key().round(), access.guildId(), access.roleId()))) {
            throw unavailable();
        }
    }

    /** 活动轮次在区服次日零点失效，夏令时切换日仍使用当地日界。 */
    private long roundEnd(long roundStart) {
        var zone = clock.zone();
        return Instant.ofEpochSecond(roundStart).atZone(zone).toLocalDate().plusDays(1)
                .atStartOfDay(zone).toEpochSecond();
    }

    /** 无资格或找不到本方真实比赛时返回同一错误，避免透出他会战报。 */
    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "GUILD_WAR_BATTLE_NOT_FOUND");
    }
}
