/** 时光神殿专用名册投影、原位降星及持久回执。所有查询和修改均由外层持有同一角色锁。 */
package com.funsgamex.mxzg.hero;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.hero.TimeTempleService.Receipt;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class TimeTempleRepository {
    record Candidate(String id, int templateId, int star, int level, int stage, boolean locked,
                     int evolutionType, int evolutionLevel, boolean awakened, boolean invested) {}

    private final JdbcTemplate jdbc;
    private final RewardReceiptPayloads payloads;

    TimeTempleRepository(JdbcTemplate jdbc, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.payloads = payloads;
    }

    /** 总览只取高星和五星。写入按候选 ID 批查，未开与已遗忘的天赋槽按记录是否存在区分。 */
    Map<String, Candidate> candidates(String role, List<String> ids) {
        var args = new ArrayList<String>();
        args.add(role);
        args.addAll(ids);
        String filter = ids.isEmpty() ? "(h.star=5 OR h.star>=10)"
                : "h.id IN (" + String.join(",", Collections.nCopies(ids.size(), "?")) + ")";
        var result = new LinkedHashMap<String, Candidate>();
        jdbc.query("""
                SELECT h.id,h.template_id,h.star,h.hero_level,h.stage,h.is_locked,h.evolve_type,h.evolve_level,
                    EXISTS (SELECT 1 FROM game_hero_awaken a WHERE a.hero_id=h.id) AS awakened,
                    h.star=5 AND (
                        EXISTS (SELECT 1 FROM game_equipment e WHERE e.hero_id=h.id AND (e.equipped=TRUE OR e.soul_level>0))
                        OR EXISTS (SELECT 1 FROM game_hero_jewel j WHERE j.hero_id=h.id)
                        OR EXISTS (SELECT 1 FROM game_god_equipment g WHERE g.hero_id=h.id)
                        OR EXISTS (SELECT 1 FROM game_hero_artifact a WHERE a.hero_id=h.id)
                        OR EXISTS (SELECT 1 FROM game_hero_artifact_slot s WHERE s.hero_id=h.id)
                        OR EXISTS (SELECT 1 FROM game_hero_talent t WHERE t.role_id=h.role_id AND t.hero_id=h.id)
                    ) AS invested
                FROM game_hero h WHERE h.role_id=? AND %s ORDER BY h.id
                """.formatted(filter), row -> {
            String id = row.getString("id");
            result.put(id, new Candidate(id, row.getInt("template_id"), row.getInt("star"),
                    row.getInt("hero_level"), row.getInt("stage"), row.getBoolean("is_locked"),
                    row.getInt("evolve_type"), row.getInt("evolve_level"), row.getBoolean("awakened"),
                    row.getBoolean("invested")));
        }, args.toArray());
        return result;
    }

    /** 不改 stage、模板、穿戴或天赋行。旧进化技能由名册按新状态重建。 */
    void rollback(String role, Candidate source, int level) {
        if (jdbc.update("""
                UPDATE game_hero SET hero_level=?,star=9,evolve_type=0,evolve_level=0
                WHERE role_id=? AND id=? AND template_id=? AND star=? AND hero_level=?
                    AND evolve_type=? AND evolve_level=? AND is_locked=FALSE
                """, level, role, source.id(), source.templateId(), source.star(), source.level(),
                source.evolutionType(), source.evolutionLevel()) != 1) {
            throw rejected(TimeTempleService.CHANGED);
        }
    }

    /** 回执独立于英雄生命周期。相同请求复用历史结果，摘要异常不可当成新单。 */
    Receipt replay(String role, String request, String fingerprint) {
        return jdbc.query("""
                SELECT request_fingerprint,receipt_json,receipt_hash FROM game_time_temple_request
                WHERE role_id=? AND request_id=?
                """, row -> {
            if (!row.next()) {
                return null;
            }
            if (!fingerprint.equals(row.getString(1))) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            var receipt = payloads.read(row.getString(2), row.getString(3), Receipt.class);
            if (!role.equals(receipt.roleId()) || !request.equals(receipt.requestId())) {
                throw new IllegalStateException("时光神殿回执归属不一致");
            }
            return receipt;
        }, role, request);
    }

    /** 写入与本次扣费、名册及资产版本同事务的冻结回执。 */
    void record(Receipt receipt, String fingerprint, long now) {
        var frozen = payloads.freeze(receipt);
        jdbc.update("""
                INSERT INTO game_time_temple_request(role_id,request_id,request_fingerprint,
                    receipt_json,receipt_hash,created_at) VALUES (?,?,?,?,?,?)
                """, receipt.roleId(), receipt.requestId(), fingerprint, frozen.json(), frozen.hash(), now);
    }
}
