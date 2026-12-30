/**
 * 持久阵容的只读战斗入口：鉴权读取同一版本输入，按相应玩法的配置执行。
 * 战斗本身不修改通关、奖励或阵容；领域服务在外层事务决定结算。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.goddess.GoddessService.BattleGoddess;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.function.DoublePredicate;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

@Service
public class HeroLineupBattleService {
    /** 遗迹在一次挑战内部执行连续波，第一波落败时没有第二份战报。 */
    public List<HeroBattleChapterScenario.Result> ruins(int missionId, HeroBattleInputService.Input input,
            List<List<HeroBattleChapterScenario.ConfiguredEnemy>> waves, Random random) {
        return battles.runRuins(missionId, input, waves, random).stream()
                .map(report -> report.withAppearance(input.goddess(), null)).toList();
    }

    /** 同一角色锁内读取的持久阵容与资产版本，服务端决定角色归属。 */
    private final HeroBattleInputService inputs;
    /** 无跨场可变状态的现有战斗执行器，不复制伤害和技能逻辑。 */
    private final HeroBattleChapterScenario battles;

    /** 审计结果保留输入版本及覆盖缺口，不能冒充完整主线结算。 */
    public record Preview(long assetRevision, long lineupVersion, int formationId,
                          List<String> pending, HeroBattleChapterScenario.Result battle) {
        /** 缺口列表不可被调用方修改。 */
        public Preview {
            pending = List.copyOf(pending);
        }
    }

    /** 注入鉴权读取口和同源配置；不持有客户端提交的阵容或属性。 */
    public HeroLineupBattleService(HeroBattleInputService inputs, ObjectMapper mapper) {
        this.inputs = inputs;
        this.battles = new HeroBattleChapterScenario(mapper);
    }

    /**
     * 读取当前角色真实阵容并运行独立战场；未知技能明确失败，禁止静默删技能。
     * decision由调用方提供；开发请求保留概率待审，独立测试可固定分支，不伪称原随机算法已验收。
     */
    public Preview preview(String token, int stageIndex, DoublePredicate decision) {
        var input = inputs.current(token);
        return validate(input, battles.runSavedFormation(stageIndex, input, decision));
    }

    /** 日常副本用同一持久主阵容与真实守军执行并检验完整战报。 */
    public Preview daily(String token, String scenario, List<HeroBattleChapterScenario.ConfiguredEnemy> enemies,
                         DoublePredicate decision) {
        return configured(scenario, inputs.current(token), enemies, decision);
    }

    /** 幻境之塔等玩法提交已经鉴权读取的指定阵容，按普通回合规则执行并校验战报。 */
    public Preview configured(String scenario, HeroBattleInputService.Input input,
                              List<HeroBattleChapterScenario.ConfiguredEnemy> enemies, DoublePredicate decision) {
        var report = battles.runDailyFormation(scenario, input, enemies, decision);
        return validate(input, report);
    }

    /** 冥域使用独立回合上限、主阵容与单首领，女神仅写入冻结外观，不参与额外施法。 */
    public HeroBattleChapterScenario.Result hades(String scenario, HeroBattleInputService.Input input,
            HeroBattleChapterScenario.ConfiguredEnemy boss, int maxRounds, DoublePredicate decision) {
        return battles.runConfiguredFormation(scenario, input, List.of(boss), decision, maxRounds, Map.of())
                .withAppearance(input.goddess(), null);
    }

    /** 浮空岛战斗类型 23 使用普通十五回合上限，每次满血开场并冻结女神外观。 */
    public HeroBattleChapterScenario.Result floating(LocalDate sessionDay, HeroBattleInputService.Input input,
            HeroBattleChapterScenario.ConfiguredEnemy boss, DoublePredicate decision) {
        return battles.runDailyFormation("floating:" + sessionDay, input, List.of(boss), decision)
                .withAppearance(input.goddess(), null);
    }

    /** 公会面板和挑战开始共用单首领真实满血，接战关卡同时预检守军技能。 */
    public long guildBossMaximumHealth(HeroBattleChapterScenario.ConfiguredEnemy enemy, boolean checkSkills) {
        return battles.guildBossMaximumHealth(enemy, checkSkills);
    }

    /** 按公会事务已锁定的独立阵容和共享余血执行战斗，保留通过校验的真实战报。 */
    public Preview guildBoss(String scenario, HeroBattleInputService.Input input,
                             HeroBattleChapterScenario.ConfiguredEnemy enemy, long remainingHealth,
                             DoublePredicate decision) {
        return validate(input, battles.runGuildBossFormation(scenario, input, enemy, remainingHealth, decision));
    }

    /** 冻结单英雄独立战斗输入，使用调用方锁内读取的完整名册面板。 */
    public HeroBattleChapterScenario.Unit shelterHero(HeroProfile hero, HeroEvolutionRules evolution) {
        return battles.shelterHero(hero, evolution);
    }

    /** 按真实楼层和守军模板建立独立快照。 */
    public HeroBattleChapterScenario.Unit shelterGuard(int floor, int template, int level, int star) {
        return battles.shelterGuard(floor, template, level, star);
    }

    /** 月神庇护所仅继承双方余血和已成功消耗的限次效果，由战报编码器校验真实战斗结果。 */
    public HeroBattleChapterScenario.ShelterResult shelter(int floor, int bossIndex,
            HeroBattleChapterScenario.Unit hero, HeroBattleChapterScenario.Unit boss, Map<Integer, Integer> heroUses,
            Map<Integer, Integer> bossUses, Random random) {
        return battles.runShelter(floor, bossIndex, hero, boss, heroUses, bossUses, random);
    }

    /** 永恒梦境开始时冻结攻方阵容，随后不再查询可能已经升级或替换的英雄。 */
    public List<HeroBattleChapterScenario.Unit> freezeDreamlandFormation(HeroBattleInputService.Input input) {
        return battles.freezeDreamlandFormation(input);
    }

    /** 永恒梦境按类型 11 执行当前楼层，生成真实战报及续战状态。 */
    public HeroBattleChapterScenario.DreamlandResult dreamland(int floor,
            List<HeroBattleChapterScenario.Unit> attacker, List<HeroBattleChapterScenario.ConfiguredEnemy> enemies,
            Map<Integer, Long> remainingHp, Map<Integer, Map<Integer, Integer>> effectUses,
            int buffAttribute, long buffValue, DoublePredicate decision) {
        return dreamland(floor, attacker, enemies, remainingHp, effectUses, buffAttribute, buffValue, decision, null, null);
    }

    /** 每层复用开局外观，按冻结圣龙重置技能轮次。 */
    public HeroBattleChapterScenario.DreamlandResult dreamland(int floor,
            List<HeroBattleChapterScenario.Unit> attacker, List<HeroBattleChapterScenario.ConfiguredEnemy> enemies,
            Map<Integer, Long> remainingHp, Map<Integer, Map<Integer, Integer>> effectUses,
            int buffAttribute, long buffValue, DoublePredicate decision, HeroBattleDragon dragon, BattleGoddess goddess) {
        var result = battles.runDreamlandFormation(floor, attacker, enemies, remainingHp, effectUses,
                buffAttribute, buffValue, decision, dragon);
        var report = result.report().withAppearance(goddess, null);
        HeroBattleReplayUtils.validate(report);
        return new HeroBattleChapterScenario.DreamlandResult(report, result.effectUses());
    }

    /** 保存首次匹配到的试炼守方阵容，无论真人后来如何改阵都使用该快照。 */
    public List<HeroBattleChapterScenario.Unit> freezeTrialDefense(HeroBattleInputService.Input defender,
            List<HeroBattleChapterScenario.ConfiguredEnemy> robots) {
        return battles.freezeTrialDefense(defender, robots);
    }

    /** 按公会战阵容冻结已解锁的第九位及普通英雄，暂不赋予攻守阵营。 */
    public List<HeroBattleChapterScenario.Unit> freezeGuildWarFormation(HeroBattleInputService.Input input) {
        return battles.freezeGuildWarFormation(input);
    }

    /** 计算试炼守方预览面板及当前剩余生命。 */
    public List<HeroBattleChapterScenario.Unit> trialDefensePanel(List<HeroBattleChapterScenario.Unit> defense,
            Map<Integer, Long> health) {
        return battles.trialDefensePanel(defense, health);
    }

    /** 保留原匹配名单，只有所有守方技能都可执行时允许挑战。 */
    public boolean trialDefenseReady(List<HeroBattleChapterScenario.Unit> defense) {
        return battles.trialDefenseGaps(defense).isEmpty();
    }

    /** 试炼在同一关内保留守军生命，并以当前已保存阵容读取攻方续战生命。 */
    public HeroBattleChapterScenario.Result trial(String scenario, HeroBattleInputService.Input attacker,
            List<HeroBattleChapterScenario.Unit> defender, Map<Integer, Long> health,
            int rounds, DoublePredicate decision) {
        return trial(scenario, attacker, defender, health, rounds, decision, null);
    }

    /** 真人守军使用匹配当时的圣龙，机器人和旧记录传空。 */
    public HeroBattleChapterScenario.Result trial(String scenario, HeroBattleInputService.Input attacker,
            List<HeroBattleChapterScenario.Unit> defender, Map<Integer, Long> health,
            int rounds, DoublePredicate decision, HeroBattleDragon defenderDragon) {
        return trial(scenario, attacker, defender, health, rounds, decision, defenderDragon, null);
    }

    /** 攻方按本次出战取值，守方复用匹配时的幻化，不反查对方当前角色。 */
    public HeroBattleChapterScenario.Result trial(String scenario, HeroBattleInputService.Input attacker,
            List<HeroBattleChapterScenario.Unit> defender, Map<Integer, Long> health,
            int rounds, DoublePredicate decision, HeroBattleDragon defenderDragon, BattleGoddess defenderGoddess) {
        var result = battles.runTrialFormation(scenario, attacker, defender, health, rounds, decision, defenderDragon)
                .withAppearance(attacker.goddess(), defenderGoddess);
        HeroBattleReplayUtils.validate(result);
        return result;
    }

    /** 使用当前攻方与对手挑战时冻结的防守阵容执行独立掠夺，校验完整战报。 */
    public Preview worldBossPlunder(String scenario, HeroBattleInputService.Input attacker,
                                   List<HeroBattleChapterScenario.Unit> defender, DoublePredicate decision,
                                   HeroBattleDragon defenderDragon) {
        return worldBossPlunder(scenario, attacker, defender, decision, defenderDragon, null);
    }

    /** 掠夺双方的女神只用于显示，守方外观来自其挑战首领时的冻结队。 */
    public Preview worldBossPlunder(String scenario, HeroBattleInputService.Input attacker,
                                   List<HeroBattleChapterScenario.Unit> defender, DoublePredicate decision,
                                   HeroBattleDragon defenderDragon, BattleGoddess defenderGoddess) {
        return validate(attacker, battles.runWorldBossPlunder(scenario, attacker, defender, decision, defenderDragon),
                defenderGoddess);
    }

    /** 执行已冻结的公会战，按当前站位传递两队余血与上限，重试仍用同一随机种子。 */
    public HeroBattleChapterScenario.Result guildWar(String scenario,
            List<HeroBattleChapterScenario.Unit> attacker, List<HeroBattleChapterScenario.Unit> defender,
            Map<Integer, HeroBattleChapterScenario.ContinuedHealth> attackerHealth,
            Map<Integer, HeroBattleChapterScenario.ContinuedHealth> defenderHealth, long seed) {
        return battles.runGuildWarFormation(scenario, attacker, defender, attackerHealth, defenderHealth, new Random(seed));
    }

    /** 将两侧报名时冻结的女神、圣龙和战队状态交给公会战引擎，保留同一重试随机种子。 */
    public HeroBattleChapterScenario.Result guildWar(String scenario,
            List<HeroBattleChapterScenario.Unit> attacker, List<HeroBattleChapterScenario.Unit> defender,
            Map<Integer, HeroBattleChapterScenario.ContinuedHealth> attackerHealth,
            Map<Integer, HeroBattleChapterScenario.ContinuedHealth> defenderHealth,
            HeroBattleChapterScenario.GoddessCombatant attackerGoddess,
            HeroBattleChapterScenario.GoddessCombatant defenderGoddess, long seed,
            HeroBattleDragon attackerDragon, HeroBattleDragon defenderDragon) {
        return battles.runGuildWarFormation(scenario, attacker, defender, attackerHealth, defenderHealth,
                attackerGoddess, defenderGoddess, new Random(seed), attackerDragon, defenderDragon);
    }

    /** 竞技场沿用持久主阵容，并根据旧配置给存活双方追加每回合攻击倍率。 */
    public Preview arena(String token, String scenario, List<HeroBattleChapterScenario.ConfiguredEnemy> enemies,
                         Map<Integer, Long> attackRates, DoublePredicate decision) {
        var input = inputs.current(token);
        var report = battles.runArenaFormation(scenario, input, enemies, attackRates, decision);
        return validate(input, report);
    }

    /** 竞技场事务已锁定双方角色，使用当时的攻防持久阵容生成一份双方共用的战报。 */
    public Preview arena(String scenario, HeroBattleInputService.Input attacker, HeroBattleInputService.Input defender,
                         Map<Integer, Long> attackRates, DoublePredicate decision) {
        var report = battles.runArenaFormation(scenario, attacker, defender, attackRates, decision);
        return validate(attacker, report, defender.goddess());
    }

    /** 配置机器人列表使用真实守军的开战属性计算战力，禁止根据角色等级伪造战力。 */
    public int configuredPower(List<HeroBattleChapterScenario.ConfiguredEnemy> enemies, HeroPowerRules powers) {
        return battles.configuredPower(enemies, powers);
    }

    /** 确保不同玩法返回同样完整的战报与其阵容输入版本。 */
    private static Preview validate(HeroBattleInputService.Input input, HeroBattleChapterScenario.Result report) {
        return validate(input, report, null);
    }

    /** 只把已冻结的外观写入普通场战报，技能和伤害仍完全由原战斗引擎生成。 */
    private static Preview validate(HeroBattleInputService.Input input, HeroBattleChapterScenario.Result result,
                                    BattleGoddess defender) {
        var report = result.withAppearance(input.goddess(), defender);
        HeroBattleReplayUtils.validate(report);
        return new Preview(input.assetRevision(), input.lineupVersion(), input.formationId(), input.pending(), report);
    }
}
