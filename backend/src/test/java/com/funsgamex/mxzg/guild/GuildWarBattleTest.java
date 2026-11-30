/** 公会战真实三路对抗验收，检查分钟推进、续战余血、实时队列、冻结阵容和回放隔离。 */
package com.funsgamex.mxzg.guild;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.lineup.Lineup.Slot;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.time.GameClock;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:guild_war_battle_test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.websocket.enabled=false",
        "mxzg.gm.enabled=false", "mxzg.guild-war-maintenance.enabled=false"
})
@ActiveProfiles("local")
class GuildWarBattleTest {
    /** 本轮上海周二零点。 */
    private static final long ROUND = Instant.parse("2026-11-30T16:00:00Z").getEpochSecond();
    /** 对抗可首次执行的 20:00。 */
    private static final long FIRST_BATTLE = ROUND + 20L * 3600;
    /** 使用真实配对结果，避免测试自行写入比赛结果。 */
    @Autowired private GuildWarService wars;
    /** 从英雄名册正常生成冻结阵容。 */
    @Autowired private GuildWarLineupService lineups;
    /** 执行实际维护任务使用的同一推进逻辑。 */
    @Autowired private GuildWarBattleService battles;
    /** 隔离游戏服的可控时间。 */
    @Autowired private GameClock clock;
    /** 建立可认证的实际测试账号。 */
    @Autowired private DevelopmentLoginService login;
    /** 夹具准备和持久结果核对使用本测试专有数据库。 */
    @Autowired private JdbcTemplate jdbc;

