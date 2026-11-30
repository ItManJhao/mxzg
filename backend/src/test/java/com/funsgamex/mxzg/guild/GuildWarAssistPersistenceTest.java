/** 在隔离数据库经公会战真实入口验证助战换位、动态最大生命和下一场恢复。 */
package com.funsgamex.mxzg.guild;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.lineup.Lineup.Slot;
import com.funsgamex.mxzg.time.GameClock;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:guild_war_assist_test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.websocket.enabled=false",
        "mxzg.gm.enabled=false", "mxzg.guild-war-maintenance.enabled=false"
})
@ActiveProfiles("local")
class GuildWarAssistPersistenceTest {
    /** 本轮上海周四零点。 */
    private static final long ROUND = Instant.parse("2026-12-02T16:00:00Z").getEpochSecond();
    /** 首战与续战使用生产调度的每分钟次序。 */
    private static final long FIRST_FIGHT = ROUND + 20L * 3600;
    /** 夹具在本测试专有库生成真实角色、英雄和会籍。 */
    @Autowired private JdbcTemplate jdbc;
    /** 开发登录用于为本测试申请实际角色 ID。 */
    @Autowired private DevelopmentLoginService login;
    /** 从生产匹配逻辑冻结双方。 */
    @Autowired private GuildWarService wars;
    /** 真实保存出战表，并核对持久助战解锁。 */
    @Autowired private GuildWarLineupService lineups;
    /** 比赛每分钟重新加载持久名单及续战生命。 */
    @Autowired private GuildWarBattleService battles;
    /** 由模拟时钟严格跨过备战到开战的截止。 */
    @Autowired private GameClock clock;

