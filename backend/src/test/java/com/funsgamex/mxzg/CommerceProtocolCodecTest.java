/** 充值二进制协议回归，检查请求方向、可选字段、金额精度与 TS 互通。 */
package com.funsgamex.mxzg;

import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

import static com.funsgamex.mxzg.protocol.GameProtocol.Frame.PayloadCase;
import static org.junit.jupiter.api.Assertions.*;

class CommerceProtocolCodecTest {
    private static final String PRODUCT = "recharge_gem_1";
    private static final String ORDER = "b664cc5a-a05d-4943-a371-803e44cf4731";
    private static final String ROLE = "commerce-protocol-role";
    private static final String FRAME_ID = "ed38e48a-bb70-4a35-b079-4133430efe97";
    private static final String REQUEST_ID = "bdd4ee3f-95b4-477c-9db6-9e72215e9d88";
    private static final long MAX_SAFE_INTEGER = 9_007_199_254_740_991L;

    /** 查询、下单、沙盒确认和补单只携带各自的客户端意图字段。 */
    @Test
    void authenticatedRequestsUseExpectedPayloads() throws Exception {
        assertEquals(PayloadCase.EMPTY, wire("request", "commerce.catalog", Map.of()).getPayloadCase());
        var createBody = Map.of("productId", PRODUCT, "catalogVersion", "catalog-1", "requestId", REQUEST_ID);
        var create = wire("request", "commerce.order.create", createBody);
        assertEquals(PayloadCase.COMMERCE_ORDER_CREATE_REQUEST, create.getPayloadCase());
        assertEquals(REQUEST_ID, create.getCommerceOrderCreateRequest().getRequestId());
        assertFalse(create.getCommerceOrderCreateRequest().hasOfferId());
        var offerBody = Map.of("productId", "trigger_gift_101", "catalogVersion", "catalog-1",
                "requestId", REQUEST_ID, "offerId", ORDER);
        var offerCreate = wire("request", "commerce.order.create", offerBody);
        assertEquals(ORDER, offerCreate.getCommerceOrderCreateRequest().getOfferId());
        assertEquals(ORDER, GameProtocolCodec.decode(offerCreate.toByteArray()).path("body").path("offerId").asString());
        assertThrows(IllegalArgumentException.class, () -> GameProtocolCodec.decode(
                create.toBuilder().setName("commerce.order.sync").build().toByteArray()));

        var confirm = wire("request", "commerce.sandbox.confirm",
                Map.of("orderId", ORDER, "sandboxToken", "fake-test-credential", "outcome", "FAILED"));
        assertEquals(PayloadCase.COMMERCE_SANDBOX_CONFIRM_REQUEST, confirm.getPayloadCase());
        assertEquals("FAILED", confirm.getCommerceSandboxConfirmRequest().getOutcome());
        var defaultQuery = wire("request", "commerce.order.sync", Map.of()).getCommerceOrderSyncRequest();
        assertFalse(defaultQuery.hasOrderId());
        assertFalse(defaultQuery.hasLimit());
        assertFalse(defaultQuery.hasCursor());
        var nextPage = wire("request", "commerce.order.sync", Map.of("limit", 20, "cursor", "next-page"));
        assertEquals(PayloadCase.COMMERCE_ORDER_SYNC_REQUEST, nextPage.getPayloadCase());
        assertEquals(20, nextPage.getCommerceOrderSyncRequest().getLimit());
        assertEquals("next-page", nextPage.getCommerceOrderSyncRequest().getCursor());
    }

