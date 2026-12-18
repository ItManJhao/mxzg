/**
 * 先知面板和战报契约回归。使用正式选择器取等级，在独立队伍中验证不会重复加成，
 * 再逐事件对照 Protobuf 往返后的实例、归属、到期轮和生命。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Unit;
import com.funsgamex.mxzg.hero.HeroEvolutionRules.Skill;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplayEvent;
import java.io.IOException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.junit.jupiter.api.Assertions.*;

class HeroBattleProphetReplayTest extends HeroBattleProphetFixture {
    /** 前六行是芭芭拉 162 与卡卡 152。其后是同结构的五名光环被动共十四级，赛娜 L3 混合被动在独立用例验证。 */
    @ParameterizedTest
    @CsvSource({
        "10505016,1,1000,201,2000,207,500", "10505016,2,1500,201,3000,207,1000", "10505016,3,2000,201,4000,207,1500",
        "10505015,1,1000,201,1000,101,5", "10505015,2,1500,201,1500,101,10", "10505015,3,2000,201,2000,101,15",
        "10505017,1,1000,201,2000,204,500", "10505017,2,1500,201,3000,204,1000", "10505017,3,2000,201,4000,204,1500",
        "10505018,1,2000,201,1000,204,500", "10505018,2,3000,201,1500,204,1000",
        "10505019,1,3000,202,1000,291,0", "10505019,2,4000,202,1500,291,500", "10505019,3,5000,202,2000,291,1000",
        "10505020,1,1000,201,2000,207,500", "10505020,2,1000,201,3000,207,1500", "10505020,3,1500,201,4000,207,2000",
        "10505021,1,2000,201,1000,204,500", "10505021,2,3000,201,1500,204,1000", "10505021,3,4000,201,2000,204,1500"
    })
    void countsStaticBonusesOnce(int template, int level, long hp, int stat, long amount, int other, long bonus) {
        int star = switch (level) {
            case 1 -> 5;
            case 2 -> 6;
            default -> 8;
        };
        var passive = new Skill(template * 10 + 2, level);
        assertTrue(RULES.select(template, star, 1).contains(passive));
        var additions = new HashMap<Integer, Long>();
        RULES.contribute(template, star, 1, (key, value) -> additions.merge(key, value, Long::sum));
        assertEquals(Map.of(102, hp, stat, amount, other, bonus), additions);

        var base = unit(1, template, passive);
        var attributes = new HashMap<>(base.attributes());
        additions.forEach((key, value) -> attributes.merge(key, value, Long::sum));
        var opening = HeroBattleAttributeUtils.opening(attributes);
        var actor = new Unit(1, 1, template, 100, star, 1, 1, attributes, opening, base.skills());
        var result = SCENARIO.runIndependentDuel(List.of(actor, unit(9, NEUTRAL, 100, 1000)), p -> p >= 1);
        assertEquals(1, result.rounds());
        assertEquals(opening.attack(), result.damages().getFirst().incoming());
        assertTrue(result.frames().getFirst().trace().isEmpty());
        assertEquals(opening.maxHp(), result.finalHp().get(1));
    }

    /** 同为 3 类且计面板，赛娜 L3 必须走混合树，仍不允许按纯静态被动放行。 */
    @Test
    void nestedStaticAttributeIsNotCoveredByThePlainPanelRule() {
        var rare = RULES.battleSchedule(List.of(new Skill(105050182, 3))).getFirst();
        assertThrows(IllegalArgumentException.class, () -> RULES.validateStaticPanelSkill(rare));
        SCENARIO.requireSupportedSkill(rare);
    }

    /** 单敌使随机目标唯一，整队均在 302 候选上限内。逐帧核对实际血量和实例，迁移后使用原来源、原到期轮。 */
    @Test
    void roundTripsAllFiveHeroesAndReplaysTransferredBuffs() throws IOException {
        var lineup = List.of(
                unit(1, GENESIS, new Skill(104050151, 2), new Skill(104050154, 1)),
                unit(9, KAKA, new Skill(105050151, 6), new Skill(105050154, 6)),
                unit(10, BARBARA, new Skill(105050163, 3), new Skill(105050164, 3)),
                unit(11, SAKURA, new Skill(104050161, 6), new Skill(104050163, 6), new Skill(104050164, 3)),
                unit(12, FOX, new Skill(104040133, 1)));
        var report = SCENARIO.runIndependentTeams(lineup, p -> p > 0);
        var wire = HeroBattleReplayProtocolUtils.encode(report);
        var replay = BattleReplay.parseFrom(wire.toByteArray());
        assertEquals(wire, replay);
        var health = new HashMap<Integer, Long>();
        replay.getUnitsList().forEach(u -> health.put(u.getUnitId(), u.getInitialHp()));
        var buffs = new HashMap<Long, BattleReplayEvent>();
        for (var phase : replay.getPhasesList()) {
            var events = phase.getEventsList();
            for (var event : events) {
                int id = event.getTargetId();
                switch (event.getKind()) {
                    case "damage", "recovery", "revival" -> health.merge(id, event.getActualHpChange(), Long::sum);
                    case "buff.upsert" -> assertNull(buffs.put(event.getBuffInstanceId(), event));
                    case "buff.remove" -> {
                        var applied = buffs.remove(event.getBuffInstanceId());
                        assertNotNull(applied);
                        assertEquals(id, applied.getTargetId());
                        assertEquals(event.getSourceId(), applied.getSourceId());
                        assertEquals(event.getConfigId(), applied.getConfigId());
                        assertEquals(event.getExpiresAtRound(), applied.getExpiresAtRound());
                    }
                }
            }
        }
        assertEquals(report.finalHp(), health);
        replay.getUnitsList().forEach(u -> assertEquals(u.getFinalHp(), health.get(u.getUnitId())));
        var first = replay.getPhasesList().stream().filter(p -> p.getRound() == 1 && p.getSourceId() == 9)
                .findFirst().orElseThrow().getEventsList();
        var migrated = first.stream().filter(e -> e.getConfigId() == 4151302).toList();
        assertEquals(List.of("buff.remove", "buff.upsert", "buff.remove", "buff.upsert"),
                migrated.stream().map(BattleReplayEvent::getKind).toList());
        assertEquals(List.of(9, 1, 10, 1), migrated.stream().map(BattleReplayEvent::getTargetId).toList());
        assertTrue(migrated.stream().allMatch(e -> e.getSourceId() == 1 && e.getExpiresAtRound() == 3));
        assertTrue(first.stream().anyMatch(e -> e.getKind().equals("skill.begin") && e.getConfigId() == 105050151
                && e.getSkillLevel() == 6 && e.getSkillType() == 1));
        assertTrue(replay.getPhasesList().stream().anyMatch(p -> p.getRound() == 4 && p.getSourceId() == 0
                && p.getEventsList().stream().anyMatch(e -> e.getKind().equals("damage")
                        && e.getConfigId() == 5163403 && e.getSourceId() == 10)));
    }
}
