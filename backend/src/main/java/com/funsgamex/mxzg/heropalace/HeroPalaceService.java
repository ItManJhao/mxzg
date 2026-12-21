/** 英雄殿堂先达榜、永久领奖与自然日膜拜。升星和上榜共用角色锁及同一事务。 */
package com.funsgamex.mxzg.heropalace;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.hero.HeroBattleElementRules;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class HeroPalaceService {
    static final String INVALID = "HERO_PALACE_REQUEST_INVALID";
    private enum Operation { CLAIM, WORSHIP }

    public record Seat(int rankNo, String roleId, String name, int level, int headId, int borderId,
                       int imageId, long power) {}
    public record Board(int palaceType, List<Seat> seats, int noticeId, List<Reward> rewards) {}
    public record Server(String originServerId, List<Board> boards) {}
    public record State(String roleId, String originServerId, int requiredLevel, List<Server> servers,
                        List<Integer> claimedTypes, List<Integer> worshippedTypes, boolean canClaim,
                        boolean canWorship) {}
    public record Receipt(String roleId, String requestId, String receiptId, String originServerId,
                          int palaceType, int rankNo, long assetRevision, RewardGrantResult actual, State state) {}

    private final SessionService sessions;
    private final RoleRepository roles;
    private final HeroBattleElementRules elements;
    private final HeroPalaceRules rules;
    private final HeroPalaceBoards boards;
    private final JdbcTemplate jdbc;
    private final GameClock clock;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final ApplicationEventPublisher events;

    HeroPalaceService(SessionService sessions, RoleRepository roles, HeroBattleElementRules elements,
                      HeroPalaceRules rules, HeroPalaceBoards boards, JdbcTemplate jdbc, GameClock clock,
                      RewardGrantService grants, RewardFeedbackService feedback, RewardReceiptPayloads payloads,
                      ApplicationEventPublisher events) {
        this.sessions = sessions;
        this.roles = roles;
        this.elements = elements;
        this.rules = rules;
        this.boards = boards;
        this.jdbc = jdbc;
        this.clock = clock;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.events = events;
    }

    /** 仅由已锁角色、扣完素材并写入新星级的真实升星事务调用。先元素榜，后全系榜。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void onHeroStarUp(String roleId, int templateId, int star) {
        if (star != HeroPalaceRules.REQUIRED_STAR) {
            return;
        }
        var role = roles.findById(roleId).orElseThrow();
        // 本次达到十星本身已使该系累计达成次数至少为一。
        enter(role, elements.element(templateId));
        int count = jdbc.queryForObject("SELECT COUNT(*) FROM game_hero WHERE role_id=? AND star>=?",
                Integer.class, roleId, HeroPalaceRules.REQUIRED_STAR);
        if (count >= HeroPalaceRules.ALL_HERO_COUNT) {
            enter(role, HeroPalaceRules.PALACE_COUNT);
        }
    }

    private void enter(RoleProfile role, int type) {
        int rank = boards.occupy(role.serverId(), type, role.id());
        if (rank > 0) {
            events.publishEvent(new HeroPalaceNotices.Ranked(role.serverId(), type, rules.noticeId(type),
                    role.nickname(), rank));
        }
    }

    /** 低等级也可查询榜单，未开放时不亮操作红点。 */
    @Transactional(readOnly = true)
    public State status(String token) {
        var role = roles.findById(sessions.requireRole(token)).orElseThrow();
        return state(role, clock.localDate());
    }

    /** 永久奖励只能在本人所属原区按实际席位领取。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt claim(String token, String requestId, int palaceType) {
        return settle(token, requestId, Operation.CLAIM, null, palaceType);
    }

    /** 可膜拜本人所在的非空榜，跨原区共享同一自然日、同一榜号的额度。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt worship(String token, String requestId, String originServerId, int palaceType) {
        return settle(token, requestId, Operation.WORSHIP, originServerId, palaceType);
    }

    private Receipt settle(String token, String requestId, Operation action, String target, int type) {
        if (!RewardReceiptPayloads.validId(requestId)) {
            throw rejected(INVALID);
        }
        String roleId = sessions.requireRole(token);
        roles.lock(roleId);
        if (!roleId.equals(sessions.requireRole(token))) {
            throw rejected("UNAUTHENTICATED");
        }
        var role = roles.findById(roleId).orElseThrow();
        String origin = action == Operation.CLAIM ? role.serverId() : target;
        var saved = replay(roleId, requestId, action, origin, type);
        if (saved != null) {
            return saved;
        }
        if (type < 1 || type > HeroPalaceRules.PALACE_COUNT) {
            throw rejected(INVALID);
        }
        if (role.level() < rules.requiredLevel()) {
            throw rejected("HERO_PALACE_LEVEL_REQUIRED");
        }
        var now = clock.zonedDateTime();
        var day = now.toLocalDate();
        int rank = action == Operation.CLAIM ? claimSeat(role, type) : worshipBoard(role, origin, type, day);
        var reward = action == Operation.CLAIM ? rules.reward(type, rank) : rules.worshipReward();
        var actual = grants.grant(roleId, List.of(reward), new RewardGrantService.Context(now.toEpochSecond(), 0),
                ThreadLocalRandom.current());
        long revision = roles.revision(roleId);
        String receiptId = UUID.randomUUID().toString();
        var result = new Receipt(roleId, requestId, receiptId, origin, type, rank, revision, actual, state(role, day));
        var frozen = payloads.freeze(result);
        jdbc.update("""
                INSERT INTO game_hero_palace_receipt(role_id, request_id, receipt_id, operation, origin_server_id,
                    palace_type, asset_revision, payload_json, payload_hash, created_at_seconds)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, roleId, requestId, receiptId, action.name(), origin, type, revision, frozen.json(), frozen.hash(),
                now.toEpochSecond());
        feedback.publish(receiptId, roleId, revision, RewardFeedbackService.Mode.POPUP, actual, requestId);
        return result;
    }

    private int claimSeat(RoleProfile role, int type) {
        var ranks = jdbc.queryForList("""
                SELECT rank_no FROM game_hero_palace_rank
                WHERE origin_server_id=? AND palace_type=? AND role_id=?
                """, Integer.class, role.serverId(), type, role.id());
        if (ranks.isEmpty()) {
            throw rejected("HERO_PALACE_NOT_RANKED");
        }
        if (claimed(role.id()).contains(type)) {
            throw rejected("HERO_PALACE_ALREADY_CLAIMED");
        }
        jdbc.update("INSERT INTO game_hero_palace_claim(role_id, palace_type, origin_server_id) VALUES (?, ?, ?)",
                role.id(), type, role.serverId());
        return ranks.getFirst();
    }

    private int worshipBoard(RoleProfile role, String origin, int type, LocalDate day) {
        if (origin == null || !boards.origins(role.serverId()).contains(origin)) {
            throw rejected("HERO_PALACE_SERVER_INVALID");
        }
        if (jdbc.queryForList("""
                SELECT rank_no FROM game_hero_palace_rank WHERE origin_server_id=? AND palace_type=?
                """, Integer.class, origin, type).isEmpty()) {
            throw rejected("HERO_PALACE_EMPTY_BOARD");
        }
        if (worshipped(role.id(), day).contains(type)) {
            throw rejected("HERO_PALACE_ALREADY_WORSHIPPED");
        }
        jdbc.update("INSERT INTO game_hero_palace_worship(role_id, worship_date, palace_type) VALUES (?, ?, ?)",
                role.id(), day, type);
        return 0;
    }

    private List<Integer> claimed(String role) {
        return jdbc.queryForList("SELECT palace_type FROM game_hero_palace_claim WHERE role_id=? ORDER BY palace_type",
                Integer.class, role);
    }

    private List<Integer> worshipped(String role, LocalDate day) {
        return jdbc.queryForList("""
                SELECT palace_type FROM game_hero_palace_worship WHERE role_id=? AND worship_date=? ORDER BY palace_type
                """, Integer.class, role, day);
    }

    private State state(RoleProfile role, LocalDate day) {
        var claimed = claimed(role.id());
        var worshipped = worshipped(role.id(), day);
        var servers = boards.origins(role.serverId()).stream().map(boards::server).toList();
        boolean open = role.level() >= rules.requiredLevel();
        boolean claim = open && servers.stream().filter(s -> s.originServerId().equals(role.serverId()))
                .flatMap(s -> s.boards().stream()).anyMatch(b -> !claimed.contains(b.palaceType())
                        && b.seats().stream().anyMatch(seat -> role.id().equals(seat.roleId())));
        boolean worship = open && servers.stream().flatMap(s -> s.boards().stream())
                .anyMatch(b -> !b.seats().isEmpty() && !worshipped.contains(b.palaceType()));
        return new State(role.id(), role.serverId(), rules.requiredLevel(), servers,
                List.copyOf(claimed), List.copyOf(worshipped), claim, worship);
    }

    /** 历史结果不随名次、跨日与当前资产漂移。同一请求号不得换操作、换榜或换区。 */
    private Receipt replay(String role, String request, Operation action, String origin, int type) {
        return jdbc.query("""
                SELECT operation, origin_server_id, palace_type, receipt_id, asset_revision, payload_json, payload_hash
                FROM game_hero_palace_receipt WHERE role_id=? AND request_id=?
                """, row -> {
            if (!row.next()) {
                return null;
            }
            if (!action.name().equals(row.getString("operation")) || type != row.getInt("palace_type")
                    || !row.getString("origin_server_id").equals(origin)) {
                throw rejected("HERO_PALACE_REQUEST_CONFLICT");
            }
            var saved = payloads.read(row.getString("payload_json"), row.getString("payload_hash"), Receipt.class);
            if (!role.equals(saved.roleId()) || !request.equals(saved.requestId())
                    || !row.getString("receipt_id").equals(saved.receiptId())
                    || row.getLong("asset_revision") != saved.assetRevision()
                    || !origin.equals(saved.originServerId()) || type != saved.palaceType()
                    || (action == Operation.CLAIM) != (saved.rankNo() > 0)
                    || !role.equals(saved.actual().roleId()) || !role.equals(saved.state().roleId())) {
                throw new IllegalStateException("英雄殿堂回执与原交易不一致");
            }
            return saved;
        }, role, request);
    }
}
