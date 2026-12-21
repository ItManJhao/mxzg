/** 在角色锁内记录主阵历史总星。仅读持久上阵位，不把背包或临时战斗阵容计入。 */
package com.funsgamex.mxzg.astrolabe;

import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(propagation = Propagation.MANDATORY)
public class HeroAstrolabeProgress {
    record Member(int template, int star) {}
    record Formation(int current, int peak, List<Member> members) {}

    private final JdbcTemplate jdbc;

    HeroAstrolabeProgress(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 主阵保存或上阵英雄升星时与原操作共同提交，旧号首次换阵前也记录被替换的一阵。 */
    public void observe(String role) {
        recordFormation(role);
    }

    Formation recordFormation(String role) {
        var members = jdbc.query("""
                SELECT h.template_id, h.star FROM game_lineup_slot s
                JOIN game_role r ON r.id=s.role_id
                JOIN game_hero h ON h.role_id=s.role_id AND h.id=s.hero_id
                WHERE s.role_id=? AND (s.position<>9 OR r.assistance_unlocked=TRUE)
                """, (row, n) -> new Member(row.getInt(1), row.getInt(2)), role);
        int current = members.stream().mapToInt(Member::star).sum();
        Integer previous = jdbc.query("SELECT max_star FROM game_hero_astrolabe WHERE role_id=?",
                rs -> rs.next() ? rs.getInt(1) : null, role);
        if (previous == null) {
            jdbc.update("INSERT INTO game_hero_astrolabe(role_id, max_star) VALUES (?, ?)", role, current);
        } else if (previous < current) {
            jdbc.update("UPDATE game_hero_astrolabe SET max_star=? WHERE role_id=?", current, role);
        }
        return new Formation(current, previous == null ? current : Math.max(previous, current), members);
    }
}
