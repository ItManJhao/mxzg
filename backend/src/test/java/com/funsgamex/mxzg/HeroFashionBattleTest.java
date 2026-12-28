/** 皮肤差分合同。固定同一实例、阵型与站位，使用真实借将快照和历史录像核对冻结结果。 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.dreamland.DreamlandFashionDispatch;
import com.funsgamex.mxzg.hero.HeroBattleAttributeUtils;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Unit;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroBattleInputService.Input;
import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.hero.HeroEvolutionRules;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.lineup.Lineup.Slot;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.protocol.GameProtocol.Frame;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.trial.TrialFashionDispatch;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:fashion_battle;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class HeroFashionBattleTest {
    @Autowired private ApplicationContext app;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private HeroBattleInputService inputs;
    @Autowired private HeroLineupBattleService battles;
    @Autowired private HeroEvolutionRules evolution;
    @Autowired private HeroRepository heroes;
    @Autowired private RoleRepository roles;
    @Autowired private TransactionTemplate tx;
    @Autowired private ObjectMapper mapper;
    @Autowired private GameClock clock;

    /** 源角色零级，借用方同模满级。两人改变权益后，借将与冻结阵容仍须严格命中源角色的旧数值。 */
    @ParameterizedTest
    @CsvSource({"10105008,30101001,208,200", "10305007,30305001,208,200",
            "10205021,30201211,207,200", "10205022,30205221,208,300"})
    void exactlyOneRowAcrossAllFields(int template, int fashion, int critKey, long rate) {
        var arena = new VideoServiceTest.Scenario(app);
        var owner = arena.a;
        var other = arena.b;
        jdbc.update("UPDATE game_hero SET template_id=?,star=5 WHERE id=?", template, owner.hero());
        var plain = inputs.current(owner.token());
        var expected = Map.of(101, 5L, 201, rate, 102, rate, critKey, rate);
        long end = clock.epochSeconds() + 604800;
        grant(owner.id(), template, fashion, 0, end);
        var unworn = inputs.current(owner.token());
        var first = unworn.units().getFirst();
        assertNull(first.hero().fashionId());
        assertEquals(expected, first.hero().growthAttributes());
        assertEquals(plus(plain.units().getFirst().attributes(), expected), first.attributes());
        assertEquals(plus(plain.units().getFirst().hero().panelStats().rawAttributes(), expected),
                first.hero().panelStats().rawAttributes());
        assertTrue(first.hero().panelStats().power() > plain.units().getFirst().hero().panelStats().power());

        jdbc.update("UPDATE game_hero SET fashion_id=? WHERE id=?", fashion, owner.hero());
        var dressed = inputs.current(owner.token());
        var source = dressed.units().getFirst().hero();
        assertEquals(fashion, source.fashionId());
        assertEquals(first.attributes(), dressed.units().getFirst().attributes());
        assertEquals(first.hero().panelStats(), source.panelStats());
        assertEquals(source, heroes.find(owner.id(), owner.hero()).orElseThrow());
        var defender = battles.freezeTrialDefense(inputs.current(other.token()), List.of());
        var ordinary = battles.preview(owner.token(), 1, chance -> false).battle().initial();
        var base = plain.units().getFirst();
        check(ordinary.getFirst(), base.attributes(), expected, fashion);
        var dream = battles.freezeDreamlandFormation(dressed).getFirst();
        var trial = trial(dressed, defender);
        var guild = battles.freezeGuildWarFormation(dressed).getFirst();
        var shelter = battles.shelterHero(source, evolution);
        for (var unit : List.of(dream, trial, guild)) {
            check(unit, base.attributes(), expected, fashion);
        }
        check(shelter, battles.shelterHero(base.hero(), evolution).attributes(), expected, fashion);

        var dreamDispatch = DreamlandFashionDispatch.save(app, owner.id(), end, source);
        var trialDispatch = TrialFashionDispatch.save(app, owner.id(), end, source);
        expire(owner.id());
        assertNull(heroes.find(owner.id(), owner.hero()).orElseThrow().fashionId());
        assertEquals(base.attributes(), inputs.current(owner.token()).units().getFirst().attributes());
        jdbc.update("UPDATE game_hero SET template_id=?,star=5 WHERE id=?", template, other.hero());
        grant(other.id(), template, fashion, 10, 0);
        var maximum = Map.of(101, 12L, 201, rate + 300, 102, rate + 300, critKey, rate + 300);
        assertEquals(plus(base.attributes(), maximum), inputs.current(other.token()).units().getFirst().attributes());
        var frozenDream = dreamDispatch.get();
        var frozenTrial = trialDispatch.get();
        assertEquals(source.panelStats().rawAttributes(),
                inputs.dreamlandAssistPanel(frozenDream).panelStats().rawAttributes());
        check(battles.freezeDreamlandFormation(borrow(other.id(), frozenDream)).getFirst(),
                base.attributes(), expected, fashion);
        check(trial(borrow(other.id(), frozenTrial), defender), base.attributes(), expected, fashion);
        for (var frozen : List.of(dream, guild, shelter)) {
            assertEquals(frozen, mapper.readValue(mapper.writeValueAsString(frozen), Unit.class));
        }
        var duel = battles.shelter(1, 1, shelter, battles.shelterGuard(1, 10104004, 20, 4),
                Map.of(), Map.of(), new Random(1));
        checkReplay(HeroBattleReplayProtocolUtils.encode(duel.report()), fashion);
        var war = battles.guildWar("guild-war:" + UUID.randomUUID(), List.of(guild), defender,
                Map.of(), Map.of(), 1L);
        checkReplay(HeroBattleReplayProtocolUtils.encode(war), fashion);
    }

    /** 使用真实录像馆和冻结分享，在失效后从持久记录回放。 */
    @Test
    void shareAndReplayNeverLookupCurrentFashion() throws java.io.IOException {
        var arena = new VideoServiceTest.Scenario(app);
        var player = arena.a;
        var old = battles.preview(player.token(), 1, chance -> false).battle();
        var oldWire = HeroBattleReplayProtocolUtils.encode(old);
        assertFalse(oldWire.getUnits(0).hasFashionId());
        var legacy = (ObjectNode) mapper.valueToTree(old.initial().getFirst());
        legacy.remove("fashionId");
        assertNull(mapper.treeToValue(legacy, Unit.class).fashionId());
        grant(player.id(), 10105008, 30101001, 0, clock.epochSeconds() + 604800);
        jdbc.update("UPDATE game_hero SET template_id=10105008,star=5,fashion_id=30101001 WHERE id=?", player.hero());
        var entry = arena.fight(arena.b);
        var replay = arena.video.replay(player.token(), entry.entryId(), null).battleReport();
        checkReplay(replay, 30101001);
        var id = arena.video.shareHero(player.token(), UUID.randomUUID().toString(), player.hero(), 2).shareId();
        var share = arena.video.heroDetail(player.token(), id);
        var hero = share.path("hero");
        assertEquals(30101001, hero.path("fashionId").asInt());
        var current = heroes.find(player.id(), player.hero()).orElseThrow();
        assertEquals(current.panelStats().power(), hero.path("panelStats").path("power").asInt());
        expire(player.id());
        jdbc.update("UPDATE game_hero SET fashion_id=0 WHERE id=?", player.hero());
        assertNotEquals(current.panelStats().power(), heroes.find(player.id(), player.hero()).orElseThrow().panelStats().power());
        var frozen = arena.video.heroDetail(player.token(), id);
        assertEquals(share, frozen);
        var response = Frame.parseFrom(GameProtocolCodec.encode(Map.of("version", 1, "kind", "response",
                "name", "hero.share.detail", "id", UUID.randomUUID().toString(), "connectionId", "a",
                "ok", true, "body", frozen)));
        assertEquals(30101001, response.getHeroShareDetailState().getHero().getFashionId());
        assertEquals(replay, arena.video.replay(player.token(), entry.entryId(), null).battleReport());
        assertEquals(oldWire, HeroBattleReplayProtocolUtils.encode(old));
    }

    private Input borrow(String role, HeroProfile hero) {
        return tx.execute(status -> {
            roles.lock(role);
            return inputs.forAssistedFormation(role, 1, 1, List.of(new Slot(2, hero.id())), hero);
        });
    }

    private Unit trial(Input input, List<Unit> defender) {
        return battles.trial("trial:1:1", input, defender, Map.of(), 15, chance -> false)
                .initial().getFirst();
    }

    private void grant(String role, int template, int fashion, int level, long end) {
        jdbc.update("""
                INSERT INTO game_hero_fashion(role_id,fashion_id,template_id,level,end_time_seconds)
                VALUES(?,?,?,?,?)
                """, role, fashion, template, level, end);
    }

    /** 人工推进权益边界，保留过期穿戴以覆盖尚未物理清扫的窗口。 */
    private void expire(String role) {
        jdbc.update("UPDATE game_hero_fashion SET end_time_seconds=? WHERE role_id=?", clock.epochSeconds() - 1, role);
    }

    private Map<Integer, Long> plus(Map<Integer, Long> baseline, Map<Integer, Long> expected) {
        var result = new HashMap<>(baseline);
        expected.forEach((k, v) -> result.merge(k, v, Math::addExact));
        return result;
    }

    /** 先比较所有未折算字段，含 207/208，再核对真实入场攻血防速。 */
    private void check(Unit unit, Map<Integer, Long> baseline, Map<Integer, Long> bonus, int fashion) {
        var target = plus(baseline, bonus);
        assertEquals(target, unit.attributes());
        assertEquals(HeroBattleAttributeUtils.opening(target), unit.opening());
        assertEquals(fashion, unit.fashionId());
        assertEquals(fashion, unit.portraitIconId());
    }

    private void checkReplay(BattleReplay replay, int fashion) {
        var unit = replay.getUnitsList().stream().filter(row -> row.getFaction() == 1).findFirst().orElseThrow();
        assertEquals(1, replay.getSchemaVersion());
        assertEquals(fashion, unit.getFashionId());
        assertEquals(fashion, unit.getPortraitIconId());
    }
}
