/** 评论池、投票及不可逆配额。写操作由 HeroCommentService 在角色锁和模板池锁内串行提交。 */
package com.funsgamex.mxzg.comment;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.comment.HeroCommentService.Entry;
import com.funsgamex.mxzg.comment.HeroCommentService.State;
import com.funsgamex.mxzg.hero.HeroFashionRepository;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import java.util.List;
import java.util.Locale;
import java.util.function.Supplier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class HeroCommentRepository {
    record Pool(String server, int template, long likes, long sequence) {}
    record Votes(int likes, int dislikes) {}

    private final JdbcTemplate jdbc;
    private final RewardReceiptPayloads payloads;
    private final HeroCommentRules rules;
    private final HeroFashionRepository fashions;

    HeroCommentRepository(JdbcTemplate jdbc, RewardReceiptPayloads payloads, HeroCommentRules rules, HeroFashionRepository fashions) {
        this.fashions = fashions;
        this.jdbc = jdbc;
        this.payloads = payloads;
        this.rules = rules;
    }

    /** 首次访问并发建池，已有行用同值更新取得写锁，后续读取同一事务中的最新计数。 */
    Pool lock(String server, int template) {
        jdbc.update("""
                INSERT INTO game_hero_comment_pool(server_id,template_id) VALUES (?,?)
                ON DUPLICATE KEY UPDATE next_seq=next_seq
                """, server, template);
        return jdbc.queryForObject("""
                SELECT like_count,next_seq FROM game_hero_comment_pool
                WHERE server_id=? AND template_id=? FOR UPDATE
                """, (row, n) -> new Pool(server, template, row.getLong(1), row.getLong(2)), server, template);
    }

    /** 重放只读原始回执。校验原请求指纹和响应摘要，拒绝同号换参。 */
    <R> R once(String role, String action, String request, Object args, Class<R> type, Supplier<R> apply) {
        String fingerprint = payloads.freeze(args).hash();
        List<R> stored = jdbc.query("""
                SELECT request_fingerprint,receipt_json,receipt_hash FROM game_hero_comment_request
                WHERE role_id=? AND action=? AND request_id=?
                """, (row, n) -> {
            if (!fingerprint.equals(row.getString(1))) {
                throw rejected("IDEMPOTENCY_CONFLICT");
            }
            return payloads.read(row.getString(2), row.getString(3), type);
        }, role, action, request);
        if (!stored.isEmpty()) {
            return stored.getFirst();
        }
        R result = apply.get();
        var frozen = payloads.freeze(result);
        jdbc.update("""
                INSERT INTO game_hero_comment_request(role_id,action,request_id,request_fingerprint,
                    receipt_json,receipt_hash) VALUES (?,?,?,?,?,?)
                """, role, action, request, fingerprint, frozen.json(), frozen.hash());
        return result;
    }

    /** 有效条目最多 100 条。排序后标记前十条，左连接只附当前角色的投票，不查作者角色行。 */
    State snapshot(Pool pool, String role) {
        var entries = jdbc.query("""
                SELECT e.comment_id,e.author_role_id,e.author_name,e.author_avatar,e.author_level,
                       e.content,e.likes,e.dislikes,e.created_at,v.vote
                FROM game_hero_comment_entry e
                LEFT JOIN game_hero_comment_role_vote v ON v.role_id=? AND v.server_id=e.server_id
                    AND v.template_id=e.template_id AND v.comment_id=e.comment_id
                WHERE e.server_id=? AND e.template_id=? AND e.deleted_at IS NULL
                ORDER BY (e.likes+e.dislikes) DESC,e.created_at ASC,e.comment_id ASC
                """, (r, n) -> new Entry(r.getString(1), r.getString(2), r.getString(3), r.getInt(4),
                        r.getInt(5), r.getString(6), r.getInt(7), r.getInt(8), r.getLong(9), r.getInt(10), n < 10),
                role, pool.server(), pool.template());
        return new State(role, pool.template(), pool.likes(), liked(role, pool.template()),
                posts(role, pool.template()), rules.maxPosts, rules.readLevel, rules.writeLevel, entries);
    }

    private boolean liked(String role, int template) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_hero_comment_role_like WHERE role_id=? AND template_id=?",
                Integer.class, role, template) != 0;
    }

    /** 给英雄点赞与给某条评论投票互不占用。 */
    void like(Pool pool, String role, long seconds) {
        if (liked(role, pool.template())) {
            throw rejected("HERO_COMMENT_ALREADY_LIKED");
        }
        jdbc.update("INSERT INTO game_hero_comment_role_like(role_id,template_id,created_at) VALUES (?,?,?)",
                role, pool.template(), seconds);
        jdbc.update("UPDATE game_hero_comment_pool SET like_count=like_count+1 WHERE server_id=? AND template_id=?",
                pool.server(), pool.template());
    }

    private int posts(String role, int template) {
        return jdbc.queryForObject("""
                SELECT COALESCE(MAX(post_count),0) FROM game_hero_comment_role_quota
                WHERE role_id=? AND template_id=?
                """, Integer.class, role, template);
    }

    /** 同角色跨模板共享两秒频控，只统计成功发表，不从有效评论数反推配额。 */
    void consumePost(String role, int template, long nowMs) {
        if (posts(role, template) >= rules.maxPosts) {
            throw rejected("HERO_COMMENT_QUOTA");
        }
        Long previous = jdbc.queryForObject(
                "SELECT MAX(last_post_ms) FROM game_hero_comment_role_quota WHERE role_id=?", Long.class, role);
        if (previous != null && nowMs - previous < 2000) {
            throw rejected("HERO_COMMENT_TOO_FAST");
        }
        jdbc.update("""
                INSERT INTO game_hero_comment_role_quota(role_id,template_id,post_count,last_post_ms)
                VALUES (?,?,1,?) ON DUPLICATE KEY UPDATE post_count=post_count+1,last_post_ms=?
                """, role, template, nowMs, nowMs);
    }

    /** 固定宽度十进制序号使同一模板的字典序与数值序相同，跨位数也能稳定破平。 */
    String insert(Pool pool, RoleProfile author, String content, long seconds) {
        String id = pool.template() + "_" + String.format(Locale.ROOT, "%019d", Math.incrementExact(pool.sequence()));
        jdbc.update("UPDATE game_hero_comment_pool SET next_seq=next_seq+1 WHERE server_id=? AND template_id=?",
                pool.server(), pool.template());
        jdbc.update("""
                INSERT INTO game_hero_comment_entry(server_id,template_id,comment_id,author_role_id,
                    author_name,author_avatar,author_level,content,created_at) VALUES (?,?,?,?,?,?,?,?,?)
                """, pool.server(), pool.template(), id, author.id(), author.nickname(), fashions.visibleHead(author, seconds),
                author.level(), content, seconds);
        // 插入后从全部有效评论选最冷且最早的一条，满池都有互动时可能淘汰刚发的新评。
        int size = jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_hero_comment_entry
                WHERE server_id=? AND template_id=? AND deleted_at IS NULL
                """, Integer.class, pool.server(), pool.template());
        if (size > rules.capacity) {
            String coldest = jdbc.queryForObject("""
                    SELECT comment_id FROM game_hero_comment_entry
                    WHERE server_id=? AND template_id=? AND deleted_at IS NULL
                    ORDER BY (likes+dislikes) ASC,created_at ASC,comment_id ASC LIMIT 1
                    """, String.class, pool.server(), pool.template());
            remove(pool, coldest, "system", "CAPACITY", seconds);
        }
        return id;
    }

    /** 保留原文、作者和投票记录用于治理审计，重复删除不会覆盖原操作者。 */
    boolean remove(Pool pool, String id, String operator, String reason, long seconds) {
        return jdbc.update("""
                UPDATE game_hero_comment_entry SET deleted_at=?,deleted_by=?,delete_reason=?
                WHERE server_id=? AND template_id=? AND comment_id=? AND deleted_at IS NULL
                """, seconds, operator, reason, pool.server(), pool.template(), id) == 1;
    }

    /** 只对本池未删除条目记一票，返回持锁期间的最新计数。 */
    Votes vote(Pool pool, String role, String id, int vote, long seconds) {
        var current = jdbc.query("""
                SELECT likes,dislikes FROM game_hero_comment_entry
                WHERE server_id=? AND template_id=? AND comment_id=? AND deleted_at IS NULL
                """, (r, i) -> new Votes(r.getInt(1), r.getInt(2)), pool.server(), pool.template(), id);
        if (current.isEmpty()) {
            throw rejected("HERO_COMMENT_NOT_FOUND");
        }
        int count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_hero_comment_role_vote
                WHERE role_id=? AND server_id=? AND template_id=? AND comment_id=?
                """, Integer.class, role, pool.server(), pool.template(), id);
        if (count > 0) {
            throw rejected("HERO_COMMENT_ALREADY_VOTED");
        }
        int up = vote == 1 ? 1 : 0;
        int down = vote == 2 ? 1 : 0;
        jdbc.update("""
                INSERT INTO game_hero_comment_role_vote(role_id,server_id,template_id,comment_id,vote,created_at)
                VALUES (?,?,?,?,?,?)
                """, role, pool.server(), pool.template(), id, vote, seconds);
        jdbc.update("""
                UPDATE game_hero_comment_entry SET likes=likes+?,dislikes=dislikes+?
                WHERE server_id=? AND template_id=? AND comment_id=?
                """, up, down, pool.server(), pool.template(), id);
        return new Votes(current.getFirst().likes() + up, current.getFirst().dislikes() + down);
    }
}
