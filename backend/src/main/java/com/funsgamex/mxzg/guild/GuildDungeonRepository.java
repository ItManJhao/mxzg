/**
 * 公会副本的共享余血、独立阵容和持久挑战回执。
 * 调用方持有公会行或角色行锁，仓储只读写当前事务内的已核验结果。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.guild.GuildDungeonService.Challenge;
import com.funsgamex.mxzg.guild.GuildDungeonService.Formation;
import com.funsgamex.mxzg.guild.GuildDungeonService.Purchase;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.util.List;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class GuildDungeonRepository {
    /** 首领共享生命与挑战版本，并记录当前一轮排行开始前的版本。 */
    record Progress(int bossId, long hp, long version, long rankingResetVersion) {}

    /** 保存草稿和其原确认结果，重试校验之前提交的全部字段。 */
    record FormationReceipt(long expectedVersion, int formationId, List<Lineup.Slot> slots, Formation result) {}

    /** 冻结原请求、战斗和实际奖励，当前公会快照另行读取。 */
    record Settlement(Challenge command, String battleId, long damage, boolean killed, long assetRevision,
                      List<Reward> rewards) {}

    /** 一场挑战的本人回执及相同战斗的二进制战报。 */
    record Attempt(Settlement receipt, byte[] replay) {}

    /** 本首领的累计伤害、角色公开资料及可用于邮件关联的首次挑战。 */
    record Ranking(String roleId, String firstRequestId, String nickname, int level, int avatarId, long damage) {}

    /** 冻结买入时的命令、实付钻石和钱包版本，重试时独立读取当前状态。 */
    record BoughtAttempt(Purchase command, long chargedDiamonds, long assetRevision) {}

    /** 已结算的邮件队列项，rank 为零是击杀奖，ownsClaim 为真时才具有实际投递资格。 */
    record Prize(String id, String roleId, int bossId, String type, int rank, boolean ownsClaim) {}

    /** 读写同一业务事务持有的 JDBC 连接。 */
    private final JdbcTemplate jdbc;
    /** 存储带摘要的冻结回执并检查重读时的完整性。 */
    private final RewardReceiptPayloads payloads;

    /** 由 Spring 注入共享数据库和回执编码。 */
    GuildDungeonRepository(JdbcTemplate jdbc, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.payloads = payloads;
    }

    /** 返回公会目前的权威进度，首次挑战前没有持久行。 */
    Progress progress(String guildId) {
        return jdbc.query("""
                SELECT boss_id,hp,version,ranking_reset_version FROM game_guild_dungeon_state WHERE guild_id=?
                """, row -> row.next() ? new Progress(row.getInt(1), row.getLong(2), row.getLong(3), row.getLong(4)) : null,
                guildId);
    }

    /** 在同一公会行锁下提交新余血或推进下一首领。 */
    void saveProgress(String guildId, long previousVersion, Progress progress) {
        if (previousVersion == 0) {
            jdbc.update("""
                    INSERT INTO game_guild_dungeon_state(guild_id,boss_id,hp,version,ranking_reset_version)
                    VALUES (?,?,?,?,?)
                    """, guildId, progress.bossId(), progress.hp(), progress.version(), progress.rankingResetVersion());
            return;
        }
        int count = jdbc.update("""
                UPDATE game_guild_dungeon_state SET boss_id=?, hp=?, version=?, ranking_reset_version=?
                WHERE guild_id=? AND version=?
                """, progress.bossId(), progress.hp(), progress.version(), progress.rankingResetVersion(), guildId,
                previousVersion);
        if (count != 1) {
            throw new IllegalStateException("已锁定公会的副本进度被并发修改");
        }
    }

    /** 返回角色的独立阵容，首次进入时使用空起源阵型。 */
    Formation formation(String roleId) {
        var header = jdbc.query("SELECT version, formation_id FROM game_guild_dungeon_formation WHERE role_id=?",
                row -> row.next() ? new Formation(row.getLong(1), row.getInt(2), List.of()) : null, roleId);
        if (header == null) {
            return new Formation(0, 1, List.of());
        }
        var slots = jdbc.query("SELECT position, hero_id FROM game_guild_dungeon_formation_slot WHERE role_id=? ORDER BY position",
                (row, index) -> new Lineup.Slot(row.getInt(1), row.getString(2)), roleId);
        return new Formation(header.version(), header.formationId(), slots);
    }

    /** 写入通过名册和版本校验的全量站位。 */
    void saveFormation(String roleId, long previousVersion, Formation formation) {
        if (previousVersion == 0) {
            jdbc.update("INSERT INTO game_guild_dungeon_formation(role_id,version,formation_id) VALUES (?,?,?)",
                    roleId, formation.version(), formation.formationId());
        } else {
            int count = jdbc.update("UPDATE game_guild_dungeon_formation SET version=?, formation_id=? WHERE role_id=? AND version=?",
                    formation.version(), formation.formationId(), roleId, previousVersion);
            if (count != 1) {
                throw new IllegalStateException("已锁定角色的公会副本阵容被并发修改");
            }
            jdbc.update("DELETE FROM game_guild_dungeon_formation_slot WHERE role_id=?", roleId);
        }
        for (var slot : formation.slots()) {
            jdbc.update("INSERT INTO game_guild_dungeon_formation_slot(role_id,position,hero_id) VALUES (?,?,?)",
                    roleId, slot.position(), slot.heroId());
        }
    }

    /** 按角色和操作编号读取已确认的原草稿和阵容。 */
    FormationReceipt savedFormation(String roleId, String requestId) {
        return jdbc.query("SELECT receipt_json, receipt_hash FROM game_guild_dungeon_formation_save WHERE role_id=? AND request_id=?",
                row -> row.next() ? payloads.read(row.getString(1), row.getString(2), FormationReceipt.class) : null,
                roleId, requestId);
    }

    /** 持久化该次布阵请求以便安全重试。 */
    void saveFormationReceipt(String roleId, String requestId, FormationReceipt receipt) {
        var payload = payloads.freeze(receipt);
        jdbc.update("INSERT INTO game_guild_dungeon_formation_save(role_id,request_id,receipt_json,receipt_hash) VALUES (?,?,?,?)",
                roleId, requestId, payload.json(), payload.hash());
    }

    /** 同一个上海自然日的参与记录可跨公会，防止退会再入会刷次数。 */
    int usedAttempts(String roleId, long resetAt) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_guild_dungeon_attempt WHERE role_id=? AND reset_at=?",
                Integer.class, roleId, resetAt);
    }

    /** 按当前角色与上海自然日统计成功付费次数，退会后仍保留已买次数。 */
    int purchasedAttempts(String roleId, long resetAt) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_guild_dungeon_purchase WHERE role_id=? AND reset_at=?",
                Integer.class, roleId, resetAt);
    }

    /** 在角色锁内恢复指定请求的原购买回执。 */
    BoughtAttempt purchase(String roleId, String requestId) {
        return jdbc.query("""
                SELECT receipt_json, receipt_hash FROM game_guild_dungeon_purchase WHERE role_id=? AND request_id=?
                """, row -> row.next() ? payloads.read(row.getString(1), row.getString(2), BoughtAttempt.class) : null,
                roleId, requestId);
    }

    /** 持久化当天成交序号，扣钻和增加挑战额度与回执同事务提交。 */
    void insertPurchase(String roleId, BoughtAttempt purchase) {
        var command = purchase.command();
        var payload = payloads.freeze(purchase);
        jdbc.update("""
                INSERT INTO game_guild_dungeon_purchase(role_id,request_id,reset_at,purchase_no,receipt_json,receipt_hash)
                VALUES (?,?,?,?,?,?)
                """, roleId, command.requestId(), command.resetAtSeconds(),
                Math.incrementExact(command.expectedPurchasedAttempts()), payload.json(), payload.hash());
    }

    /** 读本人指定请求的持久结算及原战报。 */
    Attempt attempt(String roleId, String requestId) {
        return jdbc.query("SELECT receipt_json, receipt_hash, replay FROM game_guild_dungeon_attempt WHERE role_id=? AND request_id=?",
                row -> row.next() ? new Attempt(payloads.read(row.getString(1), row.getString(2), Settlement.class),
                        row.getBytes(3)) : null, roleId, requestId);
    }

    /** 读本人在当前公会中最后提交的挑战。 */
    Attempt last(String roleId, String guildId) {
        return jdbc.query("""
                SELECT receipt_json, receipt_hash, replay FROM game_guild_dungeon_attempt
                WHERE role_id=? AND guild_id=? ORDER BY state_version DESC LIMIT 1
                """, row -> row.next() ? new Attempt(payloads.read(row.getString(1), row.getString(2), Settlement.class),
                        row.getBytes(3)) : null, roleId, guildId);
    }

    /** 保存一场挑战的冻结回执、战报和用于次数及排行的领域事实。 */
    void insertAttempt(String roleId, long resetAt, long now, long stateVersion, Settlement receipt, byte[] replay) {
        var payload = payloads.freeze(receipt);
        var command = receipt.command();
        jdbc.update("""
                INSERT INTO game_guild_dungeon_attempt(role_id,request_id,guild_id,boss_id,state_version,reset_at,
                    fought_at,damage,
                    receipt_json,receipt_hash,replay)
                VALUES (?,?,?,?,?,?,?,?,?,?,?)
                """, roleId, command.requestId(), command.guildId(), command.bossId(), stateVersion, resetAt, now,
                receipt.damage(), payload.json(), payload.hash(), replay);
    }

    /** 按本轮累计伤害及首次参与顺序提供现成员排名，末关重开也会清空上一轮排名。 */
    List<Ranking> rankings(String guildId, int bossId, long rankingResetVersion) {
        return jdbc.query("""
                SELECT entry.role_id, entry.request_id, profile.nickname, profile.role_level, profile.head_id,
                    ranked.total_damage
                FROM (
                    SELECT attempt.role_id, SUM(attempt.damage) total_damage, MIN(attempt.state_version) first_version
                    FROM game_guild_dungeon_attempt attempt
                    JOIN game_guild_member m ON m.role_id=attempt.role_id AND m.guild_id=attempt.guild_id
                    WHERE attempt.guild_id=? AND attempt.boss_id=? AND attempt.fought_at>=m.joined_at_seconds
                        AND attempt.state_version>?
                    GROUP BY attempt.role_id
                ) ranked
                JOIN game_guild_dungeon_attempt entry ON entry.guild_id=? AND entry.state_version=ranked.first_version
                JOIN game_role profile ON profile.id=entry.role_id
                ORDER BY ranked.total_damage DESC, ranked.first_version ASC
                """, (row, index) -> new Ranking(row.getString(1), row.getString(2), row.getString(3),
                        row.getInt(4), row.getInt(5), row.getLong(6)), guildId, bossId, rankingResetVersion, guildId);
    }

    /** 以跨公会持久唯一键登记首个符合条件的同关邮件，并在同一事务写入投递队列。 */
    void enqueuePrize(String guildId, String roleId, String sourceRequestId, int bossId, String type, int rank) {
        try {
            jdbc.update("""
                    INSERT INTO game_guild_dungeon_prize(id,guild_id,role_id,source_request_id,boss_id,prize_type,rank_no,
                        claim_owner) VALUES (?,?,?,?,?,?,?,TRUE)
                    """, UUID.randomUUID().toString(), guildId, roleId, sourceRequestId, bossId, type, rank);
        } catch (DuplicateKeyException alreadyClaimed) {
            // 通过持久唯一键判重，避免加锁其他正在等待公会锁的成员角色行。
            return;
        }
    }

    /** 有界轮询已提交的待发邮件，游标跨越暂满邮箱。 */
    List<String> pendingPrizeIds(String after, int limit) {
        return jdbc.queryForList("SELECT id FROM game_guild_dungeon_prize WHERE sent=FALSE AND id>? ORDER BY id LIMIT ?",
                String.class, after, limit);
    }

    /** 读取邮件收件人，工作线程据此先拿角色锁再复查待发状态。 */
    String pendingRecipient(String id) {
        return jdbc.query("SELECT role_id FROM game_guild_dungeon_prize WHERE id=? AND sent=FALSE",
                row -> row.next() ? row.getString(1) : null, id);
    }

    /** 在收件人行锁内读取尚未完成的邮件，旧库的重复登记无投递资格。 */
    Prize pendingPrize(String id) {
        return jdbc.query("""
                SELECT role_id,boss_id,prize_type,rank_no,claim_owner FROM game_guild_dungeon_prize WHERE id=? AND sent=FALSE
                """, row -> row.next() ? new Prize(id, row.getString(1), row.getInt(2), row.getString(3),
                row.getInt(4), row.getBoolean(5)) : null, id);
    }

    /** 在实际投递邮件的同一事务内标记完成，或消费已发过的重复资格。 */
    void markDelivered(String id) {
        int updated = jdbc.update("UPDATE game_guild_dungeon_prize SET sent=TRUE WHERE id=? AND sent=FALSE", id);
        if (updated != 1) {
            throw new IllegalStateException("公会副本邮件状态已在锁外修改");
        }
    }
}
