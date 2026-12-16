/** 主线共用阵位持久化，调用方持有角色锁，保存前统一检查置换中的英雄。 */
package com.funsgamex.mxzg.lineup;

import com.funsgamex.mxzg.hero.HeroAdviceService;
import com.funsgamex.mxzg.hero.HeroOccupancy;
import java.util.ArrayList;
import java.util.List;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class LineupRepository {
    private final JdbcTemplate jdbc;
    private final HeroOccupancy occupancy;
    private final ApplicationEventPublisher events;

    /** 新旧主线布阵入口共用角色事务与占用规则。 */
    public LineupRepository(JdbcTemplate jdbc, HeroOccupancy occupancy, ApplicationEventPublisher events) {
        this.jdbc = jdbc;
        this.occupancy = occupancy;
        this.events = events;
    }

    /** 从同一次查询读取版本和全部站位，允许空阵容。 */
    public Lineup read(String roleId) {
        return jdbc.query("SELECT r.lineup_version, s.position, s.hero_id FROM game_role r " +
            "LEFT JOIN game_lineup_slot s ON s.role_id = r.id WHERE r.id = ? ORDER BY s.position",
            rows -> {
                if (!rows.next()) throw new IllegalStateException("Role missing");
                long version = rows.getLong("lineup_version");
                var slots = new ArrayList<Lineup.Slot>();
                do {
                    String heroId = rows.getString("hero_id");
                    if (heroId != null) slots.add(new Lineup.Slot(rows.getInt("position"), heroId));
                } while (rows.next());
                return new Lineup(version, slots);
            }, roleId);
    }

    /** 锁定角色并读取阵容版本。 */
    public long lockVersion(String roleId) {
        return jdbc.queryForObject("SELECT lineup_version FROM game_role WHERE id = ? FOR UPDATE", Long.class, roleId);
    }

    /** 全部新阵位通过置换检查后才清空旧阵位并递增持久版本。 */
    public void replace(String roleId, List<Lineup.Slot> slots) {
        occupancy.requireFormationAvailable(roleId, slots);
        jdbc.update("DELETE FROM game_lineup_slot WHERE role_id = ?", roleId);
        for (var slot : slots) {
            jdbc.update("INSERT INTO game_lineup_slot(role_id, position, hero_id) VALUES (?, ?, ?)",
                    roleId, slot.position(), slot.heroId());
        }
        jdbc.update("UPDATE game_role SET lineup_version = lineup_version + 1 WHERE id = ?", roleId);
        events.publishEvent(new HeroAdviceService.Changed(roleId));
    }
}