    /** 赫卡忒·幽魂助战后提高最大生命，次战按持久的新上限和余血开局，重放被动不叠加。 */
    @Test
    void keepsHelperAndRaisedHealthForNextOpponent() throws IOException {
        clock.setEpochSeconds(ROUND);
        try {
            jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id IN ('local-1','local-2')",
                    ROUND - 345600L);
            var home = guild("local-1", "助战甲", 200);
            var enemy = guild("local-2", "助战乙", 100);
            wars.matchCurrentRound();

            var leader = home.members().getFirst();
            jdbc.update("UPDATE game_role SET assistance_unlocked=TRUE WHERE id=?", leader);
            var ordinary = hero(leader, 10101001, 80, 5, 2);
            var helper = hero(leader, 10701003, 170, 9, 9);
            jdbc.update("UPDATE game_hero SET stage=1 WHERE id=?", helper.heroId());
            assertEquals(1, lineups.saveFormation(leader, id(), home.id(), ROUND, 0, 1, 1,
                    List.of(ordinary, helper)));
            for (int index = 0; index < 3; index++) {
                var defender = enemy.members().get(index);
                var slot = hero(defender, 10105008, 100, 5, 2);
                assertEquals(index + 1, lineups.saveFormation(defender, id(), enemy.id(), ROUND, index, 1, 1, List.of(slot)));
            }

            clock.setEpochSeconds(FIRST_FIGHT);
            battles.runDue();
            var first = battles.activeRoad(leader, ROUND, 1).currentDuel();
            var firstReplay = battles.replay(leader, first.battleId());
            assertEquals(home.id(), first.winnerGuildId());
            assertTrue(firstReplay.getPhasesList().stream().flatMap(phase -> phase.getEventsList().stream())
                    .anyMatch(event -> event.getKind().equals("helper-enter") && event.getSourceId() == 17));
            var firstHelper = firstReplay.getUnitsList().stream().filter(unit -> unit.getUnitId() == 17)
                    .findFirst().orElseThrow();
            assertTrue(firstHelper.getFinalHp() > 0);
            assertTrue(firstHelper.getFinalMaxHp() > firstHelper.getMaxHp());
            var enteredPhase = firstReplay.getPhasesList().stream().filter(phase -> phase.getEventsList().stream()
                    .anyMatch(event -> event.getKind().equals("helper-enter") && event.getSourceId() == 17))
                    .findFirst().orElseThrow();
            var increase = enteredPhase.getEventsList().stream().filter(event -> event.getKind().equals("max-hp"))
                    .findFirst().orElseThrow();
            assertEquals(17, increase.getTargetId());
            assertEquals(firstHelper.getFinalMaxHp(), increase.getMaxHp());
            assertFalse(increase.hasActualHpChange());

            clock.setEpochSeconds(FIRST_FIGHT + 60);
            battles.runDue();
            var second = battles.activeRoad(leader, ROUND, 1).currentDuel();
            var next = battles.replay(leader, second.battleId());
            var promoted = next.getUnitsList().stream().filter(unit -> unit.getUnitId() == 2)
                    .findFirst().orElseThrow();
            assertEquals(10701003, promoted.getTemplateId());
            assertEquals(firstHelper.getFinalHp(), promoted.getInitialHp());
            assertEquals(firstHelper.getFinalMaxHp(), promoted.getMaxHp());
            assertFalse(promoted.hasFinalMaxHp());
            var removed = next.getUnitsList().stream().filter(unit -> unit.getUnitId() == 17)
                    .findFirst().orElseThrow();
            assertEquals(10101001, removed.getTemplateId());
            assertEquals(0, removed.getInitialHp());
            assertFalse(next.getPhasesList().stream().flatMap(phase -> phase.getEventsList().stream())
                    .anyMatch(event -> event.getKind().equals("helper-enter") && event.getSourceId() == 17));
            assertFalse(next.getPhasesList().stream().flatMap(phase -> phase.getEventsList().stream())
                    .anyMatch(event -> event.getKind().equals("max-hp") && event.getTargetId() == 2));
            assertEquals(firstReplay, battles.replay(enemy.members().getFirst(), first.battleId()));
            assertEquals(first.battleId(), battles.results(leader, ROUND, 1).roads().getFirst().duels().getFirst().battleId());
            assertEquals(home.id(), second.winnerGuildId());
            String export = System.getProperty("mxzg.test.guild-war.health-fixture-directory");
            if (export != null && !export.isBlank()) {
                var directory = Files.createDirectories(Path.of(export));
                Files.write(directory.resolve("guild-war-max-hp-first.pb"), firstReplay.toByteArray());
                Files.write(directory.resolve("guild-war-max-hp-continued.pb"), next.toByteArray());
            }
            // 模拟加入上限字段以前已发生的真实换位，验收旧对象的格位与余血读取。
            long oldHp = Math.min(promoted.getFinalHp(), firstHelper.getMaxHp());
            assertTrue(oldHp > 0);
            String oldHealth = "{\"hp\":{\"2\":0,\"9\":" + oldHp + "},\"positions\":{\"2\":9,\"9\":2}}";
            assertEquals(1, jdbc.update("""
                    UPDATE game_guild_war_battle_team SET hp_json=? WHERE start_at=? AND guild_id=? AND role_id=?
                    """, oldHealth, ROUND, home.id(), leader));
            clock.setEpochSeconds(FIRST_FIGHT + 120);
            battles.runDue();
            var third = battles.replay(leader, battles.activeRoad(leader, ROUND, 1).currentDuel().battleId());
            var oldPromoted = third.getUnitsList().stream().filter(unit -> unit.getUnitId() == 2)
                    .findFirst().orElseThrow();
            assertEquals(10701003, oldPromoted.getTemplateId());
            assertEquals(oldHp, oldPromoted.getInitialHp());
            assertTrue(oldPromoted.getFinalMaxHp() > oldPromoted.getMaxHp());
        } finally {
            clock.reset();
        }
    }

    /** 夹具中的匹配公会与可提交阵容的原成员顺序。 */
    private record Fixture(String id, List<String> members) {}

    /** 建立一支有五名近期活跃成员的本服公会。 */
    private Fixture guild(String server, String name, int power) {
        var roles = IntStream.range(0, 5).mapToObj(index -> player(server, power)).toList();
        String id = id();
        jdbc.update("""
                INSERT INTO game_guild(id,server_id,name,name_key,description,leader_role_id,created_at_seconds)
                VALUES (?,?,?,?,?,?,?)
                """, id, server, name, name, "", roles.getFirst(), ROUND - 300);
        for (var role : roles) {
            jdbc.update("INSERT INTO game_guild_member(role_id,guild_id,joined_at_seconds) VALUES (?,?,?)",
                    role, id, ROUND - 100);
        }
        return new Fixture(id, roles);
    }

    /** 登录生成原帐号并把角色等级、活跃时间调整到可参与本轮的前置状态。 */
    private String player(String server, int power) {
        String role = login.login("war_help_" + id().substring(0, 8), server).role().id();
        jdbc.update("UPDATE game_role SET role_level=100,current_main_power=?,last_active_at_seconds=? WHERE id=?",
                power, ROUND - 20, role);
        return role;
    }

    /** 夹具选用有完整技能和成长的原模板，保留不同等级的真实强弱。 */
    private Slot hero(String role, int template, int level, int star, int position) {
        String id = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,?,?,?,0)",
                id, role, template, level, star);
        return new Slot(position, id);
    }

    /** 使用与已发布客户端一致的持久 ID。 */
    private static String id() {
        return UUID.randomUUID().toString();
    }
}
