/** 共鸣槽按角色锁串行写入。空槽允许省略行，历史回执的摘要与入参指纹分开校验。 */
package com.funsgamex.mxzg.magiccube;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.magiccube.MagicCubeService.Receipt;
import com.funsgamex.mxzg.magiccube.MagicCubeService.Slot;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.util.List;
import java.util.stream.IntStream;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class MagicCubeRepository {
    private final JdbcTemplate jdbc;
    private final RewardReceiptPayloads payloads;

    MagicCubeRepository(JdbcTemplate jdbc, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.payloads = payloads;
    }

    /** 同一份只读状态同时供校验和回包使用。未建档的第一格可直接放入。 */
    record Board(boolean created, List<Slot> slots) {}

    Board board(String role) {
        Integer count = jdbc.query("SELECT open_slots FROM game_magic_cube WHERE role_id=?",
                rs -> rs.next() ? rs.getInt(1) : null, role);
        if (count == null) {
            return new Board(false, List.of(new Slot(1, null, 0)));
        }
        var slots = new java.util.ArrayList<>(IntStream.rangeClosed(1, count)
                .mapToObj(i -> new Slot(i, null, 0)).toList());
        jdbc.query("SELECT slot_index,hero_id,cooldown_until_seconds FROM game_magic_cube_slot WHERE role_id=?",
                rs -> {
                    int index = rs.getInt(1);
                    slots.set(index - 1, new Slot(index, rs.getString(2), rs.getLong(3)));
                }, role);
        return new Board(true, List.copyOf(slots));
    }

    /** 首次写操作才创建主表。角色锁保证查后写不存在并发插入。 */
    void saveCount(String role, Board board, int count) {
        if (!board.created()) {
            jdbc.update("INSERT INTO game_magic_cube(role_id,open_slots) VALUES (?,?)", role, count);
        } else if (count != board.slots().size()) {
            jdbc.update("UPDATE game_magic_cube SET open_slots=? WHERE role_id=?", count, role);
        }
    }

    /** 空闲且无冷却时删除稀疏记录，避免给自动晋榜的英雄制造新冷却。 */
    void set(String role, int index, String hero, long until) {
        jdbc.update("DELETE FROM game_magic_cube_slot WHERE role_id=? AND slot_index=?", role, index);
        if (hero != null || until != 0) {
            jdbc.update("""
                    INSERT INTO game_magic_cube_slot(role_id,slot_index,hero_id,cooldown_until_seconds)
                    VALUES (?,?,?,?)
                    """, role, index, hero, until);
        }
    }

    /** 名册计算、占用保护与自动出槽共用当前非空槽，不把历史回执当作占用。 */
    public List<String> members(String role) {
        return jdbc.queryForList("SELECT hero_id FROM game_magic_cube_slot WHERE role_id=? AND hero_id IS NOT NULL",
                String.class, role);
    }

    void release(String role, String hero) {
        jdbc.update("DELETE FROM game_magic_cube_slot WHERE role_id=? AND hero_id=?", role, hero);
    }

    /** 先核入参，再核原始回执字节及内外层归属。 */
    Receipt replay(String role, String request, String fingerprint) {
        return jdbc.query("""
                SELECT request_fingerprint,receipt_json,receipt_hash FROM game_magic_cube_request
                WHERE role_id=? AND request_id=?
                """, rs -> {
            if (!rs.next()) {
                return null;
            }
            if (!fingerprint.equals(rs.getString(1))) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            var saved = payloads.read(rs.getString(2), rs.getString(3), Receipt.class);
            if (!role.equals(saved.roleId()) || !request.equals(saved.requestId())
                    || !role.equals(saved.state().roleId()) || saved.assetRevision() != saved.state().assetRevision()) {
                throw new IllegalStateException("魔方回执归属或版本异常");
            }
            return saved;
        }, role, request);
    }

    void record(Receipt result, String fingerprint, long now) {
        var frozen = payloads.freeze(result);
        jdbc.update("""
                INSERT INTO game_magic_cube_request(role_id,request_id,request_fingerprint,
                    receipt_json,receipt_hash,created_at) VALUES (?,?,?,?,?,?)
                """, result.roleId(), result.requestId(), fingerprint, frozen.json(), frozen.hash(), now);
    }
}
