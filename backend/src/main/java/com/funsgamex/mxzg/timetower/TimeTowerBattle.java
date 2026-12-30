/** 时空魔塔读取角色锁内的主队与镶嵌快照，复用标准战斗引擎，不修改阵容或进度。 */
package com.funsgamex.mxzg.timetower;

import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.ConfiguredEnemy;
import com.funsgamex.mxzg.hero.HeroBattleInputService.Input;
import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.hero.HeroJewelRules;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.DoublePredicate;
import org.springframework.stereotype.Component;

@Component
public final class TimeTowerBattle {
    private final HeroLineupBattleService battles;
    private final HeroJewelRules jewels;
    private final TimeTowerRules rules;

    TimeTowerBattle(HeroLineupBattleService battles, HeroJewelRules jewels, TimeTowerRules rules) {
        this.battles = battles;
        this.jewels = jewels;
        this.rules = rules;
    }

    /** 只计已上阵英雄穿戴的每颗宝石。空阵容、未镶嵌均为零，套装星级不额外计入。 */
    public int teamJewelStars(Input input) {
        int stars = 0;
        for (var unit : input.units()) {
            var gems = unit.hero().gems();
            if (gems == null) {
                continue;
            }
            for (var item : gems.items()) {
                var jewel = jewels.find(item.templateId());
                if (jewel == null || jewel.slot() != item.slot()) {
                    throw new IllegalStateException("已镶嵌宝石配置无效，物品 " + item.templateId());
                }
                stars = Math.addExact(stars, jewel.star());
            }
        }
        return stars;
    }

    /** 真实主队、圣龙与冻结女神外观沿标准 15 回合 PVE 链路进入战报。 */
    public BattleReplay fight(Input input, int mission) {
        return fight(input, mission, chance -> ThreadLocalRandom.current().nextDouble() < chance);
    }

    /** 仅概率决策可替换，预检和实战走完全相同的怪物成长、技能与战报校验。 */
    BattleReplay fight(Input input, int mission, DoublePredicate decision) {
        var enemies = rules.guards(mission).stream().map(TimeTowerBattle::enemy).toList();
        var report = battles.configured("timetower:" + mission, input, enemies, decision);
        return HeroBattleReplayProtocolUtils.encode(report.battle());
    }

    private static ConfiguredEnemy enemy(TimeTowerRules.Guard guard) {
        String modifiers = "[{\"type\":223,\"value\":" + guard.hpRate() + ",\"kind\":2},"
                + "{\"type\":220,\"value\":" + guard.attackRate() + ",\"kind\":2}]";
        return new ConfiguredEnemy(guard.id(), guard.position(), guard.templateId(), guard.level(), guard.star(),
                modifiers, "[]", "[]");
    }
}
