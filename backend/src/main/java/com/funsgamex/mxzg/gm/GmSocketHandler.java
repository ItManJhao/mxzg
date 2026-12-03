/**
 * 本机 GM WebSocket 请求入口，沿用 GM 服务的启用条件和当前连接角色的身份。
 */
package com.funsgamex.mxzg.gm;

import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.time.GameClock;
import java.util.ArrayList;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

@Component
@Profile("local & !production")
public final class GmSocketHandler implements GameMessageHandler {
    private static final Set<String> PROTOCOLS = Set.of(
            "gm.status", "gm.grant", "gm.level.set", "gm.chapter.set",
            "gm.time.get", "gm.time.set", "gm.mail.template", "battle.preview");

    private final GmService gm;
    private final GameClock clock;
    private final HeroLineupBattleService battles;

    /** 注入本模块的事务及查询入口。 */
    public GmSocketHandler(GmService gm, GameClock clock, HeroLineupBattleService battles) {
        this.gm = gm;
        this.clock = clock;
        this.battles = battles;
    }

    @Override
    public Set<String> protocols() {
        return PROTOCOLS;
    }

    /** 未知 GM 命令仍经过 GM 开关，以保持旧客户端收到的错误码。 */
    @Override
    public String fallbackProtocolPrefix() {
        return "gm.";
    }

    /** 设置角色状态或开发实例游戏时间。仅开关查询在 GM 关闭时可调用。 */
    @Override
    public Object handle(GameSocketContext context, String name, JsonNode body) {
        if (name.equals("gm.status")) {
            fields(body, Set.of());
            return Map.of("enabled", gm.enabled());
        }
        if (!gm.enabled()) {
            throw rejected("GM_DISABLED");
        }
        return switch (name) {
            case "battle.preview" -> previewBattle(context, body);
            case "gm.mail.template" -> {
                fields(body, Set.of("requestId"));
                yield gm.deliverTemplateMail(context.token(), text(body, "requestId", UUID_PATTERN));
            }
            case "gm.grant" -> {
                fields(body, Set.of("requestId", "kind", "configId", "quantity"));
                if (!body.path("configId").canConvertToInt() || !body.path("quantity").canConvertToInt()) {
                    throw rejected("GM_INVALID");
                }
                yield gm.grant(context.token(), text(body, "requestId", UUID_PATTERN),
                    text(body, "kind", "hero|item"), body.path("configId").asInt(), body.path("quantity").asInt());
            }
            case "gm.level.set", "gm.chapter.set" -> {
                boolean roleLevel = name.equals("gm.level.set");
                String key = roleLevel ? "level" : "mission";
                fields(body, Set.of("requestId", key));
                var value = body.path(key);
                if (!value.canConvertToInt()) {
                    throw rejected(roleLevel ? "GM_INVALID_LEVEL" : "GM_INVALID_CHAPTER");
                }
                String requestId = text(body, "requestId", UUID_PATTERN);
                var result = roleLevel ? gm.setRoleLevel(context.token(), requestId, value.asInt())
                    : gm.setChapter(context.token(), requestId, value.asInt());
                yield Map.of("requestId", result.requestId(), key, result.value());
            }
            case "gm.time.get" -> {
                fields(body, Set.of());
                yield clock.read();
            }
            case "gm.time.set" -> {
                fields(body, Set.of("unixSeconds"));
                var value = body.path("unixSeconds");
                if (!value.canConvertToLong()) {
                    throw rejected("GM_INVALID_TIME");
                }
                GameClock.Reading reading;
                try {
                    long seconds = value.asLong();
                    reading = seconds == 0 ? clock.reset() : clock.setEpochSeconds(seconds);
                } catch (IllegalArgumentException error) {
                    throw rejected("GM_INVALID_TIME");
                }
                yield reading;
            }
            default -> throw rejected("UNKNOWN_MESSAGE");
        };
    }

    /** 预览指定主线关卡实战，只读取当前角色的真实阵容。 */
    private Object previewBattle(GameSocketContext context, JsonNode body) {
        fields(body, Set.of("mission"));
        if (!body.path("mission").isIntegralNumber() || !body.path("mission").canConvertToInt()
                || body.path("mission").asInt() < 1) {
            throw rejected("BATTLE_INVALID");
        }
        int mission = body.path("mission").asInt();
        HeroLineupBattleService.Preview result;
        try {
            result = battles.preview(context.token(), mission,
                    rate -> ThreadLocalRandom.current().nextDouble() < rate);
        } catch (IllegalArgumentException error) {
            throw rejected(error.getMessage().contains("非空") ? "BATTLE_EMPTY" : "BATTLE_UNSUPPORTED");
        }
        var pending = new ArrayList<>(result.pending());
        pending.add("random_probability_pending_review");
        return Map.of("mission", mission, "assetRevision", result.assetRevision(),
                "lineupVersion", result.lineupVersion(), "formationId", result.formationId(), "pending", pending,
                "replay", GameProtocolCodec.tree(HeroBattleReplayProtocolUtils.encode(result.battle())));
    }
}
