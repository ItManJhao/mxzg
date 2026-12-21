/**
 * 公会战三路隔离验收，使用真实数据库、英雄战斗属性与受控上海时间。
 * 覆盖参赛资格、顺序、会长与副会长权限、冻结结果、事务回执和版本竞争。
 */
package com.funsgamex.mxzg.guild;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.astrolabe.HeroAstrolabeService;
import com.funsgamex.mxzg.talent.HeroTalentService;
import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.goddess.GoddessService;
import com.funsgamex.mxzg.guild.GuildWarLineupService.RoadMember;
import com.funsgamex.mxzg.hero.HeroBattleAttributeUtils;
import com.funsgamex.mxzg.hero.HeroPowerRules;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.lineup.Lineup.Slot;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.LongSupplier;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:guild_war_lineup_test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.websocket.enabled=false",
        "mxzg.gm.enabled=false", "mxzg.guild-war-maintenance.enabled=false"
})
@ActiveProfiles("local")
class GuildWarLineupTest {
    /** 本轮上海周二零点。 */
    private static final long ROUND = Instant.parse("2026-11-30T16:00:00Z").getEpochSecond();
    /** 本轮备战、调整两个阶段的截止 Unix 秒。 */
    private static final long ADJUST = ROUND + 19 * 3600L;
    /** 本轮第一秒对抗对应的 Unix 秒。 */
    private static final long FIGHTING = ROUND + 20 * 3600L;
    /** 与用例所在数据库隔离的服务端游戏时间。 */
    @Autowired private GameClock clock;
    /** 由实际匹配冻结参赛名单、队伍视图。 */
    @Autowired private GuildWarService wars;
    /** 被测的布阵保存及调整事务。 */
    @Autowired private GuildWarLineupService lineups;
    @Autowired private GoddessService goddesses;
    @Autowired private HeroAstrolabeService astrolabe;
    @Autowired private HeroTalentService talents;
    @Autowired private SessionService sessions;
    @Autowired private HeroRepository heroes;
    @Autowired private HeroPowerRules powers;
    /** 生成真实本地测试角色。 */
    @Autowired private DevelopmentLoginService login;
    /** 仅负责夹具和直接核对冻结存档。 */
    @Autowired private JdbcTemplate jdbc;

