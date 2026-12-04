/** 从内存配置装载商品目录，校验小数金额不能截断为整数报价。 */
package com.funsgamex.mxzg.commerce;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.exc.InvalidFormatException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class CommerceCatalogTest {
    private static final String PRICE_TABLE = """
            {"catalogVersion":"strict-price","products":[
              {"productId":"gem","category":"RECHARGE_DIAMOND","currency":"CNY","priceMinor":%s,
                "baseDiamonds":60,"firstBonusDiamonds":60,"rechargeCredit":600,"minLevel":1,
                "channelSkus":[{"channelScope":"standard","channelSku":"gem"}]}
            ]}
            """;

    /** 默认 Jackson 入口也必须拒绝小数最小货币单位。 */
    @Test
    void priceMinorMustBeAnInteger() {
        assertEquals(600, catalog("600").products().getFirst().priceMinor());
        assertThrows(InvalidFormatException.class, () -> catalog("600.9"));
    }

    private static CommerceCatalog catalog(String priceMinor) {
        return new CommerceCatalog(new ObjectMapper(), new ByteArrayResource(
                PRICE_TABLE.formatted(priceMinor).getBytes(StandardCharsets.UTF_8)));
    }
}
