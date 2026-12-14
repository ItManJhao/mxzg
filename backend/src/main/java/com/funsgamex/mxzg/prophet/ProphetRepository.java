/** 先知之树持久化。读写由调用方持有角色行锁，查询不会创建空进度。 */
package com.funsgamex.mxzg.prophet;

import com.funsgamex.mxzg.prophet.ProphetService.Pending;
import com.funsgamex.mxzg.prophet.ProphetService.Receipt;
import com.funsgamex.mxzg.prophet.ProphetService.State;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;

@Repository
public class ProphetRepository {
    record Command(String requestId, String operation, String arguments) {}

    private final JdbcTemplate jdbc;
    private final RewardReceiptPayloads payloads;

    ProphetRepository(JdbcTemplate jdbc, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.payloads = payloads;
    }

    /** 契约读取永久成功次数，未访问先知之树的角色为零。 */
    public long totalDraws(String roleId) {
        return jdbc.query("SELECT total_draws FROM game_prophet_state WHERE role_id=?",
                rs -> rs.next() ? rs.getLong(1) : 0L, roleId);
    }

    /** 四池顺序与协议一致，未确认的结果随查询和重登恢复。 */
    State state(String roleId) {
        return jdbc.query("""
                SELECT s.*,p.begin_request_id,p.source_instance_id,p.source_template_id,
                       p.source_star,p.target_template_id,p.paid_count
                FROM game_prophet_state s LEFT JOIN game_prophet_swap_pending p ON s.role_id=p.role_id
                WHERE s.role_id=?
                """, rs -> {
            if (!rs.next()) {
                return new State(roleId, 0, 0, true, List.of(0, 0, 0, 0), null);
            }
            String begin = rs.getString("begin_request_id");
            Pending pending = begin == null ? null : new Pending(begin, rs.getString("source_instance_id"),
                    rs.getInt("source_template_id"), rs.getInt("source_star"),
                    rs.getInt("target_template_id"), rs.getInt("paid_count"));
            long total = rs.getLong("total_draws");
            return new State(roleId, rs.getLong("revision"), total, total == 0, List.of(
                    rs.getInt("miss_fire"), rs.getInt("miss_water"),
                    rs.getInt("miss_wood"), rs.getInt("miss_light_dark")), pending);
        }, roleId);
    }

    /** 唯一主键防止并发发起覆盖已付费结果，英雄外键阻止绕过占用检查删除。 */
    void begin(String roleId, Pending pending, long now) {
        jdbc.update("""
                INSERT INTO game_prophet_swap_pending
                (role_id,begin_request_id,source_instance_id,source_template_id,source_star,
                 target_template_id,paid_count,created_at_seconds) VALUES (?,?,?,?,?,?,?,?)
                """, roleId, pending.beginRequestId(), pending.sourceInstanceId(), pending.sourceTemplateId(),
                pending.sourceStar(), pending.targetTemplateId(), pending.paidCount(), now);
    }

    void resolve(String roleId, String begin) {
        if (jdbc.update("DELETE FROM game_prophet_swap_pending WHERE role_id=? AND begin_request_id=?",
                roleId, begin) != 1) {
            throw new IllegalStateException("置换待确认记录已变更");
        }
    }

    /** 只在首次写操作建行。后续写入必须命中读取时的版本。 */
    void save(State state, Command command, Receipt result) {
        List<Integer> miss = state.poolMiss();
        if (state.revision() == 1) {
            jdbc.update("""
                    INSERT INTO game_prophet_state
                    (role_id,revision,total_draws,miss_fire,miss_water,miss_wood,miss_light_dark)
                    VALUES (?,1,?,?,?,?,?)
                    """, state.roleId(), state.totalDraws(), miss.get(0), miss.get(1), miss.get(2), miss.get(3));
        } else if (jdbc.update("""
                UPDATE game_prophet_state SET revision=?,total_draws=?,miss_fire=?,miss_water=?,miss_wood=?,
                    miss_light_dark=? WHERE role_id=? AND revision=?
                """, state.revision(), state.totalDraws(), miss.get(0), miss.get(1), miss.get(2), miss.get(3),
                state.roleId(), state.revision() - 1) != 1) {
            throw new IllegalStateException("先知状态版本冲突");
        }
        var frozen = payloads.freeze(result);
        jdbc.update("""
                INSERT INTO game_prophet_request
                (role_id,request_id,operation,arguments_key,receipt_json,receipt_hash) VALUES (?,?,?,?,?,?)
                """, state.roleId(), command.requestId(), command.operation(), command.arguments(),
                frozen.json(), frozen.hash());
    }

    /** 请求号在三个命令间共享，参数冲突或历史损坏都不得重新随机。 */
    Receipt replay(String roleId, Command command) {
        return jdbc.query("""
                SELECT operation,arguments_key,receipt_json,receipt_hash FROM game_prophet_request
                WHERE role_id=? AND request_id=?
                """, rs -> {
            if (!rs.next()) {
                return null;
            }
            if (!command.operation().equals(rs.getString(1)) || !command.arguments().equals(rs.getString(2))) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "IDEMPOTENCY_CONFLICT");
            }
            var result = payloads.read(rs.getString(3), rs.getString(4), Receipt.class);
            if (!roleId.equals(result.state().roleId()) || !command.requestId().equals(result.requestId())
                    || result.actual() != null && !roleId.equals(result.actual().roleId())) {
                throw new IllegalStateException("先知回执归属不符");
            }
            return result;
        }, roleId, command.requestId());
    }
}
