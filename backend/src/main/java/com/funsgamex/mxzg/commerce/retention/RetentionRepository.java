/** 福利持久化。进度、两条充值轨和权利的读写均由调用方先锁定角色。 */
package com.funsgamex.mxzg.commerce.retention;

import com.funsgamex.mxzg.commerce.retention.RetentionService.Kind;
import com.funsgamex.mxzg.commerce.retention.RetentionService.Slot;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads.Frozen;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class RetentionRepository {
    record Actor(String server, String role, int level) {}
    record Key(Kind kind, String period, int tier, Slot slot) {}
    record Right(Key key, String state, Frozen reward) {}
    record Request(String command, Frozen receipt) {}

    private final JdbcTemplate jdbc;

    RetentionRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    Actor lock(String role) {
        return jdbc.query("SELECT server_id, role_level FROM game_role WHERE id=? FOR UPDATE",
                (row, i) -> new Actor(row.getString(1), role, row.getInt(2)), role).stream().findFirst().orElse(null);
    }

    Long openedAt(String server) {
        return jdbc.query("SELECT opened_at_seconds FROM game_server WHERE id=?",
                rows -> rows.next() ? rows.getObject(1, Long.class) : null, server);
    }

    /** 每次加锁单独装载，不跨事务缓存可变对象。 */
    RetentionProgress load(Actor actor) {
        var progress = new RetentionProgress(actor);
        jdbc.query("""
                SELECT revision, server_date, login_days, last_login_date, signed_days, signed_today,
                       role_level, opening_month, paid_today FROM game_retention_progress WHERE server_id=? AND role_id=?
                """, row -> {
            progress.revision = row.getLong(1);
            progress.date = row.getObject(2, LocalDate.class);
            progress.loginDays = row.getInt(3);
            progress.lastLogin = row.getObject(4, LocalDate.class);
            progress.signedDays = row.getInt(5);
            progress.signedToday = row.getInt(6);
            progress.level = row.getInt(7);
            progress.opening = row.getBoolean(8);
            progress.paidToday = row.getBoolean(9);
        }, actor.server(), actor.role());
        jdbc.query("""
                SELECT track, round_no, accrual_minor, reached_days, last_reached_date
                FROM game_retention_recharge_track WHERE server_id=? AND role_id=?
                """, row -> {
            var track = "LOW".equals(row.getString(1)) ? progress.low : progress.high;
            track.round = row.getInt(2);
            track.amount = row.getLong(3);
            track.days = row.getInt(4);
            track.lastReached = row.getObject(5, LocalDate.class);
        }, actor.server(), actor.role());
        return progress;
    }

    void save(RetentionProgress p) {
        var actor = p.actor;
        jdbc.update("""
                INSERT INTO game_retention_progress
                  (server_id,role_id,revision,server_date,login_days,last_login_date,signed_days,signed_today,role_level,opening_month,paid_today)
                VALUES (?,?,?,?,?,?,?,?,?,?,?)
                ON DUPLICATE KEY UPDATE revision=VALUES(revision),server_date=VALUES(server_date),
                    login_days=VALUES(login_days),last_login_date=VALUES(last_login_date),
                    signed_days=VALUES(signed_days),signed_today=VALUES(signed_today),
                    role_level=VALUES(role_level),opening_month=VALUES(opening_month),paid_today=VALUES(paid_today)
                """, actor.server(), actor.role(), p.revision, p.date, p.loginDays, p.lastLogin,
                p.signedDays, p.signedToday, p.level, p.opening, p.paidToday);
        for (var track : List.of(p.low, p.high)) {
            jdbc.update("""
                    INSERT INTO game_retention_recharge_track
                      (server_id,role_id,track,round_no,accrual_date,accrual_minor,reached_days,last_reached_date)
                    VALUES (?,?,?,?,?,?,?,?)
                    ON DUPLICATE KEY UPDATE round_no=VALUES(round_no),accrual_date=VALUES(accrual_date),
                        accrual_minor=VALUES(accrual_minor),reached_days=VALUES(reached_days),
                        last_reached_date=VALUES(last_reached_date)
                    """, actor.server(), actor.role(), track.name, track.round, p.date, track.amount,
                    track.days, track.lastReached);
        }
    }

    /** 只读终身七登、本日签到及两条当前轮次的权利。 */
    Map<Key, Right> rights(RetentionProgress p) {
        Map<Key, Right> rights = new HashMap<>();
        jdbc.query("""
                SELECT kind, period_key, tier_index, slot, state, reward_json, reward_hash
                FROM game_retention_entitlement WHERE server_id=? AND role_id=? AND
                  (kind='SEVEN_DAY_LOGIN' OR (kind='MONTHLY_SIGN_IN' AND period_key=?)
                   OR (kind='RECHARGE_DAYS_LOW' AND period_key=?)
                   OR (kind='RECHARGE_DAYS_HIGH' AND period_key=?))
                """, row -> {
            var key = new Key(Kind.valueOf(row.getString(1)), row.getString(2), row.getInt(3),
                    Slot.valueOf(row.getString(4)));
            rights.put(key, new Right(key, row.getString(5), new Frozen(row.getString(6), row.getString(7))));
        }, p.actor.server(), p.actor.role(), p.date.toString(), p.low.period(), p.high.period());
        return rights;
    }

    void insert(RetentionProgress p, Key key, Frozen reward, boolean paid) {
        jdbc.update("""
                INSERT INTO game_retention_entitlement
                  (server_id,role_id,kind,period_key,tier_index,slot,earned_date,state,reward_json,reward_hash,mail_key)
                VALUES (?,?,?,?,?,?,?,?,?,?,?)
                """, p.actor.server(), p.actor.role(), key.kind().name(), key.period(), key.tier(), key.slot().name(),
                p.date, paid ? "AVAILABLE" : "CLAIMED", reward.json(), reward.hash(),
                paid ? UUID.randomUUID().toString() : null);
    }

    /** 旧日权利离开手领集合，切轮、邮件失败或邮件删除都不会重新开放手领。 */
    void enqueueExpired(Actor actor, LocalDate today) {
        jdbc.update("""
                UPDATE game_retention_entitlement SET state='MAIL_PENDING'
                WHERE server_id=? AND role_id=? AND state='AVAILABLE' AND earned_date<?
                """, actor.server(), actor.role(), today);
    }

    boolean isPending(Actor actor, Key key) {
        return jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_retention_entitlement
                WHERE server_id=? AND role_id=? AND kind=? AND period_key=? AND tier_index=?
                    AND slot='PRIMARY' AND state='MAIL_PENDING'
                """, Integer.class, actor.server(), actor.role(), key.kind().name(), key.period(), key.tier()) == 1;
    }

    List<Right> pending(Actor actor) {
        return jdbc.query("""
                SELECT kind,period_key,tier_index,reward_json,reward_hash FROM game_retention_entitlement
                WHERE server_id=? AND role_id=? AND state='MAIL_PENDING'
                ORDER BY earned_date, kind, tier_index
                """, (row, i) -> new Right(new Key(Kind.valueOf(row.getString(1)), row.getString(2),
                        row.getInt(3), Slot.PRIMARY), "MAIL_PENDING", new Frozen(row.getString(4), row.getString(5))),
                actor.server(), actor.role());
    }

    /** 状态竞争失败必须回滚同一事务的发奖或投信。 */
    void settle(Actor actor, Key key, String mailId) {
        int updated = jdbc.update("""
                UPDATE game_retention_entitlement SET state=?,mail_id=?
                WHERE server_id=? AND role_id=? AND kind=? AND period_key=? AND tier_index=? AND slot=? AND state=?
                """, mailId == null ? "CLAIMED" : "MAIL_SENT", mailId, actor.server(), actor.role(), key.kind().name(),
                key.period(), key.tier(), key.slot().name(), mailId == null ? "AVAILABLE" : "MAIL_PENDING");
        if (updated != 1) {
            throw new IllegalStateException("福利权利已结算或不存在");
        }
    }

    Request request(Actor actor, String id) {
        return jdbc.query("""
                SELECT command_key,receipt_json,receipt_hash FROM game_retention_request
                WHERE server_id=? AND role_id=? AND request_id=?
                """, (row, i) -> new Request(row.getString(1), new Frozen(row.getString(2), row.getString(3))),
                actor.server(), actor.role(), id).stream().findFirst().orElse(null);
    }

    void remember(Actor actor, String id, String command, Frozen receipt) {
        jdbc.update("""
                INSERT INTO game_retention_request(server_id,role_id,request_id,command_key,receipt_json,receipt_hash)
                VALUES (?,?,?,?,?,?)
                """, actor.server(), actor.role(), id, command, receipt.json(), receipt.hash());
    }
}
