/** 双月卡周期与冻结回执的 JDBC 入口。写入方统一先取区服角色行锁，再进入本模块。 */
package com.funsgamex.mxzg.commerce.monthcard;

import static java.nio.charset.StandardCharsets.UTF_8;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

@Repository
class MonthCardRepository {
    record CycleKey(int cardType, long cycleNo) {}

    record Cycle(CycleKey key, long thresholdCredit, long cycleCredit, LocalDate startsOn,
                 LocalDate endsOnExclusive, int durationDays, long dailyDiamonds, int claimedDays,
                 LocalDate lastClaimOn, Long settledAt) {}

    record ClaimReceipt(String requestDigest, CycleKey key, LocalDate claimOn, int claimedDaysDelta,
                        long diamondsGranted, String receiptId, long assetVersion, String rewardsJson,
                        long createdAt) {}

    private static final RowMapper<Cycle> CYCLE_ROW = (row, index) -> new Cycle(
            new CycleKey(row.getInt("card_type"), row.getLong("cycle_no")),
            row.getLong("threshold_credit"), row.getLong("cycle_credit"),
            row.getObject("starts_on", LocalDate.class), row.getObject("ends_on_exclusive", LocalDate.class),
            row.getInt("duration_days"), row.getLong("daily_diamonds"), row.getInt("claimed_days"),
            row.getObject("last_claim_on", LocalDate.class), row.getObject("settled_at", Long.class));

    private final JdbcTemplate jdbc;

    MonthCardRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 查询同服角色。修改周期前使用与充值、邮件共用的角色行锁。 */
    boolean roleExists(String serverId, String roleId, boolean lock) {
        String sql = "SELECT id FROM game_role WHERE id=? AND server_id=?" + (lock ? " FOR UPDATE" : "");
        return !jdbc.queryForList(sql, String.class, roleId, serverId).isEmpty();
    }

    /** 最新一期和历史未结算期在同一读快照内取得，避免续期与待补信跨读不一致。 */
    List<Cycle> statusCycles(String serverId, String roleId) {
        return jdbc.query("""
            SELECT card.* FROM commerce_month_card_cycle card
            WHERE card.server_id=? AND card.role_id=? AND
                (card.settled_at IS NULL OR NOT EXISTS (
                    SELECT 1 FROM commerce_month_card_cycle newer
                    WHERE newer.server_id=card.server_id AND newer.role_id=card.role_id
                        AND newer.card_type=card.card_type AND newer.cycle_no>card.cycle_no))
            ORDER BY card.card_type, card.cycle_no DESC
            """, CYCLE_ROW, serverId, roleId);
    }

    /** 只读权益判定只考虑各卡最新一期，无补信及版本副作用。 */
    boolean hasActiveCard(String serverId, String roleId, Integer cardType, LocalDate today) {
        return !jdbc.queryForList("""
            SELECT 1 FROM commerce_month_card_cycle card
            WHERE card.server_id=? AND card.role_id=? AND card.card_type=COALESCE(?, card.card_type)
                AND card.starts_on<=? AND card.ends_on_exclusive>? AND card.settled_at IS NULL
                AND NOT EXISTS (
                    SELECT 1 FROM commerce_month_card_cycle newer
                    WHERE newer.server_id=card.server_id AND newer.role_id=card.role_id
                        AND newer.card_type=card.card_type AND newer.cycle_no>card.cycle_no)
            LIMIT 1
            """, Integer.class, serverId, roleId, cardType, today, today).isEmpty();
    }

    /** 发货与手动领取只锁指定卡的最新一期。 */
    Optional<Cycle> lockLatest(String serverId, String roleId, int cardType) {
        return jdbc.query("""
            SELECT * FROM commerce_month_card_cycle WHERE server_id=? AND role_id=? AND card_type=?
            ORDER BY cycle_no DESC LIMIT 1 FOR UPDATE
            """, CYCLE_ROW, serverId, roleId, cardType).stream().findFirst();
    }

    /** 按自然日找待结算周期，包括已经续期的历史行。 */
    List<CycleKey> expiredUnsettled(String serverId, String roleId, LocalDate today) {
        return jdbc.query("""
            SELECT card_type,cycle_no FROM commerce_month_card_cycle
            WHERE server_id=? AND role_id=? AND settled_at IS NULL AND ends_on_exclusive<=?
            ORDER BY ends_on_exclusive,card_type,cycle_no
            """, (row, index) -> new CycleKey(row.getInt(1), row.getLong(2)), serverId, roleId, today);
    }

