/** 天赋写协议仅接受英雄实例、槽号和领悟技能，扣费与返还由角色事务从配置计算。 */
package com.funsgamex.mxzg.talent;

import static com.funsgamex.mxzg.network.SocketFieldUtils.*;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class HeroTalentSocketHandler implements GameMessageHandler {
    private static final String LEARN = "hero.talent.learn";
    private static final String UPGRADE = "hero.talent.upgrade";
    private static final String FORGET = "hero.talent.forget";
    private final HeroTalentService service;

    HeroTalentSocketHandler(HeroTalentService service) {
        this.service = service;
    }

    @Override
    public Set<String> protocols() {
        return Set.of(LEARN, UPGRADE, FORGET);
    }

    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        fields(body, LEARN.equals(protocol) ? Set.of("requestId", "heroId", "slot", "skillType")
                : Set.of("requestId", "heroId", "slot"));
        String request = text(body, "requestId", UUID_PATTERN);
        String hero = text(body, "heroId", UUID_PATTERN);
        int slot = operationIndex(body, "slot", HeroTalentService.INVALID);
        return switch (protocol) {
            case LEARN -> service.learn(context.token(), request, hero, slot,
                    operationIndex(body, "skillType", HeroTalentService.INVALID));
            case UPGRADE -> service.upgrade(context.token(), request, hero, slot);
            case FORGET -> service.forget(context.token(), request, hero, slot);
            default -> throw rejected("PROTOCOL_UNKNOWN");
        };
    }
}
