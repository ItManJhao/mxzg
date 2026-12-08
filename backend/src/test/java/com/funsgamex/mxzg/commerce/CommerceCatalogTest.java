/** 从内存配置装载商品目录，验证报价的金额精度、商品类别和特权绑定。 */
package com.funsgamex.mxzg.commerce;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.exc.InvalidFormatException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class CommerceCatalogTest {
    private static final String PRICE_TABLE = """
            {"catalogVersion":"strict-price","products":[
              {"productId":"gem","category":"RECHARGE_DIAMOND","currency":"CNY","priceMinor":%s,
                "baseDiamonds":60,"firstBonusDiamonds":60,"rechargeCredit":600,"minLevel":1,
                "channelSkus":[{"channelScope":"standard","channelSku":"gem"}]}
            ]}
            """;
    private static final String PRIVILEGE_PRICE_TABLE = """
            {"catalogVersion":"cash-gift","products":[
              {"productId":"privilege_gift_100210","category":"PRIVILEGE_GIFT","giftId":100210,"currency":"CNY",
                "priceMinor":3000,"baseDiamonds":0,"firstBonusDiamonds":0,"rechargeCredit":3000,"minLevel":70,
                "channelSkus":[{"channelScope":"standard","channelSku":"god-equipment"}]}
            ]}
            """;

    /** 默认 Jackson 入口也必须拒绝小数最小货币单位。 */
    @Test
    void priceMinorMustBeAnInteger() {
        assertEquals(600, catalog(PRICE_TABLE.formatted("600")).products().getFirst().priceMinor());
        assertThrows(InvalidFormatException.class, () -> catalog(PRICE_TABLE.formatted("600.9")));
    }

    /** 零钻只用于现金特权，绑定只认现金白名单，现金价与累充额一致且无双倍。 */
    @Test
    void validatesCashGiftBindingAndRechargeQuote() {
        var catalog = catalog(PRIVILEGE_PRICE_TABLE);
        assertEquals(0, catalog.products().getFirst().baseDiamonds());
        assertEquals(new CommerceCatalog.PrivilegeQuote("privilege_gift_100210", "CNY", 3000, 70),
                catalog.privilegeQuote(100210));
        assertNull(catalog.privilegeQuote(100610));
        assertThrows(IllegalStateException.class, () -> catalog(PRICE_TABLE.formatted("600").replace(
                "\"baseDiamonds\":60", "\"baseDiamonds\":0")));
        assertThrows(IllegalStateException.class, () -> catalog(PRIVILEGE_PRICE_TABLE.replace(
                "\"giftId\":100210", "\"giftId\":100200")));
        assertThrows(IllegalStateException.class, () -> catalog(PRIVILEGE_PRICE_TABLE.replace("100210", "100700")));
        assertThrows(IllegalStateException.class, () -> catalog(PRIVILEGE_PRICE_TABLE.replace(
                "\"firstBonusDiamonds\":0", "\"firstBonusDiamonds\":1")));
        assertThrows(IllegalStateException.class, () -> catalog(PRIVILEGE_PRICE_TABLE.replace(
                "\"rechargeCredit\":3000", "\"rechargeCredit\":300")));
        assertThrows(IllegalStateException.class, () -> catalog(PRIVILEGE_PRICE_TABLE.replace("3000", "6000")));
        assertThrows(IllegalStateException.class, () -> catalog(PRIVILEGE_PRICE_TABLE.replace(
                "\"minLevel\":70", "\"minLevel\":1")));
        assertThrows(IllegalStateException.class, () -> catalog(PRIVILEGE_PRICE_TABLE.replace(
                "\"baseDiamonds\":0", "\"baseDiamonds\":300")));
    }

    private static CommerceCatalog catalog(String json) {
        return new CommerceCatalog(new ObjectMapper(), new ByteArrayResource(
                json.getBytes(StandardCharsets.UTF_8)));
    }
}
