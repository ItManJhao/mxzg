/** 圣龙角色聚合根。所有写入依赖上层角色行锁，战斗和历史阵容读取不会隐式建行。 */
package com.funsgamex.mxzg.dragon;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.hero.HeroBattleDragon;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class DragonRepository {
    private final JdbcTemplate jdbc;
    private final RewardReceiptPayloads payloads;

    DragonRepository(JdbcTemplate jdbc, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.payloads = payloads;
    }

    /** 老号未开启时保持无龙，避免读取战力修改资产。 */
    public HeroBattleDragon battle(String roleId) {
        return jdbc.query("""
                SELECT d.* FROM game_dragon d JOIN game_role r ON r.id=d.role_id
                WHERE d.role_id=? AND r.role_level>=85
                """, row -> row.next() ? HeroBattleDragon.fromRelics(row.getInt("level_index"), relics(row)) : null, roleId);
    }

    private static List<Integer> relics(ResultSet row) throws SQLException {
        return List.of(row.getInt("relic_1"), row.getInt("relic_2"), row.getInt("relic_3"), row.getInt("relic_4"));
    }

    /** 每次请求独占一个工作副本。槽位按主键顺序读入，结算按同一顺序消耗保底。 */
    DragonData load(String role, long day) {
        DragonData data = jdbc.query("SELECT * FROM game_dragon WHERE role_id=?", row -> {
            if (!row.next()) {
                return new DragonData(role);
            }
            var result = new DragonData(role);
            result.exists = true;
            result.level = row.getInt("level_index");
            result.room = row.getInt("room_level");
            result.relics = new ArrayList<>(relics(row));
            for (int i = 1; i <= 3; i++) {
                result.pity.set(i - 1, row.getInt("pity_" + i));
            }
            if (row.getLong("shop_day") == day) {
                result.purchased = row.getInt("shop_count");
            }
            return result;
        }, role);
        if (data.exists) {
            data.collection.addAll(jdbc.queryForList(
                    "SELECT relic_id FROM game_dragon_collection WHERE role_id=? ORDER BY relic_id", Integer.class, role));
            jdbc.query("SELECT * FROM game_dragon_identify WHERE role_id=? ORDER BY slot_no", row -> {
                int id = row.getInt("remains_id");
                int slot = row.getInt("slot_no");
                data.slots.put(slot, new DragonData.Slot(slot, id, row.getLong("started_at_seconds"),
                        row.getInt("speed_points"), DragonRules.remains(id).points()));
            }, role);
        }
        return data;
    }

    long recharge(String role) {
        return jdbc.queryForObject("SELECT total_recharge FROM game_role WHERE id=?", Long.class, role);
    }

    /** 同事务保存所有变化。最多两条鉴定记录，未涉及鉴定的操作不触碰子表。 */
    void save(DragonData data, long day) {
        if (!data.exists) {
            jdbc.update("INSERT INTO game_dragon(role_id) VALUES (?)", data.role);
        }
        var ids = data.relics;
        jdbc.update("""
                UPDATE game_dragon SET level_index=?,room_level=?,relic_1=?,relic_2=?,relic_3=?,relic_4=?,
                    pity_1=?,pity_2=?,pity_3=?,shop_day=?,shop_count=? WHERE role_id=?
                """, data.level, data.room, ids.get(0), ids.get(1), ids.get(2), ids.get(3),
                data.pity.get(0), data.pity.get(1), data.pity.get(2), day, data.purchased, data.role);
        if (data.slotsChanged) {
            jdbc.update("DELETE FROM game_dragon_identify WHERE role_id=?", data.role);
            for (var slot : data.slots.values()) {
                jdbc.update("""
                        INSERT INTO game_dragon_identify(role_id,slot_no,remains_id,started_at_seconds,speed_points)
                        VALUES (?,?,?,?,?)
                        """, data.role, slot.slot(), slot.remainsId(), slot.startedAtSeconds(), slot.speedPoints());
            }
        }
        for (var id : data.discovered) {
            jdbc.update("INSERT INTO game_dragon_collection(role_id,relic_id) VALUES (?,?)", data.role, id);
        }
    }

    /** 冻结请求优先于跨日、过期和当前余额判断，回执校验不可跨角色。 */
    DragonService.Receipt replay(String role, String request, String fingerprint) {
        return jdbc.query("""
                SELECT request_fingerprint,receipt_json,receipt_hash FROM game_dragon_request
                WHERE role_id=? AND request_id=?
                """, row -> {
            if (!row.next()) {
                return null;
            }
            if (!fingerprint.equals(row.getString(1))) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            var result = payloads.read(row.getString(2), row.getString(3), DragonService.Receipt.class);
            if (!result.roleId().equals(role) || !result.requestId().equals(request) || !result.state().roleId().equals(role)) {
                throw new IllegalStateException("圣龙回执归属不一致");
            }
            return result;
        }, role, request);
    }

    void record(DragonService.Receipt receipt, String fingerprint, long now) {
        var frozen = payloads.freeze(receipt);
        jdbc.update("""
                INSERT INTO game_dragon_request(role_id,request_id,request_fingerprint,receipt_json,receipt_hash,created_at)
                VALUES (?,?,?,?,?,?)
                """, receipt.roleId(), receipt.requestId(), fingerprint, frozen.json(), frozen.hash(), now);
    }
}
