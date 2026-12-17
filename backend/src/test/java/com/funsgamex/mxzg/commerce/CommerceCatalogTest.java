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

    /** 祈愿只能以独立商品上架，两个渠道都必须落到同一冻结 SKU。 */
    @Test
    void validatesPrayerAsItsOwnZeroDiamondProduct() {
        String json = """
                {"catalogVersion":"prayer","products":[
                  {"productId":"hero_prayer_30d","category":"HERO_PRAYER","currency":"CNY","priceMinor":3000,
                   "baseDiamonds":0,"firstBonusDiamonds":0,"rechargeCredit":3000,"minLevel":1,
                   "channelSkus":[{"channelScope":"standard","channelSku":"hero_prayer_30d"},
                                  {"channelScope":"sandbox","channelSku":"hero_prayer_30d"}]}
                ]}
                """;
        var prayer = catalog(json);
        assertEquals(new CommerceCatalog.HeroPrayerQuote("hero_prayer_30d", "CNY", 3000), prayer.heroPrayerQuote());
        assertNull(prayer.privilegeQuote(59));
        assertThrows(IllegalStateException.class, () -> catalog(json.replace("HERO_PRAYER", "PRIVILEGE_GIFT")));
        assertThrows(IllegalStateException.class, () -> catalog(json.replace("hero_prayer_30d", "hero_prayer_15d")));
        assertThrows(IllegalStateException.class, () -> catalog(json.replace("sandbox", "other")));
        assertThrows(IllegalStateException.class, () -> catalog(json.replace("\"priceMinor\":3000", "\"priceMinor\":600")));
        assertThrows(IllegalStateException.class, () -> catalog(json.replace("\"baseDiamonds\":0", "\"baseDiamonds\":1")));
        assertThrows(IllegalStateException.class, () -> catalog(json.replace("\"minLevel\":1", "\"minLevel\":6")));
        assertThrows(IllegalStateException.class, () -> catalog(json.replace("\"rechargeCredit\":3000", "\"rechargeCredit\":0")));
        assertThrows(IllegalStateException.class, () -> catalog(PRICE_TABLE.formatted("600").replace("\"gem\"", "\"hero_prayer_30d\"")));
    }

    /** 现金特权绑定只认现金白名单，现金价与累充额一致且无双倍。 */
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
