/** 在隔离 H2 从 V111 迁至 V112，验证既有摊位计数保留及同编号商品的货架隔离。 */
package com.funsgamex.mxzg.blackmarket;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.util.Map;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.ObjectMapper;

class BlackMarketMigrationTest {
    /** 用真实仓储分别插入、更新与换期，覆盖两货架相同角色、商品、期次的碰撞。 */
    @Test
    void preservesStallPurchasesAndSeparatesHeroCounters() {
        String url = "jdbc:h2:mem:black_market_migration_" + UUID.randomUUID()
                + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1";
        var source = new DriverManagerDataSource(url, "sa", "");
        var jdbc = new JdbcTemplate(source);
        try {
            Flyway.configure().dataSource(source).target("111").load().migrate();
            String role = UUID.randomUUID().toString();
            jdbc.update("""
                    INSERT INTO game_role(id,account_key,nickname,role_level,gold,diamonds,login_account,server_id)
                    VALUES (?,'market_legacy','Legacy',1,0,0,'market_legacy','local-1')
                    """, role);
            jdbc.update("INSERT INTO game_black_market_purchase(role_id,product_id,reset_at,purchased) VALUES (?,1,9,3)",
                    role);
            Flyway.configure().dataSource(source).target("112").load().migrate();
            var market = new BlackMarketRepository(jdbc, new RewardReceiptPayloads(new ObjectMapper()));
            assertEquals(Map.of(1, 3), market.purchases(role, BlackMarketRules.STALL, 9));
            assertEquals(Map.of(), market.purchases(role, BlackMarketRules.HERO, 9));
            market.savePurchase(role, BlackMarketRules.HERO, 1, 9, 6);
            market.savePurchase(role, BlackMarketRules.HERO, 1, 9, 7);
            assertEquals(Map.of(1, 3), market.purchases(role, BlackMarketRules.STALL, 9));
            assertEquals(Map.of(1, 7), market.purchases(role, BlackMarketRules.HERO, 9));
            market.savePurchase(role, BlackMarketRules.STALL, 1, 10, 1);
            assertEquals(Map.of(), market.purchases(role, BlackMarketRules.STALL, 9));
            assertEquals(Map.of(1, 1), market.purchases(role, BlackMarketRules.STALL, 10));
            assertEquals(Map.of(1, 7), market.purchases(role, BlackMarketRules.HERO, 9));
            assertThrows(DataIntegrityViolationException.class, () -> market.savePurchase(role, 0, 1, 10, 1));
        } finally {
            jdbc.execute("SHUTDOWN");
        }
    }
}
