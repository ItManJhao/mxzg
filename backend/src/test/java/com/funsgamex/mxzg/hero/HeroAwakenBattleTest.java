/** 觉醒改选前后的独立实战，覆盖三条玩法冻结输入、历史战报和减伤上限。 */
package com.funsgamex.mxzg.hero;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.ConfiguredEnemy;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Unit;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:hero_awaken;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
class HeroAwakenBattleTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private HeroAwakenService awaken;
    @Autowired private HeroRepository heroes;
    @Autowired private HeroBattleInputService inputs;
    @Autowired private HeroLineupBattleService battles;
    @Autowired private HeroEvolutionRules evolution;
    @Autowired private HeroBattleElementRules elements;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapper;

    /** 三种玩法均按各自真实入口取冻结单位，经持久化同款 JSON 往返后再开战。 */
    @Test
    void preservesFrozenTeamsAcrossReselection() throws IOException {
        var entry = login.login("awfight_" + id().substring(0, 12), "local-1");
        String role = entry.role().id();
        String token = "Bearer " + entry.session().accessToken();
        String hero = id();
        jdbc.update("UPDATE game_role SET role_level=130, diamonds=10000 WHERE id=?", role);
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105008,310,14,6)",
                hero, role);
        jdbc.update("INSERT INTO game_lineup_slot(role_id, position, hero_id) VALUES (?,2,?)", role, hero);
        awaken.select(token, id(), hero, 0, List.of(8, 9), 0L);
        var input = inputs.current(token);
        var guild = battles.freezeGuildWarFormation(input);
        var dream = battles.freezeDreamlandFormation(input);
        var moon = battles.shelterHero(heroes.find(role, hero).orElseThrow(), evolution);
        String guildJson = mapper.writeValueAsString(guild);
        String dreamJson = mapper.writeValueAsString(dream);
        String moonJson = mapper.writeValueAsString(moon);
        byte[] history = fight(guild, guild);

        awaken.select(token, id(), hero, 1, List.of(0, 2), 1000L);
        var live = inputs.current(token);
        var savedGuild = List.of(mapper.readValue(guildJson, Unit[].class));
        var savedDream = List.of(mapper.readValue(dreamJson, Unit[].class));
        var savedMoon = mapper.readValue(moonJson, Unit.class);
        assertEquals(guild, savedGuild);
        assertEquals(dream, savedDream);
        assertEquals(moon, savedMoon);
        var currentGuild = battles.freezeGuildWarFormation(live);
        compare(savedGuild.getFirst(), currentGuild.getFirst());
        compare(savedDream.getFirst(), battles.freezeDreamlandFormation(live).getFirst());
        var currentMoon = battles.shelterHero(heroes.find(role, hero).orElseThrow(), evolution);
        compare(savedMoon, currentMoon);
        assertArrayEquals(history, fight(savedGuild, savedGuild));
        assertFalse(java.util.Arrays.equals(history, fight(currentGuild, savedGuild)));

        try (var file = getClass().getResourceAsStream("/gameplay/dreamland-rules.json")) {
            var enemies = mapper.readTree(file).path("stages").get(0).path("enemies");
            var stage = List.of(mapper.treeToValue(enemies, ConfiguredEnemy[].class));
            var battle = battles.dreamland(1, savedDream, stage, Map.of(), Map.of(), 0, 0, rate -> rate > 0.5D);
            assertEquals(savedDream.getFirst().opening().maxHp(), battle.report().initial().stream()
                    .filter(unit -> unit.faction() == 1).findFirst().orElseThrow().opening().maxHp());
            assertFalse(battle.report().damages().isEmpty());
        }
        try (var file = getClass().getResourceAsStream("/gameplay/shelter-rules.json")) {
            var row = mapper.readTree(file).path("guards").get(0);
            var guard = battles.shelterGuard(1, row.path("templateId").asInt(),
                    row.path("level").asInt(), row.path("star").asInt());
            var battle = battles.shelter(1, 1, savedMoon, guard, Map.of(), Map.of(), new Random(42));
            var replay = HeroBattleReplayProtocolUtils.encode(battle.report());
            assertEquals(savedMoon.opening().maxHp(), replay.getUnits(0).getMaxHp());
            assertTrue(replay.getUnits(0).getTotalDamage() > 0);
        }
        long reduction = savedMoon.attributes().get(291) - currentMoon.attributes().getOrDefault(291, 0L);
        assertEquals(-9500, ordinaryDamage(reduction));
        assertEquals(-3000, ordinaryDamage(7000));
        assertEquals(-2500, ordinaryDamage(7000 + reduction));
        assertEquals(-2500, ordinaryDamage(7500 + reduction));
    }

    /** 冻结队保留生命、减伤，新开队改用攻击；没有双加或回填。 */
    private static void compare(Unit saved, Unit current) {
        assertTrue(saved.opening().maxHp() > current.opening().maxHp());
        assertTrue(saved.opening().attack() < current.opening().attack());
        assertEquals(500L, saved.attributes().get(291) - current.attributes().getOrDefault(291, 0L));
    }

    /** 同一随机种子下，旧公会战双方的逐事件战报必须逐字节等价。 */
    private byte[] fight(List<Unit> team, List<Unit> enemy) {
        var result = battles.guildWar("guild-war:00000000-0000-4000-8000-000000000001",
                team, enemy, Map.of(), Map.of(), 42L);
        assertFalse(result.damages().isEmpty());
        return HeroBattleReplayProtocolUtils.encode(result).toByteArray();
    }

    /** 只改变减伤，控制同系命中、不暴击、不格挡，沿用真实普通伤害链。 */
    private long ordinaryDamage(long rate) {
        var damage = new HeroBattleDamageAction(elements, chance -> chance > 0.5D);
        var attacker = new HeroBattleAttributeState(Map.of(220, 10000L));
        var defender = new HeroBattleAttributeState(Map.of(150, 500L, 291, rate));
        var request = new HeroBattleDamageAction.Request(attacker, defender, 1, 1, 1, 10000,
                false, 0, false, false, false, 281, Set.of());
        return damage.execute(List.of(request)).getFirst().damage();
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
