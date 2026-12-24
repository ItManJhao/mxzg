/** 遗迹挑战战斗入口。角色锁内读一次名册，由既有战斗引擎处理连续波，按实际战报逐波取星。 */
package com.funsgamex.mxzg.ruins;

import com.funsgamex.mxzg.hero.HeroBattleChapterScenario;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.ConfiguredEnemy;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.hero.HeroBattleRoundUtils;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.hero.HeroSkillPanelRules;
import com.funsgamex.mxzg.network.SocketFieldUtils;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.ruins.GodRelicRules.Mission;
import com.funsgamex.mxzg.ruins.GodRelicTargets.Fighter;
import com.funsgamex.mxzg.ruins.GodRelicTargets.Wave;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import java.util.stream.IntStream;
import org.springframework.stereotype.Component;

@Component
final class GodRelicBattle {
    record Result(boolean won, List<BattleReplay> battleReports, List<Integer> completedTargets) {}

    private final GodRelicRules rules;
    private final HeroBattleInputService inputs;
    private final HeroLineupBattleService battles;
    private final HeroSkillPanelRules heroes;

    GodRelicBattle(GodRelicRules rules, HeroBattleInputService inputs, HeroLineupBattleService battles,
                   HeroSkillPanelRules heroes) {
        this.rules = rules;
        this.inputs = inputs;
        this.battles = battles;
        this.heroes = heroes;
    }

    /** 只消费本次角色锁内的主阵容。推荐战力只供展示，失败时返回已经开打的各波。 */
    Result fight(String token, Mission mission) {
        var input = inputs.current(token);
        if (input.units().isEmpty()) {
            throw SocketFieldUtils.rejected("GOD_RELIC_EMPTY_TEAM");
        }
        var reports = battles.ruins(mission.missionId(), input, enemies(mission), ThreadLocalRandom.current());
        var waves = reports.stream().map(this::snapshot).toList();
        boolean won = waves.stream().allMatch(Wave::won);
        var completed = won ? mission.targets().stream()
                .filter(id -> GodRelicTargets.completed(rules.target(id), waves)).toList() : List.<Integer>of();
        return new Result(won, reports.stream().map(HeroBattleReplayProtocolUtils::encode).toList(), completed);
    }

    /** kind=2 的万分比应用于 NPC 成长后、战斗技能和光环之前。 */
    static List<List<ConfiguredEnemy>> enemies(Mission mission) {
        return IntStream.rangeClosed(1, mission.guards().size() / 6).mapToObj(team ->
                mission.guards().stream().filter(guard -> guard.team() == team).map(guard ->
                        new ConfiguredEnemy(guard.idx(), guard.position(), guard.templateId(), guard.level(), guard.star(),
                                "[{\"type\":223,\"value\":" + guard.hpRate() + ",\"kind\":2},"
                                + "{\"type\":220,\"value\":" + guard.attackRate() + ",\"kind\":2}]", "[]", "[]"))
                        .toList()).toList();
    }

    /** 只算进攻方，阵亡者仍计入已上阵元素和职业。 */
    private Wave snapshot(HeroBattleChapterScenario.Result report) {
        var team = report.initial().stream().filter(unit -> unit.faction() == 1).map(unit -> {
            var identity = heroes.battleIdentity(unit.template());
            return new Fighter(report.finalHp().get(unit.id()), unit.opening().maxHp(),
                    identity.element(), identity.job());
        }).toList();
        return new Wave(report.outcome() == HeroBattleRoundUtils.Outcome.ATTACKER_WIN, report.rounds(), team);
    }
}
