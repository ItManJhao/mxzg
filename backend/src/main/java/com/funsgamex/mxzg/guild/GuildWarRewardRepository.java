/**
 * 公会战奖励持久化入口。比赛结果事务冻结宝箱和邮件，角色事务处理一份邮件或一次宝箱领取。
 * 共享宝箱以回合奖励行为锁，已选箱位和每名角色的唯一资格由数据库共同保证。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.guild.GuildWarRepository.RoundKey;
import com.funsgamex.mxzg.guild.GuildWarRewardService.ChestClaim;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class GuildWarRewardRepository {
    /** 比赛区组、上海活动日和公会共同确定一方结果。 */
    record SideKey(RoundKey round, String guildId) {}

    /** 已冻结的结果、箱位数量和邮件附件，过期时间为结果落库日下一自然日零点。 */
    record Side(SideKey key, int outcome, long settledAt, long expiresAt, int boxCount,
                String title, String content, String itemsJson, String itemsHash) {}

    /** 一份尚须投递或已经投递的冻结邮件键。 */
    record MailKey(SideKey side, String roleId) {}

    /** 一次宝箱领取的原始反馈摘要和不可更改的开箱记录。 */
    record Receipt(ChestClaim claim, String noticeJson, String noticeHash) {}

    /** 公会数据库连接，参与调用方已有事务或只读快照。 */
    private final JdbcTemplate jdbc;

    /** 注入公会对阵共用的数据源。 */
    GuildWarRewardRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 查一场已经写入的结果。比赛落库事务已锁住对阵，重试不得替换原快照。 */
    Side side(SideKey key) {
        return jdbc.query("""
            SELECT * FROM game_guild_war_reward_round WHERE group_id=? AND start_at=? AND guild_id=?
            """, GuildWarRewardRepository::readSide, key.round().groupId(), key.round().startAt(), key.guildId())
            .stream().findFirst().orElse(null);
    }

    /** 冻结箱位、开奖时会籍和参战资格；参战名单与邮件名单可以不同。 */
    void insertSide(Side side, Set<String> members, Set<String> enrolled) {
        var key = side.key();
        jdbc.update("""
            INSERT INTO game_guild_war_reward_round(
                group_id,start_at,guild_id,outcome,settled_at,expires_at,box_count,
                mail_title,mail_content,mail_items_json,mail_items_hash)
            VALUES (?,?,?,?,?,?,?,?,?,?,?)
            """, key.round().groupId(), key.round().startAt(), key.guildId(), side.outcome(), side.settledAt(),
            side.expiresAt(), side.boxCount(), side.title(), side.content(), side.itemsJson(), side.itemsHash());
        var audience = new TreeSet<>(members);
        audience.addAll(enrolled);
        if (!audience.isEmpty()) {
            jdbc.batchUpdate("""
                INSERT INTO game_guild_war_reward_recipient(
                    group_id,start_at,guild_id,role_id,chest_eligible,mail_required)
                VALUES (?,?,?,?,?,?)
                """, audience.stream().map(roleId -> new Object[]{key.round().groupId(), key.round().startAt(),
                key.guildId(), roleId, enrolled.contains(roleId), members.contains(roleId)}).toList());
        }
    }

    /** 读取当前还可展示的最新一轮；读写方共用同一到期口径。 */
    Side current(String guildId, long now) {
        return jdbc.query("""
            SELECT * FROM game_guild_war_reward_round WHERE guild_id=? AND settled_at<=? AND expires_at>?
            ORDER BY start_at DESC LIMIT 1
            """, GuildWarRewardRepository::readSide, guildId, now, now).stream().findFirst().orElse(null);
    }

    /** 锁住当前截图指向的公会轮次，所有开箱共用同一行串行判断。 */
    Side lock(SideKey key) {
        return jdbc.query("""
            SELECT * FROM game_guild_war_reward_round WHERE group_id=? AND start_at=? AND guild_id=? FOR UPDATE
            """, GuildWarRewardRepository::readSide, key.round().groupId(), key.round().startAt(), key.guildId())
            .stream().findFirst().orElse(null);
    }

    /** 统一映射冻结值，供结算、领取和邮件恢复复用。 */
    private static Side readSide(ResultSet row, int index) throws SQLException {
        var key = new SideKey(new RoundKey(row.getString("group_id"), row.getLong("start_at")), row.getString("guild_id"));
        return new Side(key, row.getInt("outcome"), row.getLong("settled_at"), row.getLong("expires_at"),
            row.getInt("box_count"), row.getString("mail_title"), row.getString("mail_content"),
            row.getString("mail_items_json"), row.getString("mail_items_hash"));
    }

    /** 看当前玩家是否属于原比赛报名阵容，此行创建后不随会籍或当前英雄变化。 */
    boolean eligible(SideKey key, String roleId) {
        return jdbc.query("""
            SELECT chest_eligible FROM game_guild_war_reward_recipient
            WHERE group_id=? AND start_at=? AND guild_id=? AND role_id=?
            """, row -> row.next() && row.getBoolean(1), key.round().groupId(), key.round().startAt(), key.guildId(), roleId);
    }

    /** 公开本会已翻开的箱位及原开奖人，按位置顺序返回。 */
    List<ChestClaim> claims(SideKey key) {
        return jdbc.query("""
            SELECT box_position,role_id,nickname,item_id,quantity
            FROM game_guild_war_reward_claim WHERE group_id=? AND start_at=? AND guild_id=? ORDER BY box_position
            """, GuildWarRewardRepository::readClaim, key.round().groupId(), key.round().startAt(), key.guildId());
    }

    /** 同角色同请求的实际开奖记录，用于重连及持久幂等。 */
    record Prior(String guildId, long roundStart, Receipt receipt) {}

    /** 只按已经鉴权的角色及原请求编号恢复历史。 */
    Prior previous(String roleId, String requestId) {
        return jdbc.query("""
            SELECT guild_id,start_at,box_position,role_id,nickname,item_id,quantity,notice_json,notice_hash
            FROM game_guild_war_reward_claim WHERE role_id=? AND request_id=?
            """, (row, index) -> new Prior(row.getString("guild_id"), row.getLong("start_at"),
            new Receipt(readClaim(row, index), row.getString("notice_json"), row.getString("notice_hash"))),
            roleId, requestId).stream().findFirst().orElse(null);
    }

    /** 映射同一套开奖公开字段，回执和其他成员看到的箱位数据一致。 */
    private static ChestClaim readClaim(ResultSet row, int index) throws SQLException {
        return new ChestClaim(row.getInt("box_position"), row.getString("role_id"), row.getString("nickname"),
            row.getInt("item_id"), row.getLong("quantity"));
    }

    /** 与发奖同事务保存真实箱位及这次请求的展示结果。 */
    void insertClaim(SideKey key, String requestId, Receipt receipt) {
        var claim = receipt.claim();
        jdbc.update("""
            INSERT INTO game_guild_war_reward_claim(
                group_id,start_at,guild_id,box_position,role_id,nickname,item_id,quantity,request_id,notice_json,notice_hash)
            VALUES (?,?,?,?,?,?,?,?,?,?,?)
            """, key.round().groupId(), key.round().startAt(), key.guildId(), claim.position(), claim.roleId(),
            claim.nickname(), claim.itemId(), claim.quantity(), requestId, receipt.noticeJson(), receipt.noticeHash());
    }

    /** 按固定顺序读取已到时的未投递邮件，异常单封由服务等待下一轮重试。 */
    List<MailKey> pending(long now, int limit) {
        return jdbc.query("""
            SELECT group_id,start_at,guild_id,role_id FROM game_guild_war_reward_recipient
            WHERE mail_required=TRUE AND mail_id IS NULL AND retry_at<=?
            ORDER BY retry_at,start_at,guild_id,role_id LIMIT ?
            """, (row, index) -> new MailKey(new SideKey(new RoundKey(row.getString(1), row.getLong(2)),
            row.getString(3)), row.getString(4)), now, limit);
    }

    /** 投递前再锁定收件记录，排除其他实例已经送达或延时的邮件。 */
    boolean lockPending(MailKey key, long now) {
        var side = key.side();
        return jdbc.query("""
            SELECT mail_required,mail_id,retry_at FROM game_guild_war_reward_recipient
            WHERE group_id=? AND start_at=? AND guild_id=? AND role_id=? FOR UPDATE
            """, row -> row.next() && row.getBoolean(1) && row.getString(2) == null && row.getLong(3) <= now,
            side.round().groupId(), side.round().startAt(), side.guildId(), key.roleId());
    }

    /** 邮件真实落库后，记录其持久标识，重复调度见到已送达直接结束。 */
    void markDelivered(MailKey key, String mailId) {
        var side = key.side();
        if (jdbc.update("""
            UPDATE game_guild_war_reward_recipient SET mail_id=?
            WHERE group_id=? AND start_at=? AND guild_id=? AND role_id=? AND mail_id IS NULL
            """, mailId, side.round().groupId(), side.round().startAt(), side.guildId(), key.roleId()) != 1) {
            throw new IllegalStateException("公会战奖励邮件缺少已锁定的收件记录");
        }
    }

    /** 只把尚未送达的单封邮件排入后续批次，避免阻塞同轮其他玩家。 */
    void delay(MailKey key, long retryAt) {
        var side = key.side();
        jdbc.update("""
            UPDATE game_guild_war_reward_recipient SET retry_at=?
            WHERE group_id=? AND start_at=? AND guild_id=? AND role_id=? AND mail_id IS NULL AND retry_at<?
            """, retryAt, side.round().groupId(), side.round().startAt(), side.guildId(), key.roleId(), retryAt);
    }
}
