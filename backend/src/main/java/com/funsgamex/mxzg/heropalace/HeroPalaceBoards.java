/** 分榜名额由升星事务写入。浏览时只拼装实际原区的席位和最新公开资料。 */
package com.funsgamex.mxzg.heropalace;

import com.funsgamex.mxzg.heropalace.HeroPalaceService.Board;
import com.funsgamex.mxzg.heropalace.HeroPalaceService.Seat;
import com.funsgamex.mxzg.heropalace.HeroPalaceService.Server;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.stream.IntStream;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class HeroPalaceBoards {
    private final JdbcTemplate jdbc;
    private final HeroPalaceRules rules;

    HeroPalaceBoards(JdbcTemplate jdbc, HeroPalaceRules rules) {
        this.jdbc = jdbc;
        this.rules = rules;
    }

    /** 未合服时仅本区可见。合服后由这里接入授权分区，不能使用选服目录代替合服关系。 */
    List<String> origins(String serverId) {
        return List.of(serverId);
    }

    /** 固定锚点串行化空榜首名和末席竞争，不锁其他上榜角色的资料行。 */
    int occupy(String origin, int type, String roleId) {
        jdbc.update("""
                INSERT INTO game_hero_palace_board(origin_server_id, palace_type) VALUES (?, ?)
                ON DUPLICATE KEY UPDATE palace_type=palace_type
                """, origin, type);
        jdbc.queryForObject("""
                SELECT palace_type FROM game_hero_palace_board
                WHERE origin_server_id=? AND palace_type=? FOR UPDATE
                """, Integer.class, origin, type);
        var players = jdbc.queryForList("""
                SELECT role_id FROM game_hero_palace_rank
                WHERE origin_server_id=? AND palace_type=? ORDER BY rank_no FOR UPDATE
                """, String.class, origin, type);
        if (players.size() >= HeroPalaceRules.RANK_COUNT || players.contains(roleId)) {
            return 0;
        }
        int rank = players.size() + 1;
        jdbc.update("""
                INSERT INTO game_hero_palace_rank(origin_server_id, palace_type, rank_no, role_id)
                VALUES (?, ?, ?, ?)
                """, origin, type, rank, roleId);
        return rank;
    }

    /** 每个原区一次读取至多 18 名角色，空榜仍带完整奖励预览。 */
    Server server(String origin) {
        var seats = new HashMap<Integer, List<Seat>>();
        jdbc.query("""
                SELECT p.palace_type, p.rank_no, r.id, r.nickname, r.role_level, r.head_id,
                       r.border_id, r.image_id, r.current_main_power
                FROM game_hero_palace_rank p JOIN game_role r ON r.id=p.role_id
                WHERE p.origin_server_id=? ORDER BY p.palace_type, p.rank_no
                """, row -> {
            var seat = new Seat(row.getInt("rank_no"), row.getString("id"), row.getString("nickname"),
                    row.getInt("role_level"), row.getInt("head_id"), row.getInt("border_id"),
                    row.getInt("image_id"), row.getLong("current_main_power"));
            seats.computeIfAbsent(row.getInt("palace_type"), key -> new ArrayList<>()).add(seat);
        }, origin);
        var boards = IntStream.rangeClosed(1, HeroPalaceRules.PALACE_COUNT).mapToObj(type -> {
            var rewards = IntStream.rangeClosed(1, HeroPalaceRules.RANK_COUNT)
                    .mapToObj(rank -> rules.reward(type, rank)).toList();
            return new Board(type, List.copyOf(seats.getOrDefault(type, List.of())), rules.noticeId(type), rewards);
        }).toList();
        return new Server(origin, boards);
    }
}
