/** 只导出隔离 H2 的四对英雄评论请求和回执，不记录登录信息；用同一组帧确认 TS 重编码可被 Java 无损读取。 */
package com.funsgamex.mxzg.comment;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.Frame;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;

final class HeroCommentSocketFrames {
    private static final List<String> NAMES = List.of("hero.comment.list", "hero.comment.likeHero",
            "hero.comment.post", "hero.comment.vote");

    /** 每次隔离库回归都会校验 oneof 编号，只有显式指定目录时才输出互通样本。 */
    static void sample(String name, byte[] request, byte[] response) throws IOException {
        var sent = Frame.parseFrom(request);
        var received = Frame.parseFrom(response);
        assertTrue(NAMES.contains(name));
        int field = 393 + 2 * NAMES.indexOf(name);
        assertEquals(name, sent.getName());
        assertEquals(name, received.getName());
        assertEquals(sent.getId(), received.getId());
        assertEquals(field, sent.getPayloadCase().getNumber());
        assertEquals(field + 1, received.getPayloadCase().getNumber());
        assertTrue(request.length <= GameProtocolCodec.FRAME_LIMIT);
        assertTrue(response.length <= GameProtocolCodec.FRAME_LIMIT);
        String directory = System.getenv("MXZG_HERO_COMMENT_FRAMES");
        if (directory != null && !directory.isBlank()) {
            var path = Files.createDirectories(Path.of(directory));
            Files.write(path.resolve(name + "-request.pb"), request);
            Files.write(path.resolve(name + "-response.pb"), response);
        }
    }

    /** TS 工具写完复编码帧后，显式按类名执行。逐项检查 Protobuf 字段存在性及业务反序列化值。 */
    @Test
    void tsRoundTrip() throws Exception {
        org.junit.jupiter.api.Assumptions.assumeTrue(System.getenv("MXZG_HERO_COMMENT_TS_FRAMES") != null);
        var original = Path.of(System.getenv("MXZG_HERO_COMMENT_FRAMES"));
        var regenerated = Path.of(System.getenv("MXZG_HERO_COMMENT_TS_FRAMES"));
        assertFalse(Files.isSameFile(original, regenerated));
        for (String name : NAMES) {
            for (String suffix : List.of("-request.pb", "-response.pb")) {
                String file = name + suffix;
                byte[] java = Files.readAllBytes(original.resolve(file));
                byte[] ts = Files.readAllBytes(regenerated.resolve(file));
                assertTrue(ts.length <= GameProtocolCodec.FRAME_LIMIT, file);
                assertArrayEquals(java, ts, file);
                assertEquals(Frame.parseFrom(java), Frame.parseFrom(ts), file);
                assertEquals(GameProtocolCodec.decode(java), GameProtocolCodec.decode(ts), file);
            }
        }
    }
}
