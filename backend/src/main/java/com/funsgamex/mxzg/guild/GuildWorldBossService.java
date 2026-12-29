/**
 * 公会世界首领中服务端权威的时段、独立阵容、首领战、掠夺和结算。
 * WS 入口只传确认命令；真实积分、战报和奖励资格在同组轮次锁内提交。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.goddess.GoddessService.BattleGoddess;
import com.funsgamex.mxzg.hero.HeroBattleDragon;

import com.funsgamex.mxzg.guild.GuildWorldBossRepository.Battle;
import com.funsgamex.mxzg.hero.HeroOccupancy;
import com.funsgamex.mxzg.guild.GuildWorldBossRepository.BoardEntry;
import com.funsgamex.mxzg.guild.GuildWorldBossRepository.Defense;
import com.funsgamex.mxzg.guild.GuildWorldBossRepository.FormationReceipt;
import com.funsgamex.mxzg.guild.GuildWorldBossRepository.Member;
import com.funsgamex.mxzg.guild.GuildWorldBossRepository.Profile;
import com.funsgamex.mxzg.guild.GuildWorldBossRepository.Round;
import com.funsgamex.mxzg.guild.GuildWorldBossRepository.RoundKey;
import com.funsgamex.mxzg.guild.GuildWorldBossRepository.Settlement;
import com.funsgamex.mxzg.guild.GuildWorldBossRules.Stage;
import com.funsgamex.mxzg.guild.GuildWorldBossRules.Window;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Result;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Unit;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.hero.HeroBattleRoundUtils;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationRules;
import com.funsgamex.mxzg.lineup.MainFormationStateService;
import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.server.ServerCatalog;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.video.VideoRecorder;
import com.funsgamex.mxzg.video.VideoSummary.Participant;
import com.google.protobuf.InvalidProtocolBufferException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@Service
public class GuildWorldBossService {
    /** 原玩家榜、公会榜公开前 50 名，个人行可以显示榜外实际名次。 */
    private static final int VISIBLE_RANKS = 50;
    /** 本玩法正式布阵支持普通阵型的 1 至 8 号站位。 */
    private static final int LAST_POSITION = 8;

    /** 独立阵型、持久版本和服务端确认的位置。 */
    public record Formation(long version, int formationId, List<Lineup.Slot> slots) {
        /** 固定保存时的阵容，免于后续编辑改变旧回执。 */
        public Formation {
            slots = List.copyOf(slots);
        }
    }

    /** 本轮使用的首领展示资料，战斗实际使用完整守军配置。 */
    public record Boss(int id, int templateId, int level, int star) {}

    /** 个人或公会榜一档邮件奖励。 */
    public record RankReward(int fromRank, int toRank, List<Reward> rewards) {}

    /** 主城活动图标读取的区服日程，未知开服时间时 eligibleAtSeconds 为零。 */
    public record Schedule(String stage, boolean eligible, long eligibleAtSeconds, long nextStageTime) {}

    /** 当前活动窗口和本人状态；eligibleAtSeconds 为零表示无可信开服时间。 */
    public record State(String guildId, String stage, long roundStartSeconds, long roundEndSeconds, long nextStageTime,
                        boolean eligible, long eligibleAtSeconds, Boss boss, int usedChallenges, int maxChallenges,
                        long challengeAvailableAtSeconds, int usedPlunders, int maxPlunders,
                        long plunderAvailableAtSeconds, long points, long totalDamage, Formation formation,
                        List<RankReward> guildRewards, List<RankReward> personalRewards, boolean hasNewRecord,
                        int minHeroLevel) {}

    /** 提交所在公会、活动日与阵容；首领战的 targetRoleId 为空。 */
    public record BattleCommand(String requestId, String guildId, long roundStartSeconds, long formationVersion,
                                String targetRoleId) {
        /** 规范挑战请求的空可选字段，令同一原请求可安全重试。 */
        public BattleCommand {
            if (targetRoleId != null && targetRoleId.isEmpty()) {
                targetRoleId = null;
            }
        }
    }

    /** 原战斗及实际积分增量，附带读取时的最新同公会状态。 */
    public record Receipt(String requestId, String roleId, String battleId, long damage, long addedPoints,
                          State state, BattleReplay replay, String kind) {}

    /** 当前榜的公开主体与名次，rank 为零表示尚未进榜。 */
    public record RankEntry(int rank, String id, String name, String serverId, long points) {}

    /** 同组当前活动日的个人榜或公会榜及本人行。 */
    public record Ranking(String guildId, long roundStartSeconds, String kind, List<RankEntry> entries,
                          RankEntry personal) {}

    /** 候选对手上次实际出战的英雄头像所需资料。 */
    public record OpponentHero(int position, int templateId, int level, int star) {}

    /** 一条同组不同公会候选，阵容和战力对应对手最后实际出战。 */
    public record Opponent(String roleId, String name, String serverId, String guildName, int rank, long points,
                           int power, int level, int avatarId, int frameId, List<OpponentHero> lineup) {}

    /** 本轮所选候选集合，有资格的选择随后由服务端校验。 */
    public record Opponents(String guildId, long roundStartSeconds, List<Opponent> entries) {}

    /** 冻结历史展示与双方可读的战报编号，防守失败的点数差为负。 */
    public record HistoryEntry(String recordId, String opponentName, boolean madeAttack, boolean won, long pointsDelta,
                               long foughtAtSeconds, String opponentRoleId, String serverId, int power, int level,
                               int avatarId, int frameId) {}

    /** 本活动日的有界历史及其当前公会归属。 */
    public record History(String guildId, long roundStartSeconds, List<HistoryEntry> entries) {}

    /** 服务器核对后的角色、公会和活动范围。 */
    private record Access(RoleProfile role, GuildRepository.Guild guild, String groupId, long eligibleAt) {}

    /** 允许战斗属性中的负数，明文 JSON 仍受持久摘要保护。 */
    private record DefensePayload(String units, HeroBattleDragon dragon, BattleGoddess goddess) {}

    /** 掠夺预览与开战共享同一份已校验的守方，旧记录不补读圣龙。 */
    private record DefenseTeam(List<Unit> units, HeroBattleDragon dragon, BattleGoddess goddess) {}

    /** 公会等级、角色等级和成员资格沿用大厅既有入口。 */
    private final GuildService guildAccess;
    private final HeroOccupancy occupancy;
    /** 当前公会和按公会接收变化的角色集合。 */
    private final GuildRepository guilds;
    /** 同次轮次事务、回执、历史与结算队列的持久入口。 */
    private final GuildWorldBossRepository repository;
    /** 原策划的轮换、时间、积分和发奖规则。 */
    private final GuildWorldBossRules rules;
    /** 与变更英雄及公会身份相同的角色锁。 */
    private final RoleRepository roles;
    /** 按本部署真实承载区服查询可信分组。 */
    private final ServerCatalog servers;
    /** 主角已解锁阵型的权威资格。 */
    private final MainFormationStateService formationUnlocks;
    /** 通用阵型、位次与角色英雄所有权校验。 */
    private final MainFormationRules formations;
    /** 读取玩家有权使用的当前英雄实例。 */
    private final HeroRepository heroes;
    /** 复用角色战斗面板，包括已生效的公会科技。 */
    private final HeroBattleInputService inputs;
    /** 复用已核验真实战报的战斗引擎。 */
    private final HeroLineupBattleService battles;
    /** 使用实际出战队伍计算公开战力。 */
    private final HeroMainPowerService powers;
    /** MailService 交付真实策划附件并记录未读状态。 */
    private final MailService mail;
    /** 全部活动日和时间边界从服务端统一时钟读取。 */
    private final GameClock clock;
    private final VideoRecorder videos;
    /** 冻结防守输入的完整性校验不依赖旧角色的当前资料。 */
    private final RewardReceiptPayloads payloads;
    /** 序列化同引擎的不可变战斗输入及属性。 */
    private final ObjectMapper mapper;
    /** 事务提交后由现有公会频道通知受影响角色。 */
    private final ApplicationEventPublisher events;

    /** 装配同一组权威角色、策划和数据库能力。 */
    GuildWorldBossService(GuildService guildAccess, GuildRepository guilds, GuildWorldBossRepository repository,
                          GuildWorldBossRules rules, RoleRepository roles, ServerCatalog servers,
                          MainFormationStateService formationUnlocks, MainFormationRules formations, HeroRepository heroes,
                          HeroBattleInputService inputs, HeroLineupBattleService battles, HeroMainPowerService powers,
                          MailService mail, GameClock clock, RewardReceiptPayloads payloads, ObjectMapper mapper,
                          ApplicationEventPublisher events, HeroOccupancy occupancy, VideoRecorder videos) {
        this.guildAccess = guildAccess;
        this.occupancy = occupancy;
        this.videos = videos;
        this.guilds = guilds;
        this.repository = repository;
        this.rules = rules;
        this.roles = roles;
        this.servers = servers;
        this.formationUnlocks = formationUnlocks;
        this.formations = formations;
        this.heroes = heroes;
        this.inputs = inputs;
        this.battles = battles;
        this.powers = powers;
        this.mail = mail;
        this.clock = clock;
        this.payloads = payloads;
        this.mapper = mapper;
        this.events = events;
    }

    /** 当前成员读取同一数据库时点下的本日活动、阵容和统计。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public State info(String roleId) {
        return state(access(roleId), clock.epochSeconds());
    }

    /** 核对认证角色与区服后返回活动日程，可在加入公会前查看。 */
    @Transactional(readOnly = true)
    public Schedule schedule(String roleId) {
        var role = guildAccess.requireAccess(roleId);
        long now = clock.epochSeconds();
        long eligibleAt = groupOrNull(role.serverId()) == null ? 0
                : rules.eligibleAtSeconds(repository.startedAt(role.serverId()), clock.zone());
        var window = rules.window(now, clock.zone());
        return new Schedule(window.stage().name(), eligibleAt > 0 && now >= eligibleAt, eligibleAt,
                window.nextStageSeconds());
    }

    /** 保存通过原阵型与英雄拥有权核验的独立阵容，原请求可无损重复。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Formation saveFormation(String roleId, String requestId, long expectedVersion,
                                   int formationId, List<Lineup.Slot> slots) {
        if (!RewardReceiptPayloads.validId(requestId) || expectedVersion < 0 || formationId < 1
                || slots == null || slots.isEmpty() || slots.size() > LAST_POSITION
                || slots.stream().anyMatch(GuildWorldBossService::invalidSlot)) {
            throw invalid("GUILD_WORLD_BOSS_FORMATION_INVALID");
        }
        roles.lock(roleId);
        var access = access(roleId);
        var previous = repository.savedFormation(roleId, requestId);
        if (previous != null) {
            if (previous.expectedVersion() != expectedVersion || previous.formationId() != formationId
                    || !previous.slots().equals(slots)) {
                throw conflict("GUILD_WORLD_BOSS_REQUEST_CONFLICT");
            }
            return previous.result();
        }
        requireEligible(access, clock.epochSeconds());
        var formation = repository.formation(roleId);
        if (formation.version() != expectedVersion) {
            throw conflict("GUILD_WORLD_BOSS_FORMATION_CHANGED");
        }
        occupancy.requireFormationAvailable(roleId, slots);
        var accepted = validatedSlots(roleId, formationId, slots);
        if (formation.formationId() != formationId || !formation.slots().equals(accepted)) {
            formation = new Formation(Math.incrementExact(expectedVersion), formationId, accepted);
            repository.saveFormation(roleId, expectedVersion, formation);
        }
        repository.storeFormationReceipt(roleId, requestId,
                new FormationReceipt(expectedVersion, formationId, List.copyOf(slots), formation));
        return formation;
    }

    /** 执行一次世界首领战并保存实际伤害、原积分增量和战报。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt challenge(String roleId, BattleCommand command) {
        return execute(roleId, command, false);
    }

    /** 执行一次真实玩家掠夺，胜利时对双方积分同时扣加，不额外铸造积分。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt plunder(String roleId, BattleCommand command) {
        return execute(roleId, command, true);
    }

    /** 同角色同业务号先恢复已结算战报，新战斗再锁住所属活动日并重验时段。 */
    private Receipt execute(String roleId, BattleCommand command, boolean plunder) {
        validateCommand(roleId, command, plunder);
        roles.lock(roleId);
        var access = access(roleId);
        requireGuild(access, command);
        var previous = repository.request(roleId, command.requestId());
        if (previous != null) {
            if (!previous.receipt().command().equals(command)) {
                throw conflict("GUILD_WORLD_BOSS_REQUEST_CONFLICT");
            }
            return receipt(access, previous, clock.epochSeconds());
        }
        Stage required = plunder ? Stage.PLUNDER : Stage.CHALLENGE;
        var window = requirePhase(access, clock.epochSeconds(), required);
        if (window.roundStartSeconds() != command.roundStartSeconds()) {
            throw conflict("GUILD_WORLD_BOSS_ROUND_CHANGED");
        }
        var round = lockRound(access, window);
        long now = clock.epochSeconds();
        var effective = requirePhase(access, now, required);
        if (effective.roundStartSeconds() != command.roundStartSeconds() || round.settled()) {
            throw conflict("GUILD_WORLD_BOSS_ROUND_CHANGED");
        }
        var stored = repository.member(round.key(), roleId);
        var member = stored == null ? newMember(access) : stored;
        requireAttempt(member, effective, now, plunder);
        var formation = repository.formation(roleId);
        if (formation.version() != command.formationVersion()) {
            throw conflict("GUILD_WORLD_BOSS_FORMATION_CHANGED");
        }
        if (formation.slots().isEmpty()) {
            throw conflict("GUILD_WORLD_BOSS_FORMATION_EMPTY");
        }
        var target = plunder ? requireOpponent(round.key(), access, command.targetRoleId()) : null;
        var input = inputs.forFormation(roleId, formation.version(), formation.formationId(), formation.slots());
        if (input.units().stream().anyMatch(unit -> unit.hero().level() < rules.minimumHeroLevel())) {
            throw conflict("GUILD_WORLD_BOSS_HERO_LEVEL");
        }
        var result = fight(effective.bossId(), input, target);
        return settleBattle(access, effective, round.key(), command, member, stored != null, target, input, result, now);
    }

    /** 返回本轮当前公会中最近主动出战回执，未出战返回 null。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Receipt last(String roleId) {
        var access = access(roleId);
        long now = clock.epochSeconds();
        var battle = repository.latest(roleId, access.groupId());
        if (battle == null || !battle.receipt().command().guildId().equals(access.guild().id())
                || battle.receipt().command().roundStartSeconds() != rules.window(now, clock.zone()).roundStartSeconds()) {
            return null;
        }
        return receipt(access, battle, now);
    }

    /** 读取本组指定榜单，未参与者仅看到未上榜本人资料。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Ranking ranking(String roleId, String kind) {
        if (!"PERSONAL".equals(kind) && !"GUILD".equals(kind)) {
            throw invalid("GUILD_WORLD_BOSS_REQUEST_INVALID");
        }
        var access = access(roleId);
        long now = clock.epochSeconds();
        requireEligible(access, now);
        var key = key(access, rules.window(now, clock.zone()));
        boolean guild = "GUILD".equals(kind);
        var rows = guild ? repository.guildRanking(key) : repository.personalRanking(key);
        String ownId = guild ? access.guild().id() : roleId;
        String ownName = guild ? access.guild().name() : access.role().nickname();
        RankEntry own = new RankEntry(0, ownId, ownName, access.role().serverId(), 0);
        var entries = new ArrayList<RankEntry>();
        for (int index = 0; index < rows.size(); index++) {
            var row = rows.get(index);
            if (index < VISIBLE_RANKS || row.id().equals(ownId)) {
                var entry = new RankEntry(index + 1, row.id(), row.name(), row.serverId(), row.points());
                if (index < VISIBLE_RANKS) {
                    entries.add(entry);
                }
                if (row.id().equals(ownId)) {
                    own = entry;
                }
            }
        }
        return new Ranking(access.guild().id(), key.startAt(), kind, List.copyOf(entries), own);
    }

    /** 生成原榜位相邻、同组异会候选，并记下本次可挑战的具名对象。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Opponents opponents(String roleId) {
        roles.lock(roleId);
        var access = access(roleId);
        var window = requirePhase(access, clock.epochSeconds(), Stage.PLUNDER);
        var round = lockRound(access, window);
        var effective = requirePhase(access, clock.epochSeconds(), Stage.PLUNDER);
        if (window.roundStartSeconds() != effective.roundStartSeconds() || round.settled()) {
            throw conflict("GUILD_WORLD_BOSS_ROUND_CHANGED");
        }
        var ranked = repository.participants(round.key());
        var selected = selectCandidates(access, ranked);
        var entries = selected.stream().map(index -> opponent(index + 1, ranked.get(index))).toList();
        repository.replaceOpponents(round.key(), roleId, entries.stream().map(Opponent::roleId).toList());
        return new Opponents(access.guild().id(), round.key().startAt(), entries);
    }

    /** 读取本活动日掠夺记录并原子清理此次已查看的新记录标记。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public History history(String roleId) {
        roles.lock(roleId);
        var access = access(roleId);
        long now = clock.epochSeconds();
        requireEligible(access, now);
        var key = key(access, rules.window(now, clock.zone()));
        if (repository.lockRound(key) == null) {
            return new History(access.guild().id(), key.startAt(), List.of());
        }
        var rows = repository.history(key, roleId, rules.maxRecord());
        repository.markHistoryRead(key, roleId);
        return new History(access.guild().id(), key.startAt(), rows.stream().map(row -> historyEntry(roleId, row)).toList());
    }

    /** 从本轮活动回放本人参与的掠夺，第三方不能借战报编号读取。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public BattleReplay replay(String roleId, String recordId) {
        if (!RewardReceiptPayloads.validId(recordId)) {
            throw invalid("GUILD_WORLD_BOSS_REQUEST_INVALID");
        }
        var access = access(roleId);
        long now = clock.epochSeconds();
        requireEligible(access, now);
        var battle = repository.replay(key(access, rules.window(now, clock.zone())), roleId, recordId);
        if (battle == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "GUILD_WORLD_BOSS_REPLAY_MISSING");
        }
        return storedReplay(battle);
    }

    /** 公会离会事务已经持有角色锁；只清掉尚未结束轮次的积分和候选资格。 */
    @EventListener
    void onLeavingGuild(GuildWorldBossMembershipLeaving event) {
        var window = rules.window(event.nowSeconds(), clock.zone());
        if (event.nowSeconds() >= window.settlementAtSeconds()) {
            return;
        }
        String group = groupOrNull(event.serverId());
        if (group == null) {
            return;
        }
        var key = new RoundKey(group, window.roundStartSeconds());
        var round = repository.lockRound(key);
        if (round != null && !round.settled()) {
            repository.leave(key, event.roleId());
        }
    }

    /** 统一触发过期轮次的分榜邮件资格，每个轮次只允许完整提交一次。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void settleRound(RoundKey key) {
        var round = repository.lockRound(key);
        if (round == null || round.settled() || clock.epochSeconds() < round.settlementAt()) {
            return;
        }
        var boss = rules.boss(round.bossId());
        var guildRanks = positions(repository.guildRanking(key));
        var personal = repository.personalRanking(key);
        var personalRanks = positions(personal);
        for (var member : repository.participants(key)) {
            String roleId = member.profile().roleId();
            int guildRank = guildRanks.getOrDefault(member.guildId(), 0);
            int personalRank = personalRanks.getOrDefault(roleId, 0);
            var guildRewards = boss.guildRewards(guildRank);
            var personalRewards = boss.roleRewards(personalRank);
            if (!guildRewards.isEmpty()) {
                repository.enqueuePrize(key, roleId, "GUILD", guildRank, guildRewards);
            }
            if (!personalRewards.isEmpty()) {
                repository.enqueuePrize(key, roleId, "PERSONAL", personalRank, personalRewards);
            }
        }
        repository.markSettled(key);
    }

    /** 邮件实际投递与待发标记同事务写入，邮箱失败可从原已结算资格重试。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void deliverPrize(String id) {
        var first = repository.pendingPrize(id);
        if (first == null) {
            return;
        }
        roles.lock(first.roleId());
        var prize = repository.pendingPrize(id);
        if (prize == null) {
            return;
        }
        boolean guild = "GUILD".equals(prize.kind());
        String board = guild ? "公会" : "个人";
        mail.deliver(prize.roleId(), "世界首领" + board + "排名奖励",
                "你在世界首领" + board + "榜获得第 " + prize.rank() + " 名，奖励见附件。", prize.rewards());
        repository.markDelivered(id);
    }

    /** 在权威时点验证角色、公会、组别和可信开服时间。 */
    private Access access(String roleId) {
        var role = guildAccess.requireAccess(roleId);
        var membership = guilds.memberGuild(roleId);
        if (membership == null) {
            throw conflict("GUILD_NOT_MEMBER");
        }
        String group = groupOrNull(role.serverId());
        if (group == null) {
            throw conflict("GUILD_WORLD_BOSS_LOCKED");
        }
        return new Access(role, membership, group, rules.eligibleAtSeconds(repository.startedAt(role.serverId()), clock.zone()));
    }

    /** 同组仅包含本实例启用且真实承载的区服，远端选服目录不能加入活动。 */
    private String groupOrNull(String serverId) {
        return servers.list().stream().filter(server -> server.enabled() && server.id().equals(serverId))
                .map(ServerCatalog.Server::regionId).findFirst().orElse(null);
    }

    /** 从可信配置和持久参战数据组装唯一活动快照。 */
    private State state(Access access, long now) {
        var window = rules.window(now, clock.zone());
        var boss = rules.boss(window.bossId());
        var member = repository.member(key(access, window), access.role().id());
        if (member == null) {
            member = newMember(access);
        }
        return new State(access.guild().id(), window.stage().name(), window.roundStartSeconds(), window.roundEndSeconds(),
                window.nextStageSeconds(), access.eligibleAt() > 0 && now >= access.eligibleAt(), access.eligibleAt(),
                new Boss(boss.id(), boss.templateId(), boss.level(), boss.star()), member.usedChallenges(),
                window.maxChallenges(), member.challengeAt(), member.usedPlunders(), window.maxPlunders(),
                member.plunderAt(), member.points(), member.damage(), repository.formation(access.role().id()),
                boss.guildRewards().stream().map(rank -> new RankReward(rank.first(), rank.last(), rank.rewards())).toList(),
                boss.roleRewards().stream().map(rank -> new RankReward(rank.first(), rank.last(), rank.rewards())).toList(),
                member.newRecord(), rules.minimumHeroLevel());
    }

    /** 第一次挑战前以角色实际公开资料和全空活动计数初始化本次计算。 */
    private Member newMember(Access access) {
        return new Member(profile(access.role(), 0), access.guild().id(), access.guild().name(), 0, 0, 0,
                0, 0, 0, 0, false, false, null);
    }

    /** 轮次行锁按经过认证的持久区服分组和活动日定位。 */
    private Round lockRound(Access access, Window window) {
        return repository.lockOrStart(new Round(key(access, window), window.settlementAtSeconds(), window.bossId(), false));
    }

    /** 当前活动日和当前账号所在区服共同决定数据范围。 */
    private static RoundKey key(Access access, Window window) {
        return new RoundKey(access.groupId(), window.roundStartSeconds());
    }

    /** 拒绝无可信开服时间或尚未达到开服日的实际参与操作。 */
    private static void requireEligible(Access access, long now) {
        if (access.eligibleAt() == 0 || now < access.eligibleAt()) {
            throw conflict("GUILD_WORLD_BOSS_LOCKED");
        }
    }

    /** 校验现在仍处于该操作的原活动时段，返回相应次数和冷却配置。 */
    private Window requirePhase(Access access, long now, Stage stage) {
        requireEligible(access, now);
        var window = rules.window(now, clock.zone());
        if (window.stage() != stage) {
            throw conflict("GUILD_WORLD_BOSS_PHASE");
        }
        return window;
    }

    /** 牌面上的旧公会标识不得用于向新公会交付交易。 */
    private static void requireGuild(Access access, BattleCommand command) {
        if (!access.guild().id().equals(command.guildId())) {
            throw conflict("GUILD_WORLD_BOSS_ROUND_CHANGED");
        }
    }

    /** 检查本轮的玩家次数和可参与时点，旧服冷却以秒作严格比较。 */
    private static void requireAttempt(Member member, Window window, long now, boolean plunder) {
        int used = plunder ? member.usedPlunders() : member.usedChallenges();
        int max = plunder ? window.maxPlunders() : window.maxChallenges();
        if (used >= max) {
            throw conflict("GUILD_WORLD_BOSS_ATTEMPTS");
        }
        long available = plunder ? member.plunderAt() : member.challengeAt();
        if (now < available) {
            throw conflict("GUILD_WORLD_BOSS_COOLDOWN");
        }
    }

    /** 复验服务器选出的同组异会候选及其已冻结的出战阵容。 */
    private Member requireOpponent(RoundKey key, Access access, String targetId) {
        var target = repository.member(key, targetId);
        if (!repository.selectedOpponent(key, access.role().id(), targetId) || target == null
                || !target.active() || target.defense() == null || target.guildId().equals(access.guild().id())) {
            throw conflict("GUILD_WORLD_BOSS_OPPONENT_CHANGED");
        }
        return target;
    }

    /** 向排行榜上方取三人、再向下补足、最后回上方补缺，筛掉本会成员。 */
    private List<Integer> selectCandidates(Access access, List<Member> ranked) {
        int own = ranked.size();
        for (int index = 0; index < ranked.size(); index++) {
            if (ranked.get(index).profile().roleId().equals(access.role().id())) {
                own = index;
                break;
            }
        }
        var result = new ArrayList<Integer>();
        int limit = rules.searchRange() * 2;
        int above = own - 1;
        for (; above >= 0 && result.size() < rules.searchRange(); above--) {
            if (candidate(access, ranked.get(above))) {
                result.add(above);
            }
        }
        for (int below = own + 1; below < ranked.size() && result.size() < limit; below++) {
            if (candidate(access, ranked.get(below))) {
                result.add(below);
            }
        }
        for (; above >= 0 && result.size() < limit; above--) {
            if (candidate(access, ranked.get(above))) {
                result.add(above);
            }
        }
        result.sort(Integer::compareTo);
        return result;
    }

    /** 已经获得活动积分且有真实守方输入的异会成员可列入候选。 */
    private static boolean candidate(Access access, Member member) {
        return member.defense() != null && !member.guildId().equals(access.guild().id());
    }

    /** 转换同一份已冻结守军输入为可公开展示的阵容和参战者资料。 */
    private Opponent opponent(int rank, Member member) {
        var profile = member.profile();
        var lineup = defense(member).units().stream().map(unit -> new OpponentHero(unit.position(), unit.template(),
                unit.level(), unit.star())).toList();
        return new Opponent(profile.roleId(), profile.name(), profile.serverId(), member.guildName(), rank,
                member.points(), profile.power(), profile.level(), profile.avatarId(), profile.frameId(), lineup);
    }

    /** 按原常规战斗回合执行本轮双单位首领或真正冻结的玩家守军。 */
    private Result fight(int bossId, HeroBattleInputService.Input input, Member target) {
        var random = ThreadLocalRandom.current();
        try {
            if (target == null) {
                return battles.configured("world-boss:" + bossId, input, rules.boss(bossId).enemies(),
                        probability -> random.nextDouble() < probability).battle();
            }
            var team = defense(target);
            return battles.worldBossPlunder("world-boss-plunder:" + bossId, input, team.units(),
                    probability -> random.nextDouble() < probability, team.dragon(), team.goddess()).battle();
        } catch (IllegalArgumentException | UnsupportedOperationException failure) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "GUILD_WORLD_BOSS_BATTLE_UNAVAILABLE", failure);
        }
    }

    /** 冻结实际回放和攻防积分，所有变化只在同次活动行锁内生效。 */
    private Receipt settleBattle(Access access, Window window, RoundKey key, BattleCommand command, Member member,
                                 boolean existed, Member target, HeroBattleInputService.Input input, Result result, long now) {
        boolean plunder = target != null;
        boolean won = result.outcome() == HeroBattleRoundUtils.Outcome.ATTACKER_WIN;
        int power = powers.scoreFormation(input.units().stream().map(HeroBattleInputService.Unit::hero).toList(),
                input.dragon());
        var actor = profile(access.role(), power);
        var replay = HeroBattleReplayProtocolUtils.encode(result).toBuilder().setAttackerName(actor.name())
                .setDefenderName(plunder ? target.profile().name() : "世界首领").build();
        long damage = replay.getUnitsList().stream().filter(unit -> unit.getFaction() == 1)
                .mapToLong(unit -> unit.getTotalDamage()).reduce(0, Math::addExact);
        long points = plunder ? (won ? rules.pointsForPlunder(target.points()) : 0) : rules.pointsForDamage(damage);
        // 原服冷却要求当前秒严格大于保存秒，协议下发首次可用秒避免客户端早启一秒。
        long challengeAt = plunder ? member.challengeAt() : Math.addExact(now, window.challengeCooldownSeconds() + 1L);
        long plunderAt = plunder ? Math.addExact(now, window.plunderCooldownSeconds() + 1L) : member.plunderAt();
        var changed = new Member(actor, access.guild().id(), access.guild().name(), Math.addExact(member.points(), points),
                !plunder || won ? now : member.pointAt(), plunder ? member.damage() : Math.addExact(member.damage(), damage),
                member.usedChallenges() + (plunder ? 0 : 1), challengeAt, member.usedPlunders() + (plunder ? 1 : 0),
                plunderAt, member.active() || !plunder || won, member.newRecord() || plunder, freezeDefense(input));
        repository.saveMember(key, changed, existed);
        if (plunder) {
            var defender = new Member(target.profile(), target.guildId(), target.guildName(),
                    Math.subtractExact(target.points(), points), won ? now : target.pointAt(), target.damage(),
                    target.usedChallenges(), target.challengeAt(), target.usedPlunders(), target.plunderAt(), true,
                    true, target.defense());
            repository.saveMember(key, defender, true);
        }
        var receipt = new Settlement(command, UUID.randomUUID().toString(), window.bossId(), now, damage, points, won, actor,
                plunder ? target.profile() : null);
        repository.recordBattle(key, receipt, replay.toByteArray());
        var affected = new HashSet<>(guilds.memberIds(access.guild().id()));
        if (plunder) {
            affected.addAll(guilds.memberIds(target.guildId()));
            videos.plunder(actor.serverId(), participant(actor), participant(target.profile()), replay, won, now);
            affected.add(target.profile().roleId());
        }
        affected.add(actor.roleId());
        events.publishEvent(new GuildChanged(affected));
        return response(access, receipt, replay, now);
    }

    /** 冻结完整守方属性和技能，之后修改或消费英雄不改变这份对手阵容。 */
    private Defense freezeDefense(HeroBattleInputService.Input input) {
        var frozen = mapper.writeValueAsString(battles.freezeTrialDefense(input, List.of()));
        var wrapped = payloads.freeze(new DefensePayload(frozen, input.dragon(), input.goddess()));
        return new Defense(wrapped.json(), wrapped.hash());
    }

    /** 从摘要校验后的同一存档读取当时实际战斗输入，不查询目标当前名册。 */
    private DefenseTeam defense(Member member) {
        var frozen = member.defense();
        var wrapped = payloads.read(frozen.json(), frozen.hash(), DefensePayload.class);
        return new DefenseTeam(List.of(mapper.readValue(wrapped.units(), Unit[].class)), wrapped.dragon(), wrapped.goddess());
    }

    /** 原回执带当前状态，积分和战报均沿用原事务提交值。 */
    private Receipt receipt(Access access, Battle battle, long now) {
        return response(access, battle.receipt(), storedReplay(battle), now);
    }

    /** 根据已提交结果构建统一协议投影。 */
    private Receipt response(Access access, Settlement receipt, BattleReplay replay, long now) {
        String kind = receipt.command().targetRoleId() == null ? "CHALLENGE" : "PLUNDER";
        return new Receipt(receipt.command().requestId(), receipt.actor().roleId(), receipt.battleId(), receipt.damage(),
                receipt.addedPoints(), state(access, now), replay, kind);
    }

    /** 校验历史战报场景归属，损坏二进制不可冒充历史成功。 */
    private static BattleReplay storedReplay(Battle battle) {
        var command = battle.receipt().command();
        String scenario = (command.targetRoleId() == null ? "world-boss:" : "world-boss-plunder:") + battle.receipt().bossId();
        try {
            var replay = BattleReplay.parseFrom(battle.replay());
            if (!scenario.equals(replay.getScenario())) {
                throw new IllegalStateException("世界首领战报归属与原命令不同");
            }
            return replay;
        } catch (InvalidProtocolBufferException failure) {
            throw new IllegalStateException("世界首领持久战报损坏", failure);
        }
    }

    /** 从自己的攻守视角显示历史，并以正负积分表示实际变化。 */
    private static HistoryEntry historyEntry(String roleId, Settlement row) {
        boolean attack = roleId.equals(row.actor().roleId());
        var other = attack ? row.target() : row.actor();
        return new HistoryEntry(row.battleId(), other.name(), attack, attack ? row.won() : !row.won(),
                attack ? row.addedPoints() : -row.addedPoints(), row.foughtAt(), other.roleId(), other.serverId(), other.power(),
                other.level(), other.avatarId(), other.frameId());
    }

    /** 录像列表沿用掠夺时的攻守快照。 */
    private static Participant participant(Profile source) {
        return new Participant(source.roleId(), source.name(), source.level(), source.avatarId(), source.frameId(), source.power());
    }

    /** 保存实际出战时外显身份和队伍评分。 */
    private static Profile profile(RoleProfile role, int power) {
        return new Profile(role.id(), role.nickname(), role.serverId(), power, role.level(),
                role.basics().headId(), role.basics().borderId());
    }

    /** 结算时为完整积分榜中的角色或公会定位实际名次。 */
    private static Map<String, Integer> positions(List<BoardEntry> sorted) {
        var result = new HashMap<String, Integer>();
        for (int index = 0; index < sorted.size(); index++) {
            result.put(sorted.get(index).id(), index + 1);
        }
        return result;
    }

    /** 接受已解锁阵型和实际拥有且达到世界首领等级门槛的完整草稿。 */
    private List<Lineup.Slot> validatedSlots(String roleId, int formationId, List<Lineup.Slot> slots) {
        var unlocked = formationUnlocks.current(roleId);
        var owned = heroes.list(roleId).stream().map(hero -> new MainFormationRules.Hero(hero.id(), hero.templateId(),
                hero.level(), hero.star())).toList();
        List<Lineup.Slot> accepted;
        try {
            accepted = formations.normalize(formationId,
                    new MainFormationRules.Unlocks(Set.copyOf(unlocked.unlockedIds()), false), owned, slots);
        } catch (IllegalArgumentException failure) {
            throw invalid("GUILD_WORLD_BOSS_FORMATION_INVALID");
        }
        if (accepted.size() != slots.size()) {
            throw invalid("GUILD_WORLD_BOSS_FORMATION_INVALID");
        }
        var selected = accepted.stream().map(Lineup.Slot::heroId).collect(java.util.stream.Collectors.toSet());
        if (owned.stream().anyMatch(hero -> selected.contains(hero.id()) && hero.level() < rules.minimumHeroLevel())) {
            throw conflict("GUILD_WORLD_BOSS_HERO_LEVEL");
        }
        return accepted.stream().sorted(Comparator.comparingInt(Lineup.Slot::position)).toList();
    }

    /** 在查询存档前拒绝越位、不合法英雄实例或空元素。 */
    private static boolean invalidSlot(Lineup.Slot slot) {
        return slot == null || slot.position() == null || slot.position() < 1 || slot.position() > LAST_POSITION
                || !RewardReceiptPayloads.validId(slot.heroId());
    }

    /** 拒绝恶意重用角色目标字段或不完整的客户端确认命令。 */
    private static void validateCommand(String roleId, BattleCommand command, boolean plunder) {
        if (command == null || !RewardReceiptPayloads.validId(command.requestId())
                || !RewardReceiptPayloads.validId(command.guildId()) || command.roundStartSeconds() <= 0
                || command.formationVersion() < 0
                || (plunder ? !RewardReceiptPayloads.validId(command.targetRoleId()) || roleId.equals(command.targetRoleId())
                    : command.targetRoleId() != null)) {
            throw invalid("GUILD_WORLD_BOSS_REQUEST_INVALID");
        }
    }

    /** 请求的业务字段不合法，处理未进入持久变更。 */
    private static ResponseStatusException invalid(String reason) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, reason);
    }

    /** 请求与当前权威状态冲突，客户端应根据错误刷新。 */
    private static ResponseStatusException conflict(String reason) {
        return new ResponseStatusException(HttpStatus.CONFLICT, reason);
    }
}
