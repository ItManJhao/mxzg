/** 先在 V112 隔离库写入旧任务，再由应用迁移，验证战令与日记跨版本结算及下一周期计数。 */
package com.funsgamex.mxzg.commerce;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.commerce.adventurediary.AdventureDiaryService;
import com.funsgamex.mxzg.commerce.adventurediary.AdventureDiaryService.Kind;
import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRules;
import com.funsgamex.mxzg.commerce.heropass.HeroPassService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.prophet.ProphetService;
import com.funsgamex.mxzg.time.GameClock;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.idle-activity-bootstrap.enabled=false"
})
@ActiveProfiles("local")
class LegacySummonMigrationTest {
    private static final String SERVER = "local-1";
    private static final String ROLE = id();
    private static final LocalDate FIRST = LocalDate.of(2033, 4, 1);

    @Autowired private HeroPassService pass;
    @Autowired private AdventureDiaryService diary;
    @Autowired private GameClock clock;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ApplicationEventPublisher events;
    @Autowired private PlatformTransactionManager manager;
    @Autowired private DevelopmentLoginService login;
    @Autowired private InventoryService inventory;
    @Autowired private ProphetService prophet;

    /** 战令已有完成未领的旧任务和赛季经验，日记仅有同日其他进度，尚未生成第七格记录。 */
    @DynamicPropertySource
    static void prepareLegacyDatabase(DynamicPropertyRegistry registry) {
        String url = "jdbc:h2:mem:legacy_summon_" + id() + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1";
        var source = new DriverManagerDataSource(url, "sa", "");
        Flyway.configure().dataSource(source).target("112").load().migrate();
        var jdbc = new JdbcTemplate(source);
        jdbc.update("""
                INSERT INTO game_role(id,account_key,nickname,role_level,gold,diamonds,login_account,server_id)
                VALUES (?,'old_summon','Legacy',30,0,0,'old_summon',?)
                """, ROLE, SERVER);
        jdbc.update("""
                INSERT INTO game_commerce_hero_pass_state(server_id,role_id,season_id,xp,premium_enabled)
                VALUES (?,?,1,300,FALSE)
                """, SERVER, ROLE);
        jdbc.update("""
                INSERT INTO game_commerce_hero_pass_task(server_id,role_id,season_id,period_key,task_id,progress,claimed)
                VALUES (?,?,1,?,32,1,FALSE)
                """, SERVER, ROLE, "D-" + FIRST.plusDays(6));
        jdbc.update("""
                INSERT INTO game_commerce_diary_task(server_id,role_id,round_id,period_key,task_id,progress,claimed)
                VALUES (?,?,1,?,1,1,FALSE)
                """, SERVER, ROLE, "D-" + FIRST);
        registry.add("spring.datasource.url", () -> url);
    }

