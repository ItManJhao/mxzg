/**
 * 公会副本首领挑战与角色独立布阵。
 * 同次事务保存剩余血量、参与次数、任务、真实奖励和冻结战报，断线可按原请求恢复。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.hero.HeroOccupancy;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRules.Kind;
import com.funsgamex.mxzg.guild.GuildDungeonRepository.Attempt;
import com.funsgamex.mxzg.guild.GuildDungeonRepository.BoughtAttempt;
import com.funsgamex.mxzg.guild.GuildDungeonRepository.FormationReceipt;
import com.funsgamex.mxzg.guild.GuildDungeonRepository.Progress;
import com.funsgamex.mxzg.guild.GuildDungeonRepository.Settlement;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Result;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.hero.HeroBattleRoundUtils;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationRules;
import com.funsgamex.mxzg.lineup.MainFormationStateService;
import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.google.protobuf.InvalidProtocolBufferException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class GuildDungeonService {
    /** 普通独立阵容可参与实际战斗的最后一个位置。 */
    private static final int LAST_BATTLE_POSITION = 8;
    /** 主窗口展示的相邻首领数量，序号跟随当前公会进度。 */
    private static final int STAGE_WINDOW = 6;
    /** 主窗口显示使用完整排行的前三名。 */
    private static final int DAMAGE_PREVIEW_SIZE = 3;
    /** 钻石报价通过前端安全整数传输。 */
    private static final long MAX_WIRE_AMOUNT = 9_007_199_254_740_991L;

    /** 角色在公会副本保存的独立阵型与英雄站位，版本零表示首次打开。 */
    public record Formation(long version, int formationId, List<Lineup.Slot> slots) {
        /** 冻结持久阵容的投影，后续编辑不改变已确认版本。 */
        public Formation {
            slots = List.copyOf(slots);
        }
    }

    /** 当前公会共享的一只首领，生命值与实际入场战报使用相同单位。 */
    public record Boss(int id, int templateId, int level, int star, long hp, long maxHp) {}

    /** 六个首领进度徽章的已验证资料。status 描述公会推进位置，与当前是否开放挑战独立。 */
    public record Stage(int id, int templateId, int level, int star, String status) {}

    /** 本公会当前首领的成员公开榜项。未入榜的本人使用 rank=0 和 damage=0。 */
    public record DamageRank(int rank, String roleId, String nickname, int level, int avatarId, long damage) {}

    /** 伤害名次区间及对应的当前首领邮件附件预览。 */
    public record RankReward(int first, int last, List<Reward> rewards) {}

    /** 仅公会成员可查看的当前首领榜及本人公开资料。 */
    public record DamageRanking(String guildId, int bossId, List<DamageRank> entries, DamageRank personal) {}

    /** 当前共同进度和展示策划数据，个人次数与阵容按当前角色投影。 */
    public record State(String guildId, long version, Boss boss, int usedAttempts, int remainingAttempts,
                        long resetAtSeconds, Formation formation, boolean challengeOpen, List<Stage> stages,
                        List<Reward> battleRewards, List<Reward> killRewards, List<DamageRank> topDamage,
                        List<RankReward> rankRewards, int purchasedAttempts, int remainingPurchases,
                        long nextPurchaseDiamonds, int remainingFreeAttempts) {}

    /** 玩家确认挑战的公会、首领和两种持久版本。 */
    public record Challenge(String requestId, int bossId, long expectedVersion, long formationVersion, String guildId) {}

    /** 冻结确认窗口看到的购买期次、成交次序和最多允许扣除的钻石。 */
    public record Purchase(String requestId, String guildId, long resetAtSeconds, int expectedPurchasedAttempts,
                           long maxDiamonds) {}

    /** 同次成交的冻结金额及钱包版本，state 每次读取当前公会快照。 */
    public record PurchaseReceipt(String requestId, String roleId, long chargedDiamonds, long assetRevision, State state) {}

    /** 原交易和实际到账随回执冻结，state 重新读取当前版本，roleId 供协议层验证归属。 */
    public record Receipt(String requestId, String battleId, int bossId, long damage, boolean killed, long assetRevision,
                          List<Reward> rewards, State state, BattleReplay replay, String roleId) {}

    /** 共用公会的世界等级与角色等级门槛。 */
    private final GuildService guildAccess;
    private final HeroOccupancy occupancy;
    /** 真实当前成员、公会行锁和经验。 */
    private final GuildRepository guilds;
    /** 本玩法持久进度、阵容以及回执。 */
    private final GuildDungeonRepository repository;
    /** 已校验的策划数据、参与和击杀奖励。 */
    private final GuildDungeonRules rules;
    /** 与所有角色资产及入会事务共用的角色锁。 */
    private final RoleRepository roles;
    /** 复用角色已有阵型解锁资格。 */
    private final MainFormationStateService formationUnlocks;
    /** 按现行英雄位置和阵型规则校验整个副本草稿。 */
    private final MainFormationRules formations;
    /** 当前角色的权威英雄所有权及可用阵容。 */
    private final HeroRepository heroes;
    /** 共用包含实际公会科技加成的英雄战斗输入。 */
    private final HeroBattleInputService inputs;
    /** 共用战斗引擎，由持久共享余血建立本次守军。 */
    private final HeroLineupBattleService battles;
    /** 负责钱包和物品写入及事务后的统一资产同步。 */
    private final RewardGrantService grants;
    /** 击杀与排名的附件走离线邮件，不占参与奖励的展示回执。 */
    private final MailService mail;
    /** 可由隔离环境控制的统一游戏时钟。 */
    private final GameClock clock;
    /** 与同次挑战同步提交任务进度，并在完成后通知当前公会成员。 */
    private final ApplicationEventPublisher events;
    /** 在真正击杀的结算事务内记录历史。 */
    private final GuildHistoryService history;

    /** 装配已有成员、布阵、战斗、发奖和任务能力，持久状态由仓储管理。 */
    GuildDungeonService(GuildService guildAccess, GuildRepository guilds, GuildDungeonRepository repository,
                        GuildDungeonRules rules, RoleRepository roles, MainFormationStateService formationUnlocks,
                        MainFormationRules formations, HeroRepository heroes, HeroBattleInputService inputs,
                        HeroLineupBattleService battles, RewardGrantService grants, MailService mail, GameClock clock,
                        ApplicationEventPublisher events, GuildHistoryService history, HeroOccupancy occupancy) {
        this.guildAccess = guildAccess;
        this.occupancy = occupancy;
        this.guilds = guilds;
        this.repository = repository;
        this.rules = rules;
        this.roles = roles;
        this.formationUnlocks = formationUnlocks;
        this.formations = formations;
        this.heroes = heroes;
        this.inputs = inputs;
        this.battles = battles;
        this.grants = grants;
        this.mail = mail;
        this.clock = clock;
        this.events = events;
        this.history = history;
    }

    /** 当前公会成员读取同一数据库快照中的共享首领、今日次数和本人阵容。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public State info(String roleId) {
        guildAccess.requireAccess(roleId);
        var guild = requireMembership(roleId);
        return state(roleId, guild.id(), resetAt(clock.epochSeconds()));
    }

    /** 当前成员查看当前首领伤害榜，尚未参与时仍返回本人头像、昵称和未入榜状态。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public DamageRanking ranking(String roleId) {
        var role = guildAccess.requireAccess(roleId);
        var guild = requireMembership(roleId);
        var progress = progress(guild.id());
        var entries = damageRanks(guild.id(), progress);
        var personal = entries.stream().filter(entry -> roleId.equals(entry.roleId())).findFirst().orElseGet(
                () -> new DamageRank(0, roleId, role.nickname(), role.level(), role.basics().headId(), 0));
        return new DamageRanking(guild.id(), progress.bossId(), entries, personal);
    }

    /** 免费与已购买次数均用完时购买一次，重复请求按原成交回执重读。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public PurchaseReceipt buy(String roleId, Purchase command) {
        if (command == null || !RewardReceiptPayloads.validId(command.requestId())
                || !RewardReceiptPayloads.validId(command.guildId()) || command.resetAtSeconds() <= 0
                || command.expectedPurchasedAttempts() < 0 || command.maxDiamonds() < 0
                || command.maxDiamonds() > MAX_WIRE_AMOUNT) {
            throw invalid("GUILD_DUNGEON_REQUEST_INVALID");
        }
        roles.lock(roleId);
        var role = guildAccess.requireAccess(roleId);
        var membership = requireMembership(roleId);
        if (!membership.id().equals(command.guildId())) {
            throw conflict("GUILD_DUNGEON_CHANGED");
        }
        var guild = guilds.lockGuild(role.serverId(), membership.id());
        if (guild == null) {
            throw conflict("GUILD_NOT_MEMBER");
        }
        long resetAt = resetAt(clock.epochSeconds());
        var previous = repository.purchase(roleId, command.requestId());
        if (previous != null) {
            if (!previous.command().equals(command)) {
                throw conflict("GUILD_DUNGEON_REQUEST_CONFLICT");
            }
            return purchaseReceipt(roleId, previous, resetAt);
        }
        if (!rules.challengeOpen(progress(guild.id()).bossId())) {
            throw conflict("GUILD_DUNGEON_BOSS_CLOSED");
        }
        int purchased = repository.purchasedAttempts(roleId, resetAt);
        if (command.resetAtSeconds() != resetAt || command.expectedPurchasedAttempts() != purchased) {
            throw conflict("GUILD_DUNGEON_PURCHASE_CHANGED");
        }
        long cost = rules.nextPurchaseDiamonds(purchased);
        if (cost == 0) {
            throw conflict("GUILD_DUNGEON_PURCHASE_LIMIT");
        }
        int used = repository.usedAttempts(roleId, resetAt);
        if (used < rules.dailyAttempts() + purchased) {
            throw conflict("GUILD_DUNGEON_ATTEMPTS_AVAILABLE");
        }
        if (cost > command.maxDiamonds()) {
            throw conflict("GUILD_DUNGEON_PURCHASE_CHANGED");
        }
        if (!roles.debitDiamonds(roleId, cost)) {
            throw conflict("GUILD_DUNGEON_DIAMONDS_INSUFFICIENT");
        }
        var bought = new BoughtAttempt(command, cost, roles.revision(roleId));
        repository.insertPurchase(roleId, bought);
        return purchaseReceipt(roleId, bought, resetAt);
    }

    /** 保存当前角色的副本阵容，旧阵容版本拒绝覆盖，原请求可重复读取。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Formation saveFormation(String roleId, String requestId, long expectedVersion,
                                   int formationId, List<Lineup.Slot> slots) {
        if (!RewardReceiptPayloads.validId(requestId) || expectedVersion < 0 || formationId <= 0
                || slots == null || slots.isEmpty() || slots.size() > LAST_BATTLE_POSITION
                || slots.stream().anyMatch(GuildDungeonService::invalidSlot)) {
            throw invalid("GUILD_DUNGEON_FORMATION_INVALID");
        }
        roles.lock(roleId);
        guildAccess.requireAccess(roleId);
        requireMembership(roleId);
        var previous = repository.savedFormation(roleId, requestId);
        if (previous != null) {
            if (previous.expectedVersion() != expectedVersion || previous.formationId() != formationId
                    || !previous.slots().equals(slots)) {
                throw conflict("GUILD_DUNGEON_REQUEST_CONFLICT");
            }
            return previous.result();
        }
        var current = repository.formation(roleId);
        if (current.version() != expectedVersion) {
            throw conflict("GUILD_DUNGEON_FORMATION_CHANGED");
        }
        occupancy.requireFormationAvailable(roleId, slots);
        var accepted = validatedSlots(roleId, formationId, slots);
        if (current.formationId() != formationId || !current.slots().equals(accepted)) {
            current = new Formation(Math.incrementExact(expectedVersion), formationId, accepted);
            repository.saveFormation(roleId, expectedVersion, current);
        }
        repository.saveFormationReceipt(roleId, requestId,
                new FormationReceipt(expectedVersion, formationId, List.copyOf(slots), current));
        return current;
    }

    /** 在角色与公会行锁内挑战到结算，过期公会或首领版本不消耗今天的次数。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt challenge(String roleId, Challenge command) {
        if (command == null || !RewardReceiptPayloads.validId(command.requestId())
                || !RewardReceiptPayloads.validId(command.guildId()) || command.bossId() < 1
                || command.expectedVersion() < 0 || command.formationVersion() < 0) {
            throw invalid("GUILD_DUNGEON_REQUEST_INVALID");
        }
        roles.lock(roleId);
        var role = guildAccess.requireAccess(roleId);
        var membership = requireMembership(roleId);
        if (!membership.id().equals(command.guildId())) {
            throw conflict("GUILD_DUNGEON_CHANGED");
        }
        var guild = guilds.lockGuild(role.serverId(), membership.id());
        if (guild == null) {
            throw conflict("GUILD_NOT_MEMBER");
        }

        long now = clock.epochSeconds();
        long resetAt = resetAt(now);
        var previous = repository.attempt(roleId, command.requestId());
        if (previous != null) {
            if (!previous.receipt().command().equals(command)) {
                throw conflict("GUILD_DUNGEON_REQUEST_CONFLICT");
            }
            return receipt(roleId, previous.receipt(), replay(previous), resetAt);
        }

        var current = progress(guild.id());
        if (current.bossId() != command.bossId() || current.version() != command.expectedVersion()) {
            throw conflict("GUILD_DUNGEON_CHANGED");
        }
        if (!rules.challengeOpen(current.bossId())) {
            throw conflict("GUILD_DUNGEON_BOSS_CLOSED");
        }
        int purchased = repository.purchasedAttempts(roleId, resetAt);
        if (repository.usedAttempts(roleId, resetAt) >= rules.dailyAttempts() + purchased) {
            throw conflict("GUILD_DUNGEON_ATTEMPTS");
        }
        var formation = repository.formation(roleId);
        if (formation.version() != command.formationVersion()) {
            throw conflict("GUILD_DUNGEON_FORMATION_CHANGED");
        }
        if (formation.slots().isEmpty()) {
            throw conflict("GUILD_DUNGEON_FORMATION_EMPTY");
        }
        var boss = rules.boss(current.bossId());
        var report = battle(roleId, current, formation, boss);
        return settle(role, command, guild, current, boss, report, now, resetAt);
    }

    /** 断线重登后恢复本人在现公会最近一场的回执，尚未参与时返回 null。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Receipt last(String roleId) {
        guildAccess.requireAccess(roleId);
        var guild = requireMembership(roleId);
        var previous = repository.last(roleId, guild.id());
        return previous == null ? null : receipt(roleId, previous.receipt(), replay(previous), resetAt(clock.epochSeconds()));
    }

    /** 首次资格的邮件与投递标记同事务提交，邮箱暂满时保留待发记录供后台重试。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void deliverPrize(String id) {
        var recipient = repository.pendingRecipient(id);
        if (recipient == null) {
            return;
        }
        roles.lock(recipient);
        var prize = repository.pendingPrize(id);
        if (prize == null) {
            return;
        }
        if (prize.ownsClaim()) {
            var boss = rules.boss(prize.bossId());
            switch (prize.type()) {
                case "killer" -> mail.deliver(recipient, "公会副本击杀奖励",
                        "你击败了第 " + boss.id() + " 位公会副本首领，奖励见附件。", boss.killer());
                case "rank" -> mail.deliver(recipient, "公会副本排名奖励",
                        "你在第 " + boss.id() + " 位首领的伤害排行获得第 " + prize.rank() + " 名。",
                        boss.rankRewards(prize.rank()));
                default -> throw new IllegalStateException("公会副本邮件奖励类型不受支持");
            }
        }
        repository.markDelivered(prize.id());
    }

    /** 生成原单首领战报，未接通的技能在扣次数和发奖之前失败。 */
    private Result battle(String roleId, Progress current, Formation formation, GuildDungeonRules.Boss boss) {
        var input = inputs.forFormation(roleId, formation.version(), formation.formationId(), formation.slots());
        var random = ThreadLocalRandom.current();
        try {
            return battles.guildBoss("guild-dungeon:" + boss.id(), input, boss.enemy(), current.hp(),
                    probability -> random.nextDouble() < probability).battle();
        } catch (IllegalArgumentException | UnsupportedOperationException failure) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "GUILD_DUNGEON_BATTLE_UNAVAILABLE", failure);
        }
    }

    /** 同一事务提交血量、参与奖励、等级、任务、击杀历史和邮件，回执冻结真实战报。 */
    private Receipt settle(RoleProfile role, Challenge command, GuildRepository.Guild guild,
                           Progress current, GuildDungeonRules.Boss boss, Result report, long now, long resetAt) {
        String roleId = role.id();
        var defender = report.initial().stream().filter(unit -> unit.faction() == 2).findFirst().orElseThrow();
        long remainingHp = report.finalHp().get(defender.id());
        boolean killed = report.outcome() == HeroBattleRoundUtils.Outcome.ATTACKER_WIN;
        if (killed != (remainingHp == 0) || defender.opening().hp() != current.hp()
                || defender.opening().maxHp() != rules.maximumHealth(boss.id())) {
            throw new IllegalStateException("公会副本首领血量和战报不一致");
        }
        long nextVersion = Math.incrementExact(current.version());
        int nextBoss = Math.min(boss.id() + 1, rules.bossCount());
        var next = killed
                ? new Progress(nextBoss, rules.maximumHealth(nextBoss), nextVersion, nextVersion)
                : new Progress(boss.id(), remainingHp, nextVersion, current.rankingResetVersion());
        var replay = HeroBattleReplayProtocolUtils.encode(report).toBuilder()
                .setAttackerName(role.nickname()).setDefenderName("公会副本首领").build();
        long damage = replay.getUnitsList().stream().filter(unit -> unit.getFaction() == 1)
                .mapToLong(unit -> unit.getTotalDamage()).reduce(0, Math::addExact);
        var actual = grants.grant(roleId, boss.participation(), new RewardGrantService.Context(now, 0),
                ThreadLocalRandom.current());
        var rewards = actual.items().stream().filter(item -> item.credited() > 0)
                .map(item -> new Reward(item.itemId(), item.credited())).toList();
        guilds.gainExperience(guild, Math.addExact(rules.participationExperience(), killed ? boss.killExperience() : 0));
        events.publishEvent(new QuestProgressEvent(roleId, QuestMetric.CHALLENGE_CLAN_DUNGEON, 0, 1, now));
        events.publishEvent(new HeroPassFact(roleId, Kind.CHALLENGE_CLAN_DUNGEON, 1));
        if (killed) {
            events.publishEvent(new QuestProgressEvent(roleId, QuestMetric.BEAT_CLAN_DUNGEON, 0, 1, now));
        }
        var result = new Settlement(command, UUID.randomUUID().toString(), damage, killed, roles.revision(roleId), rewards);
        repository.saveProgress(guild.id(), current.version(), next);
        repository.insertAttempt(roleId, resetAt, now, nextVersion, result, replay.toByteArray());
        if (killed) {
            history.append(guild, GuildHistoryService.Kind.DUNGEON_KILL, now, role, null, boss.templateId());
            enqueuePrizes(roleId, command, boss, current.rankingResetVersion());
        }
        events.publishEvent(new GuildChanged(Set.copyOf(guilds.memberIds(guild.id()))));
        return receipt(roleId, result, replay, resetAt);
    }

    /** 用推进前累计伤害排名登记奖励，参与者的收件角色锁由后台投递取得。 */
    private void enqueuePrizes(String roleId, Challenge command, GuildDungeonRules.Boss boss, long rankingResetVersion) {
        repository.enqueuePrize(command.guildId(), roleId, command.requestId(), boss.id(), "killer", 0);
        var rankings = repository.rankings(command.guildId(), boss.id(), rankingResetVersion);
        for (int index = 0; index < rankings.size(); index++) {
            int rank = index + 1;
            if (!boss.rankRewards(rank).isEmpty()) {
                var ranked = rankings.get(index);
                repository.enqueuePrize(command.guildId(), ranked.roleId(), ranked.firstRequestId(), boss.id(), "rank", rank);
            }
        }
    }

    /** 以最新公会快照搭配冻结战报与到账明细，原回执重读不会重复消耗。 */
    private Receipt receipt(String roleId, Settlement result, BattleReplay replay, long resetAt) {
        var command = result.command();
        return new Receipt(command.requestId(), result.battleId(), command.bossId(), result.damage(), result.killed(),
                result.assetRevision(), result.rewards(), state(roleId, command.guildId(), resetAt), replay, roleId);
    }

    /** 保留原请求的实际金额和资产版本，购买状态来自最新自然日。 */
    private PurchaseReceipt purchaseReceipt(String roleId, BoughtAttempt bought, long resetAt) {
        return new PurchaseReceipt(bought.command().requestId(), roleId, bought.chargedDiamonds(),
                bought.assetRevision(), state(roleId, bought.command().guildId(), resetAt));
    }

    /** 组装共享生命、策划展示和本人当前自然日的剩余挑战。 */
    private State state(String roleId, String guildId, long resetAt) {
        var progress = progress(guildId);
        var configured = rules.boss(progress.bossId());
        long maximum = rules.maximumHealth(progress.bossId());
        if (progress.hp() < 1 || progress.hp() > maximum) {
            throw new IllegalStateException("公会副本持久生命超出首领范围");
        }
        int used = repository.usedAttempts(roleId, resetAt);
        int purchased = repository.purchasedAttempts(roleId, resetAt);
        var boss = new Boss(configured.id(), configured.templateId(), configured.level(), configured.star(), progress.hp(), maximum);
        var rankRewards = configured.rank().stream().map(tier -> new RankReward(tier.first(), tier.last(), tier.rewards())).toList();
        return new State(guildId, progress.version(), boss, used, Math.max(0, rules.dailyAttempts() + purchased - used),
                resetAt, repository.formation(roleId), rules.challengeOpen(configured.id()), stages(configured.id()),
                configured.participation(), configured.killer(), damageRanks(guildId, progress).stream()
                .limit(DAMAGE_PREVIEW_SIZE).toList(), rankRewards, purchased, rules.purchaseLimit() - purchased,
                rules.nextPurchaseDiamonds(purchased), Math.max(0, rules.dailyAttempts() - used));
    }

    /** 按日服六格定位公式投影目录，未来关卡保留资料且显示锁定。 */
    private List<Stage> stages(int currentBoss) {
        int first = Math.max(1, currentBoss - (STAGE_WINDOW - 2));
        if (currentBoss >= rules.bossCount() - 2) {
            first = rules.bossCount() - STAGE_WINDOW + 1;
        }
        var stages = new ArrayList<Stage>(STAGE_WINDOW);
        for (int id = first; id < first + STAGE_WINDOW; id++) {
            var configured = rules.boss(id);
            String status = id == currentBoss ? "CURRENT" : id < currentBoss ? "CLEARED" : "LOCKED";
            stages.add(new Stage(id, configured.templateId(), configured.level(), configured.star(), status));
        }
        return List.copyOf(stages);
    }

    /** 在仓储的稳定顺序上分配连续名次，主预览与详情使用同一榜。 */
    private List<DamageRank> damageRanks(String guildId, Progress progress) {
        var rankings = repository.rankings(guildId, progress.bossId(), progress.rankingResetVersion());
        var result = new ArrayList<DamageRank>(rankings.size());
        for (int index = 0; index < rankings.size(); index++) {
            var ranked = rankings.get(index);
            result.add(new DamageRank(index + 1, ranked.roleId(), ranked.nickname(),
                    ranked.level(), ranked.avatarId(), ranked.damage()));
        }
        return List.copyOf(result);
    }

    /** 新公会无须预写副本状态，首战前从真实第一只首领满血开始。 */
    private Progress progress(String guildId) {
        var stored = repository.progress(guildId);
        return stored == null ? new Progress(1, rules.maximumHealth(1), 0, 0) : stored;
    }

    /** 仅同区服当前成员拥有读写权限。 */
    private GuildRepository.Guild requireMembership(String roleId) {
        var guild = guilds.memberGuild(roleId);
        if (guild == null) {
            throw conflict("GUILD_NOT_MEMBER");
        }
        return guild;
    }

    /** 过滤重复实例、越位和未解锁阵型，确保提交的草稿全部被保留。 */
    private List<Lineup.Slot> validatedSlots(String roleId, int formationId, List<Lineup.Slot> slots) {
        var unlocked = formationUnlocks.current(roleId);
        var owned = heroes.list(roleId).stream().map(hero -> new MainFormationRules.Hero(
                hero.id(), hero.templateId(), hero.level(), hero.star())).toList();
        List<Lineup.Slot> accepted;
        try {
            accepted = formations.normalize(formationId,
                    new MainFormationRules.Unlocks(Set.copyOf(unlocked.unlockedIds()), false), owned, slots);
        } catch (IllegalArgumentException failure) {
            throw invalid("GUILD_DUNGEON_FORMATION_INVALID");
        }
        if (accepted.size() != slots.size()) {
            throw invalid("GUILD_DUNGEON_FORMATION_INVALID");
        }
        return accepted.stream().sorted(Comparator.comparingInt(Lineup.Slot::position)).toList();
    }

    /** 在查询持久英雄之前拒绝非法位置或实例标识。 */
    private static boolean invalidSlot(Lineup.Slot slot) {
        return slot == null || slot.position() == null || slot.position() < 1 || slot.position() > LAST_BATTLE_POSITION
                || !RewardReceiptPayloads.validId(slot.heroId());
    }

    /** 读取持久战报，确保与原请求指向同一首领。 */
    private static BattleReplay replay(Attempt attempt) {
        try {
            var replay = BattleReplay.parseFrom(attempt.replay());
            if (!replay.getScenario().equals("guild-dungeon:" + attempt.receipt().command().bossId())) {
                throw new IllegalStateException("公会副本战报所属首领有误");
            }
            return replay;
        } catch (InvalidProtocolBufferException failure) {
            throw new IllegalStateException("公会副本战报损坏", failure);
        }
    }

    /** 返回这次业务秒所属区服自然日的下一个零点。 */
    private long resetAt(long now) {
        return Instant.ofEpochSecond(now).atZone(clock.zone()).toLocalDate().plusDays(1)
                .atStartOfDay(clock.zone()).toEpochSecond();
    }

    /** 请求字段或保存草稿不合法。 */
    private static ResponseStatusException invalid(String reason) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, reason);
    }

    /** 角色资格、当前进度与提交请求冲突，客户端应重新读取。 */
    private static ResponseStatusException conflict(String reason) {
        return new ResponseStatusException(HttpStatus.CONFLICT, reason);
    }
}
