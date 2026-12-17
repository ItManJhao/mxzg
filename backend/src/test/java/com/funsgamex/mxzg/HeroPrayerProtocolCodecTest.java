/** 召唤祈愿双向二进制契约。用真实业务 DTO 编码回帧，并可与客户端游戏协议检查交换文件。 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.hero.HeroPrayerService;
import com.funsgamex.mxzg.hero.HeroSummonService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.spirit.SpiritInventoryService;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class HeroPrayerProtocolCodecTest {
    private static final String ROLE = "hero-prayer-role";
    private static final String QUERY_ID = "70000000-3333-4333-8333-333333333324";
    private static final String DRAW_ID = "70000000-3333-4333-8333-333333333322";
    private static final String RECEIPT_ID = "70000000-3333-4333-8333-333333333323";
    private static final String STATUS = "hero.prayer.status";
    private static final String DRAW = "hero.prayer.draw";
    private static final String WIRE = System.getenv("MXZG_HERO_PRAYER_WIRE");

    @Test
    void decodedRequestsUseDistinctPayloads() throws Exception {
        var query = GameProtocolCodec.encode(Map.of("version", 1, "kind", "request", "name", STATUS,
                "id", QUERY_ID, "body", Map.of()));
        var draw = GameProtocolCodec.encode(Map.of("version", 1, "kind", "request", "name", DRAW,
                "id", DRAW_ID, "body", Map.of("requestId", DRAW_ID, "element", 2)));
        assertTrue(GameProtocol.Frame.parseFrom(query).hasEmpty());
        var frame = GameProtocol.Frame.parseFrom(draw);
        assertEquals(322, frame.getPayloadCase().getNumber());
        assertEquals(2, GameProtocolCodec.decode(draw).path("body").path("element").asInt());
        var wrong = frame.toBuilder().setName(STATUS).build();
        assertThrows(IllegalArgumentException.class, () -> GameProtocolCodec.decode(wrong.toByteArray()));
        if (WIRE != null) {
            assertEquals(GameProtocolCodec.decode(query), readRequest(STATUS));
            assertEquals(GameProtocolCodec.decode(draw), readRequest(DRAW));
            System.out.println("PASS TS -> Java hero.prayer.status, hero.prayer.draw");
        }
    }

    @Test
    void responsesKeepExpiryAndActualFragmentCredit() throws Exception {
        long ends = 1_799_856_000L;
        var status = reply(STATUS, QUERY_ID, new HeroPrayerService.Status(ROLE, 1_797_264_000L, true,
                ends, 45, 30, 30, "hero_prayer_30d", 3000, "CNY", false));
        var actual = new RewardGrantResult(ROLE,
                List.of(new RewardGrantResult.Outcome(20204013, 50, 50, 0, RewardGrantResult.Reduction.NONE)),
                new RoleRepository.CurrencyCredit(0, 0, 0, 0),
                List.of(new InventoryService.Credit(20204013, "9007199254740993", 0, 50, 50)),
                List.of(), List.of(), List.of(), List.of(), new SpiritInventoryService.State(1, List.of()), List.of());
        var state = new HeroSummonService.State(1, false, 0, 0L, false, 3000L, 1000, ends);
        var draw = reply(DRAW, DRAW_ID, new HeroPrayerService.Receipt(
                DRAW_ID, RECEIPT_ID, ROLE, 2, 4_294_967_298L, actual, state));
        assertEquals(324, GameProtocol.Frame.parseFrom(status).getPayloadCase().getNumber());
        assertEquals(323, GameProtocol.Frame.parseFrom(draw).getPayloadCase().getNumber());
        assertEquals(ends, GameProtocolCodec.decode(status).path("body").path("endsAtSeconds").asLong());
        var receipt = GameProtocolCodec.decode(draw).path("body");
        assertEquals(ends, receipt.path("state").path("prayerEndsAtSeconds").asLong());
        assertEquals(4_294_967_298L, receipt.path("assetRevision").asLong());
        assertEquals(ROLE, receipt.path("actual").path("roleId").asString());
        assertEquals(50, receipt.path("actual").path("stacks").get(0).path("quantity").asLong());
        if (WIRE != null) {
            Files.write(Path.of(WIRE, STATUS + ".pb"), status);
            Files.write(Path.of(WIRE, DRAW + ".pb"), draw);
        }
    }

    private static JsonNode readRequest(String name) throws IOException {
        return GameProtocolCodec.decode(Files.readAllBytes(Path.of(WIRE, name + ".request.pb")));
    }

    private static byte[] reply(String name, String id, Object body) {
        return GameProtocolCodec.encode(Map.of("version", 1, "kind", "response", "name", name,
                "id", id, "ok", true, "body", body));
    }
}
