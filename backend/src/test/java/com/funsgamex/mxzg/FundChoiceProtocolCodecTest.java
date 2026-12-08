/** 基金与英雄自选箱的二进制信封回归，可和客户端专项交换本轮生成的帧文件。 */
package com.funsgamex.mxzg;

import com.funsgamex.mxzg.network.GameProtocolCodec;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import static org.junit.jupiter.api.Assertions.*;

class FundChoiceProtocolCodecTest {
    private static final String STATUS = "commerce.fund.status";
    private static final String CLAIM = "commerce.fund.claim";
    private static final String CHANGED = "commerce.fund.changed";
    private static final String CHOICE = "bag.choice.use";
    private static final String ROLE = "fund-choice-wire-role";
    private static final String SERVER = "local-1";
    private static final String REQUEST_ID = "bdd4ee3f-95b4-477c-9db6-9e72215e9d88";
    private static final String RECEIPT_ID = "b664cc5a-a05d-4943-a371-803e44cf4731";
    private static final String FRAME_ID = "ed38e48a-bb70-4a35-b079-4133430efe97";
    private static final String HERO_ID = "9007199254740993";
    private static final long SERVER_TIME = 1_796_832_000_000L;
    private static final long TRANSITION = 1_797_004_800_000L;
    private static final long CYCLE_ID = 4_294_967_297L;
    private static final long ASSET_REVISION = 9_007_199_254_740_991L;

    /** 请求只带操作意图，校验可选的周期和成长档位以及事件方向。 */
    @Test
    void requestPayloadsAndDirections() throws Exception {
        assertTrue(decode("request", STATUS, Map.of()).path("body").isEmpty());
        assertTrue(decode("event", CHANGED, Map.of()).path("body").isEmpty());
        assertFalse(decode("request", CLAIM, Map.of("productId", "growth_fund", "tierId", 18, "requestId", REQUEST_ID))
                .path("body").has("cycleId"));
        assertFalse(decode("request", CLAIM, Map.of("productId", "month_fund_22", "cycleId", CYCLE_ID, "requestId", REQUEST_ID))
                .path("body").has("tierId"));
        assertThrows(IllegalArgumentException.class, () -> encode("request", CHANGED, Map.of()));
        assertThrows(IllegalArgumentException.class, () -> encode("event", CLAIM, Map.of()));
        assertThrows(IllegalArgumentException.class, () -> encode("event", CHOICE, Map.of()));
    }

    /** 导出 Java 状态、领奖、变更事件与自选箱实际发奖结构，并读回 TypeScript 请求。 */
    @Test
    void exchangeWithTypeScript() throws Exception {
        var status = status();
        byte[] statusBytes = encode("response", STATUS, status);
        byte[] claimBytes = encode("response", CLAIM, Map.ofEntries(Map.entry("requestId", REQUEST_ID),
                Map.entry("receiptId", RECEIPT_ID), Map.entry("serverId", SERVER), Map.entry("roleId", ROLE),
                Map.entry("productId", "month_fund_22"), Map.entry("cycleId", CYCLE_ID), Map.entry("tierId", 0),
                Map.entry("claimedDaysDelta", 1), Map.entry("rewards", rewards(false)),
                Map.entry("assetVersion", ASSET_REVISION), Map.entry("state", status)));
        byte[] changedBytes = encode("event", CHANGED, Map.of());
        byte[] choiceBytes = encode("response", CHOICE, Map.of("serverId", SERVER, "roleId", ROLE,
                "itemId", 905302, "quantity", 1, "optionIndex", 22, "rewards", rewards(true),
                "assetRevision", ASSET_REVISION));

        var statusBody = GameProtocolCodec.decode(statusBytes).path("body");
        var claimBody = GameProtocolCodec.decode(claimBytes).path("body");
        var choiceBody = GameProtocolCodec.decode(choiceBytes).path("body");
        assertEquals(TRANSITION, statusBody.path("nextTransitionAtMs").asLong());
        assertEquals(165, statusBody.path("growth").path("tiers").get(0).path("level").asInt());
        assertEquals(CYCLE_ID, statusBody.path("month").path("cycleId").asLong());
        assertEquals(statusBody, claimBody.path("state"));
        assertEquals(ASSET_REVISION, claimBody.path("assetVersion").asLong());
        assertEquals(RECEIPT_ID, claimBody.path("rewards").path("receiptId").asString());
        assertEquals(HERO_ID, choiceBody.path("rewards").path("heroes").get(0).path("instanceId").asString());
        assertEquals(5, choiceBody.path("rewards").path("heroes").get(0).path("star").asInt());

        String configured = System.getProperty("mxzg.v104.wire");
        if (configured != null) {
            Path wire = Path.of(configured);
            var tsStatus = readRequest(wire, "status", STATUS);
            assertTrue(tsStatus.isEmpty());
            var tsClaim = readRequest(wire, "claim", CLAIM);
            assertEquals("month_fund_22", tsClaim.path("productId").asString());
            assertEquals(CYCLE_ID, tsClaim.path("cycleId").asLong());
            assertFalse(tsClaim.has("tierId"));
            assertEquals(REQUEST_ID, tsClaim.path("requestId").asString());
            var tsChoice = readRequest(wire, "choice", CHOICE);
            assertEquals(905302, tsChoice.path("itemId").asInt());
            assertEquals(1, tsChoice.path("quantity").asInt());
            assertEquals(22, tsChoice.path("optionIndex").asInt());
            assertEquals(REQUEST_ID, tsChoice.path("requestId").asString());
            Files.write(wire.resolve("java-status.pb"), statusBytes);
            Files.write(wire.resolve("java-claim.pb"), claimBytes);
            Files.write(wire.resolve("java-changed.pb"), changedBytes);
            Files.write(wire.resolve("java-choice.pb"), choiceBytes);
            System.out.println("[V104-WIRE] TypeScript → Java status, claim and choice requests");
        }
    }

