/**
 * 祭坛、先知树共用的阵位和派遣占用查询。
 * 名册、穿戴、阵容和派遣写入方在角色锁内重放原回执后，统一检查待确认置换。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.lineup.Lineup;
import java.util.Collection;
import java.util.List;
import java.util.TreeSet;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Repository
public class HeroOccupancy {
    private static final TypeReference<List<String>> HERO_IDS = new TypeReference<>() {};
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    /** 共享业务事务，酒馆以派遣时保存的实例列表为准。 */
    public HeroOccupancy(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    /** 仅拒绝本角色待确认的那一名英雄，其他实例可以继续操作。 */
    public void requireMutable(String roleId, String heroId) {
        requireMutable(roleId, List.of(heroId));
    }

    /** 角色主键保证每人至多一条挂起记录。整批核验须先于扣费、卸装和写入。 */
    public void requireMutable(String roleId, Collection<String> heroIds) {
        String pending = pendingHero(roleId);
        if (pending != null && heroIds.contains(pending)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "HERO_PROPHET_SWAP_PENDING");
        }
    }

    /** 各独立阵容保存前一次检查全体站位，借入的好友英雄与本人实例 ID 不会重合。 */
    public void requireFormationAvailable(String roleId, List<Lineup.Slot> slots) {
        requireMutable(roleId, slots.stream().map(Lineup.Slot::heroId).toList());
    }

    /** 祭坛会清理独立阵位，只需拦截共用占用与待确认英雄。手锁随名册单独交付。 */
    public List<String> altarBlocked(String roleId, long nowSeconds) {
        var ids = sharedSlots(roleId, nowSeconds);
        String pending = pendingHero(roleId);
        if (pending != null) {
            ids.add(pending);
        }
        return List.copyOf(ids);
    }

    /** 置换不清除独立站位，所有按实例实时读取的阵位都参与校验。 */
    boolean occupiedForSwap(String roleId, String heroId, long nowSeconds) {
        if (sharedSlots(roleId, nowSeconds).contains(heroId)) {
            return true;
        }
        return jdbc.queryForList("""
                SELECT hero_id FROM game_tower_formation_slot WHERE role_id=?
                UNION ALL SELECT hero_id FROM game_rainbow_formation_slot WHERE role_id=?
                UNION ALL SELECT hero_id FROM game_guild_dungeon_formation_slot WHERE role_id=?
                UNION ALL SELECT hero_id FROM game_guild_world_boss_slot WHERE role_id=?
                """, String.class, roleId, roleId, roleId, roleId).contains(heroId);
    }

    /** 主线含助战位、竞技场防守和仍在途的酒馆派遣。派遣到期秒即释放。 */
    private TreeSet<String> sharedSlots(String roleId, long nowSeconds) {
        var ids = new TreeSet<>(jdbc.queryForList("""
                SELECT hero_id FROM game_lineup_slot WHERE role_id=?
                UNION ALL SELECT hero_id FROM game_arena_defense_slot WHERE role_id=?
                """, String.class, roleId, roleId));
        for (String heroes : jdbc.queryForList("""
                SELECT hero_ids FROM game_tavern_dispatch WHERE role_id=? AND ends_at>?
                """, String.class, roleId, nowSeconds)) {
            ids.addAll(mapper.readValue(heroes, HERO_IDS));
        }
        return ids;
    }

    private String pendingHero(String roleId) {
        return jdbc.query("SELECT source_instance_id FROM game_prophet_swap_pending WHERE role_id=?",
                row -> row.next() ? row.getString(1) : null, roleId);
    }
}
