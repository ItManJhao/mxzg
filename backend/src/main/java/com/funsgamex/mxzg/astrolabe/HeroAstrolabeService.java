/** 角色星盘的权威事务。先锁角色并复核会话，再重放或结算，资产与返还统一在提交后通知。 */
package com.funsgamex.mxzg.astrolabe;

import static com.funsgamex.mxzg.astrolabe.HeroAstrolabeRules.ELEMENT_COUNT;
import static com.funsgamex.mxzg.astrolabe.HeroAstrolabeRules.NODE_COUNT;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.hero.HeroBattleElementRules;
import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.random.RandomGenerator;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class HeroAstrolabeService {
    static final String INVALID = "ASTROLABE_REQUEST_INVALID";
    private enum Operation { DRAW_ELEMENT, ACTIVATE, LIGHT, RESET }

    public record LitNode(int nodeIndex, int skillId) {}
    public record State(String roleId, int requiredLevel, int maxStar, int currentMainStar, boolean active,
                        List<Integer> activeElements, List<LitNode> litNodes,
                        boolean canDrawElement, boolean canActivate, boolean canLight) {}
    public record Receipt(String roleId, String requestId, String receiptId, String operation, int drawnElement,
                          int nodeIndex, int skillId, long assetRevision, RewardGrantResult actual, State state) {}

    private final SessionService sessions;
    private final RoleRepository roles;
    private final JdbcTemplate jdbc;
    private final HeroAstrolabeProgress progress;
    private final HeroAstrolabeRules rules;
    private final HeroBattleElementRules elements;
    private final HeroMainPowerService powers;
    private final InventoryService inventory;
    private final AssetSyncService sync;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final GameClock clock;

    HeroAstrolabeService(SessionService sessions, RoleRepository roles, JdbcTemplate jdbc,
            HeroAstrolabeProgress progress, HeroAstrolabeRules rules, HeroBattleElementRules elements,
            HeroMainPowerService powers, InventoryService inventory, AssetSyncService sync,
            RewardGrantService grants, RewardFeedbackService feedback, RewardReceiptPayloads payloads,
            GameClock clock) {
        this.sessions = sessions;
        this.roles = roles;
        this.jdbc = jdbc;
        this.progress = progress;
        this.rules = rules;
        this.elements = elements;
        this.powers = powers;
        this.inventory = inventory;
        this.sync = sync;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.clock = clock;
    }

    /** 老号首次读取据现有持久阵容起算，低等级也返回进度但不亮红点。 */
    public State status(String token) {
        String role = lock(token);
        return state(roles.findById(role).orElseThrow(), progress.recordFormation(role));
    }

    public Receipt drawElement(String token, String requestId) {
        return settle(token, requestId, Operation.DRAW_ELEMENT, 0, 0);
    }

    public Receipt activate(String token, String requestId) {
        return settle(token, requestId, Operation.ACTIVATE, 0, 0);
    }

    public Receipt light(String token, String requestId, int nodeIndex, int skillId) {
        return settle(token, requestId, Operation.LIGHT, nodeIndex, skillId);
    }

    public Receipt reset(String token, String requestId) {
        return settle(token, requestId, Operation.RESET, 0, 0);
    }

    private String lock(String token) {
        String role = sessions.requireRole(token);
        roles.lock(role);
        if (!role.equals(sessions.requireRole(token))) {
            throw rejected("UNAUTHENTICATED");
        }
        return role;
    }

    private Receipt settle(String token, String request, Operation operation, int index, int skill) {
        if (!RewardReceiptPayloads.validId(request)) {
            throw rejected(INVALID);
        }
        String role = lock(token);
        var previous = replay(role, request, operation, index, skill);
        if (previous != null) {
            return previous;
        }
        if (index < 0 || skill < 0) {
            throw rejected(INVALID);
        }
        var profile = roles.findById(role).orElseThrow();
        if (profile.level() < rules.requiredLevel()) {
            throw rejected("ASTROLABE_LEVEL_REQUIRED");
        }
        var formation = progress.recordFormation(role);
        var before = state(profile, formation);
        int drawn = 0;
        List<Reward> refunds = List.of();
        switch (operation) {
            case DRAW_ELEMENT -> drawn = draw(before, formation);
            case ACTIVATE -> {
                if (!before.canActivate()) {
                    throw rejected("ASTROLABE_ACTIVATION_UNAVAILABLE");
                }
                jdbc.update("UPDATE game_hero_astrolabe SET active=TRUE WHERE role_id=?", role);
            }
            case LIGHT -> lightNode(before, index, skill);
            case RESET -> refunds = clearNodes(before);
        }
        long now = clock.epochSeconds();
        var actual = grants.grant(role, refunds, new RewardGrantService.Context(now, 0), ThreadLocalRandom.current());
        if (operation != Operation.ACTIVATE) {
            powers.observe(role);
        }
        sync.changed(role);
        var result = new Receipt(role, request, UUID.randomUUID().toString(), operation.name(), drawn,
                index, skill, roles.revision(role), actual, state(profile, formation));
        save(result, now);
        if (!refunds.isEmpty()) {
            feedback.publish(result.receiptId(), role, result.assetRevision(), RewardFeedbackService.Mode.POPUP,
                    actual, request);
        }
        return result;
    }

    private int draw(State state, HeroAstrolabeProgress.Formation formation) {
        int[] counts = new int[ELEMENT_COUNT + 1];
        for (var member : formation.members()) {
            counts[elements.element(member.template())]++;
        }
        int chosen = chooseElement(state.activeElements(), counts, ThreadLocalRandom.current());
        debit(state.roleId(), rules.drawCost());
        jdbc.update("INSERT INTO game_hero_astrolabe_element(role_id, element) VALUES (?, ?)", state.roleId(), chosen);
        return chosen;
    }

    /** 先洗牌再取最多人数，空阵和并列最高时各候选等概率。 */
    static int chooseElement(List<Integer> unlocked, int[] counts, RandomGenerator random) {
        var remaining = new ArrayList<Integer>();
        for (int i = 1; i <= ELEMENT_COUNT; i++) {
            if (!unlocked.contains(i)) {
                remaining.add(i);
            }
        }
        if (remaining.isEmpty()) {
            throw rejected("ASTROLABE_ELEMENTS_COMPLETE");
        }
        Collections.shuffle(remaining, random);
        return Collections.max(remaining, Comparator.comparingInt(i -> counts[i]));
    }

    private void lightNode(State state, int index, int skill) {
        if (!state.active()) {
            throw rejected("ASTROLABE_INACTIVE");
        }
        if (index < 1 || index > NODE_COUNT) {
            throw rejected(INVALID);
        }
        if (index != state.litNodes().size() + 1) {
            throw rejected("ASTROLABE_NODE_ORDER");
        }
        var node = rules.node(index);
        if (state.maxStar() < node.requiredStar()) {
            throw rejected("ASTROLABE_STAR_REQUIRED");
        }
        if (node.cost() == null ? skill != 0 : !node.skillIds().contains(skill)) {
            throw rejected("ASTROLABE_SKILL_INVALID");
        }
        if (node.cost() != null) {
            debit(state.roleId(), node.cost());
        }
        jdbc.update("INSERT INTO game_hero_astrolabe_node(role_id, node_index, skill_id) VALUES (?, ?, ?)",
                state.roleId(), index, skill);
    }

    /** 仅重置节点。按当前表取各点成本，由发奖服务按物品合并。 */
    private List<Reward> clearNodes(State state) {
        if (!state.active() || state.litNodes().isEmpty()) {
            throw rejected("ASTROLABE_RESET_UNAVAILABLE");
        }
        debit(state.roleId(), rules.resetCost());
        var refunds = new ArrayList<Reward>();
        for (var lit : state.litNodes()) {
            var cost = rules.node(lit.nodeIndex()).cost();
            if (cost != null) {
                refunds.add(cost);
            }
        }
        jdbc.update("DELETE FROM game_hero_astrolabe_node WHERE role_id=?", state.roleId());
        return refunds;
    }

    private void debit(String role, Reward cost) {
        if (!inventory.debit(role, cost.itemId(), cost.quantity())) {
            throw rejected("ASTROLABE_MATERIAL_INSUFFICIENT");
        }
    }

    private boolean affordable(String role, Reward cost) {
        return cost == null || inventory.find(role, cost.itemId()).map(InventoryService.Item::quantity)
                .orElse(0L) >= cost.quantity();
    }

    private State state(RoleProfile profile, HeroAstrolabeProgress.Formation formation) {
        String role = profile.id();
        boolean active = jdbc.queryForObject("SELECT active FROM game_hero_astrolabe WHERE role_id=?",
                Boolean.class, role);
        var unlocked = jdbc.queryForList(
                "SELECT element FROM game_hero_astrolabe_element WHERE role_id=? ORDER BY element", Integer.class, role);
        var lit = jdbc.query("""
                SELECT node_index, skill_id FROM game_hero_astrolabe_node WHERE role_id=? ORDER BY node_index
                """, (row, n) -> new LitNode(row.getInt(1), row.getInt(2)), role);
        for (int i = 0; i < lit.size(); i++) {
            if (lit.get(i).nodeIndex() != i + 1) {
                throw new IllegalStateException("星盘存在非连续点位");
            }
        }
        boolean open = profile.level() >= rules.requiredLevel();
        boolean complete = unlocked.size() == ELEMENT_COUNT;
        var next = lit.size() < NODE_COUNT ? rules.node(lit.size() + 1) : null;
        return new State(role, rules.requiredLevel(), formation.peak(), formation.current(), active,
                List.copyOf(unlocked), List.copyOf(lit),
                open && !complete && affordable(role, rules.drawCost()), open && complete && !active,
                open && active && next != null && formation.peak() >= next.requiredStar() && affordable(role, next.cost()));
    }

    private void save(Receipt receipt, long seconds) {
        var frozen = payloads.freeze(receipt);
        jdbc.update("""
                INSERT INTO game_hero_astrolabe_receipt(role_id, request_id, receipt_id, operation,
                  drawn_element, node_index, skill_id, asset_revision, payload_json, payload_hash, created_at_seconds)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, receipt.roleId(), receipt.requestId(), receipt.receiptId(), receipt.operation(),
                receipt.drawnElement(), receipt.nodeIndex(), receipt.skillId(), receipt.assetRevision(),
                frozen.json(), frozen.hash(), seconds);
    }

    /** 请求号跨四类操作共享，读冻结快照时同时核对业务参数、归属与版本。 */
    private Receipt replay(String role, String request, Operation op, int index, int skill) {
        return jdbc.query("""
                SELECT operation, node_index, skill_id, drawn_element, receipt_id, asset_revision, payload_json, payload_hash
                FROM game_hero_astrolabe_receipt WHERE role_id=? AND request_id=?
                """, row -> {
            if (!row.next()) {
                return null;
            }
            if (!op.name().equals(row.getString("operation")) || index != row.getInt("node_index")
                    || skill != row.getInt("skill_id")) {
                throw rejected("ASTROLABE_REQUEST_CONFLICT");
            }
            var saved = payloads.read(row.getString("payload_json"), row.getString("payload_hash"), Receipt.class);
            if (!role.equals(saved.roleId()) || !role.equals(saved.actual().roleId())
                    || !role.equals(saved.state().roleId()) || !request.equals(saved.requestId())
                    || !op.name().equals(saved.operation()) || index != saved.nodeIndex() || skill != saved.skillId()
                    || row.getInt("drawn_element") != saved.drawnElement()
                    || !row.getString("receipt_id").equals(saved.receiptId())
                    || row.getLong("asset_revision") != saved.assetRevision()) {
                throw new IllegalStateException("星盘冻结回执与原交易不一致");
            }
            return saved;
        }, role, request);
    }
}
