/**
 * 共用战斗动作的多档回归。使用真实配置结算，并对脱离编号的最小动作树逐字段注入反例。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroBattleTargetUtils.Plan;
import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;

class BattleCommonEffectsTest extends HeroBattleProphetFixture {
    /** 双监听共用一个动作，普攻与主动各自触发一次，不能因为复用动作重复施放。 */
    @ParameterizedTest
    @CsvSource({"4,1200,2000", "5,1500,2500", "6,1800,2500"})
    void bothAttackTypesUseTheirOwnListener(int level, int attack, int critical) {
        var m = team(unit(1, 10205020, new Skill(102050204, level)));
        m.round(1);
        for (int event : List.of(172, 173)) {
            m.battle.signal(event, 1, 1);
            assertEquals(attack, RULES.controlAttribute(m.only(1, 2204300 + level).spec().id()).amount());
            assertEquals(critical, RULES.controlAttribute(m.only(1, 2204400 + level).spec().id()).amount());
            m.battle.dispel(1, 1);
        }
        assertFalse(m.ids(1).contains(2204300 + level));
    }

    /** 暴击监听必须来自施加者。受击治疗第二次按原 0,2,4,8 顺序重选队友。 */
    @Test
    void listenersKeepSourceAndReselectAllies() {
        var m = new Match(unit(1, 10304005, new Skill(103040053, 3)),
            unit(2, 10405004, 50_000, 1000, new Skill(104050044, 6)), unit(9, NEUTRAL));
        m.round(1);
        m.battle.signal(175, 9, 2);
        assertFalse(m.ids(9).contains(3053203));
        m.battle.signal(175, 9, 1);
        m.only(9, 3053203);
        m.battle.signal(171, 2, 9);
        assertEquals(50_150, m.battle.state(2).hp());
        m.only(1, 4044306);
        m.only(2, 4044306);
        m.pick = 1;
        m.battle.signal(171, 2, 9);
        assertEquals(50_450, m.battle.state(2).hp());
    }

    /** 最大生命恰好一半不触发，下穿才扣次数，回满再下穿也不能刷新。 */
    @Test
    void crossingOncePerSource() {
        var m = new Match(unit(1, 10204004, 50_500, 1000, new Skill(102040043, 3)),
            unit(2, 10405007, new Skill(104050073, 6)), unit(9, NEUTRAL));
        m.round(1);
        m.hitDamage(9, 1, 1);
        assertEquals(50_000, m.battle.state(1).hp());
        assertFalse(m.ids(1).contains(2043303));
        m.hitDamage(9, 1, 1);
        assertEquals(4, m.only(1, 2043303).expiresAt());
        m.battle.dispel(1, 1);
        m.round(2);
        m.act(2, 9);
        assertTrue(m.battle.state(1).hp() >= 50_000);
        for (int i = 0; i < 4; i++) {
            m.hitDamage(9, 1, 1);
        }
        assertTrue(m.battle.state(1).hp() < 50_000);
        assertFalse(m.ids(1).contains(2043303));
    }

    /** 霜寒遭抵抗时两个属性均不能生效；命中时独立核算倍率、到期与降速撤回。 */
    @ParameterizedTest
    @CsvSource({"4,-1500,-2000", "5,-2000,-2500", "6,-2000,-3000"})
    void frostOnlyPassesSuccessfulTargets(int level, int attack, int critical) {
        var m = team(unit(1, 10205022, new Skill(102050221, level)));
        m.rejectRate = 6000;
        m.round(1);
        m.act(1, 9);
        assertEquals(3, m.only(9, 2221300 + level).expiresAt());
        assertEquals(attack, RULES.controlAttribute(m.only(9, 2221400 + level).spec().id()).amount());
        assertEquals(critical, RULES.controlAttribute(m.only(9, 2221500 + level).spec().id()).amount());
        assertTrue(m.ids(10).isEmpty());
        m.round(3);
        assertTrue(m.ids(9).isEmpty());
    }

    /** 护甲下降未命中时不降低攻击。群体治疗、攻速增益和减益的目标组相互独立。 */
    @ParameterizedTest
    @CsvSource({"4,7640,1420,2500", "6,9500,1700,3500"})
    void armorAndHealing(int level, int probability, int heal, int attack) {
        var m = new Match(unit(1, 10405007, new Skill(104050071, level), new Skill(104050073, level)),
            unit(2, NEUTRAL, 50_000, 1000), unit(9, NEUTRAL), unit(10, NEUTRAL));
        m.rejectRate = probability;
        m.round(1);
        m.act(1, 9);
        assertTrue(RULES.damageAllowsCounterattack(4071300 + level));
        m.only(9, 4071400 + level);
        m.only(9, 4071500 + level);
        assertTrue(m.ids(10).isEmpty());
        m.round(2);
        m.act(1, 9);
        assertEquals(50_000 + heal, m.battle.state(2).hp());
        assertEquals(attack, RULES.controlAttribute(m.only(2, 4073300 + level).spec().id()).amount());
        assertEquals(1500, RULES.controlAttribute(m.only(2, 4073400 + level).spec().id()).amount());
    }

    /** 前排流血与减速是同级效果，后排存活时也不参与前排结算。 */
    @Test
    void bleedOnlyTargetsFrontRow() {
        var m = team(unit(1, 10505005, new Skill(105050051, 6)));
        m.round(1);
        m.act(1, 9);
        m.only(9, 5051306);
        m.only(9, 5051406);
        assertTrue(m.ids(13).isEmpty());
        long hp = m.battle.state(9).hp();
        m.round(2);
        assertEquals(hp - 250, m.battle.state(9).hp());
    }

    /** 随机编号可编译；任何未识别节点、额外参数、错误继承、循环或非法时机都不能留下部分索引。 */
    @Test
    void rejectsMalformedTreesBeforeRegistration() {
        var mapper = new ObjectMapper();
        var listener = mapper.readTree("""
            {"type":181,"round":999,"value":"0|0|0|0","art_list":"[52]","attach_percent":10000,
             "dispelled":1,"stacking_max":10,"effecttype":0,"conflict_type":0,"copy_target":1,"life":0}
            """).asObject();
        var burn = mapper.readTree("""
            {"type":1201,"round":2,"value":"3000|0|0|0","art_list":"[]","attach_percent":6000,
             "dispelled":1,"stacking_max":10,"effecttype":2,"conflict_type":7,"copy_target":0,"life":0}
            """).asObject();
        var skills = Map.of("73:8", mapper.readTree("""
            {"active_type":0,"count_stats":0,"initial_round":0,"cool_round":0,"art_list":"[51]"}
            """));
        Map<Integer, JsonNode> arts = Map.of(51, mapper.readTree("{\"source_type\":0,\"buff_list\":\"[91]\"}"),
            52, mapper.readTree("{\"source_type\":0,\"buff_list\":\"[92]\"}"));
        var parser = new BattleEffectPlan.Parser(mapper, arts, Map.of(91, listener, 92, burn),
            id -> new Plan(id, id == 51 ? List.of(1) : List.of(), 0));
        assertEquals(2, parser.compile(skills).effects().size());
        for (var invalid : List.of(burn.deepCopy().put("type", 9999), burn.deepCopy().put("type", 1201.5),
                burn.deepCopy().put("life", 0.5), burn.deepCopy().put("round", "2"),
                burn.deepCopy().put("effecttype", 4_294_967_298L), burn.deepCopy().put("value", "3000|1|0|0"),
                burn.deepCopy().put("value", "3000|0|0|0|0"), burn.deepCopy().put("art_list", "[51]"),
                burn.deepCopy().put("copy_target", 1), burn.deepCopy().put("life", 300),
                burn.deepCopy().put("attach_percent", 10001), burn.deepCopy().put("round", 0))) {
            var broken = new BattleEffectPlan.Parser(mapper, arts, Map.of(91, listener, 92, invalid), parser.targets());
            var rejected = broken.compile(skills);
            assertTrue(rejected.skills().isEmpty() && rejected.arts().isEmpty() && rejected.effects().isEmpty());
        }
        var wrongTargets = new BattleEffectPlan.Parser(mapper, arts, parser.buffRows(), id -> new Plan(id, List.of(1), 0));
        assertTrue(wrongTargets.compile(skills).skills().isEmpty());
        assertThrows(IllegalArgumentException.class, () -> new Plan(52, List.of(999), 0));
        arts.get(51).asObject().remove("source_type");
        assertTrue(parser.compile(skills).skills().isEmpty());
        arts.get(51).asObject().put("source_type", 0);
        listener.put("attach_percent", 4000);
        assertTrue(parser.compile(skills).skills().isEmpty());
    }

    /** 即使其余节点全部合法，未知的触发参数、反击位、分支状态和属性键也必须使整棵树失效。 */
    @ParameterizedTest
    @CsvSource({
        "103040053,3,0,0,2", "102040043,3,0,1,1", "104040033,3,0,0,1451",
        "104050071,4,1,1,2", "104050073,6,3,0,260", "105050051,5,1,3,3",
        "102050221,4,2,2,1", "102050204,6,1,0,12"
    })
    void unexpectedParametersRejectTheWholePlan(int skill, int level, int index, int field, int invalid) {
        var plan = RULES.effectPlan(skill, level);
        var root = plan.arts().getFirst();
        int active = plan.opening() ? 0 : 1;
        assertTrue(BattleCommonEffects.supports(active, root));
        var effects = new ArrayList<>(root.effects());
        var current = effects.get(index);
        var values = new ArrayList<>(current.values());
        values.set(field, invalid);
        effects.set(index, new BattleEffectPlan.Effect(current.spec(), values, current.percent(),
            current.copyTarget(), current.life(), current.children()));
        assertFalse(BattleCommonEffects.supports(active, new BattleEffectPlan.Art(root.targets(), 0, effects)));
    }

    /** 此前拒绝的七档现已有完整动作计划，预检与真实排期必须一致。 */
    @ParameterizedTest
    @CsvSource({"101040163,2", "105050093,4", "105050093,5", "105050093,6", "104050184,1", "105050214,2", "101050083,5"})
    void supportedBranchesPassActualPreflight(int id, int level) {
        var skill = RULES.battleSchedule(List.of(new Skill(id, level))).getFirst();
        assertNotNull(RULES.effectPlan(id, level));
        SCENARIO.requireSupportedSkill(skill);
    }
}
