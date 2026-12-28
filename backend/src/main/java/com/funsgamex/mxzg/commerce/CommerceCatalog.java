/** 现金商品、发行区价表与渠道 SKU 的启动入口。目录只读，已创建订单只使用自身冻结的报价。 */
package com.funsgamex.mxzg.commerce;

import com.funsgamex.mxzg.commerce.heropass.HeroPassRules;
import com.funsgamex.mxzg.commerce.triggergift.TriggerGiftRules;
import com.funsgamex.mxzg.hero.HeroFashionRules;
import java.io.IOException;
import java.util.Currency;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;

@Component
public class CommerceCatalog {
    static final String STANDARD_CHANNEL = "standard";
    static final String SANDBOX_CHANNEL = "sandbox";
    static final String PRIVILEGE_GIFT = "PRIVILEGE_GIFT";
    static final String FUND = "FUND";
    static final String LIMITED_PACK = "LIMITED_PACK";
    static final String TRIGGER_GIFT = "TRIGGER_GIFT";
    static final String TRIGGER_GIFT_PREFIX = "trigger_gift_";
    static final String HERO_PASS = "HERO_PASS";
    static final String HERO_PRAYER = "HERO_PRAYER";
    static final String HERO_FASHION = "HERO_FASHION";
    private static final String HERO_PRAYER_PRODUCT = "hero_prayer_30d";
    private static final String HERO_PASS_PRODUCT = "hero_pass_premium";
    static final long MAX_WIRE_INTEGER = 9_007_199_254_740_991L;

    /** 金额按币种最小单位保存，目录拒绝明显无效的报价。 */
    private static final long MAX_PRICE_MINOR = 100_000_000L;
    private static final Pattern IDENTIFIER = Pattern.compile("[A-Za-z0-9_.-]{1,64}");
    private static final Pattern PRODUCT_ID = Pattern.compile("[a-z0-9_.-]{1,64}");
    private static final Pattern SCOPE = Pattern.compile("[a-z0-9_-]{1,32}");
    private static final String PRIVILEGE_PRODUCT_PREFIX = "privilege_gift_";
    private static final String LIMITED_PACK_PREFIX = "limited_pack_";
    private static final Map<String, CashOffer> CASH_OFFERS = Stream.of(
            new CashOffer(100200, 6800, 680, 20), new CashOffer(100610, 3000, 300, 1),
            new CashOffer(100210, 3000, 0, 70), new CashOffer(100900, 3000, 300, 80))
            .collect(Collectors.toUnmodifiableMap(offer -> PRIVILEGE_PRODUCT_PREFIX + offer.giftId(), Function.identity()));

    private static final Map<String, FundOffer> FUND_OFFERS = Map.of(
            "growth_fund", new FundOffer(6800, 6),
            "month_fund_21", new FundOffer(12800, 10),
            "month_fund_22", new FundOffer(32800, 10));

    private record FundOffer(long priceMinor, int minLevel) {}

    private record CashOffer(int giftId, long priceMinor, long baseDiamonds, int minLevel) {}

    private record Configuration(String catalogVersion, List<ConfiguredProduct> products) {}

    private record ConfiguredProduct(String productId, String category, String currency, Long priceMinor,
                                     Long baseDiamonds, Long firstBonusDiamonds, Long rechargeCredit,
                                     Integer minLevel, Integer giftId, List<ChannelSku> channelSkus) {}

    private record ChannelSku(String channelScope, String channelSku) {}

    record Product(String productId, String category, String currency, long priceMinor, long baseDiamonds,
                   long firstBonusDiamonds, long rechargeCredit, int minLevel, Map<String, String> channelSkus) {}

    /** 特权状态复用当前部署已上架的现金报价。 */
    public record PrivilegeQuote(String productId, String currency, long priceMinor, int minLevel) {}

    public record HeroPrayerQuote(String productId, String currency, long priceMinor) {}

    private final String version;
    private final List<Product> products;
    private final Map<String, Product> byId;