    /** 两个活动都在开服第八天开启，使用同一个上海自然日锚点。 */
    @BeforeEach
    void setup() {
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?",
                FIRST.minusDays(7).atStartOfDay(clock.zone()).toEpochSecond(), SERVER);
        at(0);
    }

    @AfterEach
    void resetClock() {
        clock.reset();
    }

    /** 原日记继续计高级召唤，经休息期进入下一轮后只计先知；旧请求保持冻结回执。 */
    @Test
    void diaryFinishesOldRoundAndSwitchesToProphecy() {
        var old = diary.status(SERVER, ROLE).tasks().getLast();
        assertEquals("SUMMON", old.kind());
        assertEquals(3, old.target());
        fact(HeroPassRules.Kind.PROPHECY);
        assertEquals(0, diary.status(SERVER, ROLE).tasks().getLast().progress());
        fact(HeroPassRules.Kind.SUMMON);
        String request = id();
        var receipt = diary.claim(SERVER, ROLE, 1, Kind.TASK, 7, old.periodKey(), request);
        assertEquals(15, receipt.grantedXp());
        assertEquals("ADVENTURE_DIARY_TASK_UNAVAILABLE", assertThrows(ResponseStatusException.class,
                () -> diary.claim(SERVER, ROLE, 1, Kind.TASK, 7, old.periodKey(), id())).getReason());

        at(21);
        var next = diary.status(SERVER, ROLE).tasks().getLast();
        assertEquals("PROPHECY", next.kind());
        assertEquals(0, next.target());
        fact(HeroPassRules.Kind.SUMMON);
        assertEquals(0, diary.status(SERVER, ROLE).tasks().getLast().progress());
        fact(HeroPassRules.Kind.PROPHECY);
        assertEquals(15, diary.claim(SERVER, ROLE, 2, Kind.TASK, 56, next.periodKey(), id()).grantedXp());
        assertEquals(receipt, diary.claim(SERVER, ROLE, 1, Kind.TASK, 7, old.periodKey(), request));
        assertEquals(15, diary.status(SERVER, ROLE).xp());
    }

    /** 旧季守住已达标进度和同季后续日组；第二季启用原版先知目标。 */
    @Test
    void passPreservesCompletedTaskAndUsesNewGoalOnlyNextSeason() {
        at(6);
        var old = pass.status(SERVER, ROLE).dailyTasks().get(1);
        assertEquals("SUMMON", old.kind());
        assertEquals(1, old.progress());
        String request = id();
        var receipt = pass.claimTask(SERVER, ROLE, 1, 32, old.periodKey(), request);
        assertEquals(400, receipt.status().xp());
        assertEquals("HERO_PASS_TASK_UNAVAILABLE", assertThrows(ResponseStatusException.class,
                () -> pass.claimTask(SERVER, ROLE, 1, 32, old.periodKey(), id())).getReason());
        at(16);
        fact(HeroPassRules.Kind.PROPHECY);
        assertEquals(0, pass.status(SERVER, ROLE).dailyTasks().get(1).progress());
        fact(HeroPassRules.Kind.SUMMON);
        assertEquals(1, pass.status(SERVER, ROLE).dailyTasks().get(1).progress());

        at(36);
        var next = pass.status(SERVER, ROLE).dailyTasks().get(1);
        assertEquals("PROPHECY", next.kind());
        fact(HeroPassRules.Kind.SUMMON);
        assertEquals(0, pass.status(SERVER, ROLE).dailyTasks().get(1).progress());
        fact(HeroPassRules.Kind.PROPHECY);
        assertEquals(100, pass.claimTask(SERVER, ROLE, 2, 116, next.periodKey(), id()).grantedXp());
        assertEquals(receipt, pass.claimTask(SERVER, ROLE, 1, 32, old.periodKey(), request));
        assertEquals(100, pass.status(SERVER, ROLE).xp());
    }

    /** 新角色不继承旧标记。战令第五季第七日与日记第七轮首日重合，一次真实抽取同时完成两处。 */
    @Test
    void aSingleNewDrawAdvancesBothActivitiesWhenTheirDaysOverlap() {
        assertEquals(List.of(29, 53), jdbc.queryForList("""
                SELECT activity_id FROM game_commerce_legacy_summon WHERE role_id=? AND cycle_id=1 ORDER BY activity_id
                """, Integer.class, ROLE));
        var entered = login.login("new_summon", SERVER);
        String role = entered.role().id();
        jdbc.update("UPDATE game_role SET role_level=30 WHERE id=?", role);
        assertEquals("PROPHECY", diary.status(SERVER, role).tasks().getLast().kind());
        at(6);
        assertEquals("PROPHECY", pass.status(SERVER, role).dailyTasks().get(1).kind());
        at(126);
        new TransactionTemplate(manager).executeWithoutResult(tx -> inventory.credit(role, 900601, 1));
        prophet.draw("Bearer " + entered.session().accessToken(), id(), 1);
        var passTask = pass.status(SERVER, role).dailyTasks().get(1);
        var diaryTask = diary.status(SERVER, role).tasks().getLast();
        assertEquals(116, passTask.taskId());
        assertEquals(301, diaryTask.taskId());
        assertTrue(passTask.progress() == 1 && diaryTask.progress() == 1);
    }

    private void fact(HeroPassRules.Kind kind) {
        new TransactionTemplate(manager).executeWithoutResult(tx -> events.publishEvent(new HeroPassFact(ROLE, kind, 1)));
    }

    private void at(int dayOffset) {
        clock.setEpochSeconds(FIRST.plusDays(dayOffset).atStartOfDay(clock.zone()).toEpochSecond());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
