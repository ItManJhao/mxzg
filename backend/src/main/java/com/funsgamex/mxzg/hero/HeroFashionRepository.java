/** 角色皮肤权益、实例外观和不可变操作回执。写入方须持有同一角色行锁。 */
package com.funsgamex.mxzg.hero;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.hero.HeroFashionService.Receipt;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.role.RoleRules;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class HeroFashionRepository {
    public record Fashion(int fashionId, int templateId, int level, long endTimeSeconds) {}

    private final JdbcTemplate jdbc;
    private final HeroFashionRules rules;
    private final RoleRules defaults;
    private final RewardReceiptPayloads payloads;

    HeroFashionRepository(JdbcTemplate jdbc, HeroFashionRules rules, RoleRules defaults, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.rules = rules;
        this.defaults = defaults;
        this.payloads = payloads;
    }

    /** 全名册和业务操作共用同一秒级边界。读取不执行清理，也不为旧的非开放定义生成权益。 */
    public List<Fashion> active(String roleId, long now) {
        return jdbc.query("""
                SELECT fashion_id,template_id,level,end_time_seconds FROM game_hero_fashion
                WHERE role_id=? AND (end_time_seconds=0 OR end_time_seconds>=?) ORDER BY fashion_id
                """, (rs, i) -> new Fashion(rs.getInt(1), rs.getInt(2), rs.getInt(3), rs.getLong(4)), roleId, now)
                .stream().filter(f -> rules.template(f.fashionId()) == f.templateId()).toList();
    }

    /** 新聊天和新评论按发送时刻冻结头像。普通头像不额外查库，旧消息不重查。 */
    public int visibleHead(RoleProfile role, long now) {
        int id = role.basics().headId();
        if (rules.template(id) == 0) {
            return id;
        }
        return active(role.id(), now).stream().anyMatch(skin -> skin.fashionId() == id) ? id : 1;
    }

    /** 只走到期索引，避免在调度线程全表读取永久记录。 */
    List<String> due(long now) {
        return jdbc.queryForList("""
                SELECT role_id FROM game_hero_fashion WHERE end_time_seconds>0 AND end_time_seconds<?
                ORDER BY end_time_seconds,role_id LIMIT 50
                """, String.class, now).stream().distinct().toList();
    }

    /** 先取过期键，再精确回收，禁止误清同模板下另一款有效外观。返回是否需要递增资产版本。 */
    boolean expire(String roleId, long now) {
        var expired = jdbc.queryForList("""
                SELECT fashion_id FROM game_hero_fashion
                WHERE role_id=? AND end_time_seconds>0 AND end_time_seconds<?
                """, Integer.class, roleId, now);
        for (int id : expired) {
            jdbc.update("UPDATE game_hero SET fashion_id=0 WHERE role_id=? AND fashion_id=?", roleId, id);
            jdbc.update("""
                    UPDATE game_role SET head_id=CASE WHEN head_id=? THEN 1 ELSE head_id END,
                        image_id=CASE WHEN image_id=? THEN ? ELSE image_id END
                    WHERE id=? AND (head_id=? OR image_id=?)
                    """, id, id, defaults.imageId(), roleId, id, id);
            jdbc.update("DELETE FROM game_hero_fashion WHERE role_id=? AND fashion_id=?", roleId, id);
        }
        return !expired.isEmpty();
    }

    boolean ownsTemplate(String role, int templateId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_hero WHERE role_id=? AND template_id=?",
                Integer.class, role, templateId) > 0;
    }

    /** 只允许新建权益或将尚有效的体验券转为永久。 */
    void activate(String role, Fashion next, boolean convert) {
        if (convert) {
            if (jdbc.update("""
                    UPDATE game_hero_fashion SET end_time_seconds=0
                    WHERE role_id=? AND fashion_id=? AND end_time_seconds>0 AND level=0
                    """, role, next.fashionId()) != 1) {
                throw rejected("HERO_FASHION_CHANGED");
            }
            return;
        }
        jdbc.update("""
                INSERT INTO game_hero_fashion(role_id,fashion_id,template_id,level,end_time_seconds)
                VALUES (?,?,?,0,?)
                """, role, next.fashionId(), next.templateId(), next.endTimeSeconds());
    }

    /** 只改变所属实例的外观，模板不匹配或实例不属于请求人均拒绝。 */
    void equip(String role, String heroId, int fashionId) {
        var templates = jdbc.queryForList("SELECT template_id FROM game_hero WHERE role_id=? AND id=?",
                Integer.class, role, heroId);
        if (templates.isEmpty()) {
            throw rejected("HERO_FASHION_NO_HERO");
        }
        if (fashionId != 0 && templates.getFirst() != rules.template(fashionId)) {
            throw rejected("HERO_FASHION_TEMPLATE");
        }
        jdbc.update("UPDATE game_hero SET fashion_id=? WHERE role_id=? AND id=?", fashionId, role, heroId);
    }

    void upgrade(String role, Fashion current) {
        if (jdbc.update("""
                UPDATE game_hero_fashion SET level=level+1 WHERE role_id=? AND fashion_id=? AND level=?
                    AND end_time_seconds=0 AND level<10
                """, role, current.fashionId(), current.level()) != 1) {
            throw rejected("HERO_FASHION_CHANGED");
        }
    }

    /** 已提交的原单优先于权益、券余量与消耗后状态。 */
    Receipt replay(String role, String request, String fingerprint) {
        return jdbc.query("""
                SELECT request_fingerprint,receipt_json,receipt_hash FROM game_hero_fashion_request
                WHERE role_id=? AND request_id=?
                """, rs -> {
            if (!rs.next()) {
                return null;
            }
            if (!fingerprint.equals(rs.getString(1))) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            var receipt = payloads.read(rs.getString(2), rs.getString(3), Receipt.class);
            if (!role.equals(receipt.roleId()) || !request.equals(receipt.requestId())) {
                throw new IllegalStateException("英雄皮肤回执归属不一致");
            }
            return receipt;
        }, role, request);
    }

    void record(Receipt result, String fingerprint, long now) {
        var frozen = payloads.freeze(result);
        jdbc.update("""
                INSERT INTO game_hero_fashion_request(role_id,request_id,request_fingerprint,
                    receipt_json,receipt_hash,created_at) VALUES (?,?,?,?,?,?)
                """, result.roleId(), result.requestId(), fingerprint, frozen.json(), frozen.hash(), now);
    }
}
