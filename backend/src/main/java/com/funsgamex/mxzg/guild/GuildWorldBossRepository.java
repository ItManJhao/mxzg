/**
 * 读写世界首领的活动轮次、个人积分、独立阵容和结算队列。
 * 业务服务持有角色或分组轮次行锁，仓储不决定阶段、奖励资格与异常处理。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.guild.GuildWorldBossService.BattleCommand;
import com.funsgamex.mxzg.guild.GuildWorldBossService.Formation;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class GuildWorldBossRepository {
    /** 同一部署分组和上海自然日的唯一活动键。 */
    record RoundKey(String groupId, long startAt) {}

    /** 已有参与记录的轮次，settlementAt 是掠夺停止秒，settled 标记邮件资格已提交。 */
    record Round(RoundKey key, long settlementAt, int bossId, boolean settled) {}

    /** 冻结保存草稿及其原确认结果，回执不跟随后续阵容编辑。 */
    record FormationReceipt(long expectedVersion, int formationId, List<Lineup.Slot> slots, Formation result) {}

    /** 单个参战者的公开资料；战力按提交至当次世界首领阵容的英雄计算。 */
    record Profile(String roleId, String name, String serverId, int power, int level, int avatarId, int frameId) {}

    /** 引擎冻结守方名册的独立序列化载荷，读出时由共用回执工具校验。 */
    record Defense(String json, String hash) {}

    /** 当前轮次的次数与积分，active 表示仍处于本会的有效参与资格。 */
    record Member(Profile profile, String guildId, String guildName, long points, long pointAt, long damage,
                  int usedChallenges, long challengeAt, int usedPlunders, long plunderAt, boolean active,
                  boolean newRecord, Defense defense) {}

    /** 冻结原挑战或掠夺请求及两方公开资料，战报二进制随即登记。 */
    record Settlement(BattleCommand command, String battleId, int bossId, long foughtAt, long damage, long addedPoints,
                      boolean won, Profile actor, Profile target) {}

    /** 已做权威结算的原回执和同一场战报。 */
    record Battle(Settlement receipt, byte[] replay) {}

    /** 排行榜有序投影，角色或公会 ID 与名称直接来自已保存参与数据。 */
    record BoardEntry(String id, String name, String serverId, long points) {}

    /** 独立待发附件请求，所用名次和附件均在本轮结算时已冻结。 */
    record Prize(String id, String roleId, String kind, int rank, List<Reward> rewards) {}

    /** 待发队列中的原附件集合和校验摘要独立持久化。 */
    private record PrizeRewards(List<Reward> entries) {}

    /** 保存个人资料与活动计数所使用的同一 JDBC 连接。 */
    private final JdbcTemplate jdbc;
    /** 检查冻结回执的校验摘要，防止损坏记录作为成功结果返回。 */
    private final RewardReceiptPayloads payloads;

    /** 注入 Spring 事务共享的数据库和回执编码。 */
    GuildWorldBossRepository(JdbcTemplate jdbc, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.payloads = payloads;
    }

    /** 返回可信开服秒；尚未填写的区服返回 null。 */
    Long startedAt(String serverId) {
        return jdbc.query("SELECT opened_at_seconds FROM game_server WHERE id=? AND enabled=TRUE",
                row -> row.next() ? row.getObject(1, Long.class) : null, serverId);
    }

    /** 并发首次参与共用同一轮次行，初始化和加锁均在调用事务内完成。 */
    Round lockOrStart(Round round) {
        var key = round.key();
        jdbc.update("""
                INSERT INTO game_guild_world_boss_round(group_id,start_at,settlement_at,boss_id)
                VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE start_at=start_at
                """, key.groupId(), key.startAt(), round.settlementAt(), round.bossId());
        var actual = lockRound(key);
        if (actual == null || actual.settlementAt() != round.settlementAt() || actual.bossId() != round.bossId()) {
            throw new IllegalStateException("世界首领已保存的活动轮次与策划不一致");
        }
        return actual;
    }

    /** 对已有轮次加写锁；没有参与记录时不新建轮次。 */
    Round lockRound(RoundKey key) {
        return jdbc.query("""
                SELECT settlement_at,boss_id,settled FROM game_guild_world_boss_round
                WHERE group_id=? AND start_at=? FOR UPDATE
                """, row -> row.next() ? new Round(key, row.getLong(1), row.getInt(2), row.getBoolean(3)) : null,
                key.groupId(), key.startAt());
    }

    /** 分页发现可能在进程暂停或重启期间错过的结算轮次。 */
    List<RoundKey> dueRounds(long now, int limit) {
        return jdbc.query("""
                SELECT group_id,start_at FROM game_guild_world_boss_round
                WHERE settlement_at<=? AND settled=FALSE ORDER BY settlement_at,group_id LIMIT ?
                """, (row, index) -> new RoundKey(row.getString(1), row.getLong(2)), now, limit);
    }

    /** 结算资格已全部落库后，在同一轮次行锁内标记完成。 */
    void markSettled(RoundKey key) {
        if (jdbc.update("UPDATE game_guild_world_boss_round SET settled=TRUE WHERE group_id=? AND start_at=? AND settled=FALSE",
                key.groupId(), key.startAt()) != 1) {
            throw new IllegalStateException("世界首领结算状态已在锁外修改");
        }
    }

    /** 从角色独立阵容表读取当前版本和持久站位。 */
    Formation formation(String roleId) {
        var header = jdbc.query("SELECT version,formation_id FROM game_guild_world_boss_formation WHERE role_id=?",
                row -> row.next() ? new Formation(row.getLong(1), row.getInt(2), List.of()) : null, roleId);
        if (header == null) {
            return new Formation(0, 1, List.of());
        }
        var slots = jdbc.query("SELECT position,hero_id FROM game_guild_world_boss_slot WHERE role_id=? ORDER BY position",
                (row, index) -> new Lineup.Slot(row.getInt(1), row.getString(2)), roleId);
        return new Formation(header.version(), header.formationId(), slots);
    }

    /** 在同一角色行锁内写入校验后的阵型与全部站位。 */
    void saveFormation(String roleId, long oldVersion, Formation value) {
        if (oldVersion == 0) {
            jdbc.update("INSERT INTO game_guild_world_boss_formation(role_id,version,formation_id) VALUES (?,?,?)",
                    roleId, value.version(), value.formationId());
        } else {
            int count = jdbc.update("""
                    UPDATE game_guild_world_boss_formation SET version=?,formation_id=? WHERE role_id=? AND version=?
                    """, value.version(), value.formationId(), roleId, oldVersion);
            if (count != 1) {
                throw new IllegalStateException("世界首领阵容已在角色锁外修改");
            }
            jdbc.update("DELETE FROM game_guild_world_boss_slot WHERE role_id=?", roleId);
        }
        for (var slot : value.slots()) {
            jdbc.update("INSERT INTO game_guild_world_boss_slot(role_id,position,hero_id) VALUES (?,?,?)",
                    roleId, slot.position(), slot.heroId());
        }
    }

    /** 读取同一角色、业务号首次接受的阵容存档。 */
    FormationReceipt savedFormation(String roleId, String requestId) {
        return jdbc.query("""
                SELECT receipt_json,receipt_hash FROM game_guild_world_boss_formation_save WHERE role_id=? AND request_id=?
                """, row -> row.next() ? payloads.read(row.getString(1), row.getString(2), FormationReceipt.class) : null,
                roleId, requestId);
    }

    /** 首次成功保存的业务摘要及阵容一并提交。 */
    void storeFormationReceipt(String roleId, String requestId, FormationReceipt value) {
        var payload = payloads.freeze(value);
        jdbc.update("""
                INSERT INTO game_guild_world_boss_formation_save(role_id,request_id,receipt_json,receipt_hash)
                VALUES (?,?,?,?)
                """, roleId, requestId, payload.json(), payload.hash());
    }

    /** 当前角色在给定轮次的次数与积分；首次打开不落空成员记录。 */
    Member member(RoundKey key, String roleId) {
        return jdbc.query("""
                SELECT * FROM game_guild_world_boss_member WHERE group_id=? AND start_at=? AND role_id=?
                """, row -> row.next() ? readMember(row) : null, key.groupId(), key.startAt(), roleId);
    }

    /** 已参与且未退会的成员，按个人积分和达到积分的时点稳定排序。 */
    List<Member> participants(RoundKey key) {
        return jdbc.query("""
                SELECT * FROM game_guild_world_boss_member WHERE group_id=? AND start_at=? AND active=TRUE
                ORDER BY points DESC, point_at, role_id
                """, (row, index) -> readMember(row), key.groupId(), key.startAt());
    }

    /** 持有轮次行锁的调用者写入第一次或下一次实际参与结果。 */
    void saveMember(RoundKey key, Member member, boolean existed) {
        var profile = member.profile();
        String defense = member.defense() == null ? null : member.defense().json();
        String hash = member.defense() == null ? null : member.defense().hash();
        if (existed) {
            int count = jdbc.update("""
                    UPDATE game_guild_world_boss_member SET guild_id=?,guild_name=?,server_id=?,nickname=?,
                        role_level=?,avatar_id=?,frame_id=?,power=?,points=?,point_at=?,damage=?,challenge_count=?,
                        challenge_at=?,plunder_count=?,plunder_at=?,active=?,has_new_record=?,defense_json=?,defense_hash=?
                    WHERE group_id=? AND start_at=? AND role_id=?
                    """, member.guildId(), member.guildName(), profile.serverId(), profile.name(), profile.level(),
                    profile.avatarId(), profile.frameId(), profile.power(), member.points(), member.pointAt(), member.damage(),
                    member.usedChallenges(), member.challengeAt(), member.usedPlunders(), member.plunderAt(), member.active(),
                    member.newRecord(), defense, hash, key.groupId(), key.startAt(), profile.roleId());
            if (count != 1) {
                throw new IllegalStateException("世界首领参与者已在轮次锁外修改");
            }
            return;
        }
        jdbc.update("""
                INSERT INTO game_guild_world_boss_member(group_id,start_at,role_id,guild_id,guild_name,server_id,
                    nickname,role_level,avatar_id,frame_id,power,points,point_at,damage,challenge_count,challenge_at,
                    plunder_count,plunder_at,active,has_new_record,defense_json,defense_hash)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """, key.groupId(), key.startAt(), profile.roleId(), member.guildId(), member.guildName(),
                profile.serverId(), profile.name(), profile.level(), profile.avatarId(), profile.frameId(), profile.power(),
                member.points(), member.pointAt(), member.damage(), member.usedChallenges(), member.challengeAt(),
                member.usedPlunders(), member.plunderAt(), member.active(), member.newRecord(), defense, hash);
    }

    /** 按原规则撤销本轮榜项和对手列表，保留个人已用次数及战斗历史。 */
    void leave(RoundKey key, String roleId) {
        jdbc.update("""
                UPDATE game_guild_world_boss_member SET active=FALSE,points=0,damage=0,point_at=0,
                    defense_json=NULL,defense_hash=NULL WHERE group_id=? AND start_at=? AND role_id=?
                """, key.groupId(), key.startAt(), roleId);
        replaceOpponents(key, roleId, List.of());
    }

    /** 掠夺历史只清除本人当前轮次的新纪录标记，保留全部公开战报。 */
    void markHistoryRead(RoundKey key, String roleId) {
        jdbc.update("""
                UPDATE game_guild_world_boss_member SET has_new_record=FALSE WHERE group_id=? AND start_at=? AND role_id=?
                """, key.groupId(), key.startAt(), roleId);
    }

    /** 保存查看掠夺界面时确认的对象集合，由服务端在执行战斗前复核。 */
    void replaceOpponents(RoundKey key, String roleId, List<String> targets) {
        jdbc.update("DELETE FROM game_guild_world_boss_opponent WHERE group_id=? AND start_at=? AND role_id=?",
                key.groupId(), key.startAt(), roleId);
        for (String target : targets) {
            jdbc.update("""
                    INSERT INTO game_guild_world_boss_opponent(group_id,start_at,role_id,target_id) VALUES (?,?,?,?)
                    """, key.groupId(), key.startAt(), roleId, target);
        }
    }

    /** 仅本轮当前候选名单中的角色可被确认掠夺。 */
    boolean selectedOpponent(RoundKey key, String roleId, String target) {
        return jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_guild_world_boss_opponent WHERE group_id=? AND start_at=? AND role_id=? AND target_id=?
                """, Integer.class, key.groupId(), key.startAt(), roleId, target) == 1;
    }

    /** 按公会成员积分总和与达到该积分的时间排序。 */
    List<BoardEntry> guildRanking(RoundKey key) {
        return jdbc.query("""
                SELECT guild_id,MIN(guild_name),MIN(server_id),SUM(points),MAX(point_at)
                FROM game_guild_world_boss_member WHERE group_id=? AND start_at=? AND active=TRUE
                GROUP BY guild_id ORDER BY SUM(points) DESC,MAX(point_at),guild_id
                """, (row, index) -> new BoardEntry(row.getString(1), row.getString(2), row.getString(3), row.getLong(4)),
                key.groupId(), key.startAt());
    }

    /** 按个人积分和达成时间排序，不读取出战快照。 */
    List<BoardEntry> personalRanking(RoundKey key) {
        return jdbc.query("""
                SELECT role_id,nickname,server_id,points FROM game_guild_world_boss_member
                WHERE group_id=? AND start_at=? AND active=TRUE ORDER BY points DESC,point_at,role_id
                """, (row, index) -> new BoardEntry(row.getString(1), row.getString(2), row.getString(3), row.getLong(4)),
                key.groupId(), key.startAt());
    }

    /** 交付指定玩家的同一动作原回执，业务流水号跨期全局幂等。 */
    Battle request(String roleId, String requestId) {
        return jdbc.query("""
                SELECT receipt_json,receipt_hash,replay FROM game_guild_world_boss_battle WHERE role_id=? AND request_id=?
                """, row -> row.next() ? readBattle(row) : null, roleId, requestId);
    }

    /** 返回所属分组的本人最近一次主动出战结果。 */
    Battle latest(String roleId, String groupId) {
        return jdbc.query("""
                SELECT receipt_json,receipt_hash,replay FROM game_guild_world_boss_battle
                WHERE role_id=? AND group_id=? ORDER BY battle_no DESC LIMIT 1
                """, row -> row.next() ? readBattle(row) : null, roleId, groupId);
    }

    /** 只允许本轮实际参战双方按登记编号读取同一份掠夺战报。 */
    Battle replay(RoundKey key, String roleId, String battleId) {
        return jdbc.query("""
                SELECT receipt_json,receipt_hash,replay FROM game_guild_world_boss_battle
                WHERE group_id=? AND start_at=? AND battle_id=? AND target_id IS NOT NULL AND (role_id=? OR target_id=?)
                """, row -> row.next() ? readBattle(row) : null, key.groupId(), key.startAt(), battleId, roleId, roleId);
    }

    /** 本轮掠夺和被掠夺历史按确切提交顺序列出，首领战不进入此列表。 */
    List<Settlement> history(RoundKey key, String roleId, int limit) {
        return jdbc.query("""
                SELECT receipt_json,receipt_hash FROM game_guild_world_boss_battle
                WHERE group_id=? AND start_at=? AND target_id IS NOT NULL AND (role_id=? OR target_id=?)
                ORDER BY battle_no DESC LIMIT ?
                """, (row, index) -> readSettlement(row), key.groupId(), key.startAt(), roleId, roleId, limit);
    }

    /** 保存实际战报、该次原命令和当时的公开展示数据。 */
    void recordBattle(RoundKey key, Settlement receipt, byte[] replay) {
        var payload = payloads.freeze(receipt);
        jdbc.update("""
                INSERT INTO game_guild_world_boss_battle(battle_id,role_id,request_id,target_id,group_id,start_at,
                    fought_at,receipt_json,receipt_hash,replay) VALUES (?,?,?,?,?,?,?,?,?,?)
                """, receipt.battleId(), receipt.actor().roleId(), receipt.command().requestId(),
                receipt.command().targetRoleId(), key.groupId(), key.startAt(), receipt.foughtAt(), payload.json(),
                payload.hash(), replay);
    }

    /** 结算轮次锁内为已有参战记录的角色登记一类奖励，避免反向取得角色行锁。 */
    void enqueuePrize(RoundKey key, String roleId, String kind, int rank, List<Reward> rewards) {
        var frozen = payloads.freeze(new PrizeRewards(rewards));
        jdbc.update("""
                INSERT INTO game_guild_world_boss_prize(id,group_id,start_at,role_id,kind,rank_no,rewards_json,rewards_hash)
                VALUES (?,?,?,?,?,?,?,?)
                """, UUID.randomUUID().toString(), key.groupId(), key.startAt(), roleId, kind, rank,
                frozen.json(), frozen.hash());
    }

    /** 以游标跨过邮箱已满等个别暂不可投递的奖励。 */
    List<String> pendingPrizes(String cursor, int limit) {
        return jdbc.queryForList("SELECT id FROM game_guild_world_boss_prize WHERE sent=FALSE AND id>? ORDER BY id LIMIT ?",
                String.class, cursor, limit);
    }

    /** 读取收件人以先锁定角色，再复查邮件待投递状态。 */
    Prize pendingPrize(String id) {
        return jdbc.query("""
                SELECT role_id,kind,rank_no,rewards_json,rewards_hash FROM game_guild_world_boss_prize WHERE id=? AND sent=FALSE
                """, row -> row.next() ? new Prize(id, row.getString(1), row.getString(2), row.getInt(3),
                payloads.read(row.getString(4), row.getString(5), PrizeRewards.class).entries()) : null, id);
    }

    /** 与真实邮件写入同时提交，一旦回滚则仍会补发。 */
    void markDelivered(String id) {
        if (jdbc.update("UPDATE game_guild_world_boss_prize SET sent=TRUE WHERE id=? AND sent=FALSE", id) != 1) {
            throw new IllegalStateException("世界首领邮件状态已在角色锁外修改");
        }
    }

    /** 将单行活动数据解码为一次业务读取中的不可变成员状态。 */
    private static Member readMember(ResultSet row) throws SQLException {
        var profile = new Profile(row.getString("role_id"), row.getString("nickname"), row.getString("server_id"),
                row.getInt("power"), row.getInt("role_level"), row.getInt("avatar_id"), row.getInt("frame_id"));
        String defense = row.getString("defense_json");
        return new Member(profile, row.getString("guild_id"), row.getString("guild_name"), row.getLong("points"),
                row.getLong("point_at"), row.getLong("damage"), row.getInt("challenge_count"), row.getLong("challenge_at"),
                row.getInt("plunder_count"), row.getLong("plunder_at"), row.getBoolean("active"),
                row.getBoolean("has_new_record"), defense == null ? null : new Defense(defense, row.getString("defense_hash")));
    }

    /** 严格恢复已冻结的结算而不再次执行战斗。 */
    private Settlement readSettlement(ResultSet row) throws SQLException {
        return payloads.read(row.getString(1), row.getString(2), Settlement.class);
    }

    /** 从同一行读出结算和二进制战报。 */
    private Battle readBattle(ResultSet row) throws SQLException {
        return new Battle(readSettlement(row), row.getBytes(3));
    }
}
