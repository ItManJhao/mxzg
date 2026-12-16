/** 在隔离 H2 核对主阵英雄评分的实际数据来源与退会、空槽、未解锁边界。 */
package com.funsgamex.mxzg.hero;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.guild.GuildService;
import com.funsgamex.mxzg.hero.HeroAdviceLineup.Entry;
import com.funsgamex.mxzg.hero.HeroAdviceScoreRules.Score;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:advice_lineup;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class HeroAdviceLineupTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private GuildService guilds;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private HeroAdviceLineup lineup;

    @Test
    void readsOnlyRegularMainSlotsAndActiveEquipmentInPositionOrder() {
        String role = player();
        String warrior = hero(role, 8, 10105008, 60, 5, 4);
        String mage = hero(role, 2, 10101001, 1, 1, 0);
        hero(role, 9, 10101001, 1, 1, 0);
        for (int slot = 1; slot <= 3; slot++) {
            jdbc.update("INSERT INTO game_equipment(id,role_id,hero_id,template_id,slot,equipped) VALUES (?,?,?,?,?,?)",
                    id(), role, warrior, 1000001 + slot * 1000, slot, slot != 1);
        }
        jdbc.update("""
                INSERT INTO game_spirit(instance_id,role_id,item_id,ability_id,skills_json,wash_skills_json)
                VALUES (?,?,2000001,1,'[]','[]')
                """, id(), role);
        assertEquals(List.of(
                new Entry(mage, 10101001, 2, 1, 1, 0, new Score(300, 100, 0, 100, 100, 0, 0, 0)),
                new Entry(warrior, 10105008, 8, 60, 5, 4, new Score(6575, 3050, 25, 500, 3000, 0, 0, 0))),
                lineup.load(role));
    }

    @Test
    void usesSharedUnlockedGoddessLevelAndOnlyActiveProfessionBranch() {
        String role = player();
        String guild = guilds.change(role, new GuildService.Command(id(), GuildService.Action.CREATE,
                null, null, "推荐" + id().substring(0, 8), null)).guild().id();
        hero(role, 2, 10105008, 60, 5, 4);
        hero(role, 3, 10101001, 1, 1, 0);
        jdbc.update("UPDATE game_role SET goddess_vip=1 WHERE id=?", role);
        assertEquals(1, lineup.load(role).getFirst().currentScore().goddessScore());
        jdbc.update("""
                INSERT INTO game_goddess_training(role_id,version,goddess_level,goddess_experience,
                        skill_level,break_level,refine_level) VALUES (?,1,7,0,1,0,0)
                """, role);
        jdbc.update("INSERT INTO game_guild_technology_branch(role_id,profession,stage,step) VALUES (?,1,2,2)", role);
        var team = lineup.load(role);
        assertEquals(new Score(6590, 3050, 0, 500, 3000, 7, 33, 0), team.get(0).currentScore());
        assertEquals(new Score(307, 100, 0, 100, 100, 7, 0, 0), team.get(1).currentScore());
        guilds.change(role, new GuildService.Command(id(), GuildService.Action.LEAVE, guild, null, null, null));
        assertEquals(0, lineup.load(role).getFirst().currentScore().guildTechScore());
    }

    private String player() {
        String role = login.login("advice_" + id().substring(0, 8), "local-1").role().id();
        jdbc.update("UPDATE game_role SET role_level=50,gold=10000000,diamonds=2000 WHERE id=?", role);
        return role;
    }

    private String hero(String role, int position, int template, int level, int star, int stage) {
        String hero = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,?,?,?,?)",
                hero, role, template, level, star, stage);
        jdbc.update("INSERT INTO game_lineup_slot(role_id,position,hero_id) VALUES (?,?,?)", role, position, hero);
        return hero;
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
