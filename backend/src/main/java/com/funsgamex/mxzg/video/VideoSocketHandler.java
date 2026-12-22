/** 本服录像馆与分享的认证入口。登录身份取自当前连接，权限和写操作回执由 VideoService 管理。 */
package com.funsgamex.mxzg.video;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationIndex;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
final class VideoSocketHandler implements GameMessageHandler {
    private static final String ID = "\\S{1,36}";
    private final VideoService video;

    VideoSocketHandler(VideoService video) {
        this.video = video;
    }

    @Override
    public Set<String> protocols() {
        return Set.of("video.hall", "video.personal", "video.replay", "hero.share.detail",
                "video.keep", "video.unkeep", "video.share", "hero.share");
    }

    /** 四项查询只接受入口参数，四项写操作另带独立的持久请求号。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        String token = context.token();
        return switch (protocol) {
            case "video.hall" -> {
                fields(body, Set.of("videoType"));
                yield video.hall(token, operationIndex(body, "videoType", "VIDEO_TYPE_UNAVAILABLE"));
            }
            case "video.personal" -> {
                fields(body, Set.of("kind"));
                yield video.personal(token, operationIndex(body, "kind", "VIDEO_KIND_INVALID"));
            }
            case "video.replay" -> replay(token, body);
            case "hero.share.detail" -> {
                fields(body, Set.of("shareId"));
                yield video.heroDetail(token, text(body, "shareId", ID));
            }
            case "video.keep", "video.unkeep" -> {
                fields(body, Set.of("requestId", "entryId"));
                String requestId = text(body, "requestId", UUID_PATTERN);
                String entryId = text(body, "entryId", ID);
                yield protocol.equals("video.keep") ? video.keep(token, requestId, entryId)
                        : video.unkeep(token, requestId, entryId);
            }
            case "video.share" -> {
                fields(body, Set.of("requestId", "entryId", "channel"));
                yield video.shareVideo(token, text(body, "requestId", UUID_PATTERN), text(body, "entryId", ID),
                        operationIndex(body, "channel", "SHARE_CHANNEL_INVALID"));
            }
            case "hero.share" -> {
                fields(body, Set.of("requestId", "heroId", "channel"));
                yield video.shareHero(token, text(body, "requestId", UUID_PATTERN), text(body, "heroId", ID),
                        operationIndex(body, "channel", "SHARE_CHANNEL_INVALID"));
            }
            default -> throw rejected("UNKNOWN_MESSAGE");
        };
    }

    /** 两个入口互斥。战报按原协议描述符展开，避免把生成类内部字段卷入回包。 */
    private Object replay(String token, JsonNode body) {
        fields(body, Set.of("entryId", "shareId"));
        if (body.has("entryId") == body.has("shareId")) {
            throw rejected("VIDEO_SOURCE_INVALID");
        }
        var result = video.replay(token, body.has("entryId") ? text(body, "entryId", ID) : null,
                body.has("shareId") ? text(body, "shareId", ID) : null);
        return Map.of("roleId", result.roleId(), "summary", result.summary(),
                "battleReport", GameProtocolCodec.tree(result.battleReport()));
    }

    /** 整帧超限时保留连接，禁止拆包、截断战报或重试同一条超限记录。 */
    @Override
    public RuntimeException responseRejected(String protocol, IllegalArgumentException error) {
        if ("video.replay".equals(protocol) && error instanceof GameProtocolCodec.FrameTooLargeException) {
            return new SocketRejectedException("VIDEO_REPORT_TOO_LARGE", "战报过大，无法播放", false);
        }
        return error;
    }
}
