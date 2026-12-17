/**
 * 使用隔离角色、真实培养事务和主线阵位验证女神属性。
 * 将未解锁时的名册、战斗原值作为基线，逐步核对共享加成及主战力投影。
 */
package com.funsgamex.mxzg.goddess;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.HeroAdviceService;
import com.funsgamex.mxzg.hero.HeroBattleAttributeUtils;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.role.RoleRepository;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:goddess_training_test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.websocket.enabled=false",
        "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
@RecordApplicationEvents
class GoddessAttributesTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private HeroRepository heroes;
    @Autowired private HeroMainPowerService powers;
    @Autowired private HeroBattleInputService inputs;
    @Autowired private GoddessService goddesses;
    @Autowired private GoddessAttributes attributes;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private RoleRepository roles;
    @Autowired private InventoryService inventory;
    @Autowired private PlatformTransactionManager transactions;
    @Autowired private ApplicationEvents events;

    private record Baseline(String role, String token, List<HeroProfile> roster, HeroBattleInputService.Unit unit) {}

    /** 从即将获得首个被动的技能三级开始，验证七类动作及保留洗炼的重置。 */
    @Test
    void trainingUpdatesEveryPanelBattleAndPowerButResetKeepsPeakAndWash() {
        var base = prepare();
        var role = base.role();
        assertEquals(Map.of(), attributes.defaultAttributes(role));
        jdbc.update("UPDATE game_role SET goddess_vip=13 WHERE id=?", role);
        // 八级初始 17128 / 2027，十点经验增加 60 / 6。突破只对这部分乘 1.15。
        train(role, 1, "LEVEL", 1);
        assertProjection(base, Map.of(223, 17188L, 220, 2033L));
        train(role, 2, "BREAK", 1);
        assertProjection(base, Map.of(223, 19766L, 220, 2337L));
        train(role, 3, "SOUL", 3);
        assertProjection(base, Map.of(223, 21266L, 220, 2487L));
        train(role, 4, "WASH", 1);
        assertProjection(base, Map.of(223, 21266L, 220, 2487L, 201, 100L));
        train(role, 5, "WASH", 1);
        assertProjection(base, Map.of(223, 21266L, 220, 2487L, 201, 100L, 102, 100L));
        train(role, 6, "SKILL", 1);
        var trained = Map.of(223, 21266L, 220, 2487L, 201, 1100L, 102, 100L);
        int peak = assertProjection(base, trained);
        assertEquals(peak, maximum(role));
        train(role, 7, "REFINE", 1);
        assertEquals(peak, assertProjection(base, trained));
        assertEquals(0, peakEvents(role));
        train(role, 8, "RESET", 1);
        int reset = assertProjection(base, Map.of(223, 476L, 220, 56L, 201, 100L, 102, 100L));
        assertTrue(reset < peak);
        assertEquals(peak, maximum(role));
        assertEquals(0, peakEvents(role));
    }

    /** 主阵和候补各一名，活动前先读取无女神贡献的战斗和名册。 */
    private Baseline prepare() {
        var entered = login.login("attrs_" + id().substring(0, 10), "local-1");
        String role = entered.role().id();
        String token = "Bearer " + entered.session().accessToken();
        String deployed = id();
        jdbc.update("UPDATE game_role SET gold=2000000,diamonds=1000 WHERE id=?", role);
        jdbc.update("""
                INSERT INTO game_hero(id,role_id,template_id,hero_level,star)
                VALUES (?,?,10304012,20,4),(?,?,10204004,20,4)
                """, deployed, role, id(), role);
        jdbc.update("INSERT INTO game_lineup_slot(role_id,position,hero_id) VALUES (?,2,?)", role, deployed);
        jdbc.update("""
                INSERT INTO game_goddess_training(role_id,version,goddess_level,goddess_experience,
                    skill_level,break_level,refine_level) VALUES (?,1,8,0,3,0,0)
                """, role);
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            roles.lock(role);
            inventory.credit(role, 901501, 19);
            inventory.credit(role, 901502, 1);
            inventory.credit(role, 901503, 30);
            inventory.credit(role, 901504, 50000);
            inventory.credit(role, 901811, 3);
            inventory.credit(role, 901505, 8);
            inventory.credit(role, 901506, 2);
        });
        return new Baseline(role, token, heroes.list(role), inputs.current(token).units().getFirst());
    }

    /** 重放同一回执不能重复触发推荐或峰值任务。 */
    private void train(String role, long version, String action, int count) {
        events.clear();
        String request = id();
        var receipt = goddesses.train(role, request, version, 10201, action, count);
        assertEquals(receipt, goddesses.train(role, request, version, 10201, action, count));
        assertEquals(1, events.stream(HeroAdviceService.Changed.class).filter(e -> role.equals(e.roleId())).count());
        if (action.equals("LEVEL")) {
            assertEquals(1, peakEvents(role));
        }
    }

    /** 对照未解锁基线核验每个属性、起始战斗、持久战力及草稿预估。 */
    private int assertProjection(Baseline base, Map<Integer, Long> bonus) {
        assertEquals(bonus, attributes.defaultAttributes(base.role()));
        var roster = heroes.list(base.role());
        assertEquals(2, roster.size());
        for (int i = 0; i < roster.size(); i++) {
            var hero = roster.get(i);
            assertEquals(hero, heroes.find(base.role(), hero.id()).orElseThrow());
            assertEquals(1, hero.panelStats().includedSources().stream().filter("goddess"::equals).count());
            assertEquals(bonus, hero.growthAttributes());
            assertEquals(plus(base.roster().get(i).panelStats().rawAttributes(), bonus), hero.panelStats().rawAttributes());
        }
        var battle = inputs.current(base.token()).units().getFirst();
        var raw = plus(base.unit().attributes(), bonus);
        assertEquals(raw, battle.attributes());
        assertEquals(HeroBattleAttributeUtils.opening(raw), battle.opening());
        assertEquals(raw, inputs.currentForIdle(base.token()).units().getFirst().attributes());
        int current = powers.current(base.token()).total();
        assertEquals(current, jdbc.queryForObject("SELECT current_main_power FROM game_role WHERE id=?",
                Integer.class, base.role()));
        assertEquals(current, powers.previewDraft(base.token(), id(), List.of(battle.hero().id())).power());
        return current;
    }

    private static Map<Integer, Long> plus(Map<Integer, Long> before, Map<Integer, Long> bonus) {
        var result = new HashMap<>(before);
        bonus.forEach((key, value) -> result.merge(key, value, Long::sum));
        return result;
    }

    private int maximum(String role) {
        return jdbc.queryForObject("SELECT max_main_power FROM game_role WHERE id=?", Integer.class, role);
    }

    private long peakEvents(String role) {
        return events.stream(QuestProgressEvent.class)
                .filter(event -> role.equals(event.roleId()) && event.metric() == QuestMetric.ROLE_MAX_FIGHTING).count();
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
