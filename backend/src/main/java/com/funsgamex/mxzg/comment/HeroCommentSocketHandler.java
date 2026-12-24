/** 英雄评论本服四协议。仅从会话读取身份和区服，内部审计方法不对外注册。 */
package com.funsgamex.mxzg.comment;

import static com.funsgamex.mxzg.network.SocketFieldUtils.*;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
final class HeroCommentSocketHandler implements GameMessageHandler {
    private final HeroCommentService service;

    HeroCommentSocketHandler(HeroCommentService service) {
        this.service = service;
    }

    /** 查询、点赞、发评和投票沿用认证通道。 */
    @Override
    public Set<String> protocols() {
        return Set.of("hero.comment.list", "hero.comment.likeHero", "hero.comment.post", "hero.comment.vote");
    }

    /** 保留发评原文供服务层清洗，投票值不能通过数值或字符串隐式转换。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        var allowed = switch (protocol) {
            case "hero.comment.list" -> Set.of("templateId");
            case "hero.comment.likeHero" -> Set.of("requestId", "templateId");
            case "hero.comment.post" -> Set.of("requestId", "templateId", "content");
            case "hero.comment.vote" -> Set.of("requestId", "templateId", "commentId", "vote");
            default -> throw rejected("PROTOCOL_UNKNOWN");
        };
        fields(body, allowed);
        int template = operationIndex(body, "templateId", "HERO_COMMENT_TEMPLATE");
        if (protocol.equals("hero.comment.list")) {
            return service.list(context.token(), template);
        }
        String request = text(body, "requestId", UUID_PATTERN);
        return switch (protocol) {
            case "hero.comment.likeHero" -> service.likeHero(context.token(), request, template);
            case "hero.comment.post" -> {
                if (!body.path("content").isString()) {
                    throw rejected("HERO_COMMENT_EMPTY");
                }
                yield service.post(context.token(), request, template, body.path("content").asString());
            }
            case "hero.comment.vote" -> {
                var vote = body.path("vote");
                if (!vote.isIntegralNumber() || !vote.canConvertToInt()) {
                    throw rejected("HERO_COMMENT_VOTE_INVALID");
                }
                yield service.vote(context.token(), request, template, text(body, "commentId", "[0-9_]{1,32}"),
                        vote.asInt());
            }
            default -> throw rejected("PROTOCOL_UNKNOWN");
        };
    }
}
