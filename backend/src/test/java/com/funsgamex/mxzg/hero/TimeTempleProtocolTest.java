/** 核对时光神殿 415–419 号信封，显式指定目录时与 TS 逐字节互证。 */
package com.funsgamex.mxzg.hero;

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

final class TimeTempleProtocolTest {
    private static final String ID = "5f87994b-62bc-460d-8edb-211f9ecfc0fa";
    private static final long REVISION = 4_294_967_299L;
    private static final String HERO = "9007199254740993";
    private static final List<String> MATERIAL = List.of("a", "b", "c", "d", "e");
    private static final List<Reward> REWARDS = List.of(new Reward(901809, 1), new Reward(900001, 50219556));

    /** 包括默认值、字符串实例 ID、超过 32 位的版本、两种共用写请求及对应回执。 */
    @Test
    void fourRequestAndResponsePairs() throws IOException {
        pair("timeTemple.overview", 16, Map.of(), 415, Map.of("roleId", "role", "assetRevision", REVISION,
                "sources", List.of(Map.of("heroId", HERO, "switchBlock", "", "rollbackBlock", "")),
                "materialIds", MATERIAL));
        pair("timeTemple.rollback.preview", 416, Map.of("heroId", HERO), 417, Map.of("roleId", "role",
                "assetRevision", REVISION, "heroId", HERO, "level", 200, "watchCost", 10, "rewards", REWARDS));
        for (boolean swap : List.of(false, true)) {
            String name = swap ? "timeTemple.switch" : "timeTemple.rollback";
            pair(name, 418, Map.of("requestId", ID, "heroId", HERO, "expectedTemplateId", 10105007,
                    "expectedStar", 10, "expectedEvolutionLevel", 0, "expectedLevel", 250,
                    "targetTemplateId", swap ? 10105008 : 0, "materialIds", swap ? MATERIAL : List.of(),
                    "expectedWatchCost", 10), 419, Map.of("roleId", "role", "assetRevision", REVISION,
                    "requestId", ID, "operation", name, "heroId", HERO, "templateId", swap ? 10105008 : 10105007,
                    "star", swap ? 10 : 9, "level", swap ? 250 : 200, "watchCost", 10,
                    "rewards", swap ? List.of() : REWARDS));
        }
    }

    private static void pair(String name, int field, Map<String, Object> body, int reply,
                             Map<String, Object> receipt) throws IOException {
        var request = GameProtocolCodec.encode(Map.of("version", 1, "kind", "request", "name", name,
                "id", ID, "connectionId", "a", "body", body));
        var response = GameProtocolCodec.encode(Map.of("version", 1, "kind", "response", "name", name,
                "id", ID, "connectionId", "a", "ok", true, "body", receipt));
        check(request, name, "request", field);
        check(response, name, "response", reply);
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
        String file = name + "-" + kind + ".pb";
        String source = System.getenv("MXZG_TIME_TEMPLE_FRAMES");
        String target = System.getenv("MXZG_TIME_TEMPLE_TS_FRAMES");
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