    /** 每个发行区部署选择自己的价表资源，价格变动时同步更新目录版本。 */
    @Autowired
    public CommerceCatalog(ObjectMapper mapper,
            @Value("${mxzg.commerce.catalog-location:classpath:gameplay/commerce-catalog.json}") Resource resource,
            CommercePackRules packRules, TriggerGiftRules triggerRules, HeroPassRules heroPassRules,
            HeroFashionRules fashionRules) {
        this(mapper, resource, packRules.products(), packRules.version(), triggerRules, heroPassRules, fashionRules);
    }

    CommerceCatalog(ObjectMapper mapper, Resource resource) {
        this(mapper, resource, List.of(), "", null, null, null);
    }

    private CommerceCatalog(ObjectMapper mapper, Resource resource,
                            List<CommercePackRules.ProductQuote> packQuotes, String packVersion,
                            TriggerGiftRules triggerRules, HeroPassRules heroPassRules, HeroFashionRules fashionRules) {
        var config = read(mapper, resource);
        if (config == null || !isIdentifier(config.catalogVersion())
                || config.products() == null || config.products().isEmpty()) {
            throw new IllegalStateException("商业化目录缺少有效版本或商品");
        }

        var validated = new LinkedHashMap<String, Product>();
        for (var entry : config.products()) {
            var product = validate(entry);
            if (validated.putIfAbsent(product.productId(), product) != null) {
                throw new IllegalStateException("商业化目录商品重复：" + product.productId());
            }
        }
        for (var quote : packQuotes) {
            String id = quote.productId();
            var product = new Product(id, LIMITED_PACK, "CNY", quote.priceMinor(), 0, 0,
                    quote.priceMinor(), quote.appearLevel(), Map.of(STANDARD_CHANNEL, id, SANDBOX_CHANNEL, id));
            if (validated.putIfAbsent(id, product) != null) {
                throw new IllegalStateException("商业化目录商品重复：" + id);
            }
        }
        String catalogVersion = packVersion.isEmpty()
                ? config.catalogVersion() : combinedVersion(config.catalogVersion(), packVersion);
        if (triggerRules != null) {
            for (var quote : triggerRules.rules()) {
                String id = quote.productId();
                var product = new Product(id, TRIGGER_GIFT, quote.currency(), quote.priceMinor(), 0, 0,
                        quote.priceMinor(), triggerRules.unlockLevel(), Map.of(STANDARD_CHANNEL, id, SANDBOX_CHANNEL, id));
                if (validated.putIfAbsent(id, product) != null) {
                    throw new IllegalStateException("商业化目录商品重复：" + id);
                }
            }
            catalogVersion = combinedVersion(catalogVersion, triggerRules.version());
        }
        if (heroPassRules != null) {
            String id = heroPassRules.premiumProductId();
            String sku = Integer.toString(heroPassRules.premiumSkuId());
            long price = heroPassRules.premiumPriceMinor();
            var product = new Product(id, HERO_PASS, heroPassRules.premiumCurrency(), price, 0, 0,
                    price, heroPassRules.unlockLevel(), Map.of(STANDARD_CHANNEL, sku, SANDBOX_CHANNEL, sku));
            if (validated.putIfAbsent(id, product) != null) {
                throw new IllegalStateException("商业化目录商品重复：" + id);
            }
            catalogVersion = combinedVersion(catalogVersion, heroPassRules.version());
        }
        // 皮肤档仅进入订单索引，销售条件另由皮肤店判定；正式渠道尚未签定，不得绑定 standard。
        if (fashionRules != null) {
            for (var row : fashionRules.shops()) {
                String id = Integer.toString(row.productId());
                var product = new Product(id, HERO_FASHION, "CNY", row.priceCents(), row.diamonds(), 0,
                        row.priceCents(), fashionRules.minimumLevel(), Map.of(SANDBOX_CHANNEL, id));
                if (validated.putIfAbsent(id, product) != null) {
                    throw new IllegalStateException("商业化目录商品重复：" + id);
                }
            }
        }
        version = catalogVersion;
        products = List.copyOf(validated.values());
        byId = Map.copyOf(validated);
    }