    /** 同轮布阵全部路径在真实数据库中验证，切到对抗后可重放而不能更新。 */
    @Test
    void freezesTeamsAndAppliesStageAuthorityAndVersionChecks() throws Exception {
        clock.setEpochSeconds(ROUND);
        try {
            jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id IN ('local-1','local-2')", ROUND - 345600);
            String leader = player("local-1");
            String deputy = player("local-1");
            String member = player("local-1");
            String opponent = player("local-2");
            String guild = guild("local-1", leader, "布阵甲");
            String rival = guild("local-2", opponent, "布阵乙");
            join(guild, deputy, true);
            join(guild, member, false);
            addPlayers("local-1", guild, 2);
            addPlayers("local-2", rival, 4);
            wars.matchCurrentRound();
            String late = player("local-1");
            join(guild, late, false);
            assertFalse(wars.info(late).lineup().canSave());
            assertEquals(80, wars.info(deputy).lineup().minHeroLevel());
            assertTrue(wars.info(leader).lineup().openPositions().contains(2));
            assertFalse(wars.info(leader).lineup().openPositions().contains(1));
            assertEquals(0, wars.info(leader).lineup().ownRoad());

            Slot leaderHero = hero(leader, 80);
            Slot deputyHero = hero(deputy, 80);
            Slot deputyHelper = hero(deputy, 80, 10101001, 9);
            Slot lowHero = hero(member, 79);
            assertFailure("GUILD_WAR_NOT_ELIGIBLE", () -> save(late, id(), guild, 0, 1, leaderHero));
            assertFailure("GUILD_WAR_HERO_LEVEL", () -> save(member, id(), guild, 0, 1, lowHero));
            assertFailure("GUILD_WAR_FORMATION_INVALID", () -> save(member, id(), guild, 0, 1, deputyHero));
            assertFalse(wars.info(deputy).lineup().openPositions().contains(9));
            assertFailure("GUILD_WAR_FORMATION_INVALID", () -> lineups.saveFormation(deputy, id(), guild,
                    ROUND, 0, 1, 1, List.of(deputyHero, deputyHelper)));
            jdbc.update("UPDATE game_role SET assistance_unlocked=TRUE WHERE id=?", deputy);
            assertTrue(wars.info(deputy).lineup().openPositions().contains(9));

            String initialSave = id();
            assertEquals(1, save(leader, initialSave, guild, 0, 1, leaderHero));
            assertEquals(1, save(leader, initialSave, guild, 0, 1, leaderHero));
            assertFailure("GUILD_WAR_REQUEST_CONFLICT", () -> save(leader, initialSave, guild, 0, 2, leaderHero));
            assertFailure("GUILD_WAR_LINEUP_CHANGED", () -> save(deputy, id(), guild, 0, 1, deputyHero));
            assertEquals(2, lineups.saveFormation(deputy, id(), guild, ROUND, 1, 1, 1,
                    List.of(deputyHero, deputyHelper)));
            assertEquals(List.of(deputyHero, deputyHelper), wars.info(deputy).lineup().slots());
            assertEquals(List.of(leader, deputy), wars.info(leader).lineup().members().stream()
                    .map(RoadMember::roleId).toList());
            assertEquals(10105008, wars.info(deputy).lineup().members().getFirst().templateId());
            assertTrue(wars.info(opponent).lineup().members().isEmpty());
            verifyGoddessReplacement(opponent, rival);
            verifyAstrolabeSnapshot(opponent, rival);
            verifyTalentSnapshot(opponent, rival);

            assertFailure("GUILD_WAR_ADJUST_FORBIDDEN", () -> adjust(leader, guild, 2, deputy, 1, 1));
            assertEquals(3, adjust(deputy, guild, 2, deputy, 1, 1));
            String frozen = storedBattle(deputy);
            assertTrue(frozen.contains("80"));
            jdbc.update("UPDATE game_hero SET hero_level=81 WHERE id=?", deputyHero.heroId());
            assertEquals(frozen, storedBattle(deputy));
            assertEquals(4, save(leader, id(), guild, 3, 2, leaderHero));
            assertEquals(List.of(1, 1), wars.info(leader).lineup().members().stream().map(RoadMember::sort).toList());
            assertEquals(List.of(1, 2), wars.info(leader).lineup().members().stream().map(RoadMember::road).toList());

            clock.setEpochSeconds(ADJUST);
            assertTrue(wars.info(deputy).lineup().canAdjustOthers());
            assertFalse(wars.info(member).lineup().canAdjustOthers());
            assertFalse(wars.info(leader).lineup().canSave());
            assertFailure("GUILD_WAR_PHASE", () -> save(leader, id(), guild, 4, 2, leaderHero));
            assertFailure("GUILD_WAR_ADJUST_FORBIDDEN", () -> adjust(member, guild, 4, leader, 3, 1));
            assertFailure("GUILD_WAR_TEAM_NOT_FOUND", () -> adjust(leader, guild, 4, opponent, 3, 1));
            assertEquals(5, adjust(deputy, guild, 4, leader, 1, 99));
            assertEquals(List.of(deputy, leader), wars.info(leader).lineup().members().stream()
                    .map(RoadMember::roleId).toList());
            assertEquals(frozen, storedBattle(deputy));

            try (var pool = Executors.newFixedThreadPool(2)) {
                List<Callable<String>> calls = List.of(
                        () -> concurrentOutcome(() -> adjust(leader, guild, 5, leader, 2, 1)),
                        () -> concurrentOutcome(() -> adjust(deputy, guild, 5, deputy, 3, 1)));
                var results = pool.invokeAll(calls, 10, TimeUnit.SECONDS);
                assertNotEquals(results.get(0).get(), results.get(1).get());
                assertTrue(List.of(results.get(0).get(), results.get(1).get()).contains("GUILD_WAR_LINEUP_CHANGED"));
                assertTrue(List.of(results.get(0).get(), results.get(1).get()).contains("6"));
            }
            clock.setEpochSeconds(FIGHTING);
            assertFailure("GUILD_WAR_PHASE", () -> adjust(leader, guild, 6, deputy, 2, 1));
            assertEquals(1, save(leader, initialSave, guild, 0, 1, leaderHero));
            assertEquals(6, wars.info(leader).lineup().revision());
        } finally {
            clock.reset();
        }
    }

