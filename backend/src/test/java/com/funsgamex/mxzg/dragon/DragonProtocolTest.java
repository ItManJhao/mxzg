/** 以真实养成状态和支付外的业务回执核对圣龙 403–414 号信封，显式指定目录时与 TS 逐字节互证。 */
package com.funsgamex.mxzg.dragon;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.Frame;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

final class DragonProtocolTest {
    private static final String ID = "5f87994b-62bc-460d-8edb-211f9ecfc0fa";
    private static final List<Integer> RELICS = List.of(2011001, 0, 2013011, 0);
    private static final DragonService.State STATE = new DragonService.State("dragon-role", 4_294_967_299L,
            true, 1_800_000_000, 65, 4, 3, 14, RELICS,
            List.of(new DragonData.Slot(2, 902023, 1_799_999_900, 0, 2_400_000)),
            List.of(1, 0, 9), List.of(2011001, 2013011), false, 1_800_000_000,
            12, 12, 1_800_000, 1_800_028_800, 4_294_967_297L, 123456);

    /** 只读使用 Empty 16 号和状态 403 号，十写按请求号排列，共用回执 414 号。 */
    @Test
    void elevenRequestAndResponsePairs() throws IOException {
        pair("dragon.status", 16, Map.of());
        pair("dragon.shop.buy", 404, Map.of("requestId", ID, "count", 12));
        pair("dragon.level.up", 405, Map.of("requestId", ID, "expectedLevelIndex", 64));
        pair("dragon.room.upgrade", 406, Map.of("requestId", ID, "expectedRoomLevel", 2,
                "heroIds", List.of("6916586c-03d7-4d5e-abb8-9dbdb6a8dfff", "cd405098-7cd3-440e-9623-dde361bf3002")));
        pair("dragon.identify.start", 407, Map.of("requestId", ID, "slot", 2, "remainsId", 902023));
        pair("dragon.identify.speed", 408, Map.of("requestId", ID, "slot", 2, "itemId", 902011,
                "count", 3, "autoBuy", false, "expectedCostDiamonds", 0));
        pair("dragon.identify.finish", 409, Map.of("requestId", ID));
        pair("dragon.relic.equip", 410, Map.of("requestId", ID, "slot", 1, "relicId", 0));
        pair("dragon.relic.swap", 411, Map.of("requestId", ID, "relicIds", RELICS));
        pair("dragon.relic.upgrade", 412, Map.of("requestId", ID, "slot", 0, "relicId", 2011003));
        pair("dragon.relic.dismantle", 413, Map.of("requestId", ID, "relicId", 2011004, "count", 3));
    }

    private static void pair(String name, int field, Map<String, Object> body) throws IOException {
        var request = GameProtocolCodec.encode(Map.of("version", 1, "kind", "request", "name", name,
                "id", ID, "connectionId", "a", "body", body));
        var receipt = new DragonService.Receipt(STATE.roleId(), ID, "receipt", name, STATE.assetRevision(),
                STATE, 0, List.of(new Reward(902001, 45)));
        var response = GameProtocolCodec.encode(Map.of("version", 1, "kind", "response", "name", name,
                "id", ID, "connectionId", "a", "ok", true, "body", field == 16 ? STATE : receipt));
        check(request, name, "request", field);
        check(response, name, "response", field == 16 ? 403 : 414);
    }

    /** 先核对真实编解码和 oneof 编号，再读取 TS 独立编码的对应帧。 */
    private static void check(byte[] bytes, String name, String kind, int field) throws IOException {
        var frame = Frame.parseFrom(bytes);
        assertEquals(name, frame.getName());
        assertEquals(kind, frame.getKind());
        assertEquals(field, frame.getPayloadCase().getNumber());
        assertTrue(bytes.length <= GameProtocolCodec.FRAME_LIMIT);
        var decoded = GameProtocolCodec.decode(bytes);
        assertArrayEquals(bytes, GameProtocolCodec.encode(decoded));
        if (kind.equals("request") && field != 16) {
            assertEquals(name, DragonSocketHandler.parse(name, decoded.path("body")).operation());
        }
        String file = name + "-" + kind + ".pb";
        String source = System.getenv("MXZG_DRAGON_FRAMES");
        String target = System.getenv("MXZG_DRAGON_TS_FRAMES");
        if (target != null) {
            if (source != null) {
                assertFalse(Files.isSameFile(Path.of(source), Path.of(target)));
            }
            byte[] ts = Files.readAllBytes(Path.of(target, file));
            assertArrayEquals(bytes, ts, file);
            assertEquals(frame, Frame.parseFrom(ts), file);
            assertEquals(decoded, GameProtocolCodec.decode(ts), file);
        } else if (source != null) {
            Files.write(Files.createDirectories(Path.of(source)).resolve(file), bytes);
        }
    }
}
