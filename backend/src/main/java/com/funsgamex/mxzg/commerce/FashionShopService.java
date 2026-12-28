/** 永久皮肤店的准入与订单占位。角色锁、支付状态、赠钻和唯一通知均由 CommerceOrders 统一处理。 */
package com.funsgamex.mxzg.commerce;

import com.funsgamex.mxzg.hero.HeroFashionRules;
import com.funsgamex.mxzg.hero.HeroFashionRules.Shop;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class FashionShopService {
    public record Status(boolean open, String reason, List<Integer> blockedFashionIds, boolean sandboxEnabled,
                         int serverDay, int minimumLevel, int minimumDay) {}

    private record Access(int level, long openedSeconds) {}

    private final JdbcTemplate jdbc;
    private final HeroFashionRules rules;
    private final GameClock clock;
    private final RewardGrantService grants;
    private final boolean sandboxEnabled;

    /** 仅随非生产沙盒验单器启用。应用级开关不能绕过 local 与 production 的互斥。 */
    FashionShopService(JdbcTemplate jdbc, HeroFashionRules rules, GameClock clock, RewardGrantService grants,
                       ObjectProvider<SandboxPaymentVerifier> sandbox,
                       @Value("${mxzg.commerce.skin-shop-sandbox-enabled:false}") boolean enabled) {
        this.jdbc = jdbc;
        this.rules = rules;
        this.clock = clock;
        this.grants = grants;
        this.sandboxEnabled = enabled && sandbox.getIfAvailable() != null;
        grants.requireSupported(rules.shops().stream().map(Shop::itemId).toList());
    }

    /** 同时向状态和锁内下单提供真实门槛。无可信开服日期时按第零日关闭。 */
    public Status status(String roleId) {
        var access = jdbc.queryForObject("""
                SELECT r.role_level,s.opened_at_seconds FROM game_role r
                JOIN game_server s ON s.id=r.server_id WHERE r.id=?
                """, (row, index) -> new Access(row.getInt(1), row.getLong(2)), roleId);
        int day = access.openedSeconds() <= 0 ? 0 : Math.toIntExact(Math.max(0, 1 + ChronoUnit.DAYS.between(
                Instant.ofEpochSecond(access.openedSeconds()).atZone(clock.zone()).toLocalDate(), clock.localDate())));
        String reason = reason(access.level(), day);
        var blocked = rules.shops().stream().filter(shop -> blocked(roleId, shop)).map(Shop::fashionId).toList();
        return new Status(reason.isEmpty(), reason, blocked, sandboxEnabled, day,
                rules.minimumLevel(), rules.minimumDay());
    }

    private String reason(int level, int day) {
        if (level < rules.minimumLevel()) {
            return day < rules.minimumDay() ? "HERO_FASHION_SHOP_LEVEL_AND_DAY" : "HERO_FASHION_SHOP_LEVEL";
        }
        return day < rules.minimumDay() ? "HERO_FASHION_SHOP_DAY" : "";
    }

    /** 预占至履约期间也不可重复下单。库存零余额与未转正的体验权益均不拦截。 */
    private boolean blocked(String roleId, Shop shop) {
        return jdbc.queryForObject("""
                SELECT CASE WHEN EXISTS (
                    SELECT 1 FROM game_hero_fashion_purchase WHERE role_id=? AND fashion_id=?
                ) OR EXISTS (
                    SELECT 1 FROM game_inventory WHERE role_id=? AND item_id=? AND quantity>0
                ) OR EXISTS (
                    SELECT 1 FROM game_hero_fashion WHERE role_id=? AND fashion_id=? AND end_time_seconds=0
                ) THEN 1 ELSE 0 END
                """, Integer.class, roleId, shop.fashionId(), roleId, shop.itemId(), roleId, shop.fashionId()) == 1;
    }

    /** 只在新订单事务内占位。同请求号由商业化入口先重放，异单由角色锁及联合主键互斥。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void reserve(String roleId, CommerceOrders.OrderData order) {
        if (!sandboxEnabled || !CommerceCatalog.SANDBOX_CHANNEL.equals(order.channelScope())) {
            throw new CommerceOrders.Rejected("HERO_FASHION_SHOP_DISABLED", "皮肤店暂未开放购买");
        }
        var offer = offer(order.productId());
        var current = status(roleId);
        if (!current.open()) {
            throw new CommerceOrders.Rejected(current.reason(), "未达到永久皮肤店开放条件");
        }
        if (current.blockedFashionIds().contains(offer.fashionId())) {
            throw new CommerceOrders.Rejected("HERO_FASHION_SHOP_LIMIT", "已有该皮肤的订单、永久券或永久权益");
        }
        jdbc.update("INSERT INTO game_hero_fashion_purchase(role_id,fashion_id,order_id) VALUES(?,?,?)",
                roleId, offer.fashionId(), order.orderId());
    }

    /** 只有取消或验付失败的原单才释放，已付款待补单继续持有占位。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void release(String roleId, String orderId) {
        if (jdbc.update("""
                DELETE FROM game_hero_fashion_purchase WHERE role_id=? AND order_id=? AND fulfilled_at IS NULL
                """, roleId, orderId) != 1) {
            throw new IllegalStateException("皮肤订单缺少原预占");
        }
    }

    /** 锁内履约只认冻结单号。已付款后不再检查新单条件，避免后到的券或配置停购阻断补发。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public RewardGrantResult fulfill(String roleId, CommerceOrders.OrderData order, long nowMs) {
        var shop = offer(order.productId());
        if (jdbc.update("""
                UPDATE game_hero_fashion_purchase SET fulfilled_at=?
                WHERE role_id=? AND fashion_id=? AND order_id=? AND fulfilled_at IS NULL
                """, nowMs, roleId, shop.fashionId(), order.orderId()) != 1) {
            throw new IllegalStateException("皮肤订单预占与发货信息不一致");
        }
        var result = grants.grant(roleId, List.of(new RewardGrantService.Reward(shop.itemId(), 1)),
                new RewardGrantService.Context(nowMs / 1000, 0), ThreadLocalRandom.current());
        if (result.items().size() != 1 || result.items().getFirst().credited() != 1) {
            throw new IllegalStateException("永久皮肤券未全额发放");
        }
        return result;
    }

    private Shop offer(String productId) {
        return rules.shops().stream().filter(row -> Integer.toString(row.productId()).equals(productId))
                .findFirst().orElseThrow(() -> new IllegalStateException("无对应的永久皮肤商品"));
    }
}