    /** 在另一方独立的布阵版本上，核对三种女神选择的实际战斗存档、报名战力与冻结边界。 */
    private void verifyGoddessReplacement(String role, String guild) {
        Slot slot = hero(role, 80);
        var basePanel = heroes.find(role, slot.heroId()).orElseThrow().panelStats().rawAttributes();
        long revision = save(role, id(), guild, 0, 1, slot);
        var original = readBattle(role);
        var baseBattle = original.units().getFirst().attributes();
        jdbc.update("UPDATE game_role SET goddess_vip=13 WHERE id=?", role);
        jdbc.update("""
                INSERT INTO game_goddess_training(role_id,version,goddess_level,goddess_experience,
                    skill_level,break_level,refine_level,soul_count,wash_level)
                VALUES (?,1,24,30,12,1,0,3,2)
                """, role);
        assertEquals(original, readBattle(role));
        // 24 级经验 30、突破 15% 为 164832 / 19515，铸魂另加 1500 / 150。
        // 洗炼二级提供攻血各 100，技能十二级两位女神共有的速度 40 仅计一次。
        var shared = Map.of(223, 166332L, 220, 19665L, 201, 100L, 102, 100L, 101, 40L);
        for (int type : List.of(0, 10101, 10201)) {
            var delta = type == 10201 ? Map.of(201, -1000L, 226, -1000L, 202, 1000L, 291, 1000L)
                    : Map.<Integer, Long>of();
            assertEquals(delta, goddesses.battleEntry(role, type).attributes());
            var bonus = new HashMap<>(shared);
            if (type == 10201) {
                bonus.put(202, 1000L);
                bonus.put(291, 1000L);
            } else {
                bonus.put(201, 1100L);
                bonus.put(226, 1000L);
            }
            revision = lineups.saveFormation(role, id(), guild, ROUND, revision, 1, 1, List.of(slot), type);
            var frozen = readBattle(role);
            assertEquals(type, frozen.goddess() == null ? 0 : frozen.goddess().type());
            var unit = frozen.units().getFirst();
            var battle = new HashMap<>(baseBattle);
            var panel = new HashMap<>(basePanel);
            bonus.forEach((key, amount) -> {
                battle.merge(key, amount, Long::sum);
                panel.merge(key, amount, Long::sum);
            });
            assertEquals(battle, unit.attributes());
            assertEquals(HeroBattleAttributeUtils.opening(battle), unit.opening());
            assertEquals(powers.score(panel), wars.info(role).lineup().members().getFirst().power());
        }
        var committed = readBattle(role);
        jdbc.update("UPDATE game_goddess_training SET skill_level=1,soul_count=0,wash_level=0 WHERE role_id=?", role);
        assertEquals(committed, readBattle(role));
    }

