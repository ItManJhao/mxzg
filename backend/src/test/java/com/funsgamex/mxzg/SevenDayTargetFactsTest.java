/**
 * 七日目标的隔离 H2 事实验收。经真实业务入口和同事务领域事件检查两个轮次的全部指标，
 * 重点核对初始名册、重复来源、支付归期、失败回滚和原回执重放。
 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.arena.ArenaService;
import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.blessingpool.BlessingPoolService;
import com.funsgamex.mxzg.campaign.IdleActivityMaintenanceService;
import com.funsgamex.mxzg.campaign.MainChapterQuickBattleService;
import com.funsgamex.mxzg.campaign.MainChapterService;
import com.funsgamex.mxzg.commerce.CommerceOrders;
import com.funsgamex.mxzg.commerce.PaymentVerifier;
import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRules.Kind;
import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetService;
import com.funsgamex.mxzg.dreamland.DreamlandService;
import com.funsgamex.mxzg.dreamland.DreamlandService.Command;
import com.funsgamex.mxzg.dungeon.DailyDungeonService;
import com.funsgamex.mxzg.dungeon.DailyDungeonType;
import com.funsgamex.mxzg.goddess.GoddessService;
import com.funsgamex.mxzg.guild.GuildDonationService;
import com.funsgamex.mxzg.guild.GuildDungeonService;
import com.funsgamex.mxzg.guild.GuildService;
import com.funsgamex.mxzg.hero.HeroGrantService;
import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.hero.HeroLevelService;
import com.funsgamex.mxzg.hero.HeroStarService;
import com.funsgamex.mxzg.hero.HeroSummonRules.Pool;
import com.funsgamex.mxzg.hero.HeroSummonService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.network.SessionSnapshotService;
import com.funsgamex.mxzg.prophet.ProphetService;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.role.GameplayTriggerFact;
import com.funsgamex.mxzg.role.RoleExperienceService;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.smith.SmithUpgradeService;
import com.funsgamex.mxzg.spirit.SpiritInventoryService;
import com.funsgamex.mxzg.tavern.TavernDispatchService;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.tower.TowerService;
import com.funsgamex.mxzg.trial.TrialService;
import com.funsgamex.mxzg.vip.VipService;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:seven_target_facts;MODE=MySQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=9000",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.idle-activity-bootstrap.enabled=false"
})
@ActiveProfiles("local")
class SevenDayTargetFactsTest {
    private static final String SERVER = "local-1";
    private static final LocalDate FIRST = LocalDate.of(2033, 4, 1);
    private record Player(String role, String token) {}
    private record Proof() implements PaymentVerifier.PaymentProof {}

    @Autowired private JdbcTemplate jdbc;
    @Autowired private GameClock clock;
    @Autowired private PlatformTransactionManager transactions;
    @Autowired private ApplicationEventPublisher events;
    @Autowired private SevenDayTargetService targets;
    @Autowired private DevelopmentLoginService login;
    @Autowired private SessionSnapshotService sessions;
    @Autowired private RoleRepository roles;
    @Autowired private RoleExperienceService experience;
    @Autowired private InventoryService inventory;
    @Autowired private CommerceOrders orders;
    @Autowired private HeroGrantService grants;
    @Autowired private HeroLevelService levels;
    @Autowired private HeroStarService stars;
    @Autowired private HeroSummonService summons;
    @Autowired private HeroGrowthRules growth;
    @Autowired private ProphetService prophet;
    @Autowired private TavernDispatchService tavern;
    @Autowired private GoddessService goddesses;
    @Autowired private VipService vip;
    @Autowired private TowerService tower;
    @Autowired private DreamlandService dreams;
    @Autowired private SmithUpgradeService smith;
    @Autowired private SpiritInventoryService spirits;
    @Autowired private MainFormationCommandService formations;
    @Autowired private MainChapterService chapters;
    @Autowired private IdleActivityMaintenanceService idleActivities;
    @Autowired private MainChapterQuickBattleService quick;
    @Autowired private TrialService trial;
    @Autowired private ArenaService arena;
    @Autowired private DailyDungeonService dungeon;
    @Autowired private GuildService guilds;
    @Autowired private GuildDonationService donations;
    @Autowired private GuildDungeonService guildDungeon;
    @Autowired private BlessingPoolService blessing;

    @BeforeEach
    void open() {
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?",
                FIRST.atStartOfDay(clock.zone()).toEpochSecond(), SERVER);
        day(1);
    }

    @AfterEach
    void reset() {
        clock.reset();
    }

    /** 低等级也累计未来任务。第二轮由跨日在线采样首次激活，重复采样无副作用。 */
    @Test
    void loginAndFirstActivityUnlockAllLoginTasks() {
        var p = player(12);
        var locked = status(p);
        assertFalse(locked.visible());
        assertEquals(21, locked.tasks().stream().filter(t -> t.metric().equals("LOGIN")).count());
        check(p, "LOGIN", 1);
        long missing = roles.findById(p.role()).orElseThrow().basics().experienceToNextLevel();
        transaction().executeWithoutResult(tx -> experience.credit(p.role(), missing));
        assertTrue(status(p).visible());
        check(p, "ADVENTURE_LEVEL", 13);
        day(22);
        check(p, "LOGIN", 0);
        sessions.recordActivity(p.role(), clock.epochSeconds());
        check(p, "LOGIN", 1);
        var active = status(p);
        sessions.recordActivity(p.role(), clock.epochSeconds());
        assertEquals(active, status(p));
    }

    /** 验单履约计 CNY 分，排除终身充值、外币、重放和跨轮迟到。 */
    @Test
    void paymentUsesVerifiedAmountOnceAndStaysInItsRound() {
        var p = player(12);
        jdbc.update("UPDATE game_role SET total_recharge=200000 WHERE id=?", p.role());
        var first = order(p, "recharge_gem_2");
        check(p, "TOTAL_RECHARGE", 0);
        var fulfilled = pay(p, first);
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, fulfilled.status());
        assertEquals(fulfilled, pay(p, first));
        transaction().executeWithoutResult(tx -> events.publishEvent(
                new CommerceOrders.OrderFulfilled(fulfilled.receipt(), "JPY", 5000, first.createdAt())));
        check(p, "TOTAL_RECHARGE", 1800);
        pay(p, order(p, "recharge_gem_3"));
        check(p, "TOTAL_RECHARGE", 4800);
        var late = order(p, "recharge_gem_2");
        day(22);
        pay(p, late);
        check(p, "TOTAL_RECHARGE", 0);
        assertEquals(4800L, jdbc.queryForObject(
                "SELECT paid_minor FROM game_seven_target_round WHERE role_id=? AND round_id=1", Long.class, p.role()));
    }

    /** 无活动时建角并准备存量，首次发卡先读旧名册。六星当次只增六星档，不反向叠加五星。 */
    @Test
    void firstGrantSeedsOriginalRosterAndRollsBackWithAssets() {
        day(0);
        var p = player(20);
        hero(p, 10105010, 6, 30, 1);
        day(1);
        transaction().executeWithoutResult(tx -> {
            grants.grant(p.role(), 10205020, 2);
            tx.setRollbackOnly();
        });
        assertEquals(0, jdbc.queryForObject(
                "SELECT COUNT(*) FROM game_seven_target_round WHERE role_id=?", Integer.class, p.role()));
        transaction().executeWithoutResult(tx -> grants.grant(p.role(), 10205020, 2));
        check(p, "HAD_HIGH_STAR_HERO", 5, 3);
        check(p, "HAD_HIGH_STAR_HERO", 6, 1);
        check(p, "HAD_HIGH_LEVEL_HERO", 30, 1);
        check(p, "ADVENTURE_LEVEL", 20);
        transaction().executeWithoutResult(tx -> grants.grantFixedStar(p.role(), 10105010, 6, 1));
        check(p, "HAD_HIGH_STAR_HERO", 5, 3);
        check(p, "HAD_HIGH_STAR_HERO", 6, 2);
        check(p, "COMBINE_HERO", 6, 0);
        assertTrue(jdbc.queryForObject(
                "SELECT initialized FROM game_seven_target_round WHERE role_id=?", Boolean.class, p.role()));
    }

    /** 首次升级只算一次跨线，继续在门槛以上升级和重试均不加。 */
    @Test
    void firstLevelChangeCountsJustTheThresholdCrossing() {
        day(0);
        var p = player(20);
        String hero = hero(p, 10105010, 5, 29, 0);
        stock(p, 900101, 50000);
        stock(p, 900102, 1000);
        day(1);
        var request = new HeroLevelService.Request(id(), 29);
        var result = levels.upgrade(p.token(), hero, request);
        assertEquals(result, levels.upgrade(p.token(), hero, request));
        levels.advanceStage(p.token(), new HeroLevelService.StageRequest(id(), hero, 0));
        levels.upgrade(p.token(), hero, new HeroLevelService.Request(id(), 30));
        check(p, "HAD_HIGH_LEVEL_HERO", 30, 1);
        check(p, "HAD_HIGH_LEVEL_HERO", 100, 0);
        check(p, "HAD_HIGH_LEVEL_HERO", 120, 0);
    }

    /** 升星的轮初名册包含本次将消耗的材料；结果只计一次六星合成和一次六星获得。 */
    @Test
    void firstPromotionPreservesConsumedHeroesInInitialCounts() {
        day(0);
        var p = player(20);
        String target = hero(p, 10105010, 5, 1, 0);
        var request = new HeroStarService.Request(id(), target, 5, List.of(
                new HeroStarService.Materials(0, List.of(hero(p, 10105010, 5, 30, 1)), false),
                new HeroStarService.Materials(1, List.of(hero(p, 10104005, 5, 1, 0)), false),
                new HeroStarService.Materials(2, List.of(hero(p, 10105008, 5, 1, 0),
                        hero(p, 10105007, 5, 1, 0), hero(p, 10105009, 5, 1, 0)), false)));
        day(1);
        var result = stars.upgrade(p.token(), request);
        assertEquals(result, stars.upgrade(p.token(), request));
        check(p, "HAD_HIGH_LEVEL_HERO", 30, 1);
        check(p, "HAD_HIGH_STAR_HERO", 5, 6);
        check(p, "HAD_HIGH_STAR_HERO", 6, 1);
        check(p, "COMBINE_HERO", 5, 0);
        check(p, "COMBINE_HERO", 6, 1);
    }

    /** 先知确认才算获得；置换不增加先知召唤，召唤重试也不重复增加。 */
    @Test
    void prophetAcceptanceAndDrawHaveSeparateFacts() {
        day(0);
        var p = player(20);
        String source = hero(p, 10105006, 5, 1, 0);
        stock(p, 900602, 200);
        stock(p, 900601, 1);
        day(1);
        String begin = id();
        prophet.swapBegin(p.token(), begin, source, 10105006, 5);
        String accept = id();
        var swapped = prophet.swapResolve(p.token(), accept, begin, ProphetService.Decision.ACCEPT);
        assertEquals(swapped, prophet.swapResolve(p.token(), accept, begin, ProphetService.Decision.ACCEPT));
        check(p, "HAD_HIGH_STAR_HERO", 5, 2);
        check(p, "COMBINE_HERO", 5, 0);
        day(22);
        var next = swapped.state();
        assertEquals(0, next.totalDraws());
        check(p, "PROPHECY", 0);
        String draw = id();
        assertEquals(prophet.draw(p.token(), draw, 1), prophet.draw(p.token(), draw, 1));
        check(p, "PROPHECY", 1);
    }

    /** 普通首抽和十连、高级单抽和十连各走原入口，友情积分仅发英雄。 */
    @Test
    void summonCountsUseOnlyTheirActualPool() {
        var p = player(20);
        stock(p, 900201, 10);
        stock(p, 900202, 10);
        stock(p, 900301, 100);
        stock(p, 900302, 1000);
        jdbc.update("UPDATE game_role SET total_recharge=200000 WHERE id=?", p.role());
        String first = id();
        assertEquals(summons.first(p.token(), first), summons.summon(p.token(), first));
        check(p, "SUMMON", 1, 1);
        summons.draw(p.token(), id(), Pool.NORMAL, 10, 0);
        summons.draw(p.token(), id(), Pool.ADVANCED, 1, 0);
        String next = id();
        assertEquals(summons.draw(p.token(), next, Pool.ADVANCED, 10, 0),
                summons.draw(p.token(), next, Pool.ADVANCED, 10, 0));
        summons.draw(p.token(), id(), Pool.FRIENDSHIP, 1, 0);
        summons.draw(p.token(), id(), Pool.POINTS, 1, 0);
        check(p, "SUMMON", 1, 11);
        check(p, "SUMMON", 3, 11);
        check(p, "TOTAL_RECHARGE", 0);
    }

    /** 派遣与刷新分别计数。三次免费、一张券和一次钻石，自动换日、重放均不加。 */
    @Test
    void refreshUsesNewReceiptsNotDailyBoardCount() {
        var p = player(20);
        var board = tavern.state(p.token());
        stock(p, board.refreshItemId(), 1);
        var heroes = List.of(hero(p, 10203003, 3, 1, 0), hero(p, 10204004, 4, 1, 0));
        jdbc.update("UPDATE game_tavern_point SET adventure_count=8000 WHERE role_id=?", p.role());
        var task = board.tasks().stream().filter(t -> t.configId() == 5).findFirst().orElseThrow();
        String dispatch = id();
        assertEquals(tavern.dispatch(p.token(), dispatch, task.taskId(), heroes),
                tavern.dispatch(p.token(), dispatch, task.taskId(), heroes));
        check(p, "ACCEPT_TAVERN_TASK", 1);
        check(p, "ACCEPT_TAVERN_TASK_STAR_HIGH", 4, 0);
        var high = board.tasks().stream().filter(t -> t.configId() == 30).findFirst().orElseThrow();
        assertEquals(4, high.stars());
        var nextTeam = List.of(hero(p, 10105010, 5, 1, 0), hero(p, 10304012, 4, 1, 0));
        String nextDispatch = id();
        assertEquals(tavern.dispatch(p.token(), nextDispatch, high.taskId(), nextTeam),
                tavern.dispatch(p.token(), nextDispatch, high.taskId(), nextTeam));
        check(p, "ACCEPT_TAVERN_TASK", 2);
        check(p, "ACCEPT_TAVERN_TASK_STAR_HIGH", 4, 1);
        check(p, "REFRESH_TAVERN_TASK", 0);
        for (int index = 0; index < board.freeRefreshes() + 2; index++) {
            long revision = roles.revision(p.role());
            String request = id();
            assertEquals(tavern.refresh(p.token(), request, revision), tavern.refresh(p.token(), request, revision));
        }
        assertEquals(10000 - board.refreshGemCost(), roles.findById(p.role()).orElseThrow().diamonds());
        day(2);
        assertEquals(board.freeRefreshes(), tavern.state(p.token()).freeRefreshes());
        check(p, "REFRESH_TAVERN_TASK", board.freeRefreshes() + 2);
    }

    /** 契约升档取真实集合差，未持有不能用默认 1。基础培养未升级也累计操作次数。 */
    @Test
    void goddessOwnershipAndTrainingAreSeparateFromVipLevel() {
        var p = player(20);
        check(p, "GODDESS_LEVEL", 0);
        jdbc.update("INSERT INTO game_main_chapter(role_id,max_cleared) VALUES (?,3)", p.role());
        hero(p, 10304012, 4, 20, 0);
        summons.draw(p.token(), id(), Pool.ADVANCED, 1, 0);
        summons.draw(p.token(), id(), Pool.ADVANCED, 10, 1980);
        for (int task : List.of(100100, 100200, 100300, 100400)) {
            String request = id();
            assertEquals(vip.claim(p.token(), request, task), vip.claim(p.token(), request, task));
        }
        check(p, "GODDESS_LEVEL", 1);
        check(p, "UNLOCK_GODDESS", 1);
        jdbc.update("UPDATE game_role SET goddess_vip=8 WHERE id=?", p.role());
        transaction().executeWithoutResult(tx -> events.publishEvent(new VipService.TierRaised(p.role(), 1, 8)));
        check(p, "UNLOCK_GODDESS", 3);
        jdbc.update("UPDATE game_role SET goddess_vip=13 WHERE id=?", p.role());
        stock(p, 901501, 200);
        long version = 0;
        while (goddesses.current(p.role()).level() < 2 && version < 42) {
            goddesses.train(p.role(), id(), version++, 10101, "LEVEL");
        }
        check(p, "GODDESS_LEVEL", 2);
        day(22);
        String request = id();
        var training = goddesses.train(p.role(), request, version, 10201, "LEVEL");
        assertEquals(training, goddesses.train(p.role(), request, version, 10201, "LEVEL"));
        assertEquals(2, training.state().level());
        check(p, "GODDESS_LEVEL_UP", 1);
    }

    /** 实战只在胜利推进及梦境确认时提高最高层。后续轮挑战含败局和扫荡，重放不加。 */
    @Test
    void towerAndDreamlandCountBattlesAndConfirmedFloorsIndependently() {
        var p = player(100);
        var team = strongTeam(p);
        tower.saveFormation(p.token(), 0, 1, team);
        assertTrue(tower.challenge(p.token(), id(), 1).won());
        check(p, "TOWER_LEVEL", 1);
        var initial = dreams.state(p.token());
        var saved = dreams.act(p.token(), new Command(id(), initial.version(), "SAVE_FORMATION", 0, 1, team)).state();
        var start = dreams.act(p.token(), new Command(id(), saved.version(), "START", 0, 0, List.of())).state();
        var selection = new Command(id(), start.version(), "SELECT_BUFF", start.buffs().getFirst().id(), 0, List.of());
        var battle = dreams.act(p.token(), selection);
        assertTrue(battle.state().battle().won());
        check(p, "INFINITE_LEVEL", 0);
        var confirm = new Command(id(), battle.state().version(), "NEXT", 0, 0, List.of());
        assertEquals(dreams.act(p.token(), confirm), dreams.act(p.token(), confirm));
        check(p, "INFINITE_LEVEL", 1);
        day(22);
        assertEquals(battle, dreams.act(p.token(), selection));
        check(p, "INFINITE_CHALLENGE", 0);
        var fresh = dreams.state(p.token());
        var restart = dreams.act(p.token(), new Command(id(), fresh.version(), "START", 0, 0, List.of())).state();
        var fight = new Command(id(), restart.version(), "SELECT_BUFF", restart.buffs().getFirst().id(), 0, List.of());
        assertEquals(dreams.act(p.token(), fight), dreams.act(p.token(), fight));
        check(p, "INFINITE_CHALLENGE", 1);
        tower.sweep(p.token(), id(), 1, 100);
        String weak = hero(p, 10101001, 1, 1, 0);
        tower.saveFormation(p.token(), 1, 1, List.of(new Lineup.Slot(2, weak)));
        String fail = id();
        var defeat = tower.challenge(p.token(), fail, 2);
        assertFalse(defeat.won());
        assertEquals(defeat, tower.challenge(p.token(), fail, 2));
        check(p, "TOWER_CHALLENGE", 2);
    }

    /** 主线以领取首胜结算为准，快速战斗独立计数，两个入口均复用原回执。 */
    @Test
    void campaignSettlementAndQuickBattleCommitSeparateFacts() {
        var p = player(40);
        idleActivities.bootstrap(SERVER, FIRST.atStartOfDay(clock.zone()).toEpochSecond());
        deploy(p, strongTeam(p));
        var battle = chapters.challenge(p.token(), id());
        assertEquals(1, battle.state().maxCleared());
        check(p, "PASS_MAIN_LEVEL", 0);
        assertEquals(chapters.claim(p.token(), battle.battleId()), chapters.claim(p.token(), battle.battleId()));
        check(p, "PASS_MAIN_LEVEL", 1);
        day(22);
        var offer = quick.info(p.role());
        String request = id();
        assertEquals(quick.claim(p.role(), request, offer.resetAt(), 0, 0L),
                quick.claim(p.role(), request, offer.resetAt(), 0, 0L));
        check(p, "QUICK_BATTLE", 1);
    }

    /** 试炼从当日普通难度进入，按真实胜利节点的显示关号计数，重放不增加。 */
    @Test
    void trialVictoryRecordsDisplayLevel() {
        var p = player(100);
        // 设为当天新角色，避免试炼匹配其他用例中留下的强队。
        long now = clock.epochSeconds();
        jdbc.update("UPDATE game_role SET created_at_seconds=?,last_login_at_seconds=? WHERE id=?", now, now, p.role());
        var selected = trial.act(p.token(), new TrialService.Command(id(), trial.state(p.token()).version(),
                "selectDifficulty", 1, 0, List.of(), null, List.of())).state();
        var ready = trial.act(p.token(), new TrialService.Command(id(), selected.version(), "saveFormation",
                0, 1, strongTeam(p), null, List.of())).state();
        var node = ready.nodes().stream().filter(n -> n.node() == ready.currentNode()).findFirst().orElseThrow();
        var command = new TrialService.Command(id(), ready.version(), "fight", node.node(), 0, List.of(), null, List.of());
        var result = trial.act(p.token(), command);
        assertTrue(result.state().battle().won());
        assertEquals(result, trial.act(p.token(), command));
        assertTrue(node.displayLevel() > 0);
        check(p, "ADVEN_LEVEL", node.displayLevel());
    }

    /** 竞技场败局、日常副本的胜负和扫荡均按真实参与计一次。 */
    @Test
    void arenaDefeatAndDungeonParticipationDoNotRequireAnotherWin() {
        var p = player(15);
        var weak = List.of(new Lineup.Slot(2, hero(p, 10101001, 1, 1, 0)));
        deploy(p, weak);
        int opponent = arena.current(p.token()).opponents().getFirst().id();
        String request = id();
        var defeat = arena.challenge(p.token(), request, opponent);
        assertFalse(defeat.record().won());
        assertEquals(defeat, arena.challenge(p.token(), request, opponent));
        check(p, "ARENA_CHALLENGE", 1);
        day(22);
        jdbc.update("UPDATE game_role SET goddess_vip=2 WHERE id=?", p.role());
        deploy(p, List.of(new Lineup.Slot(2, hero(p, 10104004, 4, 100, 0))));
        var gold = DailyDungeonType.GOLD;
        assertTrue(dungeon.challenge(p.token(), gold, id(), 1, false, 0).won());
        assertTrue(dungeon.challenge(p.token(), gold, id(), 1, true, 0).won());
        deploy(p, weak);
        String retry = id();
        var loss = dungeon.challenge(p.token(), gold, retry, 1, false, 50);
        assertFalse(loss.won());
        assertEquals(loss, dungeon.challenge(p.token(), gold, retry, 1, false, 50));
        check(p, "DAILY_DUNGEON_CHALLENGE", 3);
    }

    /** 用真实公会成员捐献和挑战。击杀与重复请求不再增加挑战次数。 */
    @Test
    void guildDonationAndBossKillEachCountOnlyOnce() {
        var p = player(40);
        jdbc.update("UPDATE game_role SET first_named=TRUE WHERE id=?", p.role());
        var create = new GuildService.Command(id(), GuildService.Action.CREATE, null, null,
                "捐献" + id().substring(0, 8), null);
        String guild = guilds.change(p.role(), create).guild().id();
        var command = new GuildDonationService.Command(id(), guild, donations.info(p.role()).resetAt(), 3);
        assertEquals(donations.donate(p.role(), command), donations.donate(p.role(), command));
        check(p, "CLAN_DONATE", 1);
        var before = guildDungeon.info(p.role());
        var saved = guildDungeon.saveFormation(p.role(), id(), before.formation().version(), 1, strongTeam(p));
        var fight = new GuildDungeonService.Challenge(id(), before.boss().id(), before.version(), saved.version(), guild);
        var result = guildDungeon.challenge(p.role(), fight);
        assertTrue(result.killed());
        assertEquals(result.battleId(), guildDungeon.challenge(p.role(), fight).battleId());
        check(p, "CHALLENGE_CLAN_DUNGEON", 1);
    }

    /** 普通池十连会同时发战令和任务事实，高级池单抽只发任务事实，合计 11 次。 */
    @Test
    void wishesCountBothPoolsWithoutDuplicatingThePassSignal() {
        var p = player(30);
        jdbc.update("UPDATE game_role SET goddess_vip=3 WHERE id=?", p.role());
        stock(p, 900701, 8);
        stock(p, 900702, 1);
        var pools = blessing.state(p.token()).pools();
        assertEquals(2, pools.size());
        for (var pool : pools) {
            String request = id();
            int count = pool.poolType() == 1 ? 10 : 1;
            assertEquals(blessing.draw(p.token(), request, pool.poolType(), pool.poolVersion(), count),
                    blessing.draw(p.token(), request, pool.poolType(), pool.poolVersion(), count));
        }
        check(p, "WISH", 11);
    }

    /** 混合原有任务、战令及首通事实，排除击杀、胜利、完成、类型分流和普通锻造的重复信号。 */
    @Test
    void sharedSignalsHaveOnlyOneCountingPath() {
        var p = player(70);
        String role = p.role();
        transaction().executeWithoutResult(tx -> {
            roles.lock(role);
            events.publishEvent(new GameplayTriggerFact(role, GameplayTriggerFact.Source.MAIN_FIRST_WIN, "30", 0, 30));
            events.publishEvent(new GameplayTriggerFact(role, GameplayTriggerFact.Source.MAIN_FIRST_WIN, "20", 0, 20));
            events.publishEvent(new HeroPassFact(role, Kind.CLAN_DONATE, 1));
            events.publishEvent(new QuestProgressEvent(role, QuestMetric.CLAN_DONATE));
            events.publishEvent(new HeroPassFact(role, Kind.CHALLENGE_CLAN_DUNGEON, 1));
            events.publishEvent(new QuestProgressEvent(role, QuestMetric.CHALLENGE_CLAN_DUNGEON, 0, 1));
            events.publishEvent(new QuestProgressEvent(role, QuestMetric.BEAT_CLAN_DUNGEON, 0, 1));
            events.publishEvent(new QuestProgressEvent(role, QuestMetric.ARENA_CHALLENGE));
            events.publishEvent(new HeroPassFact(role, Kind.ARENA_CHALLENGE_WIN, 1));
            events.publishEvent(new HeroPassFact(role, Kind.ACCEPT_TAVERN_TASK, 3, 1));
            events.publishEvent(new HeroPassFact(role, Kind.ACCEPT_TAVERN_TASK, 4, 1));
            events.publishEvent(new HeroPassFact(role, Kind.ACCEPT_TAVERN_TASK, 5, 1));
            events.publishEvent(new HeroPassFact(role, Kind.COMPLETE_TAVERN_TASK, 1));
            events.publishEvent(new QuestProgressEvent(role, QuestMetric.WISH, 1, 10));
            events.publishEvent(new HeroPassFact(role, Kind.WISH, 10));
            events.publishEvent(new QuestProgressEvent(role, QuestMetric.WISH, 2, 1));
            events.publishEvent(new HeroPassFact(role, Kind.ADVEN_LEVEL, 7));
            events.publishEvent(new HeroPassFact(role, Kind.ADVEN_LEVEL, 3));
            events.publishEvent(new QuestProgressEvent(role, QuestMetric.ADVEN_LEVEL, 0, 10));
        });
        check(p, "PASS_MAIN_LEVEL", 30);
        check(p, "CLAN_DONATE", 1);
        check(p, "CHALLENGE_CLAN_DUNGEON", 1);
        check(p, "ARENA_CHALLENGE", 1);
        check(p, "ACCEPT_TAVERN_TASK", 3);
        check(p, "ACCEPT_TAVERN_TASK_STAR_HIGH", 4, 2);
        check(p, "WISH", 11);
        check(p, "ADVEN_LEVEL", 7);
        day(22);
        transaction().executeWithoutResult(tx -> {
            roles.lock(role);
            events.publishEvent(new QuestProgressEvent(role, QuestMetric.QUICK_BATTLE));
            events.publishEvent(new HeroPassFact(role, Kind.QUICK_BATTLE, 1));
            events.publishEvent(new QuestProgressEvent(role, QuestMetric.DAILY_DUNGEON_CHALLENGE, 0, 1));
            events.publishEvent(new HeroPassFact(role, Kind.DAILY_DUNGEON_CHALLENGE, 1));
            events.publishEvent(new HeroPassFact(role, Kind.DUNGEON_CHALLENGE, 2, 1));
            events.publishEvent(new HeroPassFact(role, Kind.COMBINE_EQUIP, 1));
        });
        check(p, "QUICK_BATTLE", 1);
        check(p, "DAILY_DUNGEON_CHALLENGE", 1);
        check(p, "COMBINE_RUNE", 0);
        var items = transaction().execute(tx -> {
            roles.lock(role);
            return spirits.grant(role, 2000001, 5, new Random(11)).stream()
                    .map(SpiritInventoryService.Item::instanceId).toList();
        });
        String request = id();
        assertEquals(smith.combineSpirit(p.token(), request, items.getFirst(), items.subList(1, 5), 2000001),
                smith.combineSpirit(p.token(), request, items.getFirst(), items.subList(1, 5), 2000001));
        check(p, "COMBINE_RUNE", 1);
    }

    /** 复用主线连续验收所用的六人高阶阵容，胜负由各玩法实际计算。 */
    private List<Lineup.Slot> strongTeam(Player p) {
        int star = MainChapterProgressionPreview.lateChapterLeaderStar(550);
        int level = growth.limit(200, 6, star);
        String lead = hero(p, 10105011, star, level, 6);
        return MainChapterProgressionPreview.prepareLateChapterLineup(jdbc, p.role(), lead, 200, star, level)
                .stream().sorted(Comparator.comparingInt(Lineup.Slot::position)).toList();
    }

    private void deploy(Player p, List<Lineup.Slot> slots) {
        long version = jdbc.queryForObject("SELECT lineup_version FROM game_role WHERE id=?", Long.class, p.role());
        formations.save(p.token(), new MainFormationCommandService.Save(id(), version, 1, slots));
    }

    private Player player(int level) {
        var result = login.login("target_facts_" + id().substring(0, 12), SERVER);
        String role = result.role().id();
        jdbc.update("UPDATE game_role SET role_level=?,gold=2000000,diamonds=10000 WHERE id=?", level, role);
        return new Player(role, "Bearer " + result.session().accessToken());
    }

    private String hero(Player p, int type, int star, int level, int stage) {
        String hero = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,?,?,?,?)",
                hero, p.role(), type, level, star, stage);
        return hero;
    }

    private void stock(Player p, int item, int amount) {
        transaction().executeWithoutResult(tx -> inventory.credit(p.role(), item, amount));
    }

    private CommerceOrders.OrderData order(Player p, String product) {
        return orders.createOrder(SERVER, p.role(), product, orders.catalog(SERVER, p.role(), true).catalogVersion(),
                id(), true);
    }

    private CommerceOrders.OrderData pay(Player p, CommerceOrders.OrderData order) {
        return orders.applyVerifiedPayment(SERVER, p.role(), order.orderId(), (quote, proof) ->
                new PaymentVerifier.VerifiedPayment(quote.orderId(), quote.channelScope(), quote.channelSku(),
                        quote.currency(), quote.priceMinor(), PaymentVerifier.PaymentOutcome.PAID,
                        "seven-test:" + order.orderId(), order.createdAt()), new Proof());
    }

    private void day(int day) {
        clock.setEpochSeconds(FIRST.plusDays(day - 1L).atTime(8, 0).atZone(clock.zone()).toEpochSecond());
    }

    private TransactionTemplate transaction() {
        return new TransactionTemplate(transactions);
    }

    private SevenDayTargetService.State status(Player p) {
        return targets.status(SERVER, p.role());
    }

    private void check(Player p, String metric, long value) {
        check(p, metric, 0, value);
    }

    /** 核对所有未来天和不同阈值的任务，并拒绝空匹配掩盖漏项。 */
    private void check(Player p, String metric, int condition, long value) {
        var tasks = status(p).tasks().stream()
                .filter(t -> t.metric().equals(metric) && t.condition() == condition).toList();
        assertFalse(tasks.isEmpty(), metric);
        for (var task : tasks) {
            assertEquals(Math.min(task.target(), value), task.progress(), metric + " #" + task.taskId());
        }
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
