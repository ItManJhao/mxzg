/** 时光神殿查询与交易入口。角色锁内复核资格和全部材料，同一事务改名册、扣发资产、保存回执。 */
package com.funsgamex.mxzg.hero;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.hero.TimeTempleRepository.Candidate;
import com.funsgamex.mxzg.hero.TimeTempleRules.Plan;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.world.WorldLevelService;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class TimeTempleService {
    static final String SWITCH = "timeTemple.switch";
    static final String ROLLBACK = "timeTemple.rollback";
    static final String INVALID = "TIME_TEMPLE_INVALID";
    static final String CHANGED = "TIME_TEMPLE_CHANGED";

    public record Source(String heroId, String switchBlock, String rollbackBlock) {}
    public record Overview(String roleId, long assetRevision, List<Source> sources, List<String> materialIds) {}
    public record Preview(String roleId, long assetRevision, String heroId, int level, int watchCost,
                          List<Reward> rewards) {}
    public record Command(String requestId, String heroId, int expectedTemplateId, int expectedStar,
                          int expectedEvolutionLevel, int expectedLevel, int targetTemplateId,
                          List<String> materialIds, int expectedWatchCost) {}
    public record Receipt(String roleId, long assetRevision, String requestId, String operation, String heroId,
                          int templateId, int star, int level, int watchCost, List<Reward> rewards) {}

    private final SessionService sessions;
    private final RoleRepository roles;
    private final WorldLevelService worlds;
    private final TimeTempleRepository temple;
    private final TimeTempleRules rules;
    private final HeroRepository heroes;
    private final HeroOccupancy occupancy;
    private final HeroMaterialService materials;
    private final HeroMainPowerService powers;
    private final InventoryService inventory;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final AssetSyncService sync;
    private final GameClock clock;

    TimeTempleService(SessionService sessions, RoleRepository roles, WorldLevelService worlds,
                      TimeTempleRepository temple, TimeTempleRules rules, HeroRepository heroes,
                      HeroOccupancy occupancy, HeroMaterialService materials, HeroMainPowerService powers,
                      InventoryService inventory, RewardGrantService grants, RewardFeedbackService feedback,
                      RewardReceiptPayloads payloads, AssetSyncService sync, GameClock clock) {
        this.sessions = sessions;
        this.roles = roles;
        this.worlds = worlds;
        this.temple = temple;
        this.rules = rules;
        this.heroes = heroes;
        this.occupancy = occupancy;
        this.materials = materials;
        this.powers = powers;
        this.inventory = inventory;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.sync = sync;
        this.clock = clock;
    }

    /** 按同一资产版本和游戏秒返回高星实例的两种禁用原因，以及当前可选五星材料。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Overview overview(String token) {
        String role = lock(token);
        requireOpen(role);
        var roster = temple.candidates(role, List.of());
        var blocked = occupancy.consumptionBlocked(role, roster.keySet(), clock.epochSeconds());
        var sources = new ArrayList<Source>();
        var available = new ArrayList<String>();
        for (var hero : roster.values()) {
            boolean occupied = blocked.contains(hero.id());
            if (hero.star() >= 10) {
                sources.add(new Source(hero.id(), rules.blocked(hero, false, occupied),
                        rules.blocked(hero, true, occupied)));
            } else if (!occupied && !hero.locked() && rules.pure(hero)) {
                available.add(hero.id());
            }
        }
        return new Overview(role, roles.revision(role), List.copyOf(sources), List.copyOf(available));
    }

    /** 预览不扣费也不预留实例，怀表不足仍可查看完整返还。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Preview preview(String token, String heroId) {
        if (!RewardReceiptPayloads.validId(heroId)) {
            throw rejected(INVALID);
        }
        String role = lock(token);
        requireOpen(role);
        var ids = List.of(heroId);
        var source = requireSource(temple.candidates(role, ids).get(heroId), true);
        requireAvailable(role, ids, clock.epochSeconds());
        var plan = rules.rollback(source);
        return new Preview(role, roles.revision(role), heroId, plan.level(), plan.watchCost(), plan.rewards());
    }

    /** 原位降星，清空进化并按服务端同源预览一次性返还成长投入。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt rollback(String token, Command command) {
        return execute(token, ROLLBACK, command);
    }

    /** 原位置换模板，材料全部通过校验后才允许扣费与移除。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt switchHero(String token, Command command) {
        return execute(token, SWITCH, command);
    }

    /** 重放优先于门槛与实时名册。置换只减员，回退仅返堆叠物和金币，均不占用新英雄格。 */
    private Receipt execute(String token, String operation, Command input) {
        var command = normalize(input);
        String role = lock(token);
        String fingerprint = payloads.freeze(List.of(operation, command)).hash();
        var previous = temple.replay(role, command.requestId(), fingerprint);
        if (previous != null) {
            return previous;
        }
        requireOpen(role);
        boolean rollback = ROLLBACK.equals(operation);
        var ids = new ArrayList<>(command.materialIds());
        if (new HashSet<>(ids).size() != ids.size() || ids.contains(command.heroId())
                || rollback && (command.targetTemplateId() != 0 || !ids.isEmpty())) {
            throw rejected(INVALID);
        }
        ids.add(command.heroId());
        var roster = temple.candidates(role, ids);
        var source = requireSource(roster.get(command.heroId()), rollback);
        if (source.templateId() != command.expectedTemplateId() || source.star() != command.expectedStar()
                || source.level() != command.expectedLevel() || source.evolutionLevel() != command.expectedEvolutionLevel()) {
            throw rejected(CHANGED);
        }
        var plan = rollback ? rules.rollback(source) : rules.exchange(source, command.targetTemplateId(),
                command.materialIds().size());
        if (command.expectedWatchCost() != plan.watchCost()) {
            throw rejected(CHANGED);
        }
        requireMaterials(roster, command);
        long now = clock.epochSeconds();
        requireAvailable(role, ids, now);
        if (rollback) {
            grants.requireSupportedPlan(plan.rewards());
            debit(role, plan);
            temple.rollback(role, source, plan.level());
        } else {
            exchange(role, command, plan);
        }
        var actual = rollback ? grants.grant(role, plan.rewards(), new RewardGrantService.Context(now, 0),
                ThreadLocalRandom.current()) : null;
        if (actual != null && actual.items().stream().anyMatch(item -> item.ignored() != 0)) {
            throw rejected(CHANGED);
        }
        powers.observe(role);
        sync.changed(role);
        var receipt = new Receipt(role, roles.revision(role), command.requestId(), operation, source.id(),
                plan.templateId(), plan.star(), plan.level(), plan.watchCost(), plan.rewards());
        temple.record(receipt, fingerprint, now);
        if (actual != null) {
            feedback.publish(UUID.randomUUID().toString(), role, receipt.assetRevision(),
                    RewardFeedbackService.Mode.POPUP, actual, command.requestId());
        }
        return receipt;
    }

    /** 当前四种穿戴均按槽位校验，无职业白名单。换模前用现行名册校验所有槽位，不卸源英雄的装备。 */
    private void exchange(String role, Command command, Plan plan) {
        List<HeroProfile> roster;
        try {
            roster = heroes.list(role);
        } catch (IllegalStateException incompatible) {
            throw rejected("TIME_TEMPLE_EQUIPMENT");
        }
        var source = roster.stream().filter(hero -> hero.id().equals(command.heroId()))
                .findFirst().orElseThrow(() -> rejected(CHANGED));
        var consumed = roster.stream().filter(hero -> command.materialIds().contains(hero.id())).toList();
        if (consumed.size() != command.materialIds().size()) {
            throw rejected(CHANGED);
        }
        debit(role, plan);
        if (!materials.remove(role, consumed) || !heroes.replaceTemplate(role, source, plan.templateId())) {
            throw rejected(CHANGED);
        }
        heroes.recordIllustration(role, plan.templateId(), plan.star());
    }

    private void debit(String role, Plan plan) {
        if (!inventory.debit(role, TimeTempleRules.WATCH, plan.watchCost())) {
            throw rejected("TIME_TEMPLE_WATCH");
        }
    }

    /** 新单只受理本人的准确模板与原始五星，重复和源实例混入已在取名册前拒绝。 */
    private void requireMaterials(Map<String, Candidate> roster, Command command) {
        for (String id : command.materialIds()) {
            var hero = roster.get(id);
            if (hero == null || hero.templateId() != command.targetTemplateId() || !rules.pure(hero)) {
                throw rejected("TIME_TEMPLE_MATERIAL");
            }
            if (hero.locked()) {
                throw rejected("TIME_TEMPLE_HERO_LOCKED");
            }
        }
    }

    private Candidate requireSource(Candidate hero, boolean rollback) {
        if (hero == null) {
            throw rejected(CHANGED);
        }
        String reason = rules.blocked(hero, rollback, false);
        if (!reason.isEmpty()) {
            throw rejected(reason);
        }
        return hero;
    }

    /** 一批实例共用同一时刻，避免检查中撞到跨日或轮次截止。 */
    private void requireAvailable(String role, List<String> ids, long now) {
        try {
            occupancy.requireConsumable(role, ids, now);
        } catch (ResponseStatusException blocked) {
            if ("HERO_PROPHET_SWAP_PENDING".equals(blocked.getReason())
                    || "DRAGON_HERO_OCCUPIED".equals(blocked.getReason())) {
                throw rejected("TIME_TEMPLE_OCCUPIED");
            }
            throw blocked;
        }
    }

    private String lock(String token) {
        String role = sessions.requireRole(token);
        roles.lock(role);
        if (!role.equals(sessions.requireRole(token))) {
            throw rejected("UNAUTHENTICATED");
        }
        return role;
    }

    private void requireOpen(String role) {
        var profile = roles.findById(role).orElseThrow();
        if (!rules.open(profile.level(), worlds.current(profile.serverId()).level())) {
            throw rejected("TIME_TEMPLE_LOCKED");
        }
    }

    /** 排序仅消除顺序差异，不合并重复 ID。合法重试必须命中同操作、同实例、同报价。 */
    private static Command normalize(Command command) {
        if (command == null || !RewardReceiptPayloads.validId(command.requestId())
                || !RewardReceiptPayloads.validId(command.heroId()) || command.materialIds() == null
                || command.materialIds().size() > TimeTempleRules.MAX_MATERIALS
                || command.materialIds().stream().anyMatch(id -> !RewardReceiptPayloads.validId(id))
                || command.expectedTemplateId() < 0 || command.expectedStar() < 0 || command.expectedLevel() < 0
                || command.expectedEvolutionLevel() < 0 || command.expectedWatchCost() < 0
                || command.targetTemplateId() < 0) {
            throw rejected(INVALID);
        }
        return new Command(command.requestId(), command.heroId(), command.expectedTemplateId(), command.expectedStar(),
                command.expectedEvolutionLevel(), command.expectedLevel(), command.targetTemplateId(),
                command.materialIds().stream().sorted().toList(), command.expectedWatchCost());
    }
}
