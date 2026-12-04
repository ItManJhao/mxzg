/** 首充资格、逐日领取和冻结回执的持久化入口，业务写入均由调用方在角色行锁事务内完成。 */
package com.funsgamex.mxzg.commerce.firstrecharge;

import static java.nio.charset.StandardCharsets.UTF_8;

import java.time.LocalDate;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class FirstRechargeRepository {
    enum QualificationSource {
        ORDER_FULFILLMENT,
        ORDER_BACKFILL,
        FALLBACK_TODAY
    }

    record RoleProgress(int level, long totalRecharge) {}

    record Progress(int tierId, LocalDate qualifiedOn, String qualifiedOrderId,
                    QualificationSource qualificationSource) {}

    record ProofOrder(String orderId, long fulfilledAt) {}

    record ClaimReceipt(String receiptId, int tierId, List<Integer> claimedDays, long assetRevision,
                        String rewardPayload, long claimedAt) {}

    private final JdbcTemplate jdbc;

    FirstRechargeRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 按认证角色和区服读取角色行，和充值商城一致先取该行锁。 */
    Optional<RoleProgress> lockRole(String serverId, String roleId) {
        return jdbc.query("""
            SELECT role_level,total_recharge FROM game_role WHERE id=? AND server_id=? FOR UPDATE
            """, (row, index) -> new RoleProgress(row.getInt(1), row.getLong(2)), roleId, serverId)
                .stream().findFirst();
    }

    /** 主线未初始化时按零读取，供发奖服务计算冒险点容量。 */
    int maxCleared(String roleId) {
        return jdbc.queryForList("SELECT max_cleared FROM game_main_chapter WHERE role_id=?", Integer.class, roleId)
                .stream().findFirst().orElse(0);
    }

    /** 读取本服角色已永久登记的档位资格。 */
    List<Progress> progress(String serverId, String roleId) {
        return jdbc.query("""
            SELECT tier_id,qualified_on,qualified_order_id,qualification_source
            FROM first_recharge_tier_progress WHERE server_id=? AND role_id=?
            """, (row, index) -> new Progress(row.getInt(1), row.getObject(2, LocalDate.class), row.getString(3),
                QualificationSource.valueOf(row.getString(4))), serverId, roleId);
    }

    /** 首次达标日期只插入，主键保护既有资格。 */
    void insertProgress(String serverId, String roleId, Progress progress, long createdAt) {
        jdbc.update("""
            INSERT INTO first_recharge_tier_progress(server_id,role_id,tier_id,qualified_on,qualified_order_id,
                qualification_source,created_at)
            VALUES (?,?,?,?,?,?,?)
            """, serverId, roleId, progress.tierId(), progress.qualifiedOn(), progress.qualifiedOrderId(),
                progress.qualificationSource().name(), createdAt);
    }

    /** 用已发货时的真实累计和本笔充值额证明跨线，按到账资产版本取首笔，时间单位为 Unix 毫秒。 */
    Optional<ProofOrder> firstCrossingOrder(String serverId, String roleId, long threshold) {
        return jdbc.query("""
            SELECT order_id,fulfilled_at FROM payment_order
            WHERE server_id=? AND role_id=? AND status='FULFILLED'
                AND fulfilled_at>0 AND asset_revision>0 AND actual_total_recharge>=recharge_credit
                AND actual_total_recharge-recharge_credit<? AND actual_total_recharge>=?
            ORDER BY asset_revision,order_id LIMIT 1
            """, (row, index) -> new ProofOrder(row.getString(1), row.getLong(2)),
                serverId, roleId, threshold, threshold).stream().findFirst();
    }

    /** 请求重放按二进制 UUID 查原回执，查询范围覆盖同角色的所有档位。 */
    Optional<ClaimReceipt> findReceipt(String serverId, String roleId, String requestId) {
        return jdbc.query("""
            SELECT receipt_id,tier_id,claimed_days,asset_revision,reward_payload,claimed_at
            FROM first_recharge_claim_receipt WHERE server_id=? AND role_id=? AND client_request_id=?
            """, (row, index) -> new ClaimReceipt(row.getString(1), row.getInt(2),
                Arrays.stream(row.getString(3).split(",")).map(Integer::valueOf).toList(),
                row.getLong(4), row.getString(5), row.getLong(6)), serverId, roleId, requestId.getBytes(UTF_8))
                .stream().findFirst();
    }

    /** 冻结回执与真实资产一并提交，失败则同事务回滚。 */
    void insertReceipt(String serverId, String roleId, String requestId, ClaimReceipt receipt) {
        String days = receipt.claimedDays().stream().map(String::valueOf).collect(Collectors.joining(","));
        jdbc.update("""
            INSERT INTO first_recharge_claim_receipt(receipt_id,server_id,role_id,tier_id,client_request_id,
                claimed_days,asset_revision,reward_payload,claimed_at)
            VALUES (?,?,?,?,?,?,?,?,?)
            """, receipt.receiptId(), serverId, roleId, receipt.tierId(), requestId.getBytes(UTF_8), days,
                receipt.assetRevision(), receipt.rewardPayload(), receipt.claimedAt());
    }

    /** 只读取同服角色已领日，不受客户端重试或当前配置的影响。 */
    Map<Integer, Set<Integer>> claimedDays(String serverId, String roleId) {
        Map<Integer, Set<Integer>> claimed = new HashMap<>();
        jdbc.query("""
            SELECT tier_id,reward_day FROM first_recharge_claim WHERE server_id=? AND role_id=?
            """, row -> {
                claimed.computeIfAbsent(row.getInt(1), ignored -> new HashSet<>()).add(row.getInt(2));
            }, serverId, roleId);
        return claimed;
    }

    /** 回执写入后登记各日，同一日最多对应一张成功回执。 */
    void insertClaims(String serverId, String roleId, ClaimReceipt receipt) {
        var rows = receipt.claimedDays().stream().map(day -> new Object[] {
            serverId, roleId, receipt.tierId(), day, receipt.receiptId(), receipt.claimedAt()
        }).toList();
        jdbc.batchUpdate("""
            INSERT INTO first_recharge_claim(server_id,role_id,tier_id,reward_day,receipt_id,claimed_at)
            VALUES (?,?,?,?,?,?)
            """, rows);
    }
}
