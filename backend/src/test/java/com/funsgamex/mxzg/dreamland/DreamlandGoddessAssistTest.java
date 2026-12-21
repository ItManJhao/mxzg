/** 在隔离数据库往返真实派遣快照，核对借用时英雄只保留派遣者当时的女神加成。 */
package com.funsgamex.mxzg.dreamland;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.talent.HeroTalentService;
import com.funsgamex.mxzg.dreamland.DreamlandAssistRepository.HeroSnapshot;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.lineup.Lineup.Slot;
import com.funsgamex.mxzg.role.RoleRepository;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:goddess_training_test;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.websocket.enabled=false",
        "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class DreamlandGoddessAssistTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private SessionService sessions;
    @Autowired private HeroTalentService talents;
    @Autowired private HeroRepository heroes;
    @Autowired private HeroBattleInputService inputs;
    @Autowired private DreamlandAssistRepository assists;
    @Autowired private RoleRepository roles;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private PlatformTransactionManager transactions;

    /** 派遣后双方养成不同，借用方以相同站位验证开场属性和重建面板均与原派遣者一致。 */
    @Test
    void borrowedHeroKeepsDispatchTimeGoddessWithoutEitherOwnersCurrentBonuses() {
        String sender = player(3);
        String borrower = player(7);
        String heroId = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10304012,20,4)",
                heroId, sender);
        var slots = List.of(new Slot(2, heroId));
        long resetAt = 1_800_000_000L;
        var transaction = new TransactionTemplate(transactions);
        var original = transaction.execute(status -> {
            roles.lock(sender);
            var unit = inputs.forFormation(sender, 1, 1, slots).units().getFirst();
            assists.saveDispatch(sender, resetAt, HeroSnapshot.capture(unit.hero()));
            return unit;
        });
        jdbc.update("UPDATE game_goddess_training SET soul_count=10 WHERE role_id=?", sender);
        assertNotEquals(original.hero().growthAttributes(), heroes.find(sender, heroId).orElseThrow().growthAttributes());
        transaction.executeWithoutResult(status -> {
            roles.lock(borrower);
            var frozen = assists.ownDispatch(sender, resetAt).hero().battleHero();
            var rebuilt = inputs.dreamlandAssistPanel(frozen);
            assertEquals(Map.of(223, 1976L, 220, 206L), rebuilt.growthAttributes());
            assertEquals(original.hero().panelStats().rawAttributes(), rebuilt.panelStats().rawAttributes());
            assertEquals(original.hero().panelStats().power(), rebuilt.panelStats().power());
            var borrowed = inputs.forAssistedFormation(borrower, 1, 1, slots, frozen).units().getFirst();
            assertEquals(original.attributes(), borrowed.attributes());
            assertEquals(original.opening(), borrowed.opening());
        });
    }

    /** 派遣时已折入的迅捷不能再加一遍，护盾也不跟随出借者升级或遗忘。 */
    @Test
    void assistRetainsTalentAttributesAndSkillsAtDispatch() {
        var sender = player(3);
        var borrower = player(7);
        var hero = UUID.randomUUID().toString();
        var token = "Bearer " + sessions.issue(sender).accessToken();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10105008,80,11)",
                hero, sender);
        jdbc.update("UPDATE game_role SET diamonds=1000 WHERE id=?", sender);
        for (int item : List.of(920001, 920049, 901401)) {
            jdbc.update("INSERT INTO game_inventory(role_id,item_id,quantity,instance_id) VALUES (?,?,?,?)",
                    sender, item, item == 901401 ? 20000 : 4, UUID.randomUUID().toString());
        }
        talents.learn(token, UUID.randomUUID().toString(), hero, 1, 150010001);
        talents.learn(token, UUID.randomUUID().toString(), hero, 2, 150490001);
        var slots = List.of(new Slot(2, hero));
        var tx = new TransactionTemplate(transactions);
        long reset = 1_800_000_000L;
        var dispatched = tx.execute(status -> {
            roles.lock(sender);
            var unit = inputs.forFormation(sender, 1, 1, slots).units().getFirst();
            assists.saveDispatch(sender, reset, HeroSnapshot.capture(unit.hero()));
            return unit;
        });
        for (int slot : List.of(1, 2)) {
            talents.upgrade(token, UUID.randomUUID().toString(), hero, slot);
            talents.forget(token, UUID.randomUUID().toString(), hero, slot);
        }
        tx.executeWithoutResult(status -> {
            roles.lock(borrower);
            var frozen = assists.ownDispatch(sender, reset).hero().battleHero();
            var live = heroes.find(sender, hero).orElseThrow();
            assertNotEquals(live.growthAttributes(), frozen.growthAttributes());
            assertNotEquals(live.loadoutSkills(), frozen.loadoutSkills());
            assertEquals(dispatched.hero().loadoutSkills(), frozen.loadoutSkills());
            assertEquals(dispatched.hero().panelStats().rawAttributes(),
                    inputs.dreamlandAssistPanel(frozen).panelStats().rawAttributes());
            var borrowed = inputs.forAssistedFormation(borrower, 1, 1, slots, frozen).units().getFirst();
            assertEquals(dispatched.attributes(), borrowed.attributes());
            assertEquals(dispatched.skills(), borrowed.skills());
            assertEquals(dispatched.opening(), borrowed.opening());
        });
    }

    /** 两个隔离角色使用同一基础等级、不同铸魂量。 */
    private String player(int souls) {
        String role = login.login("assist_" + UUID.randomUUID().toString().substring(0, 8), "local-1").role().id();
        jdbc.update("UPDATE game_role SET goddess_vip=13 WHERE id=?", role);
        jdbc.update("""
                INSERT INTO game_goddess_training(role_id,version,goddess_level,goddess_experience,
                    skill_level,break_level,refine_level,soul_count) VALUES (?,1,1,0,1,0,0,?)
                """, role, souls);
        return role;
    }
}
