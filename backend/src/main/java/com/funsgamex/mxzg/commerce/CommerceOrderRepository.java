/** 商业化持久化入口。行锁查询由订单服务在固定顺序和显式事务内调用。 */
package com.funsgamex.mxzg.commerce;

import com.funsgamex.mxzg.commerce.CommerceOrders.OrderData;
import com.funsgamex.mxzg.commerce.CommerceOrders.OrderStatus;
import com.funsgamex.mxzg.commerce.CommerceOrders.ReceiptData;
import com.funsgamex.mxzg.commerce.heropass.HeroPassService.CashOffer;
import com.funsgamex.mxzg.reward.RewardFeedbackService.Notice;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class CommerceOrderRepository {
    record RoleState(int level, long totalRecharge, long assetRevision) {}

    record StoredOrder(String serverId, String roleId, String requestDigest, byte[] providerPaymentRef,
                       OrderData data) {}

    record History(long fulfilledCount, String firstBonusOrderId) {}

    private record HeroPassEntitlement(int bonusXp, int dailyBonusXp, List<Reward> immediateRewards) {}

    record Position(long createdAt, String orderId) {
        static Position of(OrderData data) {
            return new Position(data.createdAt(), data.orderId());
        }
    }

    private static final String OWNED_ORDERS = "SELECT * FROM payment_order WHERE server_id=? AND role_id=?";
    private final JdbcTemplate jdbc;
    private final RewardReceiptPayloads payloads;

    CommerceOrderRepository(JdbcTemplate jdbc, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.payloads = payloads;
    }

    /** 按认证服和角色从主键行读取资产，并在写事务开始时先锁住该行。 */
    RoleState role(String serverId, String roleId, boolean lock) {
        String sql = "SELECT role_level,total_recharge,state_revision FROM game_role WHERE id=? AND server_id=?";
        return jdbc.query(sql + (lock ? " FOR UPDATE" : ""),
                (row, index) -> new RoleState(row.getInt(1), row.getLong(2), row.getLong(3)), roleId, serverId)
                .stream().findFirst().orElse(null);
    }

    /** 只在角色锁内重放同一请求，二进制请求键保留调用方的原始字节。 */
    StoredOrder byRequest(String serverId, String roleId, byte[] requestId) {
        return jdbc.query(OWNED_ORDERS + " AND client_request_id=?", this::map, serverId, roleId, requestId)
                .stream().findFirst().orElse(null);
    }

    /** 所有订单按服和角色限定，写操作在角色锁之后获取订单行锁。 */
    StoredOrder order(String serverId, String roleId, String orderId, boolean lock) {
        String sql = OWNED_ORDERS + " AND order_id=?";
        return jdbc.query(sql + (lock ? " FOR UPDATE" : ""), this::map, serverId, roleId, orderId)
                .stream().findFirst().orElse(null);
    }

    /** 冻结下单时的目录与报价，所有到账字段留待后续事务。 */
    void insert(String serverId, String roleId, byte[] requestId, String digest, OrderData order) {
        jdbc.update("""
            INSERT INTO payment_order(order_id,server_id,role_id,client_request_id,request_digest,product_id,
                category,catalog_version,channel_scope,channel_sku,currency,price_minor,base_diamonds,
                first_bonus_diamonds,recharge_credit,status,sandbox_token,created_at,updated_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'PENDING',?,?,?)
            """, order.orderId(), serverId, roleId, requestId, digest, order.productId(), order.category(),
                order.catalogVersion(), order.channelScope(), order.channelSku(), order.currency(),
                order.priceMinor(), order.baseDiamonds(), order.firstBonusDiamonds(), order.rechargeCredit(),
                order.sandboxToken(), order.createdAt(), order.createdAt());
    }

    /** 一个角色每季只能占用一个待付款或已购槽位，冻结的历史报价独立留存。 */
    void reserveHeroPass(String serverId, String roleId, OrderData order, CashOffer offer) {
        var entitlement = payloads.freeze(new HeroPassEntitlement(offer.bonusXp(), offer.dailyBonusXp(),
                offer.immediateRewards()));
        jdbc.update("""
            INSERT INTO game_commerce_hero_pass_purchase(order_id,server_id,role_id,product_id,season_id,
                active_season_id,season_start_ms,season_end_ms,rules_version,entitlement_json,entitlement_hash)
            VALUES (?,?,?,?,?,?,?,?,?,?,?)
            """, order.orderId(), serverId, roleId, order.productId(), offer.seasonId(), offer.seasonId(),
                offer.startsAtMs(), offer.endsAtMs(), offer.rulesVersion(), entitlement.json(), entitlement.hash());
    }

    /** 调用方已锁定角色和订单。验真和补单读取原赛季与冻结奖品。 */
    CashOffer requireHeroPassPurchase(String serverId, String roleId, String orderId) {
        return jdbc.query("""
            SELECT season_id,season_start_ms,season_end_ms,rules_version,entitlement_json,entitlement_hash
            FROM game_commerce_hero_pass_purchase WHERE server_id=? AND role_id=? AND order_id=?
            """, (row, index) -> {
            var entitlement = payloads.read(row.getString("entitlement_json"), row.getString("entitlement_hash"),
                    HeroPassEntitlement.class);
            return new CashOffer(row.getLong("season_id"), row.getLong("season_start_ms"),
                    row.getLong("season_end_ms"), row.getString("rules_version"), entitlement.bonusXp(),
                    entitlement.dailyBonusXp(), entitlement.immediateRewards());
        }, serverId, roleId, orderId).stream().findFirst()
                .orElseThrow(() -> new IllegalStateException("英雄战令订单缺少冻结的赛季报价"));
    }

    /** 失败和取消只有在原赛季购买窗口内才释放新增订单的槽位。 */
    void releaseHeroPass(String orderId, long now) {
        jdbc.update("""
            UPDATE game_commerce_hero_pass_purchase SET active_season_id=NULL
            WHERE order_id=? AND season_start_ms<=? AND ?<season_end_ms AND active_season_id IS NOT NULL
            """, orderId, now, now);
    }

    /** 仅提交从待支付到渠道结果的迁移，成功引用依靠唯一键拒绝跨单复用。 */
    void recordPayment(String orderId, OrderStatus status, byte[] reference, Long paidAt, long now) {
        requireOne(jdbc.update("""
            UPDATE payment_order SET status=?,provider_payment_ref=?,paid_at=?,updated_at=?
            WHERE order_id=? AND status='PENDING'
            """, status.name(), reference, paidAt, now, orderId));
    }

    /** 发货时在角色和订单行之后锁定同档位首购记录。 */
    History lockHistory(String serverId, String roleId, String productId) {
        return jdbc.query("""
            SELECT fulfilled_count,first_bonus_order_id FROM payment_product_history
            WHERE server_id=? AND role_id=? AND product_id=? FOR UPDATE
            """, (row, index) -> new History(row.getLong(1), row.getString(2)), serverId, roleId, productId)
                .stream().findFirst().orElse(null);
    }

    /** 角色锁覆盖首次插入和后续写入，首购订单在到账事务提交时一起持久化。 */
    void recordHistory(String serverId, String roleId, String productId, History previous,
                       String firstBonusOrderId, long now) {
        if (previous == null) {
            jdbc.update("""
                INSERT INTO payment_product_history(server_id,role_id,product_id,fulfilled_count,
                    first_bonus_order_id,last_fulfilled_at) VALUES (?,?,?,1,?,?)
                """, serverId, roleId, productId, firstBonusOrderId, now);
            return;
        }
        requireOne(jdbc.update("""
            UPDATE payment_product_history SET fulfilled_count=?,first_bonus_order_id=?,last_fulfilled_at=?
            WHERE server_id=? AND role_id=? AND product_id=?
            """, Math.incrementExact(previous.fulfilledCount()), firstBonusOrderId, now, serverId, roleId, productId));
    }

    /** 目录查询首购已用档位，保留从未消费首购标记的产品。 */
    Set<String> usedFirstBonuses(String serverId, String roleId) {
        return Set.copyOf(jdbc.queryForList("""
            SELECT product_id FROM payment_product_history WHERE server_id=? AND role_id=?
            AND first_bonus_order_id IS NOT NULL
            """, String.class, serverId, roleId));
    }

    /** 角色锁内保存已精确相加的定点累计充值，不改写其他角色字段。 */
    void updateRecharge(String serverId, String roleId, long totalRecharge) {
        requireOne(jdbc.update("UPDATE game_role SET total_recharge=? WHERE id=? AND server_id=?",
                totalRecharge, roleId, serverId));
    }

    /** 资产和历史写入后保存真实回执及本次资产版本，任一步失败都会回滚本次到账。 */
    void complete(ReceiptData receipt, long now) {
        var notice = receipt.notice() == null ? null : payloads.freeze(receipt.notice());
        requireOne(jdbc.update("""
            UPDATE payment_order SET status='FULFILLED',receipt_id=?,actual_base_diamonds=?,actual_bonus_diamonds=?,
                actual_total_recharge=?,asset_revision=?,fulfilled_at=?,updated_at=?,reward_notice_json=?,reward_notice_hash=?
            WHERE order_id=? AND status='PAID'
            """, receipt.receiptId(), receipt.actualBaseDiamonds(), receipt.actualBonusDiamonds(),
                receipt.totalRecharge(), receipt.assetRevision(), now, now,
                notice == null ? null : notice.json(), notice == null ? null : notice.hash(), receipt.orderId()));
    }

    /** 以创建时间和唯一订单号分页，补单正序读取 PAID，历史倒序返回最近订单。 */
    List<OrderData> page(String serverId, String roleId, Position position, int limit, boolean paidOnly) {
        StringBuilder sql = new StringBuilder(OWNED_ORDERS);
        List<Object> arguments = new ArrayList<>(List.of(serverId, roleId));
        if (paidOnly) {
            sql.append(" AND status='PAID'");
        }
        if (position != null) {
            String comparison = paidOnly ? ">" : "<";
            sql.append(" AND (created_at").append(comparison).append("? OR (created_at=? AND order_id")
                    .append(comparison).append("?))");
            arguments.add(position.createdAt());
            arguments.add(position.createdAt());
            arguments.add(position.orderId());
        }
        sql.append(paidOnly ? " ORDER BY created_at,order_id LIMIT ?" : " ORDER BY created_at DESC,order_id DESC LIMIT ?");
        arguments.add(limit);
        return jdbc.query(sql.toString(), (row, index) -> map(row, index).data(), arguments.toArray());
    }

    private StoredOrder map(ResultSet row, int index) throws SQLException {
        String orderId = row.getString("order_id");
        String serverId = row.getString("server_id");
        String roleId = row.getString("role_id");
        String productId = row.getString("product_id");
        String category = row.getString("category");
        long credit = row.getLong("recharge_credit");
        OrderStatus status = OrderStatus.valueOf(row.getString("status"));
        ReceiptData receipt = status == OrderStatus.FULFILLED ? new ReceiptData(orderId,
                row.getString("receipt_id"), roleId, serverId, productId, row.getLong("actual_base_diamonds"),
                row.getLong("actual_bonus_diamonds"), credit, row.getLong("actual_total_recharge"),
                row.getLong("asset_revision"), category, readNotice(row)) : null;
        var order = new OrderData(orderId, productId, category, row.getString("catalog_version"),
                row.getString("channel_scope"), row.getString("channel_sku"), row.getString("currency"),
                row.getLong("price_minor"), row.getLong("base_diamonds"), row.getLong("first_bonus_diamonds"),
                credit, status, row.getLong("created_at"), row.getObject("paid_at", Long.class),
                row.getObject("fulfilled_at", Long.class), row.getString("sandbox_token"), receipt);
        return new StoredOrder(serverId, roleId, row.getString("request_digest"), row.getBytes("provider_payment_ref"), order);
    }

    /** 旧订单没有奖励快照，新回执读取时核对冻结内容的完整性。 */
    private Notice readNotice(ResultSet row) throws SQLException {
        String json = row.getString("reward_notice_json");
        if (json == null) {
            return null;
        }
        Notice notice = payloads.read(json, row.getString("reward_notice_hash"), Notice.class);
        if (!notice.receiptId().equals(row.getString("receipt_id")) || !notice.roleId().equals(row.getString("role_id"))
                || notice.assetRevision() != row.getLong("asset_revision")) {
            throw new IllegalStateException("订单发奖回执的身份与持久流水不符");
        }
        return notice;
    }

    private static void requireOne(int affected) {
        if (affected != 1) {
            throw new IllegalStateException("商业化事务持久化行数异常");
        }
    }
}