    /** 创建、取消与发货各自保留可选字段，历史回执和最新累充值分别传递。 */
    @Test
    void responsesKeepFrozenOrderAndPersistedReceipt() throws Exception {
        var product = Map.of("productId", PRODUCT, "category", "RECHARGE_DIAMOND", "currency", "CNY",
                "priceMinor", 600, "baseDiamonds", 60, "firstBonusDiamonds", 60, "firstBonusAvailable", true,
                "rechargeCredit", 600, "minLevel", 1);
        var catalog = wire("response", "commerce.catalog", Map.of("catalogVersion", "catalog-1",
                "products", List.of(product), "totalRecharge", 0, "sandboxEnabled", true));
        assertEquals(PayloadCase.COMMERCE_CATALOG, catalog.getPayloadCase());
        assertEquals(600, catalog.getCommerceCatalog().getProducts(0).getPriceMinor());
        assertTrue(catalog.getCommerceCatalog().getProducts(0).getFirstBonusAvailable());

        var create = wire("response", "commerce.order.create", Map.of("order", order("PENDING"),
                "sandboxToken", "fake-test-credential"));
        assertEquals(PayloadCase.COMMERCE_ORDER_CREATED, create.getPayloadCase());
        assertEquals("fake-test-credential", create.getCommerceOrderCreated().getSandboxToken());
        assertFalse(create.getCommerceOrderCreated().getOrder().hasPaidAt());
        assertFalse(wire("response", "commerce.order.create", Map.of("order", order("PENDING")))
                .getCommerceOrderCreated().hasSandboxToken());

        var cancelled = wire("response", "commerce.sandbox.confirm", Map.of("order", order("CANCELLED")));
        assertEquals(PayloadCase.COMMERCE_SANDBOX_CONFIRMED, cancelled.getPayloadCase());
        assertFalse(cancelled.getCommerceSandboxConfirmed().hasReceipt());
        var confirmed = wire("response", "commerce.sandbox.confirm", Map.of("order", order("FULFILLED"),
                "receipt", receipt()));
        assertEquals(60, confirmed.getCommerceSandboxConfirmed().getReceipt().getActualBonusDiamonds());
        var sync = wire("response", "commerce.order.sync", Map.of("orders", List.of(order("FULFILLED")),
                "receipts", List.of(receipt()), "totalRecharge", MAX_SAFE_INTEGER, "nextCursor", "next-page"));
        assertEquals(PayloadCase.COMMERCE_ORDERS_SYNCED, sync.getPayloadCase());
        assertEquals(confirmed.getCommerceSandboxConfirmed().getReceipt(), sync.getCommerceOrdersSynced().getReceipts(0));
        assertEquals("next-page", sync.getCommerceOrdersSynced().getNextCursor());
        var decoded = GameProtocolCodec.decode(sync.toByteArray());
        assertEquals(MAX_SAFE_INTEGER, decoded.path("body").path("totalRecharge").asLong());
        assertFalse(decoded.has("commerceOrdersSynced"));
    }

    /** 失败回包只携带拒绝码，提交后的发货事件携带完整持久回执。 */
    @Test
    void failureAndFulfillmentUseDistinctFrames() throws Exception {
        var rejected = frame("response", "commerce.order.create", null);
        rejected.put("ok", false);
        rejected.put("error", Map.of("code", "COMMERCE_INVALID_REQUEST", "message", "请求无效", "retryable", false));
        var failure = GameProtocol.Frame.parseFrom(GameProtocolCodec.encode(rejected));
        assertEquals(PayloadCase.PAYLOAD_NOT_SET, failure.getPayloadCase());
        assertEquals("COMMERCE_INVALID_REQUEST", failure.getError().getCode());

        byte[] fulfilled = GameProtocolCodec.encode(frame("event", "commerce.order.fulfilled", receipt()));
        var push = GameProtocol.Frame.parseFrom(fulfilled);
        assertEquals(PayloadCase.COMMERCE_ORDER_FULFILLED, push.getPayloadCase());
        assertEquals(MAX_SAFE_INTEGER, push.getCommerceOrderFulfilled().getTotalRecharge());
        assertEquals(ROLE, GameProtocolCodec.decode(fulfilled).path("body").path("roleId").asString());
        String output = System.getProperty("mxzg.commerce.java.fulfilled");
        if (output != null) {
            Files.write(Path.of(output), fulfilled);
        }

        String createFixture = System.getProperty("mxzg.commerce.ts.create");
        if (createFixture != null) {
            var incoming = GameProtocolCodec.decode(Files.readAllBytes(Path.of(createFixture)));
            assertEquals("request", incoming.path("kind").asString());
            assertEquals("commerce.order.create", incoming.path("name").asString());
            assertEquals(FRAME_ID, incoming.path("id").asString());
            assertEquals(REQUEST_ID, incoming.path("body").path("requestId").asString());
            assertEquals(PRODUCT, incoming.path("body").path("productId").asString());
            assertEquals("catalog-1", incoming.path("body").path("catalogVersion").asString());
        }
    }

