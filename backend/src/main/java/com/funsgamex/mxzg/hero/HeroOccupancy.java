/**
 * 祭坛、先知树、圣龙鉴定室和时光神殿共用的阵位和派遣占用查询。
 * 名册、穿戴、阵容和派遣写入方在角色锁内重放原回执后，统一检查待确认置换。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.lineup.Lineup;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import org.springframework.beans.factory.ObjectProvider;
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
    /** 玩法保存阵容也依赖本服务，按需解析以免构造期循环。 */
    private final ObjectProvider<PersistentLineup> lineups;

    /** 玩法负责识别当前有效的阵位和派遣；历史战报不参与。 */
    public interface PersistentLineup {
        boolean usesAnyHero(String roleId, Set<String> heroIds, long nowSeconds);
    }

    /** 共享业务事务，酒馆以派遣时保存的实例列表为准。 */
    public HeroOccupancy(JdbcTemplate jdbc, ObjectMapper mapper, ObjectProvider<PersistentLineup> lineups) {
        this.lineups = lineups;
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

    /** 在槽可参战、升星和换装，但不能消耗、换模或直接训练。 */
    public void requireOutsideCube(String roleId, Collection<String> ids) {
        if (!ids.isEmpty() && jdbc.queryForList(
                "SELECT hero_id FROM game_magic_cube_slot WHERE role_id=? AND hero_id IS NOT NULL",
                String.class, roleId).stream().anyMatch(ids::contains)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "MAGIC_CUBE_IN_SLOT");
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

    /** 鉴定室和时光神殿逐批审查有效占用，调用方先在角色锁内校验归属、星级、锁定和数量。 */
    public void requireConsumable(String roleId, List<String> heroIds, long nowSeconds) {
        requireMutable(roleId, heroIds);
        var ids = Set.copyOf(heroIds);
        if (ids.isEmpty()) {
            return;
        }
        if (occupiedForSwap(roleId, ids, nowSeconds)
                || lineups.stream().anyMatch(lineup -> lineup.usesAnyHero(roleId, ids, nowSeconds))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "DRAGON_HERO_OCCUPIED");
        }
    }

    /** 置换不清除独立站位，所有按实例实时读取的阵位都参与校验。 */
    boolean occupiedForSwap(String roleId, String heroId, long nowSeconds) {
        return occupiedForSwap(roleId, Set.of(heroId), nowSeconds);
    }

    /** 同一批材料只读取一次各玩法的站位。 */
    private boolean occupiedForSwap(String roleId, Set<String> heroIds, long nowSeconds) {
        if (sharedSlots(roleId, nowSeconds).stream().anyMatch(heroIds::contains)) {
            return true;
        }
        return independentSlots(roleId).stream().anyMatch(heroIds::contains);
    }

    /** 神殿名册按候选集批查。共享、独立和先知阵位各读一次，冻结玩法沿用各自的有效期判定。 */
    Set<String> consumptionBlocked(String roleId, Collection<String> candidates, long nowSeconds) {
        var blocked = new HashSet<>(altarBlocked(roleId, nowSeconds));
        blocked.addAll(independentSlots(roleId));
        var remaining = new ArrayList<>(candidates);
        for (var lineup : lineups.stream().toList()) {
            remaining.removeAll(blocked);
            collectBlocked(lineup, roleId, remaining, nowSeconds, blocked);
        }
        blocked.retainAll(Set.copyOf(candidates));
        return blocked;
    }

    /** 玩法接口只暴露是否命中。整组无占用只查一次，只有实际命中的分组继续二分定位。 */
    private static void collectBlocked(PersistentLineup lineup, String roleId, List<String> ids,
                                       long now, Set<String> blocked) {
        if (ids.isEmpty() || !lineup.usesAnyHero(roleId, Set.copyOf(ids), now)) {
            return;
        }
        if (ids.size() == 1) {
            blocked.add(ids.getFirst());
            return;
        }
        int middle = ids.size() / 2;
        collectBlocked(lineup, roleId, ids.subList(0, middle), now, blocked);
        collectBlocked(lineup, roleId, ids.subList(middle, ids.size()), now, blocked);
    }

    private List<String> independentSlots(String roleId) {
        return jdbc.queryForList("""
                SELECT hero_id FROM game_tower_formation_slot WHERE role_id=?
                UNION ALL SELECT hero_id FROM game_rainbow_formation_slot WHERE role_id=?
                UNION ALL SELECT hero_id FROM game_guild_dungeon_formation_slot WHERE role_id=?
                UNION ALL SELECT hero_id FROM game_guild_world_boss_slot WHERE role_id=?
                """, String.class, roleId, roleId, roleId, roleId);
    }

    /** 主线含助战位、竞技场防守和仍在途的酒馆派遣。派遣到期秒即释放。 */
    private TreeSet<String> sharedSlots(String roleId, long nowSeconds) {
        var ids = new TreeSet<>(jdbc.queryForList("""
                SELECT hero_id FROM game_lineup_slot WHERE role_id=?
                UNION ALL SELECT hero_id FROM game_arena_defense_slot WHERE role_id=?
                UNION ALL SELECT hero_id FROM game_magic_cube_slot WHERE role_id=? AND hero_id IS NOT NULL
                """, String.class, roleId, roleId, roleId));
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
