/** 验证角色锁下圣龙进场边界、队伍独立评分与战前冻结，不修改英雄面板。 */
package com.funsgamex.mxzg.hero;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:hero_dragon_teams;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
class HeroDragonParticipationTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private HeroBattleInputService inputs;
    @Autowired private HeroMainPowerService powers;
    @Autowired private HeroPowerRules scores;
    @Autowired private HeroLineupBattleService battles;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private HeroOccupancy occupancy;
    @Autowired private HeroRepository heroes;
    @Autowired private HeroMaterialService materials;
    @Autowired private HeroGrowthRules growth;
    @Autowired private HeroEvolutionRules evolution;
    @Autowired private TransactionTemplate tx;
    @Autowired private ObjectMapper mapper;

    /** 无记录或未开放不进场，挂机永远排除，满级与装备加成只记一次。 */
    @Test
    void dragonIsScoredOnceAndNotInIdleOrHeroPanel() {
        var entry = login.login("drteam_" + id().substring(0, 12), "local-1");
        String role = entry.role().id();
        String token = "Bearer " + entry.session().accessToken();
        String hero = id();
        jdbc.update("UPDATE game_role SET role_level=85 WHERE id=?", role);
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105008,100,5,0)",
                hero, role);
        jdbc.update("INSERT INTO game_lineup_slot(role_id,position,hero_id) VALUES (?,2,?)", role, hero);
        var original = inputs.current(token);
        var before = powers.current(token);
        assertNull(original.dragon());
        jdbc.update("INSERT INTO game_dragon(role_id) VALUES (?)", role);
        jdbc.update("UPDATE game_role SET role_level=84 WHERE id=?", role);
        assertNull(inputs.current(token).dragon());
        jdbc.update("UPDATE game_role SET role_level=85 WHERE id=?", role);
        assertEquals(List.of(0, 0, 0, 0), inputs.current(token).dragon().slotSkills());
        jdbc.update("UPDATE game_dragon SET level_index=217, relic_1=2011001, relic_4=2013010 WHERE role_id=?", role);
        var input = inputs.current(token);
        assertNull(inputs.currentForIdle(token).dragon());
        var dragon = input.dragon();
        assertEquals(List.of(400010001, 0, 0, 400100001), dragon.slotSkills());
        assertEquals(List.of(1, 0, 0, 3), dragon.slotSkillLevels());
        assertEquals(original.units().getFirst().attributes(), input.units().getFirst().attributes());
        int added = scores.score(dragon.attributes());
        assertTrue(added > 0);
        int expected = Math.addExact(before.total(), added);
        assertEquals(before.heroes(), powers.current(token).heroes());
        assertEquals(expected, powers.current(token).total());
        assertEquals(expected, powers.readCurrentForRole(role));
        assertEquals(expected, powers.previewDraft(token, id(), List.of(hero)).power());
        assertEquals(0, powers.previewDraft(token, id(), List.of()).power());

        String saved = mapper.writeValueAsString(dragon);
        jdbc.update("UPDATE game_dragon SET relic_1=2012001 WHERE role_id=?", role);
        var restored = mapper.readValue(saved, HeroBattleDragon.class);
        assertNotEquals(restored, inputs.current(token).dragon());
        var live = inputs.current(token);
        var preview = battles.preview(token, 1, chance -> chance > 0.5D);
        assertEquals(List.of(live.dragon()), preview.battle().dragons().stream()
                .map(HeroBattleChapterScenario.DragonParticipation::dragon).toList());
        var defense = battles.freezeTrialDefense(input, List.of());
        var trial = battles.trial("trial:1:1", live, defense, Map.of(), 15, chance -> chance > 0.5D, restored);
        var plunder = battles.worldBossPlunder("world-boss-plunder:1", live, defense, chance -> chance > 0.5D, restored);
        for (var battle : List.of(trial, plunder.battle())) {
            assertEquals(List.of(live.dragon(), restored), battle.dragons().stream()
                    .map(HeroBattleChapterScenario.DragonParticipation::dragon).toList());
        }
        var units = battles.freezeGuildWarFormation(input);
        var result = battles.guildWar("guild-war:00000000-0000-4000-8000-000000000001",
                units, units, Map.of(), Map.of(), null, null, 42L, restored, restored);
        var replay = HeroBattleReplayProtocolUtils.encode(result);
        assertEquals(2, replay.getDragonsCount());
        assertEquals(21, replay.getDragons(0).getUnitId());
        assertEquals(22, replay.getDragons(1).getUnitId());
        assertEquals(restored.slotSkillLevels(), replay.getDragons(0).getSlotSkillLevelsList());
        assertEquals(0, HeroBattleReplayProtocolUtils.encode(battles.guildWar(
                "guild-war:00000000-0000-4000-8000-000000000001", units, units, Map.of(), Map.of(), 42L))
                .getDragonsCount());
    }

    /** 持久阵位跨日保留，试炼生命和月神冻结队在到期秒精确释放。 */
    @Test
    void materialChecksOwnSlotsAndOnlyActiveFrozenHeroes() {
        var role = login.login("drbusy_" + id().substring(0, 12), "local-1").role().id();
        String hero = id();
        var ids = List.of(id(), hero);
        long now = 1_700_000_000L;
        long midnight = 1_700_064_000L;
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105008,30,5,1)",
                hero, role);
        jdbc.update("INSERT INTO game_lineup_slot(role_id,position,hero_id) VALUES (?,2,?)", role, hero);
        assertOccupied(role, ids, now);
        jdbc.update("DELETE FROM game_lineup_slot WHERE role_id=? AND hero_id=?", role, hero);
        var slots = List.of(Map.of("position", 2, "heroId", hero));
        jdbc.update("INSERT INTO game_dreamland(role_id,wake_at,progress_json) VALUES (?,0,?)",
                role, mapper.writeValueAsString(Map.of("version", 1, "startFloor", 1, "highestFloor", 0,
                        "todayHighestFloor", 0, "todayRewardFloor", 0, "challengeCount", 0, "resetAt", now - 1,
                        "formationId", 1, "slots", slots, "claimedMilestone", 0)));
        assertOccupied(role, ids, now);
        jdbc.update("DELETE FROM game_dreamland WHERE role_id=?", role);
        var health = Map.of(hero, Map.of("heroId", hero, "hp", 1, "maxHp", 2));
        jdbc.update("INSERT INTO game_trial(role_id,progress_json) VALUES (?,?)", role,
                mapper.writeValueAsString(Map.of("resetAt", midnight, "heroHealth", health)));
        assertOccupied(role, ids, now);
        occupancy.requireConsumable(role, ids, midnight);
        jdbc.update("INSERT INTO game_shelter_round VALUES ('local-1',?,?,?)", now, now, now + 172800);
        var frozen = battles.shelterHero(heroes.find(role, hero).orElseThrow(), evolution);
        String team = mapper.writeValueAsString(List.of(Map.of("heroId", hero, "unit", frozen, "hp", 1,
                "maxHp", frozen.opening().maxHp(), "power", 100, "uses", Map.of())));
        jdbc.update("""
                INSERT INTO game_shelter_progress(role_id,server_id,max_cleared_floor,max_cleared_at_seconds,
                    current_round_id,start_floor,current_floor,revision,win_times,team_locked,team_json,bosses_json,
                    grids_json,misses_json,buffs_json,shop_json,claimed_json,earnings_json)
                VALUES (?,'local-1',0,0,?,1,1,1,0,TRUE,?,'[]','[]','[]','[]','[]','[]','[]')
                """, role, now, team);
        assertOccupied(role, ids, now + 172799);
        occupancy.requireConsumable(role, ids, now + 172800);
    }

    /** 批处理中途材料失效时，装备与前面的英雄一起回滚；返还清单本身不重复发放。 */
    @Test
    void returnsOnlyInvestedResourcesAndRollsBackMissingMaterial() {
        String role = login.login("drfood_" + id().substring(0, 12), "local-1").role().id();
        String hero = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105008,30,5,1)",
                hero, role);
        jdbc.update("INSERT INTO game_equipment(id,role_id,template_id,slot,soul_level,hero_id,equipped)"
                + " VALUES (?,?,1001001,1,0,?,TRUE)", id(), role, hero);
        var material = heroes.find(role, hero).orElseThrow();
        assertThrows(ResponseStatusException.class, () -> tx.executeWithoutResult(status ->
                materials.consumeWithRefund(role, List.of(material, material))));
        assertTrue(heroes.find(role, hero).isPresent());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM game_equipment WHERE hero_id=?", Integer.class, hero));
        var costs = growth.costBetween(1, 30);
        var stage = growth.stageRequirement(0);
        var refunds = tx.execute(status -> materials.consumeWithRefund(role, List.of(material)));
        assertEquals(Map.of(900001, costs.gold() + stage.gold(), 900101, costs.experience(), 900102, stage.stone()),
                refunds);
        assertTrue(heroes.find(role, hero).isEmpty());
        assertEquals(1L, jdbc.queryForObject("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=1001001",
                Long.class, role));
    }

    private void assertOccupied(String role, List<String> ids, long now) {
        var error = assertThrows(ResponseStatusException.class, () -> occupancy.requireConsumable(role, ids, now));
        assertEquals("DRAGON_HERO_OCCUPIED", error.getReason());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
