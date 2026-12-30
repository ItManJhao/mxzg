/** 浮空岛每次用锁内主阵容独立开战。即时奖与计次由外层服务负责。 */
package com.funsgamex.mxzg.floating;

import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.ConfiguredEnemy;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import java.time.LocalDate;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.stereotype.Component;

@Component
public final class FloatingIslandsBattle {
    public record Result(long damage, BattleReplay battleReport) {}

    private final HeroLineupBattleService battles;
    private final FloatingIslandsRules rules;

    FloatingIslandsBattle(HeroLineupBattleService battles, FloatingIslandsRules rules) {
        this.battles = battles;
        this.rules = rules;
    }

    /** 按旧服逐英雄战斗日志汇总攻方，不含守方伤害，不要求获胜或击杀。 */
    public Result fight(HeroBattleInputService.Input input, LocalDate sessionDay) {
        var result = battles.floating(sessionDay, input, boss(rules),
                chance -> ThreadLocalRandom.current().nextDouble() < chance);
        var replay = HeroBattleReplayProtocolUtils.encode(result);
        long damage = replay.getUnitsList().stream().filter(unit -> unit.getFaction() == 1)
                .mapToLong(unit -> unit.getTotalDamage()).reduce(0, Math::addExact);
        return new Result(damage, replay);
    }

    /** 严格使用战斗表 12 星，成长之后、被动之前按 kind=2 的万分比放大。 */
    static ConfiguredEnemy boss(FloatingIslandsRules rules) {
        var npc = rules.boss();
        return new ConfiguredEnemy(4, npc.position(), npc.templateId(), npc.level(), npc.star(),
                "[{\"type\":220,\"value\":" + npc.attackRate() + ",\"kind\":2},"
                + "{\"type\":223,\"value\":" + npc.hpRate() + ",\"kind\":2}]", "[]", "[]");
    }
}
