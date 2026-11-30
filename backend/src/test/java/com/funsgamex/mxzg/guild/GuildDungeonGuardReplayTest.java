/** 公会副本原策划守军实战审计。逐关运行真实执行器，并可导出战报供客户端复验。 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.hero.HeroBattleAttributeUtils;
import com.funsgamex.mxzg.hero.HeroBattleElementRules;
import com.funsgamex.mxzg.hero.HeroBattleEventProcessor.Actor;
import com.funsgamex.mxzg.hero.HeroBattleHealingExecutor;
import com.funsgamex.mxzg.hero.HeroBattleHealingExecutor.State;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.hero.HeroEvolutionRules;
import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.hero.HeroSkillPanelRules;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class GuildDungeonGuardReplayTest {
    /** 按连续编号执行完整配置，校验守军实际出手和可编码战报。导出开关关闭时不写文件。 */
    @Test
    void guardsActAcrossTheConfiguredBossCatalog() throws Exception {
        boolean export = Boolean.getBoolean("mxzg.test.guild-dungeon.export-replays");
        var directory = Path.of("target", "guild-dungeon-guard-replays");
        if (export) {
            Files.createDirectories(directory);
        }

        var mapper = new ObjectMapper();
        GuildDungeonRules.Settings settings;
        try (var input = getClass().getResourceAsStream("/gameplay/guild-dungeon-rules.json")) {
            assertNotNull(input, "缺少公会副本策划目录");
            settings = mapper.readValue(input, GuildDungeonRules.Settings.class);
        }
        assertEquals(220, settings.bosses().size());
        var simulator = new HeroLineupBattleService(null, mapper);
        var observer = observerFormation(mapper);
        for (int index = 0; index < settings.bosses().size(); index++) {
            var boss = settings.bosses().get(index);
            assertEquals(index + 1, boss.id());
            String scenario = "guild-dungeon:" + boss.id();
            long maximumHp = assertDoesNotThrow(() -> simulator.guildBossMaximumHealth(boss.enemy(), true), scenario);
            var result = assertDoesNotThrow(() -> simulator.guildBoss(scenario, observer, boss.enemy(),
                    maximumHp, chance -> chance > 0D), scenario);
            assertEquals(scenario, result.battle().scenario());
            int defenderId = boss.position() + 8;
            assertTrue(result.battle().turns().stream().anyMatch(turn -> turn.sourceId() == defenderId),
                    "公会首领须真实出手：" + boss.id());
            var replay = HeroBattleReplayProtocolUtils.encode(result.battle());
            if (export) {
                Files.write(directory.resolve("boss-" + boss.id() + ".pb"), replay.toByteArray());
            }
        }
    }

    /** 水史莱姆普攻只冰冻实际命中者，三档概率和一回合受击计数沿旧配置。 */
    @Test
    void ordinaryDamageAppliesConfiguredFreezeToVictim() {
        var mapper = new ObjectMapper();
        var rules = new HeroSkillPanelRules(mapper);
        var elements = new HeroBattleElementRules(mapper);
        for (int level = 1; level <= 3; level++) {
            var battle = passiveBattle(rules, 10204017, 10000);
            battle.initializePassive(1, 102040173, level);
            int freezeId = 2173200 + level;
            assertTrue(battle.buffs(2).isEmpty());
            battle.beginRound(1, List.of(1, 2), elements, chance -> chance > 0D);
            double freezeRate = List.of(0.15D, 0.25D, 0.30D).get(level - 1);
            var freeze = rules.battleFrozenDefinition(freezeId);
            assertEquals(freezeRate, freeze.rate());
            assertEquals(999, freeze.hitCount());
            battle.act(1, 2, 100, elements, chance -> chance > 0D);
            var effect = battle.buffs(2).getFirst();
            assertEquals(freezeId, effect.spec().id());
            assertEquals(1, effect.sourceId());
            // 旧伤害链先执行攻击方的冰冻，再触发防守方受击，消耗本次命中的一次计数。
            assertEquals(998L, effect.value());
            assertEquals(2, effect.expiresAt());
            battle.beginRound(2, List.of(1, 2), elements, chance -> chance > 0D);
            assertTrue(battle.buffs(2).isEmpty());
        }
    }

    /** 荆棘之炎只在开战判定监听概率，命中后两回合各按原攻击倍率扣血。 */
    @Test
    void ordinaryDamageTicksLeveledBurnAfterOpeningRoll() {
        var mapper = new ObjectMapper();
        var rules = new HeroSkillPanelRules(mapper);
        var elements = new HeroBattleElementRules(mapper);
        var rejected = passiveBattle(rules, 10104005, 4001);
        rejected.initializePassive(1, 101040053, 2);
        assertTrue(rejected.buffs(1).isEmpty());

        for (int level = 1; level <= 3; level++) {
            var battle = passiveBattle(rules, 10104005, 4000);
            int burnId = 1053200 + level;
            battle.initializePassive(1, 101040053, level);
            assertEquals(1053100 + level, battle.buffs(1).getFirst().spec().id());
            battle.beginRound(1, List.of(1, 2), elements, chance -> chance > 0D);
            battle.act(1, 2, 100, elements, chance -> chance > 0D);
            assertEquals(burnId, battle.buffs(2).getFirst().spec().id());
            battle.beginRound(2, List.of(1, 2), elements, chance -> chance > 0D);
            battle.beginRound(3, List.of(1, 2), elements, chance -> chance > 0D);
            assertTrue(battle.buffs(2).isEmpty());
            long tick = level == 1 ? -225L : -375L;
            assertEquals(List.of(tick, tick), battle.damages().stream().filter(hit -> hit.buffId() == burnId)
                    .map(HeroBattleHealingExecutor.Damage::actual).toList());
        }
    }

    /** 建立独立双人实战，固定开战监听摇点，保留旧普通攻击和回合伤害链。 */
    private static HeroBattleHealingExecutor passiveBattle(HeroSkillPanelRules rules, int template,
                                                           int openingMinimumRate) {
        int target = 10105020;
        var caster = new State(new Actor(1, rules.battleSchedule(List.of(new Skill(template * 10, 0)))),
                1, 1, 10000, 10000, 1000, 0, 0, 0);
        var victim = new State(new Actor(2, rules.battleSchedule(List.of(new Skill(target * 10, 0)))),
                2, 1, 10000, 10000, 1000, 0, 0, 0);
        var battle = new HeroBattleHealingExecutor(rules, List.of(caster, victim),
                new HeroBattleHealingExecutor.RandomDecision() {
                    @Override
                    public boolean hit(int rate) {
                        return rate >= openingMinimumRate;
                    }

                    @Override
                    public int index(int bound) {
                        return 0;
                    }
                });
        var attributes = Map.of(101, 100L, 150, 500L, 220, 1000L, 223, 10000L, 224, 0L);
        battle.bindCombatData(1, template, attributes);
        battle.bindCombatData(2, target, attributes);
        return battle;
    }

    /** 使用真实阵位、英雄和普攻，测试专用高生命与低攻击让守军有足够的出手时间。 */
    private static HeroBattleInputService.Input observerFormation(ObjectMapper mapper) {
        var growth = new HeroGrowthRules(mapper);
        var skills = new HeroSkillPanelRules(mapper);
        var elements = new HeroBattleElementRules(mapper);
        int[] positions = {2, 3, 5, 6, 7, 8};
        int[] templates = {10204013, 10105010, 10205011, 10105011, 10305010, 10205023};
        int level = 100;
        int star = 9;
        int stage = 3;
        var units = new ArrayList<HeroBattleInputService.Unit>();
        for (int index = 0; index < positions.length; index++) {
            int position = positions[index];
            int template = templates[index];
            var stats = growth.stats(template, star, level, stage);
            var profile = new HeroProfile(Integer.toString(position), template, level, star, false, true, stage, stats,
                    null, null, new HeroEvolutionRules.State(0, 0, null), null, Map.of(), List.of());
            var attributes = Map.of(101, (long) stats.spd(), 150, 500L, 220, 1L, 223, 5_000_000L,
                    224, (long) stats.def());
            var ordinary = skills.battleSchedule(skills.select(template, star, stage)).stream()
                    .filter(skill -> skill.activeType() == 2)
                    .toList();
            units.add(new HeroBattleInputService.Unit(position, profile, attributes, List.of(),
                    HeroBattleAttributeUtils.opening(attributes), ordinary, elements.element(template)));
        }
        return new HeroBattleInputService.Input(0, 0, 1, units, List.of());
    }
}