    /** 在已匹配的对手侧重新报名，检查抽取、点亮和重置均只能影响下一次提交。 */
    private void verifyAstrolabeSnapshot(String role, String guild) {
        var lineup = wars.info(role).lineup();
        var slot = lineup.slots().getFirst();
        String token = "Bearer " + sessions.issue(role).accessToken();
        jdbc.update("INSERT INTO game_lineup_slot(role_id,position,hero_id) VALUES (?,2,?)", role, slot.heroId());
        jdbc.update("""
                INSERT INTO game_inventory(role_id,item_id,quantity,instance_id)
                VALUES (?,908001,50,?),(?,908002,10,?),(?,908004,20,?)
                """, role, id(), role, id(), role, id());
        astrolabe.status(token);
        jdbc.update("UPDATE game_hero_astrolabe SET max_star=29 WHERE role_id=?", role);
        long revision = save(role, id(), guild, lineup.revision(), 1, slot);
        var original = readBattle(role);
        var raw = new HashMap<>(original.units().getFirst().attributes());
        for (int i = 0; i < 5; i++) {
            astrolabe.drawElement(token, id());
            assertEquals(original, readBattle(role));
        }
        astrolabe.activate(token, id());
        astrolabe.light(token, id(), 1, 0);
        astrolabe.light(token, id(), 2, 0);
        assertEquals(original, readBattle(role));

        revision = save(role, id(), guild, revision, 1, slot);
        var lit = readBattle(role);
        raw.merge(223, 20000L, Long::sum);
        raw.merge(220, 1000L, Long::sum);
        raw.merge(101, 30L, Long::sum);
        assertEquals(raw, lit.units().getFirst().attributes());
        assertEquals(HeroBattleAttributeUtils.opening(raw), lit.units().getFirst().opening());
        astrolabe.light(token, id(), 3, 11);
        assertEquals(lit, readBattle(role));

        save(role, id(), guild, revision, 1, slot);
        var skilled = readBattle(role);
        var trained = heroes.find(role, slot.heroId()).orElseThrow().panelStats().power();
        assertEquals(500L, skilled.units().getFirst().attributes().get(120));
        assertEquals(trained.longValue(), wars.info(role).lineup().members().getFirst().power());
        astrolabe.reset(token, id());
        assertNotEquals(trained, heroes.find(role, slot.heroId()).orElseThrow().panelStats().power());
        assertEquals(skilled, readBattle(role));
        assertEquals(trained.longValue(), wars.info(role).lineup().members().getFirst().power());
    }

    /** 两槽各装静态和开场技能。只有重新提交防守队才允许变化。 */
    private void verifyTalentSnapshot(String role, String guild) {
        var lineup = wars.info(role).lineup();
        var slot = lineup.slots().getFirst();
        var hero = slot.heroId();
        var token = "Bearer " + sessions.issue(role).accessToken();
        jdbc.update("UPDATE game_hero SET star=11 WHERE id=?", hero);
        jdbc.update("UPDATE game_role SET diamonds=1000 WHERE id=?", role);
        jdbc.update("""
                INSERT INTO game_inventory(role_id,item_id,quantity,instance_id)
                VALUES (?,920001,4,?),(?,920049,4,?),(?,901401,20000,?)
                """, role, id(), role, id(), role, id());
        long version = save(role, id(), guild, lineup.revision(), 1, slot);
        var before = readBattle(role);
        talents.learn(token, id(), hero, 1, 150010001);
        talents.learn(token, id(), hero, 2, 150490001);
        assertEquals(before, readBattle(role));

        version = save(role, id(), guild, version, 1, slot);
        var trained = readBattle(role);
        var unit = trained.units().getFirst();
        assertNotEquals(before.units().getFirst().attributes(), unit.attributes());
        assertTrue(unit.skills().stream().anyMatch(skill -> skill.skillId() == 150490001 && skill.level() == 1));
        talents.upgrade(token, id(), hero, 1);
        talents.upgrade(token, id(), hero, 2);
        assertEquals(trained, readBattle(role));
        talents.forget(token, id(), hero, 2);
        talents.forget(token, id(), hero, 1);
        assertEquals(trained, readBattle(role));

        save(role, id(), guild, version, 1, slot);
        var cleared = readBattle(role).units().getFirst();
        assertEquals(before.units().getFirst().attributes(), cleared.attributes());
        assertEquals(before.units().getFirst().skills(), cleared.skills());
    }