    public String version() {
        return version;
    }

    List<Product> products() {
        return products;
    }

    Product product(String productId) {
        return byId.get(productId);
    }

    /** 祈愿查询与真实下单使用同一报价，不复用特权商城的 giftId。 */
    public HeroPrayerQuote heroPrayerQuote() {
        var product = byId.get(HERO_PRAYER_PRODUCT);
        if (product == null) {
            throw new IllegalStateException("当前目录没有召唤祈愿商品");
        }
        return new HeroPrayerQuote(product.productId(), product.currency(), product.priceMinor());
    }

    /** 基金状态直接使用当前发行区价表。 */
    public long priceMinor(String productId) {
        var product = byId.get(productId);
        if (product == null || !FUND.equals(product.category())) {
            throw new IllegalArgumentException("未上架的基金商品：" + productId);
        }
        return product.priceMinor();
    }

    /** 当前发行区未上架的现金特权没有报价。 */
    public PrivilegeQuote privilegeQuote(int giftId) {
        var product = byId.get(PRIVILEGE_PRODUCT_PREFIX + giftId);
        return product == null ? null : new PrivilegeQuote(product.productId(), product.currency(),
                product.priceMinor(), product.minLevel());
    }

    /** 已保存的现金商品标识固定对应特权，换价表后的历史订单仍可按冻结标识履约。 */
    static int cashGiftId(String productId) {
        var offer = CASH_OFFERS.get(productId);
        if (offer == null) {
            throw new IllegalStateException("现金特权商品标识无效：" + productId);
        }
        return offer.giftId();
    }

    static boolean isIdentifier(String value) {
        return value != null && IDENTIFIER.matcher(value).matches();
    }

    static boolean isProductId(String value) {
        // 历史主键沿用普通文本排序规则，固定小写 ID 避免数据库折叠仅大小写不同的档位。
        return value != null && PRODUCT_ID.matcher(value).matches();
    }

    private static Configuration read(ObjectMapper mapper, Resource resource) {
        try (var input = resource.getInputStream()) {
            return mapper.readerFor(Configuration.class).without(DeserializationFeature.ACCEPT_FLOAT_AS_INT).readValue(input);
        } catch (IOException error) {
            throw new IllegalStateException("商业化目录读取失败", error);
        }
    }

