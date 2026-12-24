/** 用隔离 H2 和真实消息处理器跑四对英雄评论帧，核对字段编号及 TS 回读字节。 */
package com.funsgamex.mxzg.comment;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import tools.jackson.databind.JsonNode;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:hero_comment_wire;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class HeroCommentWireTest {
    private static final int TEMPLATE = 10405008;
    private static final List<String> NAMES = List.of("hero.comment.list", "hero.comment.likeHero",
            "hero.comment.post", "hero.comment.vote");

    @Autowired private DevelopmentLoginService login;
    @Autowired private HeroCommentSocketHandler handler;
    @Autowired private JdbcTemplate jdbc;

    /** 读取带投票和本人标记的最终列表，不向外写出会话令牌。 */
    @Test
    void exercisesAllFourPayloadPairs() throws Exception {
        var author = player();
        var voter = player();
        var like = call(author, 1, Map.of("templateId", TEMPLATE, "requestId", id()));
        assertTrue(like.path("heroLiked").asBoolean());
        var post = call(author, 2, Map.of("templateId", TEMPLATE, "requestId", id(), "content", "强力守护！頼れる仲間"));
        String comment = post.path("commentId").asString();
        assertEquals(author.role(), post.path("state").path("roleId").asString());
        var vote = call(voter, 3, Map.of("templateId", TEMPLATE, "requestId", id(), "commentId", comment, "vote", 2));
        assertEquals(1, vote.path("dislikes").asInt());
        var list = call(voter, 0, Map.of("templateId", TEMPLATE));
        var entry = list.path("entries").get(0);
        assertEquals(2, entry.path("myVote").asInt());
        assertEquals(comment, entry.path("commentId").asString());
        assertEquals(author.role(), entry.path("authorRoleId").asString());
        assertFalse(list.path("heroLiked").asBoolean());
        assertEquals(1, list.path("heroLikeCount").asLong());
    }

    private Player player() {
        var loginResult = login.login("hc_" + id().substring(0, 14));
        String role = loginResult.role().id();
        jdbc.update("UPDATE game_role SET role_level=25 WHERE id=?", role);
        return new Player(role, "Bearer " + loginResult.session().accessToken());
    }

    private record Player(String role, String token) {}

    private String id() {
        return UUID.randomUUID().toString();
    }

    /** 帧内请求号和写操作的持久请求号故意不同，重连只保留后者。 */
    private JsonNode call(Player player, int index, Map<String, Object> payload) throws Exception {
        String request = id();
        String connection = id();
        String name = NAMES.get(index);
        var bytes = GameProtocolCodec.encode(Map.of("version", 1, "kind", "request", "name", name,
                "id", request, "connectionId", connection, "body", payload));
        var ctx = new GameSocketContext(player.token(), player.role(), "local-1", connection, request, null);
        var body = handler.handle(ctx, name, GameProtocolCodec.decode(bytes).path("body"));
        var result = GameProtocolCodec.encode(Map.of("version", 1, "kind", "response", "name", name,
                "id", request, "connectionId", connection, "ok", true, "body", body));
        var response = GameProtocolCodec.decode(result).path("body");
        assertEquals(player.role(), response.path("roleId").asString());
        if (index != 0) {
            assertEquals(payload.get("requestId"), response.path("requestId").asString());
        }
        HeroCommentSocketFrames.sample(name, bytes, result);
        return response;
    }
}
