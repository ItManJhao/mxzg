/**
 * 时空魔塔赛季、结算与邮件待办。封榜按区服和自然周串行，读榜不请求角色行锁。
 * 奖单主键独立防重，已投标记不随玩家删除邮件而消失。
 */
package com.funsgamex.mxzg.timetower;

import com.funsgamex.mxzg.reward.RewardReceiptPayloads.Frozen;
import java.time.LocalDate;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class TimeTowerSettlementRepository {
    record PrizeKey(String server, LocalDate week, String role) {}

    record Prize(String title, String body, String json, String hash) {}

    record Award(String role, String kind, int rank, Frozen frozen) {}

    /** 最后胜利时冻结登录秒，补结时可区分截止前活跃与跨期登录。 */
    record Participant(String role, LocalDate week, int passed, long login, long winLogin) {}

    private final JdbcTemplate jdbc;

    TimeTowerSettlementRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 常规请求不获取跨玩法共用的区服锁，缺本季或有漏结时才走锁内复核。 */
    boolean ready(String server, LocalDate week, LocalDate through) {
        return !jdbc.queryForList("""
                SELECT 1 FROM game_time_tower_season WHERE server_id=? AND season_week=?
                AND NOT EXISTS (SELECT 1 FROM game_time_tower_season
                    WHERE server_id=? AND settled_at IS NULL AND season_week<=?)
                """, Integer.class, server, week, server, through).isEmpty();
    }

    void lockServer(String server) {
        jdbc.queryForObject("SELECT id FROM game_server WHERE id=? FOR UPDATE", String.class, server);
    }

    /** 首次只建当周，已有赛季才从最后一周开始顺次补齐。 */
    LocalDate latestWeek(String server) {
        return jdbc.query("""
                SELECT season_week FROM game_time_tower_season WHERE server_id=? ORDER BY season_week DESC LIMIT 1
                """, row -> row.next() ? row.getObject(1, LocalDate.class) : null, server);
    }

    void create(String server, LocalDate week) {
        jdbc.update("INSERT INTO game_time_tower_season(server_id,season_week) VALUES(?,?)", server, week);
    }

    /** 挑战和关季使用同一行，已冻结的记录即使时钟回拨也拒绝写入。 */
    boolean lockOpen(String server, LocalDate week) {
        return !jdbc.queryForList("""
                SELECT 1 FROM game_time_tower_season WHERE server_id=? AND season_week=?
                AND settled_at IS NULL FOR UPDATE
                """, Integer.class, server, week).isEmpty();
    }

    /** 等待已进入落账的挑战提交后再读取永久进度。 */
    List<LocalDate> lockDue(String server, LocalDate through) {
        return jdbc.query("""
                SELECT season_week FROM game_time_tower_season WHERE server_id=? AND settled_at IS NULL
                AND season_week<=? ORDER BY season_week FOR UPDATE
                """, (row, index) -> row.getObject(1, LocalDate.class), server, through);
    }

    /** 各周按永久层数排序，通关数及登录时间只用于参与奖。 */
    List<Participant> participants(String server, long deadline) {
        return jdbc.query("""
                SELECT t.role_id,t.season_week,t.week_pass,r.last_login_at_seconds,t.last_win_login_at
                FROM game_time_tower_role t JOIN game_role r ON r.id=t.role_id AND r.server_id=t.server_id
                WHERE t.server_id=? AND t.current_layer>0 AND t.reached_at<?
                ORDER BY t.current_layer DESC,t.reached_at,t.best_power DESC,t.role_id
                """, (row, index) -> new Participant(row.getString(1), row.getObject(2, LocalDate.class),
                row.getInt(3), row.getLong(4), row.getLong(5)), server, deadline);
    }

    /** 冻结原表空参数邮件和奖励。同一人同一周只允许入库一次，任一批失败整季回滚。 */
    void insertPrizes(String server, LocalDate week, List<Award> awards) {
        if (awards.isEmpty()) {
            return;
        }
        jdbc.batchUpdate("""
                INSERT INTO game_time_tower_prize(server_id,season_week,role_id,prize_kind,rank_value,
                        title,body,awards_json,awards_hash) VALUES (?,?,?,?,?,?,?,?,?)
                """, awards, 256, (statement, award) -> {
            statement.setString(1, server);
            statement.setObject(2, week);
            statement.setString(3, award.role());
            statement.setString(4, award.kind());
            statement.setInt(5, award.rank());
            statement.setString(6, "梦境通天塔奖励");
            statement.setString(7, "您好！以下是您在梦境通天塔中获得的奖励，请注意查收！");
            statement.setString(8, award.frozen().json());
            statement.setString(9, award.frozen().hash());
        });
    }

    /** 即使空榜也持久记录封榜，次周成绩不得回填。 */
    void finish(String server, LocalDate week, long now) {
        if (jdbc.update("""
                UPDATE game_time_tower_season SET settled_at=?
                WHERE server_id=? AND season_week=? AND settled_at IS NULL
                """, now, server, week) != 1) {
            throw new IllegalStateException("时空魔塔赛季已结算或不存在");
        }
    }

    /** 获取到期的待办键，实际投递会在锁内复核。 */
    List<PrizeKey> pending(String server, long now, int limit) {
        return jdbc.query("""
                SELECT server_id,season_week,role_id FROM game_time_tower_prize
                WHERE server_id=? AND mail_id IS NULL AND retry_at<=?
                ORDER BY retry_at,season_week,role_id LIMIT ?
                """, (row, index) -> new PrizeKey(row.getString(1), row.getObject(2, LocalDate.class),
                row.getString(3)), server, now, limit);
    }

    /** 已由其他实例投递或延期的任务直接跳过。 */
    Prize lockPending(PrizeKey key, long now) {
        return jdbc.query("""
                SELECT title,body,awards_json,awards_hash FROM game_time_tower_prize
                WHERE server_id=? AND season_week=? AND role_id=?
                AND mail_id IS NULL AND retry_at<=? FOR UPDATE
                """, row -> row.next() ? new Prize(row.getString(1), row.getString(2), row.getString(3),
                row.getString(4)) : null, key.server(), key.week(), key.role(), now);
    }

    /** 与插入邮件同事务，若防重标记更新失败则撤销本封。 */
    void delivered(PrizeKey key, String id) {
        if (jdbc.update("""
                UPDATE game_time_tower_prize SET mail_id=? WHERE server_id=? AND season_week=?
                AND role_id=? AND mail_id IS NULL
                """, id, key.server(), key.week(), key.role()) != 1) {
            throw new IllegalStateException("时空魔塔邮件待办已变化");
        }
    }

    /** 独立延期事务不覆盖已投或已延期的结果。 */
    void defer(PrizeKey key, long now) {
        jdbc.update("""
                UPDATE game_time_tower_prize SET retry_at=? WHERE server_id=? AND season_week=?
                AND role_id=? AND mail_id IS NULL AND retry_at<=?
                """, now + 60, key.server(), key.week(), key.role(), now);
    }
}
