/** 验证公会历史的空请求、可选语义参数和 Java／TypeScript 二进制互通。 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.network.GameProtocolCodec;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class GuildHistoryProtocolCodecTest {
    private static final String ID = "313b953e-8658-4cd3-aa6e-407682fc38be";
    private static final String NAME = "guild.history";

    @Test
    void emptyRequestAndHistoryEntriesRoundTripThroughTheEnvelope() throws Exception {
        var requestBytes = GameProtocolCodec.encode(Map.of(
                "version", 1, "kind", "request", "id", ID, "name", NAME, "body", Map.of()));
        var request = GameProtocolCodec.decode(requestBytes);
        assertEquals(NAME, request.path("name").asString());
        assertEquals(ID, request.path("id").asString());
        assertTrue(request.path("body").isObject());
        assertEquals(0, request.path("body").size());
        assertEquals(5, request.size());

        var reply = GameProtocolCodec.encode(Map.of("version", 1, "kind", "response", "id", ID,
                "name", NAME, "ok", true, "body", Map.of("entries", List.of(
                        Map.of("seq", 4_294_967_298L, "eventKind", "DONATE", "occurredAtSeconds", 1_797_000_000L,
                                "actorName", "紋章の旅人", "actorPosition", 0, "referenceId", 2),
                        Map.of("seq", 4_294_967_297L, "eventKind", "APPROVE_JOIN", "occurredAtSeconds", 1_796_999_999L,
                                "actorName", "会长", "actorPosition", 2, "targetName", "星の騎士")))));
        var decoded = GameProtocolCodec.decode(reply);
        assertEquals(NAME, decoded.path("name").asString());
        assertTrue(decoded.path("ok").asBoolean());
        assertEquals(6, decoded.size());
        var entries = decoded.path("body").path("entries");
        assertEquals(2, entries.size());
        assertEquals(4_294_967_298L, entries.get(0).path("seq").asLong());
        assertEquals("DONATE", entries.get(0).path("eventKind").asString());
        assertEquals("紋章の旅人", entries.get(0).path("actorName").asString());
        assertTrue(entries.get(0).has("actorPosition"));
        assertEquals(0, entries.get(0).path("actorPosition").asInt());
        assertEquals(2, entries.get(0).path("referenceId").asInt());
        assertFalse(entries.get(0).has("targetName"));
        assertEquals(1_796_999_999L, entries.get(1).path("occurredAtSeconds").asLong());
        assertEquals("星の騎士", entries.get(1).path("targetName").asString());
        assertFalse(entries.get(1).has("referenceId"));

        var tsRequest = System.getenv("MXZG_GUILD_HISTORY_TS_REQUEST");
        if (tsRequest != null) {
            assertEquals(request, GameProtocolCodec.decode(Files.readAllBytes(Path.of(tsRequest))));
            System.out.println("Guild history TypeScript request decoded by Java");
        }
        var javaReply = System.getenv("MXZG_GUILD_HISTORY_JAVA_REPLY");
        if (javaReply != null) {
            Files.write(Path.of(javaReply), reply);
        }
    }
}
