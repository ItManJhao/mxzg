/**
 * 浮空岛日场、结算名单和邮件待办的 SQL。结算不读写角色资产，投递不请求区服锁。
 * 与战斗共享场次行锁，落奖只使用锁定后读取的同一日正伤害记录。
 */
package com.funsgamex.mxzg.floating;

import com.funsgamex.mxzg.reward.RewardReceiptPayloads.Frozen;
import java.time.LocalDate;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class FloatingIslandsSettlementRepository {
    /** 两个邮件模板及其单个参数，达标奖传入的是最高达成档门槛。 */
    enum Kind {
        RANK(990000571, "浮空岛伤害排名奖励", "您对浮空岛的boss造成了巨大的伤害！最终输出排名第[1]名！特此发放奖励！"),
        DAMAGE(990000561, "浮空岛伤害达标奖励", "经过大家的努力，浮空岛的boss被击退！最终达成了[1]的输出奖励！");

        final int titleKey;
        final String title;
        final String body;

        Kind(int titleKey, String title, String body) {
            this.titleKey = titleKey;
            this.title = title;
            this.body = body;
        }
    }

    /** 每日每服每人每种奖励独立防重，邮件过期后依然保留已投递标记。 */
    record PrizeKey(String server, LocalDate day, String role, Kind kind) {}

    /** 保留冻结时的原文和附件，不按投递当天的配置重算奖励。 */
    record Prize(String title, String body, String parameter, String json, String hash) {}

    /** 结算时一行待入库的角色、奖励模板、参数和校验过的附件。 */
    record Award(String role, Kind kind, long parameter, Frozen frozen) {}

    /** 已过截止时刻且加锁后仍未结算的一场。 */
    record ClosedSession(LocalDate day, long damage) {}

    private final JdbcTemplate jdbc;

    FloatingIslandsSettlementRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 通常请求无历史待办，无需占用跨玩法共享的区服行锁。 */
    boolean hasDue(String server, LocalDate through) {
        return !jdbc.queryForList("""
                SELECT 1 FROM game_floating_session WHERE server_id=? AND settled_at IS NULL
                AND session_day<=? LIMIT 1
                """, Integer.class, server, through).isEmpty();
    }

    boolean exists(String server, LocalDate day) {
        return !jdbc.queryForList("SELECT 1 FROM game_floating_session WHERE server_id=? AND session_day=?",
                Integer.class, server, day).isEmpty();
    }

    /** 同服跨实例串行创场和补结；持有角色锁时不得调用。 */
    void lockServer(String server) {
        jdbc.queryForObject("SELECT id FROM game_server WHERE id=? FOR UPDATE", String.class, server);
    }

    /** 区服已锁，按实际开放日期建唯一场次，禁止因时钟回拨覆盖已有记录。 */
    void create(String server, LocalDate day) {
        jdbc.update("INSERT INTO game_floating_session(server_id,session_day) VALUES(?,?)", server, day);
    }

    /** 战斗或购次的最后写入入口。和结算互斥，压秒时若已落榜绝不改写。 */
    boolean lockOpen(String server, LocalDate day) {
        return !jdbc.queryForList("""
                SELECT 1 FROM game_floating_session WHERE server_id=? AND session_day=?
                AND settled_at IS NULL FOR UPDATE
                """, Integer.class, server, day).isEmpty();
    }

    /** 先锁场再取榜，等待未提交的压秒挑战，避免总伤和个人分取自不同版本。 */
    List<ClosedSession> lockDue(String server, LocalDate through) {
        return jdbc.query("""
                SELECT session_day,total_damage FROM game_floating_session
                WHERE server_id=? AND settled_at IS NULL AND session_day<=? ORDER BY session_day FOR UPDATE
                """, (row, index) -> new ClosedSession(row.getObject(1, LocalDate.class), row.getLong(2)),
                server, through);
    }

    /** 只计当场正伤害。同伤先达优先，同秒按角色标识稳定排序。 */
    List<String> participants(String server, LocalDate day) {
        return jdbc.queryForList("""
                SELECT role_id FROM game_floating_role WHERE server_id=? AND session_day=? AND total_damage>0
                ORDER BY total_damage DESC,last_damage_at,role_id
                """, String.class, server, day);
    }

    /** 批量冻结原始奖励，任何一条主键冲突都必须回滚整个场次。 */
    void insertPrizes(String server, LocalDate day, List<Award> awards) {
        if (awards.isEmpty()) {
            return;
        }
        jdbc.batchUpdate("""
                INSERT INTO game_floating_prize(server_id,session_day,role_id,prize_kind,title,body,
                    template_param,awards_json,awards_hash) VALUES (?,?,?,?,?,?,?,?,?)
                """, awards, 256, (statement, award) -> {
            String parameter = Long.toString(award.parameter());
            statement.setString(1, server);
            statement.setObject(2, day);
            statement.setString(3, award.role());
            statement.setString(4, award.kind().name());
            statement.setString(5, award.kind().title);
            statement.setString(6, award.kind().body.replace("[1]", parameter));
            statement.setString(7, parameter);
            statement.setString(8, award.frozen().json());
            statement.setString(9, award.frozen().hash());
        });
    }

    /** 全部落奖后才关闭本场，不允许覆盖首个结算时间。 */
    void finish(String server, LocalDate day, long now) {
        if (jdbc.update("""
                UPDATE game_floating_session SET settled_at=? WHERE server_id=? AND session_day=? AND settled_at IS NULL
                """, now, server, day) != 1) {
            throw new IllegalStateException("浮空岛场次已结算或不存在");
        }
    }

    /** 按重试时间先后选择待办，投递前还会在行锁内复核。 */
    List<PrizeKey> pending(String server, long now, int limit) {
        return jdbc.query("""
                SELECT server_id,session_day,role_id,prize_kind FROM game_floating_prize
                WHERE server_id=? AND mail_id IS NULL AND retry_at<=?
                ORDER BY retry_at,session_day,role_id,prize_kind LIMIT ?
                """, (row, index) -> new PrizeKey(row.getString(1), row.getObject(2, LocalDate.class),
                row.getString(3), Kind.valueOf(row.getString(4))), server, now, limit);
    }

    /** 重复投递、满箱等待或角色已删除均视为本次无须投递。 */
    Prize lockPending(PrizeKey key, long now) {
        return jdbc.query("""
                SELECT title,body,template_param,awards_json,awards_hash FROM game_floating_prize
                WHERE server_id=? AND session_day=? AND role_id=? AND prize_kind=?
                AND mail_id IS NULL AND retry_at<=? FOR UPDATE
                """, row -> row.next() ? new Prize(row.getString(1), row.getString(2), row.getString(3),
                row.getString(4), row.getString(5)) : null, key.server(), key.day(), key.role(), key.kind().name(), now);
    }

    /** 邮件和标记同事务提交，更新失败必须撤回邮件。 */
    void delivered(PrizeKey key, String id) {
        if (jdbc.update("""
                UPDATE game_floating_prize SET mail_id=? WHERE server_id=? AND session_day=?
                AND role_id=? AND prize_kind=? AND mail_id IS NULL
                """, id, key.server(), key.day(), key.role(), key.kind().name()) != 1) {
            throw new IllegalStateException("浮空岛邮件待办已变化");
        }
    }

    /** 独立延期事务只处理仍待投递的原任务，不覆盖另一实例已送达或已延期的记录。 */
    void defer(PrizeKey key, long now) {
        jdbc.update("""
                UPDATE game_floating_prize SET retry_at=? WHERE server_id=? AND session_day=?
                AND role_id=? AND prize_kind=? AND mail_id IS NULL AND retry_at<=?
                """, now + 60, key.server(), key.day(), key.role(), key.kind().name(), now);
    }
}
