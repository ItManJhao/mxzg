/** 以生效表遍历守军，验证锁队镜像、临时增益和真实标准战报。全部使用内存输入。 */
package com.funsgamex.mxzg.shelter;

import com.funsgamex.mxzg.hero.HeroEquipmentRepository;
import com.funsgamex.mxzg.hero.HeroEvolutionRules;
import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.hero.HeroPanelRules;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.hero.HeroSkillPanelRules;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;

class ShelterCombatTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final HeroEvolutionRules EVOLUTION = new HeroEvolutionRules(MAPPER);
    private static final HeroGrowthRules GROWTH = new HeroGrowthRules(MAPPER);
    private static final HeroSkillPanelRules SKILLS = new HeroSkillPanelRules(MAPPER);
    private static final HeroPanelRules PANEL = new HeroPanelRules(MAPPER);
    private static final ShelterCombat COMBAT = new ShelterCombat(
            new HeroLineupBattleService(null, MAPPER), EVOLUTION);

    private static HeroProfile player(int template, int level, int star, HeroEvolutionRules.Skill... skills) {
        int stage = GROWTH.npcStage(level);
        var hero = new HeroProfile("9007199254740993", template, level, star, false, false, stage,
                GROWTH.stats(template, star, level, stage), null, null, new HeroEvolutionRules.State(0, 0, null),
                null, Map.of(), List.of());
        return hero.withLoadout(new HeroEquipmentRepository.State(List.of()), new HeroProfile.Gems(List.of()),
                Map.of(), Map.of(), Map.of(), Map.of(), Map.of(), Map.of(), null, PANEL, SKILLS, EVOLUTION, List.of(skills));
    }

    private static ShelterCombat.Fighter reload(ShelterCombat.Fighter fighter) {
        return MAPPER.readValue(MAPPER.writeValueAsBytes(fighter), ShelterCombat.Fighter.class);
    }

    @Test
    void configuredGuardsUseBaseAttackAndHealthBeforeSkillBonuses() {
        var hero = COMBAT.freeze(player(10105008, 100, 5));
        var guards = MAPPER.readTree(getClass().getResourceAsStream("/gameplay/shelter-rules.json")).path("guards");
        assertEquals(1000, guards.size());
        for (var row : guards) {
            int floor = row.path("floor").asInt();
            int index = row.path("bossIndex").asInt();
            int template = row.path("templateId").asInt();
            int level = row.path("level").asInt();
            int star = row.path("star").asInt();
            int stage = GROWTH.npcStage(level);
            long factor = row.path("multiplier").asLong();
            var base = GROWTH.stats(template, star, level, stage);
            var expected = new HashMap<Integer, Long>();
            expected.put(220, base.atk() * factor / 10000);
            expected.put(223, base.hp() * factor / 10000);
            expected.put(224, (long) base.def());
            expected.put(101, (long) base.spd());
            SKILLS.contribute(template, star, stage, (key, value) -> expected.merge(key, value, Math::addExact));
            var boss = COMBAT.guard(MAPPER.treeToValue(row, ShelterRules.Guard.class));
            assertEquals(row.path("power").asLong(), boss.power());
            assertEquals(6, boss.unit().position());
            assertEquals(10000, boss.hpRate());
            expected.forEach((key, value) -> assertEquals(value, boss.unit().attributes().get(key), row::toString));
            if (floor == 1 || floor == 100 || floor == 101 || floor == 200) {
                var result = COMBAT.fight(floor, index, hero, reload(boss), Map.of(), new Random(index));
                var replay = result.replay();
                assertEquals("shelter:" + floor + ":" + index, replay.getScenario());
                assertEquals(0, replay.getGoddessesCount());
                assertEquals(2, replay.getUnitsCount());
                assertEquals(1, replay.getUnits(0).getPosition());
                assertEquals(6, replay.getUnits(1).getPosition());
                assertEquals(result.hero().hp(), replay.getUnits(0).getFinalHp());
                assertEquals(result.boss().hp(), replay.getUnits(1).getFinalHp());
                assertTrue(replay.getRounds() <= 15);
            }
        }
    }

    @Test
    void rematchCarriesBothFinalHealthValuesAndRestartsAtRoundOne() {
        var buffs = Map.of(102, 50L, 201, 50L, 207, 50L, 270, 50L, 291, 50L, 202, 50L);
        var hero = COMBAT.freeze(player(10505015, 80, 5));
        var row = MAPPER.readTree(getClass().getResourceAsStream("/gameplay/shelter-rules.json")).path("guards").path(21);
        var boss = COMBAT.guard(MAPPER.treeToValue(row, ShelterRules.Guard.class));
        var first = COMBAT.fight(5, 2, hero, boss, buffs, new Random(12));
        assertEquals(15, first.replay().getRounds());
        assertEquals(hero.hp(), first.replay().getUnits(0).getInitialHp());
        assertTrue(first.hero().maxHp() > hero.maxHp());
        assertFalse(first.won());
        assertTrue(first.hero().hp() > 0 && first.hero().hp() < hero.hp());
        assertTrue(first.boss().hp() > 0 && first.boss().hp() < boss.hp());
        var next = COMBAT.fight(5, 2, reload(first.hero()), reload(first.boss()), buffs, new Random(13));
        for (int index : List.of(0, 1)) {
            var before = first.replay().getUnits(index);
            var after = next.replay().getUnits(index);
            assertEquals(before.getFinalHp(), after.getInitialHp());
            assertEquals(before.getMaxHp(), after.getMaxHp());
        }
        assertEquals(0, next.hero().hp());
        assertThrows(IllegalArgumentException.class,
                () -> COMBAT.fight(5, 2, next.hero(), next.boss(), buffs, new Random(14)));
    }

    @Test
    void roundBuffsAreDerivedFromFrozenInputAndNeverHealOrRevive() {
        var profile = player(10105008, 100, 5);
        var hero = COMBAT.freeze(profile);
        assertEquals(profile.id(), hero.heroId());
        assertEquals((long) profile.panelStats().power(), hero.power());
        assertEquals(hero, reload(hero));
        var buffs = Map.of(102, 50L, 201, 50L, 207, 50L, 270, 50L, 291, 50L, 202, 50L);
        var wounded = hero.withHp(1);
        assertEquals(1, wounded.hpRate());
        var row = MAPPER.readTree(getClass().getResourceAsStream("/gameplay/shelter-rules.json")).path("guards").path(0);
        var boss = COMBAT.guard(MAPPER.treeToValue(row, ShelterRules.Guard.class));
        var result = COMBAT.fight(1, 1, reload(wounded), boss, buffs, new Random(12));
        assertEquals(hero.unit(), result.hero().unit());
        assertEquals(wounded.hp(), result.replay().getUnits(0).getInitialHp());
        assertTrue(result.hero().maxHp() > hero.maxHp());
        assertEquals(result.hero().maxHp(), result.replay().getUnits(0).getMaxHp());
        assertEquals(boss.maxHp(), result.replay().getUnits(1).getMaxHp());
    }
}
