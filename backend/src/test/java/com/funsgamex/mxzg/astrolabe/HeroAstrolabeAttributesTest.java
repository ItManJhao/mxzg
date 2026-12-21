/**
 * 隔离角色以同职业的火、水英雄核对星盘属性、面板、入场和持久主战力。
 * 夹具只准备旧号纪录和材料，抽取、开盘、点亮与重置走正式服务事务。
 */
package com.funsgamex.mxzg.astrolabe;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.HeroBattleAttributeUtils;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroEquipmentRepository;
import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.hero.HeroPanelRules;
import com.funsgamex.mxzg.hero.HeroRepository;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.event.RecordApplicationEvents;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:hero_astrolabe;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
@RecordApplicationEvents
class HeroAstrolabeAttributesTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private HeroAstrolabeService astrolabe;
    @Autowired private HeroRepository heroes;
    @Autowired private HeroBattleInputService battles;
    @Autowired private HeroMainPowerService powers;
    @Autowired private HeroPanelRules panels;
    @Autowired private JdbcTemplate jdbc;

    /** 满盘技能全选火系，水系只得元素和全体属性。重置后两人只保留元素属性。 */
    @Test
    void combinesElementAndGlobalBonusesOnceInRosterBattleAndPower() {
        var entered = login.login("astro_attr_" + id().substring(0, 8), "local-1");
        String role = entered.role().id();
        String token = "Bearer " + entered.session().accessToken();
        String fire = id();
        String water = id();
        jdbc.update("UPDATE game_role SET role_level=30 WHERE id=?", role);
        jdbc.update("""
                INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage)
                VALUES (?,?,10105008,1,5,0),(?,?,10205020,1,5,0)
                """, fire, role, water, role);
        jdbc.update("INSERT INTO game_lineup_slot(role_id,position,hero_id) VALUES (?,2,?)", role, fire);
        astrolabe.status(token);
        jdbc.update("UPDATE game_hero_astrolabe SET max_star=91 WHERE role_id=?", role);
        credit(role, 908001, 50);
        credit(role, 908002, 120);
        credit(role, 908003, 30);
        credit(role, 908004, 20);
        var before = battles.current(token).units().getFirst();
        var waterBase = heroes.find(role, water).orElseThrow();
        var element = Map.of(223, 10000L, 220, 500L, 101, 30L);
        astrolabe.drawElement(token, id());
        assertEquals(waterBase, heroes.find(role, water).orElseThrow());
        assertFalse(waterBase.panelStats().includedSources().contains("astrolabe"));
        int drawn = assertFire(role, token, before, element, element);
        assertTrue(drawn > before.hero().panelStats().power());

        for (int i = 1; i < 5; i++) {
            astrolabe.drawElement(token, id());
        }
        astrolabe.activate(token, id());
        for (int node = 1; node <= 30; node++) {
            int skill = switch (node) {
                case 3, 12, 15, 18, 27, 30 -> 11;
                case 6, 21 -> 1;
                case 9, 24 -> 6;
                default -> 0;
            };
            astrolabe.light(token, id(), node, skill);
        }
        var common = Map.of(223, 20000L, 220, 1000L, 101, 30L, 201, 2700L, 102, 2700L);
        var waterFull = heroes.find(role, water).orElseThrow();
        assertEquals(common, waterFull.growthAttributes());
        assertEquals(plus(waterBase.panelStats().rawAttributes(), common), waterFull.panelStats().rawAttributes());
        assertTrue(heroes.list(role).contains(waterFull));

        // 6 个 5% 先相加。基础 574/117/45/114 在 30% 下分别增加 172/35/13/34。
        assertEquals(new HeroGrowthRules.Stats(574, 117, 45, 114), before.hero().baseStats());
        var fireBonus = plus(common, Map.of(120, 3000L, 207, 1400L, 222, 2400L));
        var rawBonus = plus(fireBonus, Map.of(223, 172L, 220, 35L, 224, 13L, 101, 34L));
        assertTrue(assertFire(role, token, before, fireBonus, rawBonus) > drawn);

        astrolabe.reset(token, id());
        assertEquals(drawn, assertFire(role, token, before, element, element));
        assertEquals(element, heroes.find(role, water).orElseThrow().growthAttributes());
    }

    /** 五星套装和星盘各自折算，生命按 2 + 145 增加，不能合算成 148。 */
    @Test
    void truncatesJewelsAndAstrolabeSeparatelyEvenAfterFreezing() {
        var entered = login.login("astro_gem_" + id().substring(0, 8), "local-1");
        var role = entered.role().id();
        var token = "Bearer " + entered.session().accessToken();
        var fire = id();
        jdbc.update("UPDATE game_role SET role_level=30 WHERE id=?", role);
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105008,1,9,0)",
                fire, role);
        jdbc.update("INSERT INTO game_lineup_slot(role_id,position,hero_id) VALUES (?,2,?)", role, fire);
        for (int slot = 1; slot <= 3; slot++) {
            jdbc.update("INSERT INTO game_hero_jewel(id,role_id,hero_id,slot,template_id) VALUES (?,?,?,?,?)",
                    id(), role, fire, slot, 1001005 + slot * 10000);
        }
        astrolabe.status(token);
        jdbc.update("UPDATE game_hero_astrolabe SET max_star=29 WHERE role_id=?", role);
        credit(role, 908001, 50);
        credit(role, 908002, 10);
        var before = battles.current(token).units().getFirst();
        assertEquals(new HeroGrowthRules.Stats(2905, 449, 45, 114), before.hero().baseStats());
        assertEquals(10L, before.hero().growthAttributes().get(120));
        for (int draw = 0; draw < 5; draw++) {
            astrolabe.drawElement(token, id());
        }
        astrolabe.activate(token, id());
        astrolabe.light(token, id(), 1, 0);
        astrolabe.light(token, id(), 2, 0);
        astrolabe.light(token, id(), 3, 11);
        var after = battles.current(token).units().getFirst();
        var hero = after.hero();
        assertEquals(510L, hero.growthAttributes().get(120));
        var delta = Map.of(223, 20145L, 220, 1022L, 224, 2L, 101, 35L, 120, 500L);
        assertEquals(plus(before.hero().panelStats().rawAttributes(), delta), hero.panelStats().rawAttributes());
        assertEquals(plus(before.attributes(), delta), after.attributes());
        assertEquals(hero.panelStats().rawAttributes(), battles.dreamlandAssistPanel(hero).panelStats().rawAttributes());
    }

    /** 使用超过五万的合计万分比，验证攻速防封顶而生命保持原比例，面板与普通战斗同值。 */
    @Test
    void capsAttackButNotHealthAfterAddingRates() {
        var panel = panels.calculate(new HeroGrowthRules.Stats(123, 123, 123, 123),
                new HeroEquipmentRepository.State(List.of()), add -> {
                    for (int key : List.of(201, 102, 202, 204)) {
                        add.accept(key, 49900L);
                        add.accept(key, 300L);
                    }
                });
        assertEquals(new HeroPanelRules.Values(740, 738, 738, 738), panel.values());
        assertEquals(new HeroBattleAttributeUtils.Opening(740, 740, 738, 738, 738),
                HeroBattleAttributeUtils.opening(panel.rawAttributes()));
    }

    /** 从无星盘的基线分别推导每份预期，避免面板与战斗同时重复叠加而相互抵消。 */
    private int assertFire(String role, String token, HeroBattleInputService.Unit before,
                           Map<Integer, Long> growth, Map<Integer, Long> rawBonus) {
        var fire = heroes.find(role, before.hero().id()).orElseThrow();
        assertTrue(heroes.list(role).contains(fire));
        assertEquals(1, fire.panelStats().includedSources().stream().filter("astrolabe"::equals).count());
        assertEquals(growth, fire.growthAttributes());
        var panelRaw = plus(before.hero().panelStats().rawAttributes(), rawBonus);
        assertEquals(panelRaw, fire.panelStats().rawAttributes());
        var panel = HeroBattleAttributeUtils.opening(panelRaw);
        assertEquals(new HeroPanelRules.Values(panel.hp(), panel.attack(), panel.defense(), panel.speed()),
                fire.panelStats().values());
        var expected = plus(before.attributes(), rawBonus);
        var unit = battles.current(token).units().getFirst();
        assertEquals(fire, unit.hero());
        assertEquals(expected, unit.attributes());
        assertEquals(HeroBattleAttributeUtils.opening(expected), unit.opening());
        assertEquals(unit.opening().attack(), unit.newAttributeState().get(220));
        assertEquals(expected, battles.currentForIdle(token).units().getFirst().attributes());
        int score = powers.current(token).total();
        assertEquals(score, jdbc.queryForObject("SELECT current_main_power FROM game_role WHERE id=?",
                Integer.class, role));
        return score;
    }

    private static Map<Integer, Long> plus(Map<Integer, Long> source, Map<Integer, Long> bonus) {
        var result = new HashMap<>(source);
        bonus.forEach((key, value) -> result.merge(key, value, Long::sum));
        return result;
    }

    private void credit(String role, int item, int count) {
        jdbc.update("INSERT INTO game_inventory(role_id,item_id,quantity,instance_id) VALUES (?,?,?,?)",
                role, item, count, id());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
