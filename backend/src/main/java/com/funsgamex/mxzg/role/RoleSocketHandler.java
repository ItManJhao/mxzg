/**
 * 角色 WebSocket 请求入口，处理命名、个人空间、装饰及新手赠礼，身份来自当前认证连接。
 */
package com.funsgamex.mxzg.role;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

@Component
public final class RoleSocketHandler implements GameMessageHandler {
    private static final Set<String> PROTOCOLS = Set.of(
            "role.name.random", "role.name.set", "role.image.list", "role.image.change",
            "role.titles.list", "role.name.rename", "role.decorations.list", "role.head.change",
            "role.border.change", "role.border.activate", "role.peerage.display", "role.welcome.claim",
            "role.setLanguage");

    private final RoleService roles;
    private final RoleProfileService profiles;
    private final WelcomeGiftService welcomeGifts;

    /** 注入本模块的事务及查询入口。 */
    public RoleSocketHandler(RoleService roles, RoleProfileService profiles, WelcomeGiftService welcomeGifts) {
        this.roles = roles;
        this.profiles = profiles;
        this.welcomeGifts = welcomeGifts;
    }

    @Override
    public Set<String> protocols() {
        return PROTOCOLS;
    }

    /** 按已登记协议处理当前鉴权角色的请求。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        return switch (protocol) {
            case "role.name.random" -> {
                fields(body, Set.of());
                yield Map.of("nickname", roles.randomName(context.token()));
            }
            case "role.name.set" -> {
                fields(body, Set.of("nickname"));
                roles.setName(context.token(), body.path("nickname").asString());
                yield Map.of();
            }
            case "role.setLanguage" -> {
                fields(body, Set.of("languageId"));
                var language = body.path("languageId");
                if (!language.isIntegralNumber() || !language.canConvertToInt()) {
                    throw rejected("ROLE_LANGUAGE_UNSUPPORTED");
                }
                yield roles.setLanguage(context.token(), language.asInt());
            }
            case "role.image.list", "role.image.change", "role.titles.list", "role.name.rename" ->
                    personalSpace(context, body, protocol);
            case "role.decorations.list", "role.head.change", "role.border.change",
                    "role.border.activate", "role.peerage.display" -> decorations(context, body, protocol);
            case "role.welcome.claim" -> {
                fields(body, Set.of());
                yield welcomeGifts.claim(context.token());
            }
            default -> throw rejected("UNKNOWN_MESSAGE");
        };
    }

    /** 解析个人空间的只读查询和变更请求，角色由已验证的会话决定。 */
    private Object personalSpace(GameSocketContext context, JsonNode body, String name) {
        return switch (name) {
            case "role.image.list" -> {
                fields(body, Set.of());
                yield Map.of("imageIds", profiles.images(context.token()));
            }
            case "role.titles.list" -> {
                fields(body, Set.of());
                yield Map.of("titles", profiles.titles(context.token()));
            }
            case "role.image.change" -> {
                fields(body, Set.of("imageId"));
                var image = body.path("imageId");
                if (!image.isIntegralNumber() || !image.canConvertToInt() || image.asInt() <= 0) {
                    throw rejected("ROLE_IMAGE_UNAVAILABLE");
                }
                profiles.changeImage(context.token(), image.asInt());
                yield Map.of();
            }
            case "role.name.rename" -> {
                fields(body, Set.of("nickname", "paymentType"));
                var payment = body.path("paymentType");
                if (!payment.isIntegralNumber() || !payment.canConvertToInt()) {
                    throw rejected("ROLE_RENAME_PAYMENT_INVALID");
                }
                profiles.rename(context.token(), body.path("nickname").asString(), payment.asInt());
                yield Map.of();
            }
            default -> throw rejected("UNKNOWN_MESSAGE");
        };
    }

    /** 查询或更新当前角色的装饰，并返回该角色最新的装饰资格。 */
    private Object decorations(GameSocketContext context, JsonNode body, String name) {
        switch (name) {
            case "role.decorations.list" -> fields(body, Set.of());
            case "role.peerage.display" -> {
                fields(body, Set.of("visible"));
                if (!body.path("visible").isBoolean()) {
                    throw rejected("INVALID_MESSAGE");
                }
                profiles.setPeerageVisibility(context.token(), body.path("visible").asBoolean());
            }
            case "role.head.change", "role.border.change", "role.border.activate" -> {
                fields(body, Set.of("id"));
                var id = body.path("id");
                if (!id.isIntegralNumber() || !id.canConvertToInt() || id.asInt() < 0) {
                    throw rejected("INVALID_MESSAGE");
                }
                switch (name) {
                    case "role.head.change" -> profiles.changeHead(context.token(), id.asInt());
                    case "role.border.change" -> profiles.changeBorder(context.token(), id.asInt());
                    default -> profiles.activateBorder(context.token(), id.asInt());
                }
            }
            default -> throw rejected("UNKNOWN_MESSAGE");
        }
        return profiles.decorations(context.token());
    }
}
