/** 英雄推荐只读查询与主阵变动采样。持锁时冻结明细，避免后续卸装覆盖瞬时峰值。 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.hero.HeroAdviceScoreRules.Score;
import com.funsgamex.mxzg.vip.VipService;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class HeroAdviceService {
    public record Changed(String roleId) {}
    public record State(String roleId, List<Hero> heroes) {}
    public record Hero(String heroId, int templateId, int position, int level, int star, int tier,
                       Score currentScore, boolean hasServerPeak, Score serverPeakScore) {}

    private static final Logger LOG = LoggerFactory.getLogger(HeroAdviceService.class);
    private final SessionService sessions;
    private final JdbcTemplate jdbc;
    private final HeroAdviceLineup lineup;
    private final HeroAdviceBenchmark benchmark;
    private final ApplicationEventPublisher events;

    public HeroAdviceService(SessionService sessions, JdbcTemplate jdbc, HeroAdviceLineup lineup,
            HeroAdviceBenchmark benchmark, ApplicationEventPublisher events) {
        this.sessions = sessions;
        this.jdbc = jdbc;
        this.lineup = lineup;
        this.benchmark = benchmark;
        this.events = events;
    }

    /** 同一只读快照复核会话与区服，空榜不补写本人分数。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public State status(String token, String roleId, String serverId) {
        if (!sessions.requireRole(token).equals(roleId) || !server(roleId).equals(serverId)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
        }
        var current = lineup.load(roleId);
        var peaks = benchmark.find(serverId, current.stream().map(HeroAdviceLineup.Entry::templateId).toList());
        return new State(roleId, current.stream().map(entry -> {
            Score peak = peaks.get(entry.templateId());
            return new Hero(entry.heroId(), entry.templateId(), entry.position(), entry.level(), entry.star(),
                    entry.tier(), entry.currentScore(), peak != null, peak);
        }).toList());
    }

    private String server(String roleId) {
        return jdbc.queryForObject("SELECT server_id FROM game_role WHERE id=?", String.class, roleId);
    }

    /** 契约首次解锁女神后，共享初始等级也计入评分。 */
    @EventListener
    public void tierRaised(VipService.TierRaised raised) {
        sample(new Changed(raised.roleId()));
    }

    /** 主事务内只读采样。评分故障不影响养成，事务回滚时框架丢弃候选。 */
    @EventListener
    public void sample(Changed change) {
        try {
            var scores = new HashMap<Integer, Score>();
            for (var entry : lineup.load(change.roleId())) {
                scores.merge(entry.templateId(), entry.currentScore(),
                        (first, next) -> next.totalScore() > first.totalScore() ? next : first);
            }
            if (!scores.isEmpty()) {
                events.publishEvent(new HeroAdviceBenchmark.Candidates(server(change.roleId()), Map.copyOf(scores)));
            }
        } catch (RuntimeException failure) {
            LOG.warn("英雄推荐采样失败，本次不刷新峰值", failure);
        }
    }
}
