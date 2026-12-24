/** 本服英雄评论事务入口。角色行锁始终先于模板池锁，评论不修改资产或聊天状态。 */
package com.funsgamex.mxzg.comment;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class HeroCommentService {
    public record Entry(String commentId, String authorRoleId, String authorName, int authorAvatar, int authorLevel,
                        String content, int likes, int dislikes, long createdAt, int myVote, boolean hot) {}
    public record State(String roleId, int templateId, long heroLikeCount, boolean heroLiked, int myPostCount,
                        int maxPostCount, int requiredReadLevel, int requiredWriteLevel, List<Entry> entries) {}
    public record LikeReceipt(String requestId, String roleId, int templateId, long heroLikeCount, boolean heroLiked) {}
    public record PostReceipt(String requestId, String roleId, int templateId, String commentId,
                              int myPostCount, State state) {}
    public record VoteReceipt(String requestId, String roleId, int templateId, String commentId,
                              int vote, int likes, int dislikes) {}

    private final SessionService sessions;
    private final RoleRepository roles;
    private final HeroCommentRules rules;
    private final HeroCommentRepository comments;
    private final GameClock clock;

    HeroCommentService(SessionService sessions, RoleRepository roles, HeroCommentRules rules,
                       HeroCommentRepository comments, GameClock clock) {
        this.sessions = sessions;
        this.roles = roles;
        this.rules = rules;
        this.comments = comments;
        this.clock = clock;
    }

    /** 读取与写入共享模板池锁，保证点赞总数、投票和有效列表来自同一时刻。 */
    public State list(String token, int templateId) {
        var role = lockRole(token);
        rules.require(role, templateId, false);
        return comments.snapshot(comments.lock(role.serverId(), templateId), role.id());
    }

    /** 每个角色对模板只能点赞一次，同号重放返回当时的总赞数。 */
    public LikeReceipt likeHero(String token, String requestId, int templateId) {
        var role = writer(token, requestId);
        return comments.once(role.id(), "LIKE", requestId, Integer.toString(templateId), LikeReceipt.class, () -> {
            rules.require(role, templateId, true);
            var pool = comments.lock(role.serverId(), templateId);
            comments.like(pool, role.id(), clock.epochSeconds());
            return new LikeReceipt(requestId, role.id(), templateId, pool.likes() + 1, true);
        });
    }

    /** 指纹保留客户端原文，实际展示只存清洗后的文本。插入、淘汰、永久配额和快照一起提交。 */
    public PostReceipt post(String token, String requestId, int templateId, String content) {
        var role = writer(token, requestId);
        var args = List.of(Integer.toString(templateId), content == null ? "" : content);
        return comments.once(role.id(), "POST", requestId, args, PostReceipt.class, () -> {
            rules.require(role, templateId, true);
            String text = rules.normalize(content);
            var pool = comments.lock(role.serverId(), templateId);
            long now = clock.millis();
            comments.consumePost(role.id(), templateId, now);
            String id = comments.insert(pool, role, text, now / 1000);
            var state = comments.snapshot(pool, role.id());
            return new PostReceipt(requestId, role.id(), templateId, id, state.myPostCount(), state);
        });
    }

    /** 投票严格限定 1 赞和 2 踩，不可撤销。指纹先于合法性检查，换参不能改写旧回执。 */
    public VoteReceipt vote(String token, String requestId, int templateId, String commentId, int vote) {
        var role = writer(token, requestId);
        var args = List.of(Integer.toString(templateId), commentId == null ? "" : commentId, Integer.toString(vote));
        return comments.once(role.id(), "VOTE", requestId, args, VoteReceipt.class, () -> {
            rules.require(role, templateId, true);
            if (vote != 1 && vote != 2) {
                throw rejected("HERO_COMMENT_VOTE_INVALID");
            }
            if (!belongsTo(templateId, commentId)) {
                throw rejected("HERO_COMMENT_NOT_FOUND");
            }
            var pool = comments.lock(role.serverId(), templateId);
            var counts = comments.vote(pool, role.id(), commentId, vote, clock.epochSeconds());
            return new VoteReceipt(requestId, role.id(), templateId, commentId, vote, counts.likes(), counts.dislikes());
        });
    }

    /** 仅供内部治理调用。只锁池，不读取或锁定作者，避免与发评形成反向锁序。 */
    public boolean deleteComment(String serverId, int templateId, String commentId, String operator, String reason) {
        if (serverId == null || !serverId.matches("[a-z0-9_-]{1,32}") || !belongsTo(templateId, commentId)
                || operator == null || operator.isBlank() || operator.length() > 64
                || reason == null || reason.isBlank() || reason.length() > 255) {
            throw new IllegalArgumentException("评论治理缺少合法目标、操作人或原因");
        }
        var pool = comments.lock(serverId, templateId);
        return comments.remove(pool, commentId, operator.strip(), reason.strip(), clock.epochSeconds());
    }

    private static boolean belongsTo(int template, String comment) {
        return template > 0 && comment != null && comment.matches(template + "_[0-9]{19}");
    }

    private RoleProfile writer(String token, String request) {
        if (!RewardReceiptPayloads.validId(request)) {
            throw rejected("HERO_COMMENT_INVALID");
        }
        return lockRole(token);
    }

    /** 等待角色锁后再次鉴权，避免旧会话在换号后继续读写。 */
    private RoleProfile lockRole(String token) {
        String id = sessions.requireRole(token);
        roles.lock(id);
        if (!id.equals(sessions.requireRole(token))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
        }
        return roles.findById(id).orElseThrow();
    }
}
