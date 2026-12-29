/** 冥域挑战只接收角色锁内主阵容和同源楼层，调用单波战场并冻结完整二进制战报。 */
package com.funsgamex.mxzg.hades;

import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.ConfiguredEnemy;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.hero.HeroBattleRoundUtils;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.stereotype.Component;

@Component
public final class HadesBattle {
    public record Result(boolean won, BattleReplay battleReport) {}

    private final HeroLineupBattleService battles;
    private final HadesRules rules;

    HadesBattle(HeroLineupBattleService battles, HadesRules rules) {
        this.battles = battles;
        this.rules = rules;
    }

    /** 战斗类型 36 无逐回合加攻，打满上限仍未击杀时由守方获胜。 */
    public Result fight(HeroBattleInputService.Input input, HadesRules.Floor floor) {
        var report = battles.hades("hades:" + floor.domain() + ":" + floor.floor(), input,
                boss(floor), rules.roundLimit(), chance -> ThreadLocalRandom.current().nextDouble() < chance);
        return new Result(report.outcome() == HeroBattleRoundUtils.Outcome.ATTACKER_WIN,
                HeroBattleReplayProtocolUtils.encode(report));
    }

    /** kind=2 在 NPC 成长之后按万分比乘算并截断，不计入玩家或公会战镜像的面板。 */
    static ConfiguredEnemy boss(HadesRules.Floor floor) {
        return new ConfiguredEnemy(floor.floor(), floor.position(), floor.templateId(), floor.level(), floor.star(),
                "[{\"type\":223,\"value\":" + floor.hpRate() + ",\"kind\":2},"
                + "{\"type\":220,\"value\":" + floor.attackRate() + ",\"kind\":2}]", "[]", "[]");
    }
}