    /** 通过实际战斗入口验签并读取保存时的快照。 */
    private GuildWarLineupService.BattleFormation readBattle(String role) {
        return jdbc.queryForObject("""
                SELECT battle_json,battle_hash FROM game_guild_war_lineup WHERE role_id=? AND start_at=?
                """, (row, index) -> lineups.battleFormation(row.getString(1), row.getString(2)), role, ROUND);
    }

    /** 为同一事务同时提交的结果保留服务端版本或实际业务拒绝原因。 */
    private static String concurrentOutcome(LongSupplier operation) {
        try {
            return Long.toString(operation.getAsLong());
        } catch (ResponseStatusException failure) {
            return failure.getReason();
        }
    }

    /** 校验业务拒绝，避免把并发冲突或鉴权拒绝当成成功。 */
    private static void assertFailure(String reason, LongSupplier operation) {
        assertEquals(reason, assertThrows(ResponseStatusException.class, operation::getAsLong).getReason());
    }

    /** 保存测试角色在起源阵型的一个真实英雄。 */
    private long save(String role, String request, String guild, long revision, int road, Slot slot) {
        return lineups.saveFormation(role, request, guild, ROUND, revision, road, 1, List.of(slot));
    }

    /** 调整测试角色已提交的队伍到目标路和排序位置。 */
    private long adjust(String role, String guild, long revision, String target, int road, int sort) {
        return lineups.adjust(role, id(), guild, ROUND, revision, target, road, sort);
    }

    /** 从真实持久队伍读取冻结战斗数据。 */
    private String storedBattle(String role) {
        return jdbc.queryForObject("SELECT battle_json FROM game_guild_war_lineup WHERE role_id=? AND start_at=?",
                String.class, role, ROUND);
    }

    /** 创建一个真实本地角色，加上等级和近期活动以进入公会战。 */
    private String player(String server) {
        String role = login.login("war_team_" + id().substring(0, 8), server).role().id();
        jdbc.update("UPDATE game_role SET role_level=80,current_main_power=100,last_active_at_seconds=? WHERE id=?",
                ROUND - 60, role);
        return role;
    }

    /** 创建本次匹配的公会并登记当前会长。 */
    private String guild(String server, String leader, String name) {
        String guild = id();
        jdbc.update("""
                INSERT INTO game_guild(id,server_id,name,name_key,description,leader_role_id,created_at_seconds)
                VALUES (?,?,?,?,?,?,?)
                """, guild, server, name, name, "", leader, ROUND - 300);
        join(guild, leader, false);
        return guild;
    }

    /** 保存夹具的会籍和副会长状态，用实际匹配资格判断。 */
    private void join(String guild, String role, boolean deputy) {
        jdbc.update("INSERT INTO game_guild_member(role_id,guild_id,joined_at_seconds,deputy) VALUES (?,?,?,?)",
                role, guild, ROUND - 90, deputy);
    }

    /** 为夹具公会补齐近期活跃人数，使匹配走正式活跃规则。 */
    private void addPlayers(String server, String guild, int count) {
        for (int index = 0; index < count; index++) {
            join(guild, player(server), false);
        }
    }

    /** 生成默认原模板的普通格测试英雄。 */
    private Slot hero(String role, int level) {
        return hero(role, level, 10105008, 2);
    }

    /** 生成指定原模板和站位的真实英雄，允许验证第九位的资格和属性。 */
    private Slot hero(String role, int level, int templateId, int position) {
        String hero = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,?,?,5,0)",
                hero, role, templateId, level);
        return new Slot(position, hero);
    }

    /** 使用与真实协议一致的持久角色或请求 UUID 格式。 */
    private static String id() {
        return UUID.randomUUID().toString();
    }
}
