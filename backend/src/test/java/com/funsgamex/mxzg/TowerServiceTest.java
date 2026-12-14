/**
 * 在隔离数据库中用真实角色阵容和原守军验证幻境之塔。
 * 覆盖前七十层、VIP 任务进度、精力恢复、扫荡、里程碑、冻结重试与两槽战报。
 */
package com.funsgamex.mxzg;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.chat.ChatChannel;
import com.funsgamex.mxzg.chat.ChatService;
import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.lineup.MainFormationStateService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.protocol.GameProtocol.Frame;
import com.funsgamex.mxzg.protocol.GameProtocol.TowerReportHero;
import com.funsgamex.mxzg.protocol.GameProtocol.TowerReportListState;
import com.funsgamex.mxzg.protocol.GameProtocol.TowerReportSummary;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.tower.TowerRepository;
import com.funsgamex.mxzg.tower.TowerService;
import com.funsgamex.mxzg.tower.TowerSocketHandler;
import com.funsgamex.mxzg.vip.VipService;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mockStatic;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:fantasy_tower;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class TowerServiceTest {
    /** 当前批次开放的末层，后一层须被正常挑战入口拒绝。 */
    private static final int MAX_FLOOR = 70;
    private static final String SELF = "SELF_RECENT";
    private static final String LOWEST = "LOWEST_POWER";

    /** 准备隔离开发角色及重新登录。 */
    @Autowired private DevelopmentLoginService login;
    /** 使用真实幻境事务入口。 */
    @Autowired private TowerService tower;
    /** 走真实消息入口和 Protobuf 信封检查成功回包。 */
    @Autowired private TowerSocketHandler socket;
    /** 确认只有配置标记的真实领奖会发布系统公告。 */
    @Autowired private ChatService chat;
    /** 读取别的模块所用的最高通关进度。 */
    @Autowired private TowerRepository progress;
    /** 验证第 50、70 层推进真实契约任务。 */
    @Autowired private VipService vip;
    /** 复用测试角色的主线阵型保存与持久读取。 */
    @Autowired private MainFormationCommandService mainFormation;
    /** 检查保存幻境阵型不会改变主线。 */
    @Autowired private MainFormationStateService formations;
    /** 由原成长表计算高星测试阵容合法等级。 */
    @Autowired private HeroGrowthRules growth;
    /** 独立核算出战实例的面板战力，排除未上阵英雄。 */
    @Autowired private HeroRepository heroes;
    /** 比较真实到账物品及钱包。 */
    @Autowired private InventoryService inventory;
    /** 检查角色钱包和统一版本。 */
    @Autowired private RoleRepository roles;
    /** 只构造隔离等级、阵容及余额等前提。 */
    @Autowired private JdbcTemplate jdbc;
    /** 在独立用例中推进服务器秒，测试实际精力恢复和零点。 */
    @Autowired private GameClock clock;
    /** 检查历史回执使用的 JSON 映射兼容。 */
    @Autowired private ObjectMapper mapper;

    /** 隔离账号、角色和本次授权。 */
    private record Player(String account, String role, String token) {}

    /** 本类各用例共用隔离 H2 库，最低战力槽按区服共享，须独立于执行顺序。 */
    @BeforeEach
    void clearServerRecords() {
        jdbc.update("DELETE FROM game_tower_lowest_report WHERE server_id IN ('local-1','local-2')");
    }

    /** 走真实七十层、重登、扫荡和全部七档里程碑，核实 VIP 阈值及公告重试。 */
    @Test
    void clearSeventyFloorsAndClaimMilestonesWithFrozenRetries() throws Exception {
        var player = player(15);
        assertFailure("TOWER_LEVEL", () -> tower.current(player.token()));
        jdbc.update("UPDATE game_role SET role_level=16 WHERE id=?", player.role());
        String weak = hero(player, 10101001, 1, 1, 0);
        var originalMain = List.of(new Lineup.Slot(2, weak));
        long mainVersion = formations.current(player.role()).version();
        mainFormation.save(player.token(), new MainFormationCommandService.Save(id(), mainVersion, 1, originalMain));
        var firstState = tower.current(player.token());
        assertEquals(originalMain, firstState.slots());
        assertEquals(0, firstState.formationVersion());
        assertEquals(20, firstState.energy());
        assertEquals(MAX_FLOOR, firstState.maxFloor());
        assertEquals(IntStream.rangeClosed(1, MAX_FLOOR).boxed().toList(),
                firstState.floors().stream().map(TowerService.FloorState::floor).toList());
        assertEquals(List.of(10, 20, 30, 40, 50, 60, 70),
                firstState.milestones().stream().map(TowerService.MilestoneState::floor).toList());
        assertFailure("TOWER_FORMATION_EMPTY", () -> tower.challenge(player.token(), id(), 1));
        assertFailure("TOWER_FLOOR", () -> tower.challenge(player.token(), id(), 2));
        assertFailure("TOWER_SWEEP_FLOOR", () -> tower.sweep(player.token(), id(), 1, 0));
        assertFailure("TOWER_MILESTONE_LOCKED", () -> tower.claimMilestone(player.token(), id(), 1));

        var strong = strongTeam(player);
        var saved = tower.saveFormation(player.token(), 0, 1, strong);
        assertEquals(1, saved.formationVersion());
        assertEquals(strong, saved.slots());
        assertEquals(originalMain, formations.current(player.role()).slots());
        assertFailure("TOWER_FORMATION_CHANGED", () -> tower.saveFormation(player.token(), 0, 1, originalMain));
        assertEquals(saved, tower.saveFormation(player.token(), 1, 1, strong));

        String lastRequest = id();
        String output = System.getProperty("mxzg.test.tower.replays");
        TowerService.Settlement last = null;
        long revision = roles.revision(player.role());
        for (int floor = 1; floor <= MAX_FLOOR; floor++) {
            last = tower.challenge(player.token(), floor == MAX_FLOOR ? lastRequest : id(), floor);
            assertTrue(last.won(), "第 " + floor + " 层");
            assertEquals("tower:" + floor, last.replay().getScenario());
            assertEquals(6, last.replay().getUnitsList().stream().filter(unit -> unit.getFaction() == 2).count());
            assertEquals(floor, last.state().highestCleared());
            assertEquals(20, last.state().energy());
            assertEquals(++revision, last.assetRevision());
            assertEquals(firstState.floors().get(floor - 1).firstRewards(), actual(last));
            assertTrue(last.state().milestones().stream().noneMatch(TowerService.MilestoneState::claimed));
            if (floor % 10 == 9) {
                int nextMilestone = (floor + 1) / 10;
                assertFailure("TOWER_MILESTONE_LOCKED",
                        () -> tower.claimMilestone(player.token(), id(), nextMilestone));
            }
            if (floor == 49 || floor == 69) {
                int vipLevel = floor == 49 ? 5 : 10;
                int taskId = floor == 49 ? 102400 : 104400;
                // 只准备当前 VIP 档位，塔进度由本次真实连战取得。
                jdbc.update("UPDATE game_role SET goddess_vip=? WHERE id=?", vipLevel, player.role());
                assertVipTask(player.role(), taskId, floor + 1, floor);
                assertFailure("VIP_TASK_NOT_REACHED", () -> vip.claim(player.token(), id(), taskId));
            }
            if (floor == 50 || floor == 70) {
                int taskId = floor == 50 ? 102400 : 104400;
                assertVipTask(player.role(), taskId, floor, floor);
                var receipt = vip.claim(player.token(), id(), taskId);
                assertEquals(++revision, receipt.assetRevision());
                assertEquals(List.of(new Reward(900002, 50)), receipt.actual().items().stream()
                        .map(item -> new Reward(item.itemId(), item.credited())).toList());
                assertEquals(receipt, vip.claim(player.token(), receipt.requestId(), taskId));
            }
            if (output != null) {
                Files.write(Files.createDirectories(Path.of(output)).resolve("tower-" + floor + ".pb"),
                        last.replay().toByteArray());
            }
        }
        assertEquals(MAX_FLOOR, progress.highestCleared(player.role()));
        var lastReports = tower.reports(player.token(), MAX_FLOOR);
        assertEquals(2, lastReports.getEntriesCount());
        assertEquals(last.replay(), tower.report(player.token(), MAX_FLOOR, SELF, null).getReplay());
        assertEquals(MAX_FLOOR, jdbc.queryForObject(
                "SELECT COUNT(*) FROM game_tower_lowest_report WHERE server_id='local-1'", Integer.class));
        assertFailure("TOWER_FLOOR", () -> tower.challenge(player.token(), id(), MAX_FLOOR + 1));

        var token = relogin(player);
        assertEquals(last, tower.challenge(token, lastRequest, MAX_FLOOR));
        assertEquals(strong, tower.current(token).slots());
        assertFailure("TOWER_REQUEST_CONFLICT", () -> tower.sweep(token, lastRequest, MAX_FLOOR, 0));
        assertFailure("TOWER_SWEEP_FLOOR", () -> tower.sweep(token, id(), MAX_FLOOR - 1, 0));
        var firstSweep = tower.sweep(token, id(), MAX_FLOOR, 0);
        assertEquals(firstState.floors().getLast().sweepRewards(), actual(firstSweep));
        assertNull(firstSweep.replay());
        assertEquals(1, firstSweep.state().sweeps());
        assertEquals(10, tower.sweep(token, id(), MAX_FLOOR, 0).state().nextSweepCostDiamonds());
        assertFailure("TOWER_COST_CHANGED", () -> tower.sweep(token, id(), MAX_FLOOR, 0));
        var paid = tower.sweep(token, id(), MAX_FLOOR, 10);
        assertEquals(paid, tower.sweep(token, paid.requestId(), MAX_FLOOR, 10));
        assertEquals(190, roles.findById(player.role()).orElseThrow().diamonds());

        // 按非层数顺序领取，证明服务端按各自编号而非最高已领奖台阶记账。
        var tenth = tower.claimMilestone(token, id(), 1);
        assertEquals(List.of(new Reward(1001003, 1), new Reward(1002003, 1)), actual(tenth));
        assertTrue(tenth.state().milestone().claimed());
        var thirtieth = tower.claimMilestone(token, id(), 3);
        assertEquals(List.of(new Reward(20405004, 50)), actual(thirtieth));
        assertFalse(thirtieth.state().milestones().get(1).claimed());
        var twentieth = tower.claimMilestone(token, id(), 2);
        assertEquals(List.of(new Reward(1003004, 1), new Reward(1004004, 1)), actual(twentieth));
        assertFailure("TOWER_MILESTONE_CLAIMED", () -> tower.claimMilestone(token, id(), 1));
        assertFailure("TOWER_MILESTONE_CLAIMED", () -> tower.claimMilestone(token, id(), 3));
        var expectedNewMilestones = Map.of(
                4, List.of(new Reward(1001004, 1), new Reward(1002004, 1)),
                5, List.of(new Reward(1003005, 1), new Reward(1004005, 1)),
                6, List.of(new Reward(20405000, 50)),
                7, List.of(new Reward(1001005, 1), new Reward(1002005, 1)));
        for (int milestoneId : List.of(7, 4, 6, 5)) {
            var receipt = tower.claimMilestone(token, id(), milestoneId);
            assertEquals(expectedNewMilestones.get(milestoneId), actual(receipt));
            assertEquals(receipt, tower.claimMilestone(token, receipt.requestId(), milestoneId));
            assertFailure("TOWER_MILESTONE_CLAIMED", () -> tower.claimMilestone(token, id(), milestoneId));
        }
        assertEquals(MAX_FLOOR, progress.highestCleared(player.role()));
        String restored = relogin(player);
        assertEquals(tenth, tower.claimMilestone(restored, tenth.requestId(), 1));
        assertEquals(twentieth, tower.claimMilestone(restored, twentieth.requestId(), 2));
        assertEquals(thirtieth, tower.claimMilestone(restored, thirtieth.requestId(), 3));
        assertEquals(List.of(172, 172), chat.history(player.role(), ChatChannel.SYSTEM, null, 0, 0).messages().stream()
                .map(ChatService.Message::noticeId).toList());
        assertTrue(tower.current(restored).milestones().stream().allMatch(TowerService.MilestoneState::claimed));
        assertEquals(lastReports, tower.reports(restored, MAX_FLOOR));
        var restoredItems = inventory.list(player.role());
        for (var reward : List.of(new Reward(1001003, 1), new Reward(1002003, 1),
                new Reward(1003004, 1), new Reward(1004004, 1), new Reward(20405004, 50))) {
            assertEquals(reward.quantity(), restoredItems.stream().filter(item -> item.itemId() == reward.itemId())
                    .mapToLong(InventoryService.Item::quantity).sum());
        }
        for (var reward : expectedNewMilestones.values().stream().flatMap(List::stream).toList()) {
            assertEquals(reward.quantity(), restoredItems.stream().filter(item -> item.itemId() == reward.itemId())
                    .mapToLong(InventoryService.Item::quantity).sum());
        }

        clock.setEpochSeconds(paid.state().sweepResetAtSeconds());
        try {
            assertEquals(0, tower.current(restored).sweeps());
            assertEquals(1, tower.sweep(restored, id(), MAX_FLOOR, 0).state().sweeps());
        } finally {
            clock.reset();
        }
    }

    /** 确认契约目标及权威层数来自真实服务，而非前端推荐层或领奖记录。 */
    private void assertVipTask(String role, int taskId, int expectedTarget, int expectedProgress) {
        var task = vip.current(role).tasks().stream().filter(row -> row.id() == taskId).findFirst().orElseThrow();
        assertEquals(expectedTarget, task.target());
        assertEquals(expectedProgress, task.progress());
        assertFalse(task.claimed());
    }

    /** 只有新的最高层首通写入达层时间，扫荡、失败和旧结算重放均保留原时刻。 */
    @Test
    void recordsTheMomentOfEachNewHighestClearOnly() {
        var player = player(16);
        var strong = strongTeam(player);
        String weak = hero(player, 10101001, 1, 1, 0);
        var saved = tower.saveFormation(player.token(), 0, 1, strong);
        assertNull(highestClearedAt(player.role()));
        long firstStart = clock.epochSeconds();
        String firstRequest = id();
        try {
            clock.setEpochSeconds(firstStart);
            var first = tower.challenge(player.token(), firstRequest, 1);
            assertTrue(first.won());
            Long firstAt = highestClearedAt(player.role());
            assertNotNull(firstAt);
            assertTrue(firstAt >= firstStart && firstAt <= clock.epochSeconds());
            var reports = tower.reports(player.token(), 1);
            assertEquals(2, reports.getEntriesCount());
            assertEquals(firstAt, summary(reports, SELF).getClearedAtSeconds());

            clock.setEpochSeconds(clock.epochSeconds() + 10);
            tower.sweep(player.token(), id(), 1, 0);
            assertEquals(firstAt, highestClearedAt(player.role()));
            var weaker = tower.saveFormation(player.token(), saved.formationVersion(), 1,
                    List.of(new Lineup.Slot(2, weak)));
            assertFalse(tower.challenge(player.token(), id(), 2).won());
            assertEquals(firstAt, highestClearedAt(player.role()));
            assertEquals(reports, tower.reports(player.token(), 1));
            assertEquals(0, tower.reports(player.token(), 2).getEntriesCount());

            long secondStart = clock.epochSeconds() + 10;
            clock.setEpochSeconds(secondStart);
            tower.saveFormation(player.token(), weaker.formationVersion(), 1, strong);
            var second = tower.challenge(player.token(), id(), 2);
            assertTrue(second.won());
            Long secondAt = highestClearedAt(player.role());
            assertNotNull(secondAt);
            assertTrue(secondAt >= secondStart && secondAt <= clock.epochSeconds());
            var latest = tower.reports(player.token(), 2);
            assertEquals(2, latest.getEntriesCount());
            assertNotEquals(summary(reports, SELF).getReportId(), summary(latest, SELF).getReportId());

            clock.setEpochSeconds(clock.epochSeconds() + 10);
            assertEquals(first, tower.challenge(player.token(), firstRequest, 1));
            assertEquals(2, progress.highestCleared(player.role()));
            assertEquals(secondAt, highestClearedAt(player.role()));
            assertEquals(latest, tower.reports(player.token(), 2));
            assertEquals(List.of(summary(reports, LOWEST)), tower.reports(player.token(), 1).getEntriesList());
            assertFailure("TOWER_REPORT_NOT_FOUND", () ->
                    tower.report(player.token(), 1, SELF, summary(reports, SELF).getReportId()));
            assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM game_tower_self_report WHERE role_id=?",
                    Integer.class, player.role()));
        } finally {
            clock.reset();
        }
    }

    /** 同一失败并发重试只扣一次，保留原战报并按原精力间隔恢复。 */
    @Test
    void defeatConsumesOneEnergyAndRecoversOnOriginalSecond() throws Exception {
        var player = player(16);
        String weak = hero(player, 10101001, 1, 1, 0);
        tower.saveFormation(player.token(), 0, 1, List.of(new Lineup.Slot(2, weak)));
        String request = id();
        TowerService.Settlement defeat;
        long revision = roles.revision(player.role());
        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(() -> tower.challenge(player.token(), request, 1));
            var retry = executor.submit(() -> tower.challenge(player.token(), request, 1));
            defeat = first.get(15, TimeUnit.SECONDS);
            assertEquals(defeat, retry.get(15, TimeUnit.SECONDS));
        }
        assertFalse(defeat.won());
        assertEquals(0, tower.reports(player.token(), 1).getEntriesCount());
        assertNull(defeat.actual());
        assertEquals(revision, defeat.assetRevision());
        assertEquals(19, defeat.state().energy());
        assertEquals(0, defeat.state().highestCleared());
        long rechargeAt = defeat.state().nextEnergyAtSeconds();
        clock.setEpochSeconds(rechargeAt - 1);
        try {
            assertEquals(19, tower.current(player.token()).energy());
            clock.setEpochSeconds(rechargeAt);
            var full = tower.current(player.token());
            assertEquals(20, full.energy());
            assertEquals(0, full.nextEnergyAtSeconds());
            assertEquals(defeat, tower.challenge(relogin(player), request, 1));
        } finally {
            clock.reset();
        }
    }

    /** 名册留一位替补，只有实际出战的五名英雄参与战力和站位快照。 */
    @Test
    void freezesTheWinningTeamAndReadsBothSlotsWithoutNewSettlement() throws Exception {
        var player = challenger("local-1", 5);
        var formation = tower.current(player.token());
        var profile = roles.findById(player.role()).orElseThrow();
        var roster = heroes.list(player.role()).stream().collect(Collectors.toMap(HeroProfile::id, hero -> hero));
        var team = formation.slots().stream().map(slot -> {
            var hero = roster.get(slot.heroId());
            return TowerReportHero.newBuilder().setPosition(slot.position()).setTemplateId(hero.templateId())
                    .setLevel(hero.level()).setStar(hero.star()).build();
        }).toList();
        long power = formation.slots().stream().mapToLong(slot -> roster.get(slot.heroId()).panelStats().power()).sum();
        assertTrue(power > 0);
        var clear = tower.challenge(player.token(), id(), 1);
        assertTrue(clear.won());
        jdbc.update("UPDATE game_role SET nickname=?,role_level=17,border_id=1 WHERE id=?", "新昵称", player.role());
        jdbc.update("UPDATE game_hero SET hero_level=hero_level-1 WHERE id=?", formation.slots().getFirst().heroId());
        var after = roles.findById(player.role()).orElseThrow();
        var items = inventory.list(player.role());
        var progressBefore = jdbc.queryForMap("SELECT * FROM game_tower WHERE role_id=?", player.role());

        var reports = response(player, "tower.reports", Map.of("floor", 1)).getTowerReportListState();
        assertEquals(1, reports.getFloor());
        assertEquals(2, reports.getEntriesCount());
        var self = summary(reports, SELF);
        assertEquals(self.toBuilder().setSlot(LOWEST).build(), summary(reports, LOWEST));
        assertEquals(self.getReportId(), UUID.fromString(self.getReportId()).toString());
        assertEquals(profile.nickname(), self.getRoleName());
        assertEquals(profile.basics().headId(), self.getAvatarId());
        assertEquals(profile.basics().borderId(), self.getAvatarFrameId());
        assertEquals(profile.level(), self.getLevel());
        assertEquals(power, self.getCombatPower());
        assertEquals(formation.formationId(), self.getFormationId());
        assertEquals(team, self.getHeroesList());
        for (var entry : reports.getEntriesList()) {
            var replay = response(player, "tower.report", Map.of("floor", 1, "slot", entry.getSlot(),
                    "reportId", entry.getReportId())).getTowerReportReplayState();
            assertEquals(1, replay.getFloor());
            assertEquals(entry.getSlot(), replay.getSlot());
            assertEquals(entry.getReportId(), replay.getReportId());
            assertEquals(clear.replay(), replay.getReplay());
            assertEquals(replay, tower.report(player.token(), 1, entry.getSlot(), null));
        }
        assertEquals(clear.assetRevision(), roles.revision(player.role()));
        assertEquals(after, roles.findById(player.role()).orElseThrow());
        assertEquals(items, inventory.list(player.role()));
        assertEquals(progressBefore, jdbc.queryForMap("SELECT * FROM game_tower WHERE role_id=?", player.role()));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM game_tower_request WHERE role_id=?",
                Integer.class, player.role()));
    }

    /** 猜中的编号不能跨角色或跨区服取回旧内容，刷新榜单只接受严格更低战力。 */
    @Test
    void replacesOnlyStrictlyLowerPowerAndScopesReplayToTheCurrentSlot() {
        var first = challenger("local-1", 6);
        var lower = challenger("local-1", 5);
        var other = challenger("local-2", 6);
        assertTrue(tower.challenge(first.token(), id(), 1).won());
        var previous = summary(tower.reports(first.token(), 1), LOWEST);
        assertEquals(List.of(previous), tower.reports(lower.token(), 1).getEntriesList());
        assertFailure("TOWER_REPORT_NOT_FOUND", () -> tower.report(lower.token(), 1, SELF, previous.getReportId()));
        assertEquals(0, tower.reports(other.token(), 1).getEntriesCount());
        assertFailure("TOWER_REPORT_NOT_FOUND", () -> tower.report(other.token(), 1, LOWEST, previous.getReportId()));

        var win = tower.challenge(lower.token(), id(), 1);
        assertTrue(win.won());
        var current = summary(tower.reports(first.token(), 1), LOWEST);
        assertTrue(current.getCombatPower() < previous.getCombatPower());
        assertEquals(win.replay(), tower.report(first.token(), 1, LOWEST, current.getReportId()).getReplay());
        assertFailure("TOWER_REPORT_EXPIRED", () -> tower.report(first.token(), 1, LOWEST, previous.getReportId()));
        assertFailure("TOWER_REPORT_EXPIRED", () -> tower.report(lower.token(), 1, SELF, previous.getReportId()));
        assertFailure("TOWER_REPORT_EXPIRED", () -> tower.report(first.token(), 1, SELF, current.getReportId()));
        for (int size : List.of(5, 6)) {
            var later = challenger("local-1", size);
            assertTrue(tower.challenge(later.token(), id(), 1).won());
            var reports = tower.reports(later.token(), 1);
            assertEquals(size == 5 ? current.getCombatPower() : previous.getCombatPower(),
                    summary(reports, SELF).getCombatPower());
            assertEquals(current, summary(reports, LOWEST));
        }
        assertTrue(tower.challenge(other.token(), id(), 1).won());
        var remote = summary(tower.reports(other.token(), 1), LOWEST);
        assertEquals(current, summary(tower.reports(first.token(), 1), LOWEST));
        assertFailure("TOWER_REPORT_EXPIRED", () -> tower.report(first.token(), 1, LOWEST, remote.getReportId()));
        assertFailure("TOWER_REPORT_EXPIRED", () -> tower.report(other.token(), 1, LOWEST, current.getReportId()));
    }

    /** 两个查询入口均需有效会话、开放等级与合法楼层，未挑战的角色不会初始化进度。 */
    @Test
    void rejectsInvalidReportRequestsBeforeLookup() {
        var low = player(15);
        var player = player(16);
        assertEquals(401, assertThrows(ResponseStatusException.class, () -> tower.reports(null, 1))
                .getStatusCode().value());
        assertEquals(401, assertThrows(ResponseStatusException.class, () -> tower.report(null, 1, SELF, null))
                .getStatusCode().value());
        assertFailure("TOWER_LEVEL", () -> tower.reports(low.token(), 1));
        assertFailure("TOWER_LEVEL", () -> tower.report(low.token(), 1, LOWEST, null));
        for (int floor : List.of(0, MAX_FLOOR + 1)) {
            assertFailure("TOWER_FLOOR", () -> tower.reports(player.token(), floor));
            assertFailure("TOWER_FLOOR", () -> tower.report(player.token(), floor, SELF, null));
        }
        assertFailure("TOWER_REPORT_SLOT", () -> tower.report(player.token(), 1, "FASTEST", null));
        assertEquals(0, tower.reports(player.token(), MAX_FLOOR).getEntriesCount());
        assertFailure("TOWER_REPORT_NOT_FOUND", () -> tower.report(player.token(), MAX_FLOOR, LOWEST, null));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_tower WHERE role_id=?", Integer.class, player.role()));
    }

    /** 连续争夺八个空槽，两名角色各在独立事务中同时首通，每层只保留战力较低的一份。 */
    @Test
    void concurrentWinnersKeepTheLowerPowerWithoutDeadlock() throws Exception {
        var lower = challenger("local-1", 5);
        var higher = challenger("local-1", 6);
        var start = new CyclicBarrier(2);
        try (var executor = Executors.newFixedThreadPool(2)) {
            for (int floor = 1; floor <= 8; floor++) {
                int target = floor;
                var left = executor.submit(() -> {
                    start.await(10, TimeUnit.SECONDS);
                    return tower.challenge(lower.token(), id(), target);
                });
                var right = executor.submit(() -> {
                    start.await(10, TimeUnit.SECONDS);
                    return tower.challenge(higher.token(), id(), target);
                });
                var winner = left.get(15, TimeUnit.SECONDS);
                assertTrue(winner.won());
                assertTrue(right.get(15, TimeUnit.SECONDS).won());
                var low = summary(tower.reports(lower.token(), floor), SELF);
                var high = tower.reports(higher.token(), floor);
                assertTrue(low.getCombatPower() < summary(high, SELF).getCombatPower());
                assertEquals(low.getReportId(), summary(high, LOWEST).getReportId());
                assertEquals(winner.replay(), tower.report(higher.token(), floor, LOWEST, low.getReportId()).getReplay());
            }
        }
        assertEquals(8, jdbc.queryForObject(
                "SELECT COUNT(*) FROM game_tower_lowest_report WHERE server_id='local-1' AND role_id=?",
                Integer.class, lower.role()));
    }

    /** 极端回放超限时保留原通关奖励和回执，读取时连同信封重新检查帧大小。 */
    @Test
    void oversizedReplayCannotBlockRewardsOrEscapeThroughReplayEnvelope() {
        var player = challenger("local-1", 6);
        var first = tower.challenge(player.token(), id(), 1);
        var initial = tower.reports(player.token(), 1);
        var response = tower.report(player.token(), 1, SELF, null);
        // 保持回放和回包体都小于帧上限，只有加上正常信封才超限。
        int padding = GameProtocolCodec.FRAME_LIMIT - response.getSerializedSize() - 10;
        var padded = first.replay().toBuilder().setAttackerName("x".repeat(padding)).build();
        var body = response.toBuilder().setReplay(padded).build();
        var frame = Frame.newBuilder().setVersion(1).setKind("response").setName("tower.report")
                .setId(id()).setConnectionId(id()).setOk(true).setTowerReportReplayState(body).build();
        assertTrue(body.getSerializedSize() < GameProtocolCodec.FRAME_LIMIT);
        assertTrue(frame.getSerializedSize() > GameProtocolCodec.FRAME_LIMIT);
        jdbc.update("UPDATE game_tower_self_report SET replay_blob=? WHERE role_id=?", padded.toByteArray(), player.role());
        assertFailure("TOWER_REPORT_TOO_LARGE", () -> tower.report(player.token(), 1, SELF, null));
        assertEquals(first.replay(), tower.report(player.token(), 1, LOWEST, null).getReplay());

        // 仅放大当前线程真实战斗编码后的回放，挑战、发奖、回执及事务仍走真实入口。
        TowerService.Settlement second;
        try (var ignored = mockStatic(HeroBattleReplayProtocolUtils.class, invocation -> {
            var encoded = invocation.callRealMethod();
            if (encoded instanceof BattleReplay replay) {
                var phase = replay.getPhases(0);
                int repeats = GameProtocolCodec.FRAME_LIMIT / phase.getSerializedSize() + 1;
                return replay.toBuilder().addAllPhases(Collections.nCopies(repeats, phase)).build();
            }
            return encoded;
        })) {
            second = tower.challenge(player.token(), id(), 2);
        }
        assertTrue(second.won());
        assertTrue(second.replay().getSerializedSize() > GameProtocolCodec.FRAME_LIMIT);
        assertEquals(2, progress.highestCleared(player.role()));
        assertEquals(first.assetRevision() + 1, second.assetRevision());
        assertEquals(first.state().floors().get(1).firstRewards(), actual(second));
        // 真实重发挑战：仅将出站超限转为可保持连接的业务提示，其他编码错误仍交由会话层处理。
        var tooLarge = assertThrows(GameProtocolCodec.FrameTooLargeException.class,
                () -> response(player, "tower.challenge", Map.of("requestId", second.requestId(), "floor", 2)));
        var rejection = assertInstanceOf(SocketRejectedException.class, socket.responseRejected("tower.challenge", tooLarge));
        assertEquals("TOWER_REPORT_TOO_LARGE", rejection.code());
        assertFalse(rejection.retryable());
        assertSame(tooLarge, socket.responseRejected("tower.sweep", tooLarge));
        var malformed = new IllegalArgumentException("Frame too large");
        assertSame(malformed, socket.responseRejected("tower.challenge", malformed));
        assertEquals(second, tower.challenge(player.token(), second.requestId(), 2));
        assertEquals(second.assetRevision(), roles.revision(player.role()));
        assertEquals(second.state(), tower.current(player.token()));
        assertEquals(initial, tower.reports(player.token(), 1));
        assertEquals(0, tower.reports(player.token(), 2).getEntriesCount());
    }

    /** 升级 V56 角色时保留旧领取与冻结回执，历史达层时刻仍为空。 */
    @Test
    void migrateTenthFloorClaimAndReadLegacyState() {
        String database = "jdbc:h2:mem:tower_migration_" + id()
                + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1";
        // H2 的 IN 检查绑定到创建它的会话，测试迁移和夹具写入共用一条隔离连接。
        try (var source = new SingleConnectionDataSource(database, "sa", "", true)) {
            Flyway.configure().dataSource(source).target("56").load().migrate();
            var historical = new JdbcTemplate(source);
            String claimedRole = legacyProgress(historical, true);
            String otherRole = legacyProgress(historical, false);
            String request = id();
            var payloads = new RewardReceiptPayloads(mapper);
            var legacyMilestone = new TowerService.MilestoneState(1, 10, true, List.of(new Reward(1001003, 1)));
            ObjectNode legacyState = mapper.valueToTree(new TowerService.State(16, 10, 10, 20, 20, 0, 1800,
                    0, 5, 0, 1, 0, 1, List.of(), List.of(), legacyMilestone, List.of(legacyMilestone)));
            legacyState.remove("milestones");
            var frozen = payloads.freeze(legacyState);
            historical.update("""
                    INSERT INTO game_tower_request(role_id,request_id,action_kind,target_id,max_diamonds,
                        report_bytes,receipt_json,receipt_hash) VALUES (?,?,?,?,?,?,?,?)
                    """, claimedRole, request, "MILESTONE", 1, 0L, null, frozen.json(), frozen.hash());

            Flyway.configure().dataSource(source).target("112").load().migrate();
            assertEquals(0, historical.queryForObject("SELECT COUNT(*) FROM game_tower_self_report", Integer.class));
            assertEquals(0, historical.queryForObject("SELECT COUNT(*) FROM game_tower_lowest_report", Integer.class));
            for (String role : List.of(claimedRole, otherRole)) {
                assertNull(historical.queryForObject("SELECT highest_cleared_at_seconds FROM game_tower WHERE role_id=?",
                        Long.class, role));
            }
            assertEquals(List.of(1), historical.queryForList(
                    "SELECT milestone_id FROM game_tower_milestone_claim WHERE role_id=?", Integer.class, claimedRole));
            assertTrue(historical.queryForList(
                    "SELECT milestone_id FROM game_tower_milestone_claim WHERE role_id=?", Integer.class, otherRole).isEmpty());
            var stored = historical.queryForMap("""
                    SELECT receipt_json,receipt_hash FROM game_tower_request WHERE role_id=? AND request_id=?
                    """, claimedRole, request);
            assertEquals(frozen.json(), stored.get("receipt_json"));
            assertEquals(frozen.hash(), stored.get("receipt_hash"));
            var state = payloads.read(frozen.json(), frozen.hash(), TowerService.State.class);
            assertEquals(10, state.highestCleared());
            assertEquals(List.of(legacyMilestone), state.milestones());
        }
    }

    /** 构造旧版已过第 10 层但可以有不同领取状态的角色。 */
    private static String legacyProgress(JdbcTemplate historical, boolean claimed) {
        String role = id();
        historical.update("""
                INSERT INTO game_role(id,account_key,nickname,role_level,gold,diamonds,login_account,server_id)
                VALUES (?,?,?,16,0,0,?,'local-1')
                """, role, role, role, role);
        historical.update("""
                INSERT INTO game_tower(role_id,highest_cleared,energy,energy_time_seconds,
                    sweep_times,sweep_reset_at_seconds,milestone_claimed)
                VALUES (?,10,20,0,0,1,?)
                """, role, claimed);
        return role;
    }

    /** 直接读取实际持久化的排行榜达层时刻。 */
    private Long highestClearedAt(String role) {
        return jdbc.queryForObject("SELECT highest_cleared_at_seconds FROM game_tower WHERE role_id=?", Long.class, role);
    }

    /** 发送真实协议编解码后的请求，核对带请求号与连接号的完整响应。 */
    private Frame response(Player player, String name, Map<String, Object> body) throws Exception {
        var context = new GameSocketContext(player.token(), player.role(), "local-1", id(), id(), null);
        var request = GameProtocolCodec.encode(Map.of("version", 1, "kind", "request", "name", name,
                "id", context.requestId(), "connectionId", context.connectionId(), "body", body));
        var reply = socket.handle(context, name, GameProtocolCodec.decode(request).path("body"));
        byte[] frame = GameProtocolCodec.encode(Map.of("version", 1, "kind", "response", "name", name,
                "id", context.requestId(), "connectionId", context.connectionId(), "ok", true, "body", reply));
        assertTrue(frame.length <= 262_144);
        return Frame.parseFrom(frame);
    }

    /** 按槽名查找，避免依赖列表的返回次序。 */
    private static TowerReportSummary summary(TowerReportListState reports, String slot) {
        return reports.getEntriesList().stream().filter(entry -> entry.getSlot().equals(slot)).findFirst().orElseThrow();
    }

    /** 从同一强队截取不同人数，使实际出战战力可比较。 */
    private Player challenger(String serverId, int size) {
        var player = player(16, serverId);
        tower.saveFormation(player.token(), 0, 1, strongTeam(player).subList(0, size));
        return player;
    }

    /** 建立独立角色，不从开发工具注入已有幻境或 VIP 进度。 */
    private Player player(int level) {
        return player(level, "local-1");
    }

    /** 同区与跨区角色都通过正常登录获得各自的会话。 */
    private Player player(int level, String serverId) {
        String account = "tower_" + id().substring(0, 8);
        var logged = login.login(account, serverId);
        var role = logged.role().id();
        jdbc.update("UPDATE game_role SET role_level=?,gold=0,diamonds=100 WHERE id=?", level, role);
        return new Player(account, role, "Bearer " + logged.session().accessToken());
    }

    /** 返回重登后的授权，重复请求通过新连接也可恢复。 */
    private String relogin(Player player) {
        return "Bearer " + login.login(player.account()).session().accessToken();
    }

    /** 用已验收的六人阵容和合法成长数据准备隔离挑战。 */
    private List<Lineup.Slot> strongTeam(Player player) {
        int star = MainChapterProgressionPreview.lateChapterLeaderStar(550);
        int level = growth.limit(200, 6, star);
        String lead = hero(player, 10105011, level, star, 6);
        return MainChapterProgressionPreview.prepareLateChapterLineup(jdbc, player.role(), lead, 200, star, level)
                .stream().sorted(Comparator.comparingInt(Lineup.Slot::position)).toList();
    }

    /** 为此测试角色插入真实模板的英雄实例。 */
    private String hero(Player player, int template, int level, int star, int stage) {
        String hero = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,?,?,?,?)",
                hero, player.role(), template, level, star, stage);
        return hero;
    }

    /** 从真实结算读取各发放物品，不拿配置预览替代到账结果。 */
    private static List<Reward> actual(TowerService.Settlement settlement) {
        return settlement.actual().items().stream()
                .map(item -> new Reward(item.itemId(), item.credited())).toList();
    }

    /** 核对业务错误码，调用方正常保留当前连接。 */
    private static void assertFailure(String code, Runnable action) {
        assertEquals(code, assertThrows(ResponseStatusException.class, action::run).getReason());
    }

    /** 测试角色附加的实例和请求都使用协议支持的 UUID。 */
    private static String id() {
        return UUID.randomUUID().toString();
    }
}
