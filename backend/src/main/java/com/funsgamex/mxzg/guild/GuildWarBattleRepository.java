/** 公会战自动对抗持久化，记录分钟进度、每路胜负、续战生命和原始战报，投影实时队列与冻结阵容。 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.guild.GuildWarRepository.RoundKey;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class GuildWarBattleRepository {
    /** 唯一主攻方标识同一区组、活动日内的实际配对。 */
    record PairKey(RoundKey round, String mainGuildId) {}

    /** 匹配已冻结的主攻、对手，在开战之后即成为可推进的配对。 */
    record Candidate(PairKey key, String targetGuildId) {}

    /** 未结算时 nextAt 为正，平局时 winnerGuildId 为空且双方判负。 */
    record Pair(PairKey key, String targetGuildId, long nextAt, long settledAt, String winnerGuildId) {
        /** 从我方视角返回另一家公会，仅在已核对查询范围后调用。 */
        String opponent(String guildId) {
            return guildId.equals(key.mainGuildId()) ? targetGuildId : key.mainGuildId();
        }
    }

    /** 已判定的道路结果，相对于主攻方记录。 */
    enum RoadResult { MAIN, TARGET, BOTH_LOSE }

    /** 三路中一条已决出结果的路。 */
    record Road(int road, RoadResult result) {}

    /** 已提交队伍及其续战进度；从未打过的队伍没有 hpJson 或淘汰时间。 */
    record Team(String guildId, String roleId, int road, int sort, String nickname, long power,
                String battleJson, String battleHash, String hpJson, long defeatedAt) {}

    /** 在指定战路仍可展示的队伍及其报名时冻结的战斗输入。 */
    record QueueTeam(String guildId, String roleId, String nickname, int sort, long power,
                     String battleJson, String battleHash) {}

    /** 只读取请求公会中已提交的单名队伍，保留登记时角色公开资料和站位。 */
    record Submitted(String roleId, String nickname, int level, int avatarId, int frameId, int road, int sort,
                     int formationId, long power, String battleJson, String battleHash) {}

    /** 战报摘要，只有按指定 ID 读取原战报时才填充 replay。 */
    record Duel(PairKey pair, String battleId, int road, int order, long foughtAt, String attackRoleId,
                String defenseRoleId, String winnerGuildId, String sidesJson, byte[] replay) {}

    /** 与会籍和布阵事务共用数据源。 */
    private final JdbcTemplate jdbc;

    /** 仅依赖数据库连接，不保存进程内赛程。 */
    GuildWarBattleRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 扫描到时的真实配对；旧部署从未开始的过期配对不补造结果。 */
    List<Candidate> due(long now, long earliestUnstarted, long latestStart) {
        return jdbc.query("""
                SELECT e.group_id,e.start_at,e.guild_id,e.opponent_guild_id
                FROM game_guild_war_entry e LEFT JOIN game_guild_war_battle b
                    ON b.group_id=e.group_id AND b.start_at=e.start_at AND b.main_guild_id=e.guild_id
                WHERE e.match_status='MATCHED' AND e.main_attacker=TRUE AND e.start_at<=?
                    AND b.settled_at IS NULL AND ((b.next_at IS NULL AND e.start_at>=?) OR b.next_at<=?)
                ORDER BY e.start_at,e.group_id,e.guild_id
                """, (row, index) -> new Candidate(
                        new PairKey(new RoundKey(row.getString(1), row.getLong(2)), row.getString(3)), row.getString(4)),
                latestStart, earliestUnstarted, now);
    }

    /** 按公会 ID 固定顺序锁两侧对阵，与备战保存使用相同的持久行。 */
    void lockEntries(Candidate candidate) {
        var key = candidate.key().round();
        var own = candidate.key().mainGuildId();
        var opponent = candidate.targetGuildId();
        var ids = jdbc.queryForList("""
                SELECT guild_id FROM game_guild_war_entry
                WHERE group_id=? AND start_at=? AND match_status='MATCHED'
                    AND ((guild_id=? AND opponent_guild_id=? AND main_attacker=TRUE)
                        OR (guild_id=? AND opponent_guild_id=? AND main_attacker=FALSE))
                ORDER BY guild_id FOR UPDATE
                """, String.class, key.groupId(), key.startAt(), own, opponent, opponent, own);
        if (ids.size() != 2) {
            throw new IllegalStateException("公会战配对缺少一侧对阵行");
        }
    }

    /** 读取当前配对，写操作先锁双方对阵再读。 */
    Pair pair(PairKey key) {
        return jdbc.query("""
                SELECT group_id,start_at,main_guild_id,target_guild_id,next_at,settled_at,winner_guild_id
                FROM game_guild_war_battle WHERE group_id=? AND start_at=? AND main_guild_id=?
                """, row -> row.next() ? readPair(row) : null,
                key.round().groupId(), key.round().startAt(), key.mainGuildId());
    }

    /** 按当前公会和区组投影，零活动日时读最近已开战的一轮。 */
    Pair find(String groupId, String guildId, long roundStartSeconds) {
        return jdbc.query("""
                SELECT group_id,start_at,main_guild_id,target_guild_id,next_at,settled_at,winner_guild_id
                FROM game_guild_war_battle WHERE group_id=? AND (main_guild_id=? OR target_guild_id=?)
                    AND (?=0 OR start_at=?) ORDER BY start_at DESC LIMIT 1
                """, row -> row.next() ? readPair(row) : null,
                groupId, guildId, guildId, roundStartSeconds, roundStartSeconds);
    }

    /** 初始化首次开战时刻；保存后可从任意分钟重启。 */
    void create(Candidate candidate, long firstAt) {
        var key = candidate.key();
        jdbc.update("""
                INSERT INTO game_guild_war_battle(group_id,start_at,main_guild_id,target_guild_id,next_at)
                VALUES (?,?,?,?,?)
                """, key.round().groupId(), key.round().startAt(), key.mainGuildId(), candidate.targetGuildId(), firstAt);
    }

    /** 展示和推进共用同一份已提交队伍，保留原战路和序号。 */
    List<Team> teams(Pair pair) {
        var key = pair.key();
        return jdbc.query("""
                SELECT l.guild_id,l.role_id,l.road,l.road_sort,l.nickname,l.power,
                       l.battle_json,l.battle_hash,t.hp_json,t.defeated_at
                FROM game_guild_war_lineup l LEFT JOIN game_guild_war_battle_team t
                    ON l.group_id=t.group_id AND l.start_at=t.start_at AND l.guild_id=t.guild_id AND l.role_id=t.role_id
                WHERE l.group_id=? AND l.start_at=? AND l.guild_id IN (?,?)
                ORDER BY l.guild_id,l.road,l.road_sort
                """, (row, index) -> new Team(row.getString(1), row.getString(2), row.getInt(3), row.getInt(4),
                        row.getString(5), row.getLong(6), row.getString(7), row.getString(8), row.getString(9),
                        row.getLong(10)), key.round().groupId(), key.round().startAt(), key.mainGuildId(), pair.targetGuildId());
    }

    /** 用单个轻量查询统计每路原人数和显示为存活的队伍数，避免每次地图查询读取战斗快照。 */
    List<Count> counts(Pair pair, long showingAt) {
        var key = pair.key();
        return jdbc.query("""
                SELECT l.guild_id,l.road,COUNT(*),SUM(CASE WHEN t.defeated_at IS NULL OR t.defeated_at=? THEN 1 ELSE 0 END)
                FROM game_guild_war_lineup l LEFT JOIN game_guild_war_battle_team t
                    ON l.group_id=t.group_id AND l.start_at=t.start_at AND l.guild_id=t.guild_id AND l.role_id=t.role_id
                WHERE l.group_id=? AND l.start_at=? AND l.guild_id IN (?,?) GROUP BY l.guild_id,l.road
                """, (row, index) -> new Count(row.getString(1), row.getInt(2), row.getInt(3), row.getInt(4)),
                showingAt, key.round().groupId(), key.round().startAt(), key.mainGuildId(), pair.targetGuildId());
    }

    /** 单个公会在一路已报名总人数及当前界面存活人数。 */
    record Count(String guildId, int road, int total, int alive) {}

    /** 读取一路所有存活或本分钟仍展示的队伍，不截断候选列表，顺序沿用正式战路。 */
    List<QueueTeam> visibleTeams(Pair pair, int road, long showingAt) {
        var key = pair.key();
        return jdbc.query("""
                SELECT l.guild_id,l.role_id,l.nickname,l.road_sort,l.power,l.battle_json,l.battle_hash
                FROM game_guild_war_lineup l LEFT JOIN game_guild_war_battle_team t
                    ON l.group_id=t.group_id AND l.start_at=t.start_at AND l.guild_id=t.guild_id AND l.role_id=t.role_id
                WHERE l.group_id=? AND l.start_at=? AND l.guild_id IN (?,?) AND l.road=?
                    AND (t.defeated_at IS NULL OR t.defeated_at=?)
                ORDER BY l.guild_id,l.road_sort,l.role_id
                """, (row, index) -> new QueueTeam(row.getString(1), row.getString(2), row.getString(3),
                        row.getInt(4), row.getLong(5), row.getString(6), row.getString(7)),
                key.round().groupId(), key.round().startAt(), key.mainGuildId(), pair.targetGuildId(), road, showingAt);
    }

    /** 在查询键层隔离对手、公会和轮次，未报名或不属于请求公会的玩家不返回资料。 */
    Submitted submitted(RoundKey key, String guildId, String roleId) {
        return jdbc.query("""
                SELECT role_id,nickname,role_level,avatar_id,frame_id,road,road_sort,formation_id,power,battle_json,battle_hash
                FROM game_guild_war_lineup WHERE group_id=? AND start_at=? AND guild_id=? AND role_id=?
                """, row -> row.next() ? new Submitted(row.getString(1), row.getString(2), row.getInt(3),
                        row.getInt(4), row.getInt(5), row.getInt(6), row.getInt(7), row.getInt(8),
                        row.getLong(9), row.getString(10), row.getString(11)) : null,
                key.groupId(), key.startAt(), guildId, roleId);
    }

    /** 读取已经决出胜负的路；未决路没有对应行。 */
    List<Road> roads(PairKey key) {
        return jdbc.query("""
                SELECT road,result FROM game_guild_war_battle_road
                WHERE group_id=? AND start_at=? AND main_guild_id=? ORDER BY road
                """, (row, index) -> new Road(row.getInt(1), RoadResult.valueOf(row.getString(2))),
                key.round().groupId(), key.round().startAt(), key.mainGuildId());
    }

    /** 记录已判定的道路，后续分钟保持其结果。 */
    void finishRoad(PairKey key, int road, RoadResult result) {
        jdbc.update("""
                INSERT INTO game_guild_war_battle_road(group_id,start_at,main_guild_id,road,result) VALUES (?,?,?,?,?)
                """, key.round().groupId(), key.round().startAt(), key.mainGuildId(), road, result.name());
    }

    /** 按英雄站位持久化场末生命，淘汰由对抗胜负决定。 */
    void saveTeam(PairKey key, Team team, String hpJson, Long defeatedAt) {
        jdbc.update("""
                INSERT INTO game_guild_war_battle_team(group_id,start_at,guild_id,role_id,hp_json,defeated_at)
                VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE hp_json=VALUES(hp_json),defeated_at=VALUES(defeated_at)
                """, key.round().groupId(), key.round().startAt(), team.guildId(), team.roleId(), hpJson, defeatedAt);
    }

    /** 取始终连续的道路战报序号；写入者已经锁定本次配对。 */
    int nextOrder(PairKey key, int road) {
        return jdbc.queryForObject("""
                SELECT COALESCE(MAX(duel_order),0)+1 FROM game_guild_war_duel
                WHERE group_id=? AND start_at=? AND main_guild_id=? AND road=?
                """, Integer.class, key.round().groupId(), key.round().startAt(), key.mainGuildId(), road);
    }

    /** 与两队续战数据同时保存可播放的原始战报。 */
    void addDuel(Duel duel) {
        var key = duel.pair();
        jdbc.update("""
                INSERT INTO game_guild_war_duel(group_id,start_at,main_guild_id,battle_id,road,duel_order,fought_at,
                    attacker_role_id,defender_role_id,winner_guild_id,sides_json,replay)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
                """, key.round().groupId(), key.round().startAt(), key.mainGuildId(), duel.battleId(), duel.road(),
                duel.order(), duel.foughtAt(), duel.attackRoleId(), duel.defenseRoleId(), duel.winnerGuildId(),
                duel.sidesJson(), duel.replay());
    }

    /** 列表只加载足够展示的摘要；road 为零时读取全部三路。 */
    List<Duel> duels(PairKey key, int road) {
        return jdbc.query("""
                SELECT group_id,start_at,main_guild_id,battle_id,road,duel_order,fought_at,
                       attacker_role_id,defender_role_id,winner_guild_id,sides_json
                FROM game_guild_war_duel WHERE group_id=? AND start_at=? AND main_guild_id=? AND (?=0 OR road=?)
                ORDER BY road,duel_order
                """, (row, index) -> readDuel(row, false),
                key.round().groupId(), key.round().startAt(), key.mainGuildId(), road, road);
    }

    /** 只读本分钟一场真实对抗，无对抗则没有当前战报，不回退到上分钟前的历史。 */
    Duel currentDuel(PairKey key, int road, long showingAt) {
        return jdbc.query("""
                SELECT group_id,start_at,main_guild_id,battle_id,road,duel_order,fought_at,
                       attacker_role_id,defender_role_id,winner_guild_id,sides_json
                FROM game_guild_war_duel WHERE group_id=? AND start_at=? AND main_guild_id=? AND road=? AND fought_at=?
                ORDER BY duel_order DESC LIMIT 1
                """, row -> row.next() ? readDuel(row, false) : null,
                key.round().groupId(), key.round().startAt(), key.mainGuildId(), road, showingAt);
    }

    /** 仅通过编号查战报归属，服务层务必检查公会和活动日后再交付。 */
    Duel duel(String battleId) {
        return jdbc.query("""
                SELECT group_id,start_at,main_guild_id,battle_id,road,duel_order,fought_at,
                       attacker_role_id,defender_role_id,winner_guild_id,sides_json,replay
                FROM game_guild_war_duel WHERE battle_id=?
                """, row -> row.next() ? readDuel(row, true) : null, battleId);
    }

    /** 推进原一分钟进度，重启后继续从持久的 next_at 执行。 */
    void advance(PairKey key, long nextAt) {
        jdbc.update("""
                UPDATE game_guild_war_battle SET next_at=?
                WHERE group_id=? AND start_at=? AND main_guild_id=? AND settled_at IS NULL
                """, nextAt, key.round().groupId(), key.round().startAt(), key.mainGuildId());
    }

    /** 在路线全部完结后一并保存两家的最终结果及结算时间。 */
    void settle(PairKey key, long settledAt, String winnerGuildId) {
        jdbc.update("""
                UPDATE game_guild_war_battle SET next_at=NULL,settled_at=?,winner_guild_id=?
                WHERE group_id=? AND start_at=? AND main_guild_id=? AND settled_at IS NULL
                """, settledAt, winnerGuildId, key.round().groupId(), key.round().startAt(), key.mainGuildId());
    }

    /** 读取查询字段中的持久配对，JDBC 空秒值映射为零。 */
    private static Pair readPair(ResultSet row) throws SQLException {
        return new Pair(new PairKey(new RoundKey(row.getString(1), row.getLong(2)), row.getString(3)),
                row.getString(4), row.getLong(5), row.getLong(6), row.getString(7));
    }

    /** 档案摘要与原战报读取共用字段映射，避免名单查询解码大段战斗动作。 */
    private static Duel readDuel(ResultSet row, boolean replay) throws SQLException {
        return new Duel(new PairKey(new RoundKey(row.getString(1), row.getLong(2)), row.getString(3)), row.getString(4),
                row.getInt(5), row.getInt(6), row.getLong(7), row.getString(8), row.getString(9), row.getString(10),
                row.getString(11), replay ? row.getBytes(12) : null);
    }
}