    /** 月卡沿用现有空查询和通知载荷，领取意图保留业务校验所需的完整整数。 */
    @Test
    void monthCardDirectionsAndClaimOwner() throws Exception {
        String status = "commerce.monthCard.status";
        String claim = "commerce.monthCard.claim";
        String changed = "commerce.monthCard.changed";
        assertEquals(PayloadCase.EMPTY, wire("request", status, Map.of()).getPayloadCase());
        assertEquals(PayloadCase.EMPTY, wire("event", changed, Map.of()).getPayloadCase());
        assertThrows(IllegalArgumentException.class, () -> wire("request", changed, Map.of()));
        assertThrows(IllegalArgumentException.class, () -> wire("event", claim, Map.of()));
        var claimWire = wire("request", claim, Map.of("cardType", 4_294_967_297L, "requestId", REQUEST_ID));
        assertEquals(PayloadCase.MONTH_CARD_CLAIM_REQUEST, claimWire.getPayloadCase());
        assertEquals(4_294_967_297L, GameProtocolCodec.decode(claimWire.toByteArray()).path("body").path("cardType").asLong());
        assertFalse(wire("request", claim, Map.of()).getMonthCardClaimRequest().hasCardType());
        assertThrows(IllegalArgumentException.class, () -> GameProtocolCodec.decode(
                claimWire.toBuilder().setName(status).build().toByteArray()));

        var rewards = Map.of("schemaVersion", 1, "receiptId", "month-card-receipt", "roleId", ROLE,
                "requestId", REQUEST_ID, "assetRevision", 7, "mode", "POPUP",
                "items", List.of(Map.of("itemId", 900002, "credited", 240)));
        var reply = wire("response", claim, Map.of("requestId", REQUEST_ID, "receiptId", "month-card-receipt",
                "serverId", "local-1", "roleId", ROLE, "cardType", 1, "claimedDaysDelta", 2, "rewards", rewards,
                "assetVersion", 7));
        assertEquals(PayloadCase.MONTH_CARD_CLAIM_RECEIPT, reply.getPayloadCase());
        var receipt = reply.getMonthCardClaimReceipt();
        assertEquals(ROLE, receipt.getRoleId());
        assertEquals(receipt.getRoleId(), receipt.getRewards().getRoleId());
        assertEquals(receipt.getAssetVersion(), receipt.getRewards().getAssetRevision());
        assertEquals(240, receipt.getRewards().getItems(0).getCredited());
        var decoded = GameProtocolCodec.decode(reply.toByteArray());
        assertEquals(2, decoded.path("body").path("claimedDaysDelta").asInt());
        assertFalse(decoded.has("monthCardClaimReceipt"));
    }