    /** 核对数据库字段宽度、币种和协议可无损表示的奖励，并按商品验证渠道范围无重复。 */
    private static Product validate(ConfiguredProduct entry) {
        if (entry == null) {
            throw new IllegalStateException("商业化目录商品为空");
        }
        boolean cashGift = PRIVILEGE_GIFT.equals(entry.category());
        boolean fund = FUND.equals(entry.category());
        boolean prayer = HERO_PRAYER.equals(entry.category());
        if (!isProductId(entry.productId()) || !isIdentifier(entry.category()) || entry.category().length() > 48
                || LIMITED_PACK.equals(entry.category()) || entry.productId().startsWith(LIMITED_PACK_PREFIX)
                || TRIGGER_GIFT.equals(entry.category()) || entry.productId().startsWith(TRIGGER_GIFT_PREFIX)
                || HERO_PASS.equals(entry.category()) || HERO_PASS_PRODUCT.equals(entry.productId())
                || HERO_FASHION.equals(entry.category())
                || !isCurrency(entry.currency()) || !inRange(entry.priceMinor(), 1, MAX_PRICE_MINOR)
                || prayer != HERO_PRAYER_PRODUCT.equals(entry.productId())
                || !inRange(entry.baseDiamonds(), cashGift || fund || prayer ? 0 : 1, MAX_WIRE_INTEGER)
                || !inRange(entry.firstBonusDiamonds(), 0, MAX_WIRE_INTEGER - entry.baseDiamonds())
                || !inRange(entry.rechargeCredit(), 0, MAX_WIRE_INTEGER)
                || entry.minLevel() == null || entry.minLevel() < 1
                || entry.channelSkus() == null || entry.channelSkus().isEmpty()
                || !(fund ? validFundBinding(entry) : validGiftBinding(entry, cashGift))
                || (!fund && FUND_OFFERS.containsKey(entry.productId()))) {
            throw new IllegalStateException("商业化目录商品配置无效：" + entry.productId());
        }

        var channels = new LinkedHashMap<String, String>();
        for (var channel : entry.channelSkus()) {
            if (channel == null || channel.channelScope() == null || !SCOPE.matcher(channel.channelScope()).matches()
                    || channel.channelSku() == null || channel.channelSku().isBlank() || channel.channelSku().length() > 128
                    || channels.putIfAbsent(channel.channelScope(), channel.channelSku()) != null) {
                throw new IllegalStateException("商业化目录商品渠道配置无效：" + entry.productId());
            }
        }
        if (prayer && (!"CNY".equals(entry.currency()) || entry.priceMinor() != 3000 || entry.minLevel() != 1
                || entry.rechargeCredit() != 3000 || entry.baseDiamonds() != 0 || entry.firstBonusDiamonds() != 0
                || !channels.equals(Map.of(STANDARD_CHANNEL, HERO_PRAYER_PRODUCT, SANDBOX_CHANNEL, HERO_PRAYER_PRODUCT)))) {
            throw new IllegalStateException("召唤祈愿商品报价或渠道配置无效");
        }
        return new Product(entry.productId(), entry.category(), entry.currency(), entry.priceMinor(),
                entry.baseDiamonds(), entry.firstBonusDiamonds(), entry.rechargeCredit(), entry.minLevel(),
                Map.copyOf(channels));
    }

    /** 现金特权只接受已开放的商品绑定，实付直接计入累充，独立于钻石档首购。 */
    private static boolean validGiftBinding(ConfiguredProduct entry, boolean cashGift) {
        if (!cashGift) {
            return entry.giftId() == null && !entry.productId().startsWith(PRIVILEGE_PRODUCT_PREFIX);
        }
        var offer = CASH_OFFERS.get(entry.productId());
        return offer != null && entry.giftId() != null && entry.giftId() == offer.giftId()
                && "CNY".equals(entry.currency()) && entry.priceMinor() == offer.priceMinor()
                && entry.baseDiamonds() == offer.baseDiamonds() && entry.minLevel() == offer.minLevel()
                && entry.firstBonusDiamonds() == 0 && entry.rechargeCredit() == offer.priceMinor();
    }

    /** 基金订单只累计现金，首发钻由基金履约独立写入资产。 */
    private static boolean validFundBinding(ConfiguredProduct entry) {
        var offer = FUND_OFFERS.get(entry.productId());
        return offer != null && entry.giftId() == null && "CNY".equals(entry.currency())
                && entry.priceMinor() == offer.priceMinor() && entry.minLevel() == offer.minLevel()
                && entry.baseDiamonds() == 0 && entry.firstBonusDiamonds() == 0
                && entry.rechargeCredit() == offer.priceMinor();
    }

    /** 权威配置共同决定报价版本，保持在订单字段的 64 字符范围内。 */
    private static String combinedVersion(String catalogVersion, String packVersion) {
        String combined = catalogVersion + "." + packVersion;
        if (isIdentifier(combined)) {
            return combined;
        }
        return java.util.UUID.nameUUIDFromBytes(combined.getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
    }

    private static boolean inRange(Long value, long minimum, long maximum) {
        return value != null && value >= minimum && value <= maximum;
    }

    private static boolean isCurrency(String currency) {
        if (currency == null) {
            return false;
        }
        try {
            return Currency.getInstance(currency).getDefaultFractionDigits() >= 0;
        } catch (IllegalArgumentException error) {
            return false;
        }
    }
}