    /** 独立结算事务进入角色锁后重读原周期，避免重复邮件。 */
    Optional<Cycle> lockCycle(String serverId, String roleId, CycleKey key) {
        return jdbc.query("""
            SELECT * FROM commerce_month_card_cycle WHERE server_id=? AND role_id=? AND card_type=? AND cycle_no=?
            FOR UPDATE
            """, CYCLE_ROW, serverId, roleId, key.cardType(), key.cycleNo()).stream().findFirst();
    }

    /** 只按新周期的启动配置冻结门槛，发货事务内随后记录本笔累计。 */
    void insertCycle(String serverId, String roleId, CycleKey key, long thresholdCredit, long now) {
        jdbc.update("""
            INSERT INTO commerce_month_card_cycle(server_id,role_id,card_type,cycle_no,threshold_credit,
                created_at,updated_at)
            VALUES (?,?,?,?,?,?,?)
            """, serverId, roleId, key.cardType(), key.cycleNo(), thresholdCredit, now, now);
    }

    /** 未达标只更新定点金额，达标时同时冻结活跃期、钻石数量与到账订单。 */
    void recordCredit(String serverId, String roleId, CycleKey key, long cycleCredit, LocalDate startsOn,
                      LocalDate endsOnExclusive, int durationDays, long dailyDiamonds, String orderId, long now) {
        jdbc.update("""
            UPDATE commerce_month_card_cycle SET cycle_credit=?, starts_on=?, ends_on_exclusive=?, duration_days=?,
                daily_diamonds=?, activated_order_id=?, updated_at=?
            WHERE server_id=? AND role_id=? AND card_type=? AND cycle_no=?
            """, cycleCredit, startsOn, endsOnExclusive, durationDays, dailyDiamonds, orderId, now,
                serverId, roleId, key.cardType(), key.cycleNo());
    }

    /** 领取发放与天数累计属于同一资产事务。 */
    void recordClaim(String serverId, String roleId, CycleKey key, int claimedDays, LocalDate today, long now) {
        jdbc.update("""
            UPDATE commerce_month_card_cycle SET claimed_days=?, last_claim_on=?, updated_at=?
            WHERE server_id=? AND role_id=? AND card_type=? AND cycle_no=?
            """, claimedDays, today, now, serverId, roleId, key.cardType(), key.cycleNo());
    }

    /** 新邮件与结清状态同事务落库，发满的周期无对应邮件。 */
    void recordSettlement(String serverId, String roleId, CycleKey key, String mailId, long now) {
        jdbc.update("""
            UPDATE commerce_month_card_cycle SET settled_at=?, settlement_mail_id=?, updated_at=?
            WHERE server_id=? AND role_id=? AND card_type=? AND cycle_no=?
            """, now, mailId, now, serverId, roleId, key.cardType(), key.cycleNo());
    }

    /** 同角色请求键跨卡跨周期查原回执，日期、活跃期和现行版本不影响重放。 */
    Optional<ClaimReceipt> findReceipt(String serverId, String roleId, String requestId) {
        return jdbc.query("""
            SELECT request_digest,card_type,cycle_no,claim_on,claimed_days_delta,diamonds_granted,
                receipt_id,asset_version,rewards_json,created_at
            FROM commerce_month_card_claim_receipt WHERE server_id=? AND role_id=? AND request_id=?
            """, (row, index) -> new ClaimReceipt(row.getString(1), new CycleKey(row.getInt(2), row.getLong(3)),
                row.getObject(4, LocalDate.class), row.getInt(5), row.getLong(6), row.getString(7), row.getLong(8),
                row.getString(9), row.getLong(10)), serverId, roleId, requestId.getBytes(UTF_8)).stream().findFirst();
    }

    /** 物理日键与请求键共同约束唯一发奖。 */
    void insertReceipt(String serverId, String roleId, String requestId, ClaimReceipt receipt) {
        jdbc.update("""
            INSERT INTO commerce_month_card_claim_receipt(server_id,role_id,request_id,request_digest,card_type,
                cycle_no,claim_on,claimed_days_delta,diamonds_granted,receipt_id,asset_version,rewards_json,created_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
            """, serverId, roleId, requestId.getBytes(UTF_8), receipt.requestDigest(), receipt.key().cardType(),
                receipt.key().cycleNo(), receipt.claimOn(), receipt.claimedDaysDelta(), receipt.diamondsGranted(),
                receipt.receiptId(), receipt.assetVersion(), receipt.rewardsJson(), receipt.createdAt());
    }
}
