/** 英雄推荐本服历史最高整行。只在业务提交后以独立事务比较，不持有角色锁。 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.HeroAdviceScoreRules.Score;
import java.time.Instant;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionalEventListener;

@Repository
public class HeroAdviceBenchmark {
    /** 一次主阵快照按模板归并，持久层不接收玩家标识。 */
    public record Candidates(String serverId, Map<Integer, Score> scores) {}

    private final JdbcTemplate jdbc;

    public HeroAdviceBenchmark(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 仅查本阵实际用到的模板。未建峰的模板没有返回行。 */
    public Map<Integer, Score> find(String serverId, java.util.List<Integer> templates) {
        if (templates.isEmpty()) {
            return Map.of();
        }
        var results = new TreeMap<Integer, Score>();
        new NamedParameterJdbcTemplate(jdbc).query("""
                SELECT template_id, total_score, level_score, equip_score, star_score, grade_score,
                       goddess_score, guild_tech_score, spirit_score
                  FROM game_hero_advice_benchmark
                 WHERE server_id=:server AND template_id IN (:templates)
                """, Map.of("server", serverId, "templates", templates), row -> {
            results.put(row.getInt(1), new Score(row.getLong(2), row.getLong(3), row.getLong(4),
                    row.getLong(5), row.getLong(6), row.getLong(7), row.getLong(8), row.getLong(9)));
        });
        return results;
    }

    /** 固定模板锁序。唯一键竞争先建行或锁定旧行，再按严格总分条件替换，平分不改时间。 */
    @TransactionalEventListener
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(Candidates candidates) {
        long now = Instant.now().getEpochSecond();
        new TreeMap<>(candidates.scores()).forEach((template, score) -> {
            jdbc.update("""
                    INSERT INTO game_hero_advice_benchmark
                        (server_id, template_id, total_score, level_score, equip_score, star_score,
                         grade_score, goddess_score, guild_tech_score, spirit_score, updated_at)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?)
                    ON DUPLICATE KEY UPDATE total_score=total_score
                    """, candidates.serverId(), template, score.totalScore(), score.levelScore(),
                    score.equipScore(), score.starScore(), score.gradeScore(), score.goddessScore(),
                    score.guildTechScore(), score.spiritScore(), now);
            jdbc.update("""
                    UPDATE game_hero_advice_benchmark
                       SET total_score=?, level_score=?, equip_score=?, star_score=?, grade_score=?,
                           goddess_score=?, guild_tech_score=?, spirit_score=?, updated_at=?
                     WHERE server_id=? AND template_id=? AND total_score < ?
                    """, score.totalScore(), score.levelScore(), score.equipScore(), score.starScore(),
                    score.gradeScore(), score.goddessScore(), score.guildTechScore(), score.spiritScore(),
                    now, candidates.serverId(), template, score.totalScore());
        });
    }
}
