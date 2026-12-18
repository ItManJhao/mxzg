/**
 * 先知技能的内存战场夹具。各用例使用真实配置、排期、执行器与战报入口，
 * 仅指定本场站位、属性和两类随机决策，不创建角色或改写养成数据。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Unit;
import com.funsgamex.mxzg.hero.HeroBattleEventProcessor.Actor;
import com.funsgamex.mxzg.hero.HeroBattleHealingExecutor.State;
import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.DoublePredicate;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.assertEquals;

abstract class HeroBattleProphetFixture {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    static final HeroSkillPanelRules RULES = new HeroSkillPanelRules(MAPPER);
    static final HeroBattleElementRules ELEMENTS = new HeroBattleElementRules(MAPPER);
    static final HeroBattleChapterScenario SCENARIO = new HeroBattleChapterScenario(MAPPER);
    static final int SAKURA = 10405016;
    static final int KAKA = 10505015;
    static final int BARBARA = 10505016;
    static final int FOX = 10404013;
    static final int GENESIS = 10405015;
    static final int NEUTRAL = 10105008;
    static final long MAX_HP = 100_000;

    /** 两侧编号 1–8、9–16 映射到相同阵型，保留真实普攻，附加用例指定的独立技能。 */
    static Unit unit(int id, int template, Skill... extra) {
        return unit(id, template, MAX_HP, 1000, extra);
    }

    /** 边界样本可带伤或已阵亡。防御系数固定，默认同元素、无防御时可直接核对倍率。 */
    static Unit unit(int id, int template, long hp, long attack, Skill... extra) {
        var selected = new ArrayList<>(List.of(extra));
        selected.add(new Skill(template * 10, 0));
        var attributes = Map.of(101, 200L - id, 150, 500L, 220, attack, 223, MAX_HP);
        return new Unit(id, id <= 8 ? 1 : 2, template, 100, template == FOX || template == 10404002 ? 4 : 5,
                5, (id - 1) % 8 + 1, attributes, new HeroBattleAttributeUtils.Opening(hp, MAX_HP, attack, 0, 200 - id),
                RULES.battleSchedule(selected));
    }

    /** 六名中立靶子分布于前后各三格，随机选人、前后排优先和全体效果能相互区分。 */
    static Match team(Unit source) {
        return new Match(source, unit(9, NEUTRAL), unit(10, NEUTRAL), unit(11, NEUTRAL),
                unit(13, NEUTRAL), unit(14, NEUTRAL), unit(15, NEUTRAL));
    }

    /** 同时固定整数与小数随机入口。按指定万分比拒绝第 N 次判定，避免依赖全局抽取顺序。 */
    static final class Match implements HeroBattleHealingExecutor.RandomDecision, DoublePredicate {
        final HeroBattleHealingExecutor battle;
        final List<Integer> order;
        final Map<Integer, Integer> draws = new HashMap<>();
        int pick;
        int rejectRate = -1;
        int rejectDraw = 2;

        /** 开场按生产入口区分纯面板、混合被动和未上场替补。 */
        Match(Unit... units) {
            var roster = List.of(units);
            order = roster.stream().map(Unit::id).toList();
            var states = roster.stream().map(u -> new State(new Actor(u.id(), u.skills()), u.faction(), u.position(),
                    u.opening().hp(), u.opening().maxHp(), u.opening().attack(), 0, 0, 0)).toList();
            battle = new HeroBattleHealingExecutor(RULES, states, this);
            for (var u : units) {
                u.skills().forEach(SCENARIO::requireSupportedSkill);
                battle.bindCombatData(u.id(), u.template(), u.attributes());
                battle.state(u.id()).actor().setDead(u.opening().hp() == 0);
            }
            for (var u : units) {
                for (var skill : u.skills()) {
                    if (u.position() != HeroBattleChapterScenario.RESERVE_POSITION && RULES.requiresOpening(skill, false)) {
                        battle.initializePassive(u.id(), skill.skillId(), skill.level());
                    }
                }
            }
        }

        /** 与战场动作共享固定抽取记录，零概率始终失败。 */
        @Override
        public boolean hit(int rate) {
            int count = draws.merge(rate, 1, Integer::sum);
            return rate > 0 && !(rate == rejectRate && count == rejectDraw);
        }

        @Override
        public boolean test(double chance) {
            return hit((int) Math.round(chance * 10000));
        }

        @Override
        public int index(int bound) {
            return Math.min(pick, bound - 1);
        }

        /** 推进真实回合开始、到期和移除链。 */
        void round(int number) {
            battle.beginRound(number, order, ELEMENTS, this);
        }

        /** 100 点能量不附加额外技能倍率，目标仍由每条动作重选。 */
        void act(int id, int target) {
            battle.act(id, target, 100, ELEMENTS, this);
        }

        /** 通过已核对的 50% 无反击伤害读取实效，避开再次施放主动或触发出手后监听。 */
        long hitDamage(int source, int target, int damageType) {
            battle.ordinaryDamage(5081501, source, List.of(target), damageType, false, 0, ELEMENTS, this);
            return battle.damages().getLast().incoming();
        }

        List<Integer> ids(int unit) {
            return battle.buffs(unit).stream().map(entry -> entry.spec().id()).toList();
        }

        /** 验证目标恰好有一层指定效果，再读取其实例和绝对期限。 */
        HeroBattleBuffState.Entry only(int unit, int configId) {
            var found = battle.buffs(unit).stream().filter(entry -> entry.spec().id() == configId).toList();
            assertEquals(1, found.size(), "单位 " + unit + " 效果 " + configId);
            return found.getFirst();
        }
    }
}
