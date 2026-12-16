/**
 * 英雄推荐读模型。只取当前角色主阵正式位，沿用调用方的只读或养成事务装配穿戴、共享女神和职业科技。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.goddess.GoddessService;
import com.funsgamex.mxzg.guild.GuildTechnologyAttributes;
import com.funsgamex.mxzg.spirit.SpiritRules;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class HeroAdviceLineup {
    public record Entry(String heroId, int templateId, int position, int level, int star, int tier,
                        HeroAdviceScoreRules.Score currentScore) {}

    private record Hero(String id, int templateId, int position, int level, int star, int tier) {}

    private final JdbcTemplate jdbc;
    private final HeroEquipmentRules equipment;
    private final HeroSkillPanelRules skills;
    private final SpiritRules spirits;
    private final GuildTechnologyAttributes technology;
    private final GoddessService goddesses;

    HeroAdviceLineup(JdbcTemplate jdbc, HeroEquipmentRules equipment, HeroSkillPanelRules skills,
                     SpiritRules spirits, GuildTechnologyAttributes technology, GoddessService goddesses) {
        this.jdbc = jdbc;
        this.equipment = equipment;
        this.skills = skills;
        this.spirits = spirits;
        this.technology = technology;
        this.goddesses = goddesses;
    }

    /** 站位升序返回，空主阵不读额外养成数据。 */
    public List<Entry> load(String roleId) {
        var heroes = jdbc.query("""
                SELECT h.id,h.template_id,s.position,h.hero_level,h.star,h.stage
                  FROM game_lineup_slot s JOIN game_hero h ON h.role_id=s.role_id AND h.id=s.hero_id
                 WHERE s.role_id=? AND s.position<9 ORDER BY s.position
                """, (row, index) -> new Hero(row.getString("id"), row.getInt("template_id"),
                row.getInt("position"), row.getInt("hero_level"), row.getInt("star"), row.getInt("stage")), roleId);
        if (heroes.isEmpty()) {
            return List.of();
        }
        var worn = equipmentScores(roleId);
        var runes = spiritScores(roleId);
        var progress = technology.activeProgress(roleId);
        int goddessLevel = goddesses.unlockedLevel(roleId);
        return heroes.stream().map(hero -> {
            int profession = skills.battleIdentity(hero.templateId()).job();
            var score = HeroAdviceScoreRules.score(hero.level(), hero.star(), worn.getOrDefault(hero.id(), 0L),
                    skills.gradeScore(hero.tier()), goddessLevel, progress.get(profession), runes.getOrDefault(hero.id(), 0L));
            return new Entry(hero.id(), hero.templateId(), hero.position(), hero.level(), hero.star(), hero.tier(), score);
        }).toList();
    }

    /** 卸下后仍保留的普通装备槽位不计分，神装和附魂也不参与。 */
    private Map<String, Long> equipmentScores(String roleId) {
        var result = new HashMap<String, Long>();
        jdbc.query("""
                SELECT e.hero_id,e.template_id,e.slot FROM game_equipment e
                  JOIN game_lineup_slot s ON s.role_id=e.role_id AND s.hero_id=e.hero_id
                 WHERE s.role_id=? AND s.position<9 AND e.equipped=TRUE
                """, row -> {
            var item = equipment.require(row.getInt("template_id"), row.getInt("slot"));
            result.merge(row.getString("hero_id"), item.adviceScore(), Math::addExact);
        }, roleId);
        return result;
    }

    /** 只认持久穿戴关系，精灵穿戴未开放时背包实例一律不计分。 */
    private Map<String, Long> spiritScores(String roleId) {
        var result = new HashMap<String, Long>();
        jdbc.query("""
                SELECT r.hero_id,r.item_id FROM game_spirit r
                  JOIN game_lineup_slot s ON s.role_id=r.role_id AND s.hero_id=r.hero_id
                 WHERE s.role_id=? AND s.position<9 AND r.place>0
                """, row -> {
            result.merge(row.getString("hero_id"), (long) spirits.score(row.getInt("item_id")), Math::addExact);
        }, roleId);
        return result;
    }
}