    private static JsonNode readRequest(Path directory, String filename, String name) throws Exception {
        var frame = GameProtocolCodec.decode(Files.readAllBytes(directory.resolve("ts-" + filename + ".pb")));
        assertEquals("request", frame.path("kind").asString());
        assertEquals(name, frame.path("name").asString());
        assertEquals(FRAME_ID, frame.path("id").asString());
        return frame.path("body");
    }

    private static JsonNode decode(String kind, String name, Object body) throws Exception {
        return GameProtocolCodec.decode(encode(kind, name, body));
    }

    private static byte[] encode(String kind, String name, Object body) {
        var frame = new LinkedHashMap<String, Object>();
        frame.put("version", 1);
        frame.put("kind", kind);
        frame.put("name", name);
        frame.put("body", body);
        if (!kind.equals("event")) {
            frame.put("id", FRAME_ID);
        }
        if (kind.equals("response")) {
            frame.put("ok", true);
        }
        return GameProtocolCodec.encode(frame);
    }

    private static Map<String, Object> status() {
        var tier = Map.of("tierId", 18, "level", 165, "claimed", false, "claimable", true,
                "rewards", List.of(Map.of("itemId", 900002, "quantity", 2806)));
        var growth = Map.of("open", true, "productId", "growth_fund", "priceMinor", 6800, "purchased", true,
                "purchasePending", false, "redDot", true, "tiers", List.of(tier));
        var days = List.of(Map.of("day", 0, "rewards", List.of(Map.of("itemId", 900002, "quantity", 6560))),
                Map.of("day", 1, "rewards", List.of(Map.of("itemId", 900002, "quantity", 1800))));
        var product = Map.ofEntries(Map.entry("productId", "month_fund_22"), Map.entry("priceMinor", 32800),
                Map.entry("purchased", true), Map.entry("purchasePending", false), Map.entry("purchasedOn", "2026-12-08"),
                Map.entry("expiresAtMs", TRANSITION), Map.entry("claimedDays", 1), Map.entry("claimableDays", 0),
                Map.entry("pendingSettlementDays", 0), Map.entry("redDot", false), Map.entry("days", days));
        var month = Map.of("open", true, "cycleId", CYCLE_ID, "windowStartsAtMs", SERVER_TIME, "windowEndsAtMs", TRANSITION,
                "settlesAtMs", TRANSITION, "cooldownEndsAtMs", 0, "purchaseOpen", true, "passActive", true,
                "redDot", false, "products", List.of(product));
        return Map.of("serverId", SERVER, "roleId", ROLE, "serverTimeMs", SERVER_TIME,
                "nextTransitionAtMs", TRANSITION, "growth", growth, "month", month);
    }

    private static Map<String, Object> rewards(boolean choice) {
        return Map.of("schemaVersion", 1, "receiptId", RECEIPT_ID, "roleId", ROLE, "requestId", REQUEST_ID,
                "assetRevision", ASSET_REVISION, "mode", "POPUP",
                "items", choice ? List.of() : List.of(Map.of("itemId", 900002, "credited", 1800)),
                "heroes", choice ? List.of(Map.of("instanceId", HERO_ID, "templateId", 10405017,
                        "level", 1, "star", 5, "stage", 0)) : List.of());
    }
}
