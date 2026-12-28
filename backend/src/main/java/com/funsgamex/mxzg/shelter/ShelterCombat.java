/** 庇护所 1 对 1 的冻结名册与跨场血量。由玩法事务锁队、换层和挑战调用，战斗只返回新快照。 */
package com.funsgamex.mxzg.shelter;

import com.funsgamex.mxzg.hero.HeroBattleAttributeUtils;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Unit;
import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.hero.HeroBattleRoundUtils;
import com.funsgamex.mxzg.hero.HeroEvolutionRules;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import java.util.HashMap;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.stereotype.Component;

@Component
class ShelterCombat {
    private final HeroLineupBattleService battles;
    private final HeroEvolutionRules evolution;

    ShelterCombat(HeroLineupBattleService battles, HeroEvolutionRules evolution) {
        this.battles = battles;
        this.evolution = evolution;
    }

    /** unit 为无本轮增益的原始输入，战力按锁队时点保留。次数以效果配置编号为键，与战场临时实例号无关。 */
    record Fighter(String heroId, Unit unit, long power, long hp, long maxHp, Map<Integer, Integer> uses) {
        Fighter {
            if (hp < 0 || hp > maxHp || maxHp <= 0) {
                throw new IllegalArgumentException("庇护所续战生命无效");
            }
            uses = Map.copyOf(uses);
        }

        int templateId() { return unit.template(); }
        int level() { return unit.level(); }
        int star() { return unit.star(); }

        /** 24003/24009 按万分比向上取整，存活时最少显示 1。 */
        int hpRate() {
            return Math.toIntExact(Math.ceilDiv(Math.multiplyExact(hp, 10000), maxHp));
        }

        Fighter withHp(long next) {
            return new Fighter(heroId, unit, power, next, maxHp, uses);
        }

        /** 入场才按原始属性叠加本轮增益，102 仅提高上限，不治疗或复活。冷却、能量和控制每场重建。 */
        private Unit enter(Map<Integer, Long> buffs) {
            var attributes = new HashMap<>(unit.attributes());
            buffs.forEach((key, value) -> attributes.merge(key, value, Math::addExact));
            var base = HeroBattleAttributeUtils.opening(attributes);
            var carried = new HeroBattleAttributeUtils.Opening(hp, base.maxHp(), base.attack(), base.defense(), base.speed());
            return new Unit(unit.id(), unit.faction(), templateId(), level(), star(), unit.stage(), unit.position(),
                    attributes, carried, unit.skills(), unit.portraitIconId(), unit.fashionId());
        }
    }

    record Result(boolean won, Fighter hero, Fighter boss, BattleReplay replay) {}

    /** 已在角色锁内核对归属，持久名册面板已汇入全局加成与技能属性。 */
    Fighter freeze(HeroProfile hero) {
        var unit = battles.shelterHero(hero, evolution);
        long hp = unit.opening().maxHp();
        return new Fighter(hero.id(), unit, hero.panelStats().power(), hp, hp, Map.of());
    }

    /** 守军按层生成后在本层保留，跨层调用方更换全部五名守军。 */
    Fighter guard(ShelterRules.Guard row) {
        var unit = battles.shelterGuard(row.floor(), row.templateId(), row.level(), row.star());
        long hp = unit.opening().maxHp();
        return new Fighter("", unit, row.power(), hp, hp, Map.of());
    }

    /** 跳过只影响客户端播放；胜负都独立保存两侧余血和成功触发次数。 */
    Result fight(int floor, int bossIndex, Fighter hero, Fighter boss, Map<Integer, Long> buffs) {
        return fight(floor, bossIndex, hero, boss, buffs, ThreadLocalRandom.current());
    }

    /** 概率与随机目标使用同一场随机源，测试可注入可复现序列。 */
    Result fight(int floor, int bossIndex, Fighter hero, Fighter boss, Map<Integer, Long> buffs, Random random) {
        var attacker = hero.enter(buffs);
        var defender = boss.enter(Map.of());
        var duel = battles.shelter(floor, bossIndex, attacker, defender, hero.uses(), boss.uses(), random);
        var report = duel.report();
        return new Result(report.outcome() == HeroBattleRoundUtils.Outcome.ATTACKER_WIN,
                new Fighter(hero.heroId(), hero.unit(), hero.power(), report.finalHp().get(attacker.id()),
                        attacker.opening().maxHp(), duel.heroUses()),
                new Fighter(boss.heroId(), boss.unit(), boss.power(), report.finalHp().get(defender.id()),
                        defender.opening().maxHp(), duel.bossUses()),
                HeroBattleReplayProtocolUtils.encode(report));
    }
}