    /** 限时触发礼包查询和推送使用不同方向，保留角色与奖励预览。 */
    @Test
    void triggerGiftDirectionsAndOfferProjection() throws Exception {
        String status = "commerce.triggerGift.status";
        String changed = "commerce.triggerGift.changed";
        assertEquals(PayloadCase.EMPTY, wire("request", status, Map.of()).getPayloadCase());
        assertThrows(IllegalArgumentException.class, () -> wire("request", changed, Map.of()));
        assertThrows(IllegalArgumentException.class, () -> wire("event", status, Map.of()));

        var offer = Map.ofEntries(Map.entry("offerId", ORDER), Map.entry("productId", "trigger_gift_101"),
                Map.entry("skuId", 101), Map.entry("kind", 4), Map.entry("tabGroup", 200), Map.entry("sortOrder", 2),
                Map.entry("priceMinor", 3000), Map.entry("currency", "CNY"), Map.entry("remaining", 2),
                Map.entry("triggeredAtMs", 1_796_054_400_000L), Map.entry("expiresAtMs", 1_796_061_600_000L),
                Map.entry("rewards", List.of(Map.of("itemId", 905303, "quantity", 1))));
        var statusBody = Map.of("roleId", ROLE, "unlocked", true, "unlockLevel", 5, "offers", List.of(offer));
        var reply = wire("response", status, statusBody);
        assertEquals(PayloadCase.TRIGGER_GIFT_STATUS, reply.getPayloadCase());
        assertEquals(5, reply.getTriggerGiftStatus().getUnlockLevel());
        var listedOffer = reply.getTriggerGiftStatus().getOffers(0);
        assertEquals(1_796_061_600_000L, listedOffer.getExpiresAtMs());
        assertEquals(905303, listedOffer.getRewards(0).getItemId());

        var push = wire("event", changed, Map.of("roleId", ROLE, "newlyTriggeredOfferIds", List.of(ORDER),
                "status", statusBody));
        assertEquals(PayloadCase.TRIGGER_GIFT_CHANGED, push.getPayloadCase());
        assertEquals(reply.getTriggerGiftStatus(), push.getTriggerGiftChanged().getStatus());
        var body = GameProtocolCodec.decode(push.toByteArray()).path("body");
        assertEquals(ROLE, body.path("status").path("roleId").asString());
        assertEquals(ORDER, body.path("newlyTriggeredOfferIds").get(0).asString());

        String createFixture = System.getProperty("mxzg.trigger-gift.ts.create");
        if (createFixture != null) {
            var request = GameProtocolCodec.decode(Files.readAllBytes(Path.of(createFixture)));
            assertEquals("commerce.order.create", request.path("name").asString());
            assertEquals(ORDER, request.path("body").path("offerId").asString());
            assertEquals("trigger_gift_101", request.path("body").path("productId").asString());
        }
        String output = System.getProperty("mxzg.trigger-gift.java.changed");
        if (output != null) {
            Files.write(Path.of(output), push.toByteArray());
        }
        assertThrows(IllegalArgumentException.class, () -> GameProtocolCodec.decode(
                reply.toBuilder().setName("commerce.packs.status").build().toByteArray()));
    }

    /** 联调使用真实二进制 TS 请求和 Java 状态推送，普通运行也核对协议方向。 */
    @Test
    void heroPassDirectionsAndBinaryExchange() throws Exception {
        String status = "commerce.heroPass.status";
        String changed = "commerce.heroPass.changed";
        String role = "20000000-2222-4222-8222-222222222222";
        assertEquals(PayloadCase.EMPTY, wire("request", status, Map.of()).getPayloadCase());
        assertEquals(PayloadCase.HERO_PASS_CLAIM_REWARD_REQUEST, wire("request", "commerce.heroPass.claimReward",
                Map.of("seasonId", 2, "claimAll", true, "requestId", REQUEST_ID)).getPayloadCase());
        assertEquals(PayloadCase.HERO_PASS_CLAIM_TASK_REQUEST, wire("request", "commerce.heroPass.claimTask",
                Map.of("seasonId", 2, "taskId", 85, "periodKey", "D-2026-11-27", "requestId", REQUEST_ID))
                .getPayloadCase());
        assertThrows(IllegalArgumentException.class, () -> wire("request", changed, Map.of()));
        var body = Map.ofEntries(Map.entry("roleId", role), Map.entry("active", true), Map.entry("unlocked", true),
                Map.entry("unlockLevel", 10), Map.entry("seasonId", 2), Map.entry("turnIndex", 2),
                Map.entry("premiumUnlocked", true), Map.entry("premiumProductId", "hero_pass_premium"),
                Map.entry("premiumPriceMinor", 19800), Map.entry("premiumCurrency", "CNY"),
                Map.entry("premiumBonusXp", 3000), Map.entry("level", 4), Map.entry("maxLevel", 40),
                Map.entry("xp", 4300), Map.entry("xpPerLevel", 1000), Map.entry("diamondPerLevel", 600),
                Map.entry("dailyBonusXp", 100), Map.entry("hasClaimableReward", true),
                Map.entry("hasClaimableTask", false));
        var pushed = wire("event", changed, Map.of("roleId", role, "status", body));
        assertEquals(PayloadCase.HERO_PASS_CHANGED, pushed.getPayloadCase());
        assertEquals(4300, pushed.getHeroPassChanged().getStatus().getXp());
        assertEquals(PayloadCase.HERO_PASS_STATUS, wire("response", status, body).getPayloadCase());
        String request = System.getProperty("mxzg.hero-pass.ts.buy");
        if (request != null) {
            var decoded = GameProtocolCodec.decode(Files.readAllBytes(Path.of(request)));
            assertEquals("commerce.heroPass.buyLevels", decoded.path("name").asString());
            assertEquals(2, decoded.at("/body/seasonId").asInt());
            assertEquals(1, decoded.at("/body/levels").asInt());
        }
        String fixture = System.getProperty("mxzg.hero-pass.java.changed");
        if (fixture != null) {
            Files.write(Path.of(fixture), pushed.toByteArray());
        }
    }