    /** 真实双方按队列交手，当前战报、冻结详情、续战余血及权限保持一致。 */
    @Test
    void progressesCadenceAndReplaysFrozenSurvivingTeams() throws IOException {
        clock.setEpochSeconds(ROUND);
        try {
            jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id IN ('local-1','local-2')", ROUND - 345600);
            var alpha = guild("local-1", "战况甲", 200);
            var beta = guild("local-2", "战况乙", 100);
            wars.matchCurrentRound();
            var late = player("local-1", 10);
            join(alpha.id(), late, ROUND + 1);

            save(alpha, 0, 1);
            save(alpha, 1, 1);
            save(alpha, 2, 2);
            save(beta, 0, 1);
            save(beta, 1, 1);
            var formation = battles.memberFormation(late, ROUND, alpha.leader());
            assertEquals("local-1", formation.serverId());
            assertEquals(1, formation.road());
            assertEquals(1, formation.sort());
            assertEquals(1, formation.formationId());
            assertEquals(List.of(2), formation.heroes().stream().map(GuildWarBattleService.BattleHero::position).toList());
            assertEquals(80, formation.heroes().getFirst().level());
            assertUnavailable(() -> battles.memberFormation(alpha.leader(), ROUND, beta.leader()));
            assertUnavailable(() -> battles.memberFormation(alpha.leader(), ROUND, alpha.members().getLast()));
            jdbc.update("UPDATE game_hero SET hero_level=81 WHERE role_id=?", alpha.leader());
            assertEquals(formation, battles.memberFormation(alpha.leader(), ROUND, alpha.leader()));

            clock.setEpochSeconds(FIRST_BATTLE - 1);
            battles.runDue();
            assertNull(battles.current(alpha.id(), "local", ROUND));
            assertUnavailable(() -> battles.activeRoad(alpha.leader(), ROUND, 1));

            clock.setEpochSeconds(FIRST_BATTLE);
            battles.runDue();
            var start = battles.results(alpha.leader(), ROUND, 0);
            assertEquals("FIGHTING", start.status());
            assertEquals(FIRST_BATTLE + 60, start.nextBattleSeconds());
            assertEquals(2, start.roads().getFirst().ownAlive());
            assertEquals(2, start.roads().getFirst().opponentAlive());
            assertEquals("WIN", start.roads().get(1).result());
            assertEquals("LOSE", start.roads().get(2).result());
            assertTrue(start.roads().getFirst().duels().isEmpty());
            var active = battles.activeRoad(late, ROUND, 1);
            var first = active.currentDuel();
            assertNotNull(first);
            assertEquals(80, first.attacker().heroes().getFirst().level());
            assertEquals(FIRST_BATTLE, first.foughtAtSeconds());
            assertEquals(alpha.members().subList(0, 2),
                    active.ownTeams().stream().map(GuildWarBattleService.ActiveTeam::roleId).toList());
            assertEquals(beta.members().subList(0, 2),
                    active.opponentTeams().stream().map(GuildWarBattleService.ActiveTeam::roleId).toList());
            assertEquals(80, active.ownTeams().getFirst().heroLevel());
            var mirrored = battles.activeRoad(beta.leader(), ROUND, 1);
            assertEquals(active.ownTeams(), mirrored.opponentTeams());
            assertEquals(active.opponentTeams(), mirrored.ownTeams());
            assertNull(battles.activeRoad(alpha.leader(), ROUND, 2).currentDuel());
            var report = battles.replay(alpha.leader(), first.battleId());
            assertEquals(report, battles.replay(beta.leader(), first.battleId()));
            assertEquals(report, battles.replay(late, first.battleId()));
            assertUnavailable(() -> battles.replay(player("local-1", 0), first.battleId()));

            // V92 早期只存站位到余血字典，升级后应从冻结阵容还原生命上限。
            boolean attackerWon = first.winnerGuildId().equals(first.attacker().guildId());
            var winner = attackerWon ? first.attacker() : first.defender();
            int faction = attackerWon ? 1 : 2;
            var winnerUnit = report.getUnitsList().stream().filter(unit -> unit.getFaction() == faction)
                    .findFirst().orElseThrow();
            String oldHealth = "{\"" + winnerUnit.getPosition() + "\":" + winnerUnit.getFinalHp() + "}";
            assertEquals(1, jdbc.update("""
                    UPDATE game_guild_war_battle_team SET hp_json=? WHERE start_at=? AND guild_id=? AND role_id=?
                    """, oldHealth, ROUND, winner.guildId(), winner.roleId()));

            clock.setEpochSeconds(FIRST_BATTLE + 59);
            battles.runDue();
            assertTrue(battles.results(alpha.leader(), ROUND, 1).roads().getFirst().duels().isEmpty());
            clock.setEpochSeconds(FIRST_BATTLE + 60);
            battles.runDue();
            assertEquals(List.of(first), battles.results(alpha.leader(), ROUND, 1).roads().getFirst().duels());
            var following = battles.activeRoad(alpha.leader(), ROUND, 1);
            var second = following.currentDuel();
            assertNotNull(second);
            assertEquals(2, second.order());
            String eliminated = (attackerWon ? first.defender() : first.attacker()).roleId();
            assertFalse(following.ownTeams().stream().anyMatch(team -> team.roleId().equals(eliminated)));
            assertFalse(following.opponentTeams().stream().anyMatch(team -> team.roleId().equals(eliminated)));
            assertEquals(attackerWon ? first.attacker() : first.defender(),
                    attackerWon ? second.attacker() : second.defender());
            var secondReplay = battles.replay(alpha.leader(), second.battleId());
            var previousHp = report.getUnitsList().stream().filter(unit -> unit.getFaction() == faction)
                    .map(unit -> unit.getFinalHp()).toList();
            assertEquals(previousHp, secondReplay.getUnitsList().stream().filter(unit -> unit.getFaction() == faction)
                    .map(unit -> unit.getInitialHp()).toList());
            assertEquals(winnerUnit.getMaxHp(), secondReplay.getUnitsList().stream()
                    .filter(unit -> unit.getFaction() == faction).findFirst().orElseThrow().getMaxHp());
            exportReplays(report, secondReplay);

            for (int minute = 2; minute <= 4; minute++) {
                clock.setEpochSeconds(FIRST_BATTLE + minute * 60L);
                battles.runDue();
            }
            var settled = battles.results(alpha.leader(), ROUND, 0);
            var opposite = battles.results(beta.leader(), ROUND, 0);
            assertEquals("SETTLED", settled.status());
            assertEquals(settled.settledAtSeconds(), opposite.settledAtSeconds());
            assertEquals(0, settled.nextBattleSeconds());
            assertTrue(settled.roads().getFirst().duels().size() >= 2);
            assertEquals(settled.roads().getFirst().duels(), opposite.roads().getFirst().duels());
            assertEquals(settled.roads().getFirst().result(), settled.result());
            assertEquals("LOSE", opposite.result());
            assertUnavailable(() -> battles.activeRoad(alpha.leader(), ROUND, 1));
            assertFalse(settled.roads().getFirst().result().equals(opposite.roads().getFirst().result()));
            assertEquals(settled.roundStartSeconds(), battles.current(alpha.id(), "local", 0).roundStartSeconds());

            clock.setEpochSeconds(ROUND + 86400);
            battles.runDue();
            assertEquals(settled, battles.results(alpha.leader(), 0, 0));
            assertEquals(report, battles.replay(alpha.leader(), first.battleId()));
            assertUnavailable(() -> battles.memberFormation(alpha.leader(), ROUND, alpha.leader()));
            assertUnavailable(() -> battles.replay(late, first.battleId()));
        } finally {
            clock.reset();
        }
    }

