/** 验证铁匠铺升阶四种载荷经过 Java Protobuf 信封投影，不泄漏原 oneof 字段。 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.network.GameProtocolCodec;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

class SmithUpgradeProtocolCodecTest {
    private static final String ID = "de4d162e-9afb-4af1-a5fd-53f0b234dc11";
    private static final String MATERIAL = "c559d70a-ff87-4b96-9922-4bbeaa11a2bd";

    @Test
    void spiritAndGodEquipmentRoundTripThroughTheServerEnvelope() throws Exception {
        var spirit = "smith.spirit.combine";
        verify(spirit, "request", Map.of("requestId", ID, "baseInstanceId", ID,
                "materialInstanceIds", List.of(MATERIAL), "expectedBaseItemId", 2000003));
        verify(spirit, "response", Map.of("requestId", ID, "roleId", ID, "assetRevision", 3L,
                "result", Map.of("instanceId", ID, "itemId", 2000004, "abilityId", 1, "skills", List.of(
                        Map.of("sort", 1, "skillId", 150010001, "level", 3))),
                "spent", List.of(Map.of("itemId", 900001, "quantity", 400000L)), "refunded", List.of()));
        var god = "smith.god-equipment.upgrade";
        verify(god, "request", Map.of("requestId", ID, "materialInstanceIds", List.of(MATERIAL),
                "inheritances", List.of(Map.of("sourceInstanceId", MATERIAL, "position", 1))));
        verify(god, "response", Map.of("requestId", ID, "roleId", ID, "assetRevision", 4L,
                "result", Map.of("instanceId", ID, "templateId", 1050101, "slot", 1, "star", 2, "quality", 2,
                        "modifiers", List.of(), "attributes", List.of(Map.of("type", 220, "value", 464L))),
                "spent", List.of(Map.of("itemId", 901813, "quantity", 1L))));
    }

    /** 实际入口只接受这些信封字段，业务载荷必须完整收在 body 中。 */
    private static void verify(String name, String kind, Map<String, Object> body) throws Exception {
        var frame = new HashMap<String, Object>(Map.of("version", 1, "kind", kind, "id", ID, "name", name,
                "body", body));
        var expected = new HashSet<>(Set.of("version", "kind", "id", "name", "body"));
        if ("response".equals(kind)) {
            frame.put("ok", true);
            expected.add("ok");
        }
        var decoded = GameProtocolCodec.decode(GameProtocolCodec.encode(frame));
        assertEquals(expected, new HashSet<>(decoded.propertyNames()));
        assertEquals(ID, decoded.path("body").path("requestId").asString());
        assertTrue(decoded.path("body").isObject());
    }
}