    /** 冒险日记三种方向各自使用强类型消息，互通工件由当前测试显式指定。 */
    @Test
    void adventureDiaryDirectionsAndBinaryExchange() throws Exception {
        String status = "commerce.adventureDiary.status";
        String claim = "commerce.adventureDiary.claim";
        String changed = "commerce.adventureDiary.changed";
        String role = "20000000-2222-4222-8222-222222222222";
        String period = "D-2026-11-27";
        assertEquals(PayloadCase.EMPTY, wire("request", status, Map.of()).getPayloadCase());
        var task = Map.of("roundId", 2, "kind", "TASK", "key", 85, "periodKey", period, "requestId", REQUEST_ID);
        var taskRequest = wire("request", claim, task);
        assertEquals(PayloadCase.ADVENTURE_DIARY_CLAIM_REQUEST, taskRequest.getPayloadCase());
        assertEquals(period, taskRequest.getAdventureDiaryClaimRequest().getPeriodKey());
        var levelRequest = wire("request", claim, Map.of("roundId", 2, "kind", "LEVEL", "key", 1,
                "requestId", REQUEST_ID));
        assertFalse(levelRequest.getAdventureDiaryClaimRequest().hasPeriodKey());
        assertThrows(IllegalArgumentException.class, () -> wire("request", changed, Map.of()));
        assertThrows(IllegalArgumentException.class, () -> wire("event", claim, task));

        var rewards = List.of(Map.of("itemId", 900002, "quantity", 60));
        var state = Map.ofEntries(Map.entry("roleId", role), Map.entry("active", true), Map.entry("unlocked", true),
                Map.entry("unlockLevel", 13), Map.entry("roundId", 2), Map.entry("totalRounds", 8), Map.entry("dayIndex", 1),
                Map.entry("startsAtMs", 1_795_708_800_000L), Map.entry("endsAtMs", 1_796_313_600_000L),
                Map.entry("dayEndsAtMs", 1_795_795_200_000L), Map.entry("level", 1), Map.entry("maxLevel", 8),
                Map.entry("xp", 35), Map.entry("nextLevelXp", 80), Map.entry("currency", "CNY"),
                Map.entry("accruedMinor", 1500), Map.entry("hasClaimableTask", true),
                Map.entry("hasClaimableLevel", true), Map.entry("hasClaimableRecharge", true),
                Map.entry("tasks", List.of(Map.of("taskId", 85, "periodKey", period, "kind", "LOGIN", "target", 0,
                        "goal", 1, "progress", 1, "xp", 15, "claimed", false))),
                Map.entry("levelTiers", List.of(Map.of("level", 1, "requiredXp", 30, "rewards", rewards, "claimed", false))),
                Map.entry("rechargeTiers", List.of(Map.of("tierId", 1, "requiredMinor", 1500, "rewards", rewards, "claimed", false))));
        var statusWire = wire("response", status, state);
        assertEquals(PayloadCase.ADVENTURE_DIARY_STATUS, statusWire.getPayloadCase());
        assertEquals(30, statusWire.getAdventureDiaryStatus().getLevelTiers(0).getRequiredXp());
        assertFalse(statusWire.getAdventureDiaryStatus().hasNextStartsAtMs());

        var receipt = wire("response", claim, Map.of("receiptId", REQUEST_ID, "roleId", role,
                "grantedXp", 15, "status", state));
        assertEquals(PayloadCase.ADVENTURE_DIARY_CLAIM_RECEIPT, receipt.getPayloadCase());
        assertFalse(receipt.getAdventureDiaryClaimReceipt().hasNotice());
        var notice = Map.of("schemaVersion", 1, "receiptId", REQUEST_ID, "roleId", role,
                "assetRevision", 8, "mode", "POPUP", "items", List.of(Map.of("itemId", 900002, "credited", 60)));
        var awarded = wire("response", claim, Map.of("receiptId", REQUEST_ID, "roleId", role,
                "grantedXp", 0, "status", state, "notice", notice));
        assertEquals(role, awarded.getAdventureDiaryClaimReceipt().getNotice().getRoleId());
        assertEquals(60, awarded.getAdventureDiaryClaimReceipt().getNotice().getItems(0).getCredited());

        var push = wire("event", changed, Map.of("roleId", role, "status", state));
        assertEquals(PayloadCase.ADVENTURE_DIARY_CHANGED, push.getPayloadCase());
        assertEquals(statusWire.getAdventureDiaryStatus(), push.getAdventureDiaryChanged().getStatus());
        var decoded = GameProtocolCodec.decode(push.toByteArray());
        assertEquals(role, decoded.at("/body/status/roleId").asString());
        assertFalse(decoded.has("adventureDiaryChanged"));
        String fixture = System.getProperty("mxzg.adventure-diary.ts.claim");
        if (fixture != null) {
            var incoming = GameProtocolCodec.decode(Files.readAllBytes(Path.of(fixture)));
            assertEquals(claim, incoming.path("name").asString());
            assertEquals(2, incoming.at("/body/roundId").asLong());
            assertEquals("TASK", incoming.at("/body/kind").asString());
            assertEquals(85, incoming.at("/body/key").asInt());
            assertEquals(period, incoming.at("/body/periodKey").asString());
            assertEquals("30000000-3333-4333-8333-333333333333", incoming.at("/body/requestId").asString());
        }
        String output = System.getProperty("mxzg.adventure-diary.java.changed");
        if (output != null) {
            Files.write(Path.of(output), push.toByteArray());
        }
    }

