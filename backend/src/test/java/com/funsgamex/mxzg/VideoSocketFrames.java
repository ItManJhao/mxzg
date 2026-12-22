/** 保存隔离测试的录像与分享二进制样本，供 TS 对同一批真实游戏信封做回环和战报校验。 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.Frame;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

final class VideoSocketFrames {
    /** 显式指定本类运行，在 TS 重新编码后逐帧检查原生 Protobuf 与后端协议投影。 */
    @Test
    void tsRoundTrip() throws Exception {
        var original = Path.of(System.getenv("MXZG_VIDEO_FRAMES"));
        var regenerated = Path.of(System.getenv("MXZG_VIDEO_TS_FRAMES"));
        for (String label : List.of("video.hall", "video.personal", "video.replay", "video.replay-plunder",
                "hero.share.detail", "chat.history", "video.keep", "video.unkeep", "video.share", "hero.share",
                "video.keep-conflict", "video.unkeep-conflict", "video.share-conflict", "hero.share-conflict")) {
            for (String suffix : List.of("-request.pb", "-response.pb")) {
                String file = label + suffix;
                byte[] java = Files.readAllBytes(original.resolve(file));
                byte[] ts = Files.readAllBytes(regenerated.resolve(file));
                assertTrue(ts.length <= GameProtocolCodec.FRAME_LIMIT, file);
                assertEquals(Frame.parseFrom(java), Frame.parseFrom(ts), file);
                assertEquals(GameProtocolCodec.decode(java), GameProtocolCodec.decode(ts), file);
            }
        }
    }

    /** 仅选取本单的业务请求与响应，不落鉴权帧。无导出目录时仍检查真实包长。 */
    static void sample(String label, byte[] request, byte[] response) throws IOException {
        var sent = Frame.parseFrom(request);
        var received = Frame.parseFrom(response);
        assertTrue(Set.of("video.hall", "video.personal", "video.replay", "video.keep", "video.unkeep",
                "video.share", "hero.share", "hero.share.detail", "chat.history").contains(sent.getName()));
        assertEquals(sent.getName(), received.getName());
        assertEquals(sent.getId(), received.getId());
        assertTrue(response.length <= GameProtocolCodec.FRAME_LIMIT);
        String directory = System.getenv("MXZG_VIDEO_FRAMES");
        if (directory != null && !directory.isBlank()) {
            var path = Files.createDirectories(Path.of(directory));
            Files.write(path.resolve(label + "-request.pb"), request);
            Files.write(path.resolve(label + "-response.pb"), response);
        }
    }
}
