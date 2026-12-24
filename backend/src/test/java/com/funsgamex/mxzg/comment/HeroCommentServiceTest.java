/** 英雄评论独立 H2 回归。验证本服模板隔离、治理、并发和三种写请求的冻结回执。 */
package com.funsgamex.mxzg.comment;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.comment.HeroCommentService.Entry;
import com.funsgamex.mxzg.time.GameClock;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:hero_comment;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class HeroCommentServiceTest {
    @Autowired private HeroCommentService comments;
    @Autowired private HeroCommentRules rules;
    @Autowired private DevelopmentLoginService login;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private GameClock clock;

    private record Player(String id, String token) {}

    @AfterEach
    void restoreClock() {
        clock.reset();
    }

    /** 读写不同级别。模板必须在图鉴内，角色不必持有对应实例。 */
    @Test
    void checksBothLevelsAndCollectibleTemplates() {
        int t = 10105006;
        var p = player("local-1", 17);
        reject("HERO_COMMENT_READ_LOCKED", () -> comments.list(p.token(), t));
        for (int level : List.of(18, 22)) {
            setLevel(p.id(), level);
            var state = comments.list(p.token(), t);
            assertEquals(18, state.requiredReadLevel());
            assertEquals(23, state.requiredWriteLevel());
            assertEquals(2, state.maxPostCount());
            assertTrue(state.entries().isEmpty());
            reject("HERO_COMMENT_WRITE_LOCKED", () -> comments.likeHero(p.token(), id(), t));
            reject("HERO_COMMENT_WRITE_LOCKED", () -> comments.post(p.token(), id(), t, "好"));
            reject("HERO_COMMENT_WRITE_LOCKED", () -> comments.vote(p.token(), id(), t, "123", 1));
        }
        setLevel(p.id(), 23);
        for (int template : List.of(0, 10701001, 99999999)) {
            reject("HERO_COMMENT_TEMPLATE", () -> comments.list(p.token(), template));
            reject("HERO_COMMENT_TEMPLATE", () -> comments.likeHero(p.token(), id(), template));
            reject("HERO_COMMENT_TEMPLATE", () -> comments.post(p.token(), id(), template, "好"));
            reject("HERO_COMMENT_TEMPLATE", () -> comments.vote(p.token(), id(), template, "123", 2));
        }
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM game_hero WHERE role_id=? AND template_id=?",
                Integer.class, p.id(), t));
        assertTrue(comments.likeHero(p.token(), id(), t).heroLiked());
        var post = comments.post(p.token(), id(), t, "守護者");
        assertEquals(1, comments.vote(p.token(), id(), t, post.commentId(), 1).likes());
    }

    /** 中日文、Latin-1 与补充平面字符按码点计，换行不能绕过敏感词。 */
    @Test
    void checksDisplayLengthCleaningAndWordList() {
        int t = 10105007;
        var p = player("local-1", 25);
        for (String unit : List.of("X", "é", "火", "カ", "🌙")) {
            int count = unit.charAt(0) <= 255 ? 100 : 50;
            String accepted = unit.repeat(count);
            assertEquals(accepted, rules.normalize(accepted));
            reject("HERO_COMMENT_TOO_LONG", () -> comments.post(p.token(), id(), t, accepted + unit));
        }
        for (String blank : List.of("", "\r\t\n　", " \u00a0\ufeff ", "\u200b \u200d")) {
            reject("HERO_COMMENT_EMPTY", () -> comments.post(p.token(), id(), t, blank));
        }
        reject("HERO_COMMENT_SENSITIVE", () -> comments.post(p.token(), id(), t, "毛\r\n泽东" + "x".repeat(101)));
        reject("HERO_COMMENT_SENSITIVE", () -> comments.post(p.token(), id(), t, "朱德"));
        assertEquals(0, comments.list(p.token(), t).myPostCount());
        assertEquals("👩‍🚀", rules.normalize("👩‍🚀"));
        String text = "雪\rの\n花";
        var posted = comments.post(p.token(), id(), t, "  \u3000" + text + "\t ");
        assertEquals("雪の花", posted.state().entries().getFirst().content());
        advance();
        assertEquals(2, comments.post(p.token(), id(), t, "🌙".repeat(50)).myPostCount());
    }

    /** 回复按原值冻结，投票和软删后同号重放仍返回原回执。 */
    @Test
    void replaysOriginalReceiptsAndRejectsDifferentArguments() {
        int t = 10105008;
        var author = player("local-1", 25);
        var voter = player("local-1", 25);
        String likeId = id();
        String postId = id();
        String voteId = id();
        var like = comments.likeHero(author.token(), likeId, t);
        var post = comments.post(author.token(), postId, t, "配合前排");
        String c = post.commentId();
        for (int value : List.of(0, -1, 3)) {
            reject("HERO_COMMENT_VOTE_INVALID", () -> comments.vote(voter.token(), id(), t, c, value));
        }
        var vote = comments.vote(voter.token(), voteId, t, c, 2);
        assertEquals(1, vote.dislikes());
        assertEquals(1, comments.vote(author.token(), id(), t, c, 1).likes());
        assertEquals(2, comments.likeHero(voter.token(), id(), t).heroLikeCount());
        reject("HERO_COMMENT_ALREADY_LIKED", () -> comments.likeHero(author.token(), id(), t));
        reject("HERO_COMMENT_ALREADY_VOTED", () -> comments.vote(voter.token(), id(), t, c, 1));
        reject("IDEMPOTENCY_CONFLICT", () -> comments.likeHero(author.token(), likeId, 10105009));
        reject("IDEMPOTENCY_CONFLICT", () -> comments.post(author.token(), postId, t, "换内容"));
        reject("IDEMPOTENCY_CONFLICT", () -> comments.vote(voter.token(), voteId, t, c, 1));
        assertTrue(comments.deleteComment("local-1", t, c, "reviewer", "违规"));
        assertEquals(like, comments.likeHero(author.token(), likeId, t));
        assertEquals(post, comments.post(author.token(), postId, t, "配合前排"));
        assertEquals(vote, comments.vote(voter.token(), voteId, t, c, 2));
        assertTrue(comments.list(author.token(), t).entries().isEmpty());
        jdbc.update("UPDATE game_hero_comment_request SET receipt_hash=? WHERE request_id=?", "0".repeat(64), likeId);
        assertThrows(IllegalStateException.class, () -> comments.likeHero(author.token(), likeId, t));
    }

    /** 软删除需完整审计。删除和跨日都不能绕过每模板两条上限。 */
    @Test
    void keepsQuotaAndAppliesRoleWideRateLimit() {
        int t = 10105009;
        var p = player("local-1", 25);
        String first = comments.post(p.token(), id(), t, "初评").commentId();
        reject("HERO_COMMENT_TOO_FAST", () -> comments.post(p.token(), id(), 10105010, "换模板"));
        assertThrows(IllegalArgumentException.class, () -> comments.deleteComment("local-1", t, first, "", "违规"));
        assertTrue(comments.deleteComment("local-1", t, first, "admin", "spam"));
        assertFalse(comments.deleteComment("local-1", t, first, "second", "repeat"));
        assertEquals("admin", jdbc.queryForObject("""
                SELECT deleted_by FROM game_hero_comment_entry WHERE server_id='local-1' AND template_id=?
                AND comment_id=? AND delete_reason='spam' AND deleted_at IS NOT NULL
                """, String.class, t, first));
        reject("HERO_COMMENT_NOT_FOUND", () -> comments.vote(p.token(), id(), t, first, 1));
        advance();
        var second = comments.post(p.token(), id(), t, "次评");
        assertEquals(2, second.myPostCount());
        assertEquals(1, second.state().entries().size());
        clock.setEpochSeconds(clock.epochSeconds() + 86400);
        reject("HERO_COMMENT_QUOTA", () -> comments.post(p.token(), id(), t, "第三条"));
        assertEquals(1, comments.post(p.token(), id(), 10105010, "新模板").myPostCount());
    }

    /** 同模板不同服即使生成同一序号，内容、点赞与评价也互相不可见。 */
    @Test
    void isolatesServersTemplatesAndAuthorSnapshot() {
        int t = 10105011;
        var first = player("local-1", 25);
        var other = player("local-2", 26);
        var comment = comments.post(first.token(), id(), t, "一服");
        String c = comment.commentId();
        comments.likeHero(first.token(), id(), t);
        var empty = comments.list(other.token(), t);
        assertEquals(0, empty.heroLikeCount());
        assertTrue(empty.entries().isEmpty());
        reject("HERO_COMMENT_NOT_FOUND", () -> comments.vote(other.token(), id(), t, c, 2));
        assertEquals(c, comments.post(other.token(), id(), t, "二服").commentId());
        comments.vote(other.token(), id(), t, c, 2);
        setLevel(first.id(), 32);
        assertEquals(comment.state().entries(), comments.list(first.token(), t).entries());
        var entry = comments.list(other.token(), t).entries().getFirst();
        assertEquals("二服", entry.content());
        assertEquals(2, entry.myVote());
        assertEquals(26, entry.authorLevel());
        assertTrue(comments.list(first.token(), 10104012).entries().isEmpty());
        assertTrue(comments.deleteComment("local-2", t, c, "admin", "wrong scope test"));
        assertEquals(1, comments.list(first.token(), t).entries().size());
    }

    /** 精确构造相同时间、相同热度的满池，验证两种排序以及新评自身被淘汰的分支。 */
    @Test
    void sortsTopTenAndEvictsTheOldestLeastActiveComment() {
        int t = 10105013;
        var p = player("local-1", 25);
        var voter = player("local-1", 25);
        comments.list(p.token(), t);
        jdbc.update("UPDATE game_hero_comment_pool SET next_seq=100 WHERE template_id=?", t);
        for (int i = 1; i <= 100; i++) {
            jdbc.update("""
                    INSERT INTO game_hero_comment_entry(server_id,template_id,comment_id,author_role_id,
                    author_name,author_avatar,author_level,content,created_at,likes,dislikes)
                    VALUES ('local-1',?,?,?,'花',1,25,?,?,?,?)
                    """, t, key(t, i), p.id(), "第" + i, i == 4 ? 1 : 2, i == 5 ? 3 : 0, i == 6 ? 4 : 0);
        }
        var first = comments.post(p.token(), id(), t, "新评");
        var entries = first.state().entries();
        assertEquals(100, entries.size());
        assertEquals(List.of("第6", "第5", "第1", "第2", "第3", "第7"),
                entries.subList(0, 6).stream().map(Entry::content).toList());
        for (int i = 0; i < entries.size(); i++) {
            assertEquals(i < 10, entries.get(i).hot());
        }
        assertFalse(entries.stream().anyMatch(e -> e.commentId().equals(key(t, 4))));
        comments.vote(voter.token(), id(), t, key(t, 100), 2);
        assertEquals("第100", comments.list(p.token(), t).entries().get(2).content());
        advance();
        var second = comments.post(p.token(), id(), t, "再次评价");
        assertFalse(second.state().entries().stream().anyMatch(e -> e.commentId().equals(key(t, 1))));
        jdbc.update("UPDATE game_hero_comment_entry SET likes=1 WHERE template_id=?", t);
        var last = comments.post(voter.token(), id(), t, "新评也参与淘汰");
        assertEquals(100, last.state().entries().size());
        assertTrue(last.state().entries().stream().noneMatch(e -> e.commentId().equals(last.commentId())));
        assertEquals(1, last.myPostCount());
        assertEquals(3, jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_hero_comment_entry WHERE template_id=?
                AND deleted_at IS NOT NULL AND delete_reason='CAPACITY'
                """, Integer.class, t));
    }

    /** 不同角色竞争首池；同角色同号重试只增一次计数。 */
    @Test
    void serializesFirstAccessPostsAndVotes() throws Exception {
        int t = 10105014;
        var a = player("local-1", 25);
        var b = player("local-1", 25);
        var likes = race(() -> comments.likeHero(a.token(), id(), t),
                () -> comments.likeHero(b.token(), id(), t));
        assertEquals(3, likes.getFirst().heroLikeCount() + likes.getLast().heroLikeCount());
        String request = id();
        var posts = race(() -> comments.post(a.token(), request, t, "重试"),
                () -> comments.post(a.token(), request, t, "重试"));
        assertEquals(posts.getFirst(), posts.getLast());
        String comment = posts.getFirst().commentId();
        race(() -> comments.vote(a.token(), id(), t, comment, 1),
                () -> comments.vote(b.token(), id(), t, comment, 2));
        var state = comments.list(b.token(), t);
        assertEquals(1, state.entries().size());
        assertEquals(1, state.entries().getFirst().likes());
        assertEquals(1, state.entries().getFirst().dislikes());
        assertEquals(1, comments.list(a.token(), t).myPostCount());
    }

    private static <R> List<R> race(Callable<R> first, Callable<R> second) throws Exception {
        var barrier = new CyclicBarrier(2);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var a = executor.submit(() -> {
                barrier.await(10, TimeUnit.SECONDS);
                return first.call();
            });
            var b = executor.submit(() -> {
                barrier.await(10, TimeUnit.SECONDS);
                return second.call();
            });
            return List.of(a.get(20, TimeUnit.SECONDS), b.get(20, TimeUnit.SECONDS));
        }
    }

    private void advance() {
        clock.setEpochSeconds(clock.epochSeconds() + 4);
    }

    private static String key(int template, int sequence) {
        return template + "_" + String.format(Locale.ROOT, "%019d", sequence);
    }

    private Player player(String server, int level) {
        var signed = login.login("comment_" + id().substring(0, 14), server);
        setLevel(signed.role().id(), level);
        return new Player(signed.role().id(), "Bearer " + signed.session().accessToken());
    }

    private void setLevel(String role, int level) {
        jdbc.update("UPDATE game_role SET role_level=? WHERE id=?", level, role);
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }

    private static void reject(String reason, Runnable attempt) {
        var error = assertThrows(ResponseStatusException.class, attempt::run);
        assertEquals(reason, error.getReason());
    }
}