    private static GameProtocol.Frame wire(String kind, String name, Object body) throws Exception {
        return GameProtocol.Frame.parseFrom(GameProtocolCodec.encode(frame(kind, name, body)));
    }

    private static Map<String, Object> frame(String kind, String name, Object body) {
        var frame = new LinkedHashMap<String, Object>();
        frame.put("version", 1);
        frame.put("kind", kind);
        frame.put("name", name);
        if (!kind.equals("event")) {
            frame.put("id", FRAME_ID);
        }
        if (kind.equals("response")) {
            frame.put("ok", true);
        }
        if (body != null) {
            frame.put("body", body);
        }
        return frame;
    }

    private static Map<String, Object> order(String status) {
        return Map.ofEntries(Map.entry("orderId", ORDER), Map.entry("productId", PRODUCT),
                Map.entry("category", "RECHARGE_DIAMOND"), Map.entry("currency", "CNY"),
                Map.entry("catalogVersion", "catalog-1"), Map.entry("channelScope", "SANDBOX"),
                Map.entry("channelSku", "cny-600"), Map.entry("priceMinor", 600), Map.entry("baseDiamonds", 60),
                Map.entry("firstBonusDiamonds", 60), Map.entry("rechargeCredit", 600), Map.entry("status", status),
                Map.entry("createdAt", 1796054400));
    }

    private static Map<String, Object> receipt() {
        return Map.of("orderId", ORDER, "receiptId", "receipt-1", "roleId", ROLE, "serverId", "local-1",
                "productId", PRODUCT, "actualBaseDiamonds", 60, "actualBonusDiamonds", 60, "rechargeCredit", 600,
                "totalRecharge", MAX_SAFE_INTEGER, "assetRevision", 2);
    }
}