    /** 可选导出经真实权限读取的回放，供客户端跨语言复验。 */
    private static void exportReplays(BattleReplay first, BattleReplay continued) throws IOException {
        String output = System.getProperty("mxzg.test.guild-war.battle-fixture-directory");
        if (output != null) {
            var directory = Files.createDirectories(Path.of(output));
            Files.write(directory.resolve("guild-war-first.pb"), first.toByteArray());
            Files.write(directory.resolve("guild-war-continued.pb"), continued.toByteArray());
        }
    }

    /** 测试两个规模达标的公会，角色 ID 按夹具中的出战顺序保存。 */
    private record Fixture(String id, List<String> members) {
        /** 原会长也是第一个报名的角色。 */
        String leader() {
            return members.getFirst();
        }
    }

    /** 建会及补齐活跃成员，使测试沿实际同区组配对。 */
    private Fixture guild(String server, String name, int power) {
        var members = java.util.stream.IntStream.range(0, 5).mapToObj(index -> player(server, power)).toList();
        String guild = id();
        jdbc.update("""
                INSERT INTO game_guild(id,server_id,name,name_key,description,leader_role_id,created_at_seconds)
                VALUES (?,?,?,?,?,?,?)
                """, guild, server, name, name, "", members.getFirst(), ROUND - 300);
        members.forEach(role -> join(guild, role, ROUND - 90));
        return new Fixture(guild, members);
    }

    /** 正常开发登录创建角色，只在夹具中设定他的等级和活跃时间。 */
    private String player(String server, int power) {
        String role = login.login("war_duel_" + id().substring(0, 8), server).role().id();
        jdbc.update("UPDATE game_role SET role_level=80,current_main_power=?,last_active_at_seconds=? WHERE id=?",
                power, ROUND - 10, role);
        return role;
    }

    /** 登记测试会员，允许在冻结名单之后再入会验证历史可见范围。 */
    private void join(String guild, String role, long joinedAt) {
        jdbc.update("INSERT INTO game_guild_member(role_id,guild_id,joined_at_seconds) VALUES (?,?,?)",
                role, guild, joinedAt);
    }

    /** 使用同模板原技能和公开布阵入口冻结参赛队伍。 */
    private void save(Fixture fixture, int member, int road) {
        var role = fixture.members().get(member);
        var hero = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105008,80,5,0)",
                hero, role);
        assertEquals(member + 1, lineups.saveFormation(role, id(), fixture.id(), ROUND, member, road, 1,
                List.of(new Slot(2, hero))));
    }

    /** 非本会和未资格的历史查询返回同一个不可见结果。 */
    private static void assertUnavailable(Runnable read) {
        assertEquals("GUILD_WAR_BATTLE_NOT_FOUND", assertThrows(ResponseStatusException.class, read::run).getReason());
    }

    /** 使用实际协议接受的请求或角色标识格式。 */
    private static String id() {
        return UUID.randomUUID().toString();
    }
}
