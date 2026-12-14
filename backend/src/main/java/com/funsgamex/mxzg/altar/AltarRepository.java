/**
 * 祭坛持久货架、原回执及独立阵位清理。写入由调用方持有角色行锁。
 */
package com.funsgamex.mxzg.altar;

import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;

@Repository
class AltarRepository {
    static final long INITIAL_SHELF_VERSION = 1L;
    private static final List<Formation> INDEPENDENT_FORMATIONS = List.of(
            new Formation("game_tower", "formation_version", "game_tower_formation_slot"),
            new Formation("game_rainbow_formation", "version", "game_rainbow_formation_slot"),
            new Formation("game_guild_dungeon_formation", "version", "game_guild_dungeon_formation_slot"),
            new Formation("game_guild_world_boss_formation", "version", "game_guild_world_boss_slot"));

    record Actor(int level, int vipLevel) {}
    record Command(String requestId, String operation, String arguments) {}
    private record Formation(String table, String version, String slots) {}

    private final JdbcTemplate jdbc;
    private final RewardReceiptPayloads payloads;

    /** 共用库连接及原成功回执的完整性检查。 */
    AltarRepository(JdbcTemplate jdbc, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.payloads = payloads;
    }

    /** 级别和 VIP 以当前角色行的实际值为准。 */
    Actor requireActor(String roleId, int level) {
        var actor = jdbc.query("""
                SELECT role_level,goddess_vip FROM game_role WHERE id=?
                """, row -> row.next() ? new Actor(row.getInt(1), row.getInt(2)) : null, roleId);
        if (actor == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "LOGIN_REQUIRED");
        }
        if (actor.level() < level) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ALTAR_LOCKED");
        }
        return actor;
    }

    /**
     * 删除前先递增受影响的独立阵容版本，每个阵容只递增一次。
     * 正式英雄删除时由各阵容外键在同一事务内清除这些站位。
     */
    void markFormationChanges(String roleId, List<String> heroes) {
        var args = new Object[heroes.size() + 2];
        args[0] = roleId;
        args[1] = roleId;
        for (int index = 0; index < heroes.size(); index++) {
            args[index + 2] = heroes.get(index);
        }
        String placeholders = String.join(",", java.util.Collections.nCopies(heroes.size(), "?"));
        for (var formation : INDEPENDENT_FORMATIONS) {
            jdbc.update("""
                    UPDATE %s SET %s=%s+1 WHERE role_id=?
                    AND EXISTS (SELECT 1 FROM %s WHERE role_id=? AND hero_id IN (%s))
                    """.formatted(formation.table(), formation.version(), formation.version(), formation.slots(),
                            placeholders), args);
        }
    }

    /** 尚未成交或刷新时货架可以只读，首次使用的版本固定为 1。 */
    long shelfVersion(String roleId) {
        return jdbc.query("SELECT shelf_version FROM game_altar_shop WHERE role_id=?",
                row -> row.next() ? row.getLong(1) : INITIAL_SHELF_VERSION, roleId);
    }

    /** 读取当期已购数量，未购买档位返回空映射项。 */
    Map<Integer, Integer> stock(String roleId) {
        return jdbc.query("SELECT product_id,bought FROM game_altar_shop_stock WHERE role_id=?", rows -> {
            var result = new HashMap<Integer, Integer>();
            while (rows.next()) {
                result.put(rows.getInt(1), rows.getInt(2));
            }
            return result;
        }, roleId);
    }

    /** 保存已成交份数，使用角色锁保证首次成交只创建一次货架。 */
    void buy(String roleId, int productId, int bought) {
        jdbc.update("""
                INSERT INTO game_altar_shop(role_id,shelf_version) VALUES (?,?)
                ON DUPLICATE KEY UPDATE shelf_version=shelf_version
                """, roleId, INITIAL_SHELF_VERSION);
        jdbc.update("""
                INSERT INTO game_altar_shop_stock(role_id,product_id,bought) VALUES (?,?,?)
                ON DUPLICATE KEY UPDATE bought=VALUES(bought)
                """, roleId, productId, bought);
    }

    /** 付费补货只推进版本并重置当前档位。原交易回执保持原报价及限购状态。 */
    void refresh(String roleId, long version) {
        jdbc.update("""
                INSERT INTO game_altar_shop(role_id,shelf_version) VALUES (?,?)
                ON DUPLICATE KEY UPDATE shelf_version=VALUES(shelf_version)
                """, roleId, version);
        jdbc.update("DELETE FROM game_altar_shop_stock WHERE role_id=?", roleId);
    }

    /** 相同请求号只能重放相同操作和参数，直接读取原冻结结果。 */
    <T> T replay(String roleId, Command command, Class<T> type) {
        return jdbc.query("""
                SELECT operation,arguments,result_json,result_hash FROM game_altar_receipt
                WHERE role_id=? AND request_id=?
                """, row -> {
                    if (!row.next()) {
                        return null;
                    }
                    if (!command.operation().equals(row.getString(1)) || !command.arguments().equals(row.getString(2))) {
                        throw new ResponseStatusException(HttpStatus.CONFLICT, "ALTAR_REQUEST_CONFLICT");
                    }
                    return payloads.read(row.getString(3), row.getString(4), type);
                }, roleId, command.requestId());
    }

    /** 记录原资产修订、原回执 ID 和实际奖励，后续规则更新不会改写历史结果。 */
    void save(String roleId, Command command, Object result) {
        var frozen = payloads.freeze(result);
        jdbc.update("""
                INSERT INTO game_altar_receipt(role_id,request_id,operation,arguments,result_json,result_hash)
                VALUES (?,?,?,?,?,?)
                """, roleId, command.requestId(), command.operation(), command.arguments(), frozen.json(), frozen.hash());
    }
}
