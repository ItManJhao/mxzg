/** 觉醒属性按实例持久化。名册批读方案，写操作在角色锁内同时保存方案和独立的冻结回执。 */
package com.funsgamex.mxzg.hero;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.hero.HeroAwakenService.Receipt;
import com.funsgamex.mxzg.hero.HeroProfile.Awaken;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class HeroAwakenRepository {
    private final JdbcTemplate jdbc;
    private final RewardReceiptPayloads payloads;

    HeroAwakenRepository(JdbcTemplate jdbc, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.payloads = payloads;
    }

    /** 与英雄名册、单件详情使用相同归属条件。 */
    static Map<String, Awaken> selections(JdbcTemplate jdbc, String role, String hero) {
        String sql = "SELECT hero_id, base_index, special_index_1, special_index_2 FROM game_hero_awaken WHERE role_id=?";
        var results = new HashMap<String, Awaken>();
        jdbc.query(hero == null ? sql : sql + " AND hero_id=?", row -> {
            results.put(row.getString(1), new Awaken(row.getInt(2), List.of(row.getInt(3), row.getInt(4))));
        }, hero == null ? new Object[]{role} : new Object[]{role, hero});
        return results;
    }

    /** 先校验请求指纹再读冻结回执，不依赖当前英雄是否仍在名册。 */
    Receipt replay(String role, String request, String fingerprint) {
        return jdbc.query("""
                SELECT hero_id, request_fingerprint, receipt_json, receipt_hash FROM game_hero_awaken_request
                WHERE role_id=? AND request_id=?
                """, row -> {
            if (!row.next()) {
                return null;
            }
            if (!fingerprint.equals(row.getString(2))) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            var receipt = payloads.read(row.getString(3), row.getString(4), Receipt.class);
            if (!role.equals(receipt.roleId()) || !request.equals(receipt.requestId())
                    || !row.getString(1).equals(receipt.heroId())) {
                throw new IllegalStateException("觉醒回执与归属不一致");
            }
            return receipt;
        }, role, request);
    }

    /** 首次选择只允许插入，改选必须命中锁内读取的原实例。 */
    void select(String role, HeroProfile hero, Awaken choice, long now) {
        int first = choice.specialIndices().getFirst();
        int second = choice.specialIndices().getLast();
        if (hero.awaken() == null) {
            jdbc.update("""
                    INSERT INTO game_hero_awaken(hero_id, role_id, base_index, special_index_1, special_index_2, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """, hero.id(), role, choice.baseIndex(), first, second, now);
        } else if (jdbc.update("""
                UPDATE game_hero_awaken SET base_index=?, special_index_1=?, special_index_2=?, updated_at=?
                WHERE hero_id=? AND role_id=?
                """, choice.baseIndex(), first, second, now, hero.id(), role) != 1) {
            throw new IllegalStateException("角色锁内觉醒记录丢失");
        }
    }

    /** 回执与资产同事务提交，重试不再修改资产。 */
    void record(Receipt receipt, String fingerprint, long now) {
        var frozen = payloads.freeze(receipt);
        jdbc.update("""
                INSERT INTO game_hero_awaken_request(role_id, request_id, hero_id, request_fingerprint,
                    receipt_json, receipt_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
                """, receipt.roleId(), receipt.requestId(), receipt.heroId(), fingerprint, frozen.json(), frozen.hash(), now);
    }
}
