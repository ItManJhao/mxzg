/**
 * 祭坛遣散、重生的权威事务。角色锁保护资格、阵容清理、原回执和资产发放。
 */
package com.funsgamex.mxzg.altar;

import com.funsgamex.mxzg.altar.AltarRepository.Command;
import com.funsgamex.mxzg.hero.HeroOccupancy;
import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.dreamland.DreamlandService;
import com.funsgamex.mxzg.guild.GuildWarLineupService;
import com.funsgamex.mxzg.hero.HeroMaterialService;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardFeedbackService.Notice;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.trial.TrialService;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AltarService {
    public record SacrificeReceipt(String roleId, String requestId, String receiptId, long assetRevision,
                                   int sacrificedCount, Notice rewardNotice) {}
    public record RebornReceipt(String roleId, String requestId, String receiptId, long assetRevision,
                                Notice rewardNotice) {}

    private final SessionService sessions;
    private final HeroOccupancy occupancy;
    private final RoleRepository roles;
    private final AltarRepository repository;
    private final AltarRules rules;
    private final HeroRepository heroes;
    private final HeroMaterialService materials;
    private final DreamlandService dreamland;
    private final TrialService trial;
    private final GuildWarLineupService guildWar;
    private final InventoryService inventory;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final AssetSyncService sync;
    private final GameClock clock;
    private final ApplicationEventPublisher events;

    /** 装配现有卸装、背包、其他阵容归属和任务来源，变更使用同一角色事务。 */
    AltarService(SessionService sessions, RoleRepository roles, AltarRepository repository, AltarRules rules,
            HeroRepository heroes, HeroMaterialService materials, DreamlandService dreamland, TrialService trial,
            GuildWarLineupService guildWar, InventoryService inventory, RewardGrantService grants,
            RewardFeedbackService feedback, AssetSyncService sync, GameClock clock, ApplicationEventPublisher events,
            HeroOccupancy occupancy) {
        this.sessions = sessions;
        this.occupancy = occupancy;
        this.roles = roles;
        this.repository = repository;
        this.rules = rules;
        this.heroes = heroes;
        this.materials = materials;
        this.dreamland = dreamland;
        this.trial = trial;
        this.guildWar = guildWar;
        this.inventory = inventory;
        this.grants = grants;
        this.feedback = feedback;
        this.sync = sync;
        this.clock = clock;
        this.events = events;
    }

    /** 删除已验明的唯一英雄，将同批返还、VIP 与任务进度和回执一起提交。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public SacrificeReceipt sacrifice(String token, String requestId, List<String> heroIds) {
        requireRequestId(requestId);
        if (heroIds == null || heroIds.isEmpty() || heroIds.size() > AltarRules.MAX_BATCH
                || heroIds.stream().anyMatch(id -> !RewardReceiptPayloads.validId(id))
                || new HashSet<>(heroIds).size() != heroIds.size()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "ALTAR_INVALID_HERO");
        }
        var ids = heroIds.stream().sorted().toList();
        var command = new Command(requestId, "SACRIFICE", String.join(",", ids));
        String roleId = lockRole(token);
        var previous = repository.replay(roleId, command, SacrificeReceipt.class);
        if (previous != null) {
            return previous;
        }
        var actor = repository.requireActor(roleId, AltarRules.MINIMUM_LEVEL);
        long now = clock.epochSeconds();
        var selected = eligible(roleId, ids, now);
        var refunds = rules.sacrificeRefund(selected, actor.vipLevel());
        consume(roleId, ids, selected);
        var notice = settle(roleId, requestId, now, refunds);
        events.publishEvent(new QuestProgressEvent(roleId, QuestMetric.SACRIFICE, 0, selected.size(), now));
        var result = new SacrificeReceipt(roleId, requestId, notice.receiptId(), notice.assetRevision(),
                selected.size(), notice);
        repository.save(roleId, command, result);
        return result;
    }

    /** 按源表扣除重生之叶并发放实际返还；重生不增加遣散任务计数。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public RebornReceipt reborn(String token, String requestId, String heroId) {
        requireRequestId(requestId);
        if (!RewardReceiptPayloads.validId(heroId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "ALTAR_INVALID_HERO");
        }
        var command = new Command(requestId, "REBORN", heroId);
        String roleId = lockRole(token);
        var previous = repository.replay(roleId, command, RebornReceipt.class);
        if (previous != null) {
            return previous;
        }
        repository.requireActor(roleId, AltarRules.REBORN_LEVEL);
        long now = clock.epochSeconds();
        var ids = List.of(heroId);
        var selected = eligible(roleId, ids, now);
        var hero = selected.getFirst();
        var recipe = rules.reborn(hero);
        if (recipe == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ALTAR_REBORN_UNAVAILABLE");
        }
        var refunds = rules.rebornRefund(hero, recipe);
        for (var cost : recipe.cost()) {
            if (!inventory.debit(roleId, cost.itemId(), cost.quantity())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "ALTAR_INSUFFICIENT_LEAVES");
            }
        }
        consume(roleId, ids, selected);
        var notice = settle(roleId, requestId, now, refunds);
        var result = new RebornReceipt(roleId, requestId, notice.receiptId(), notice.assetRevision(), notice);
        repository.save(roleId, command, result);
        return result;
    }

    /** 在同一角色锁内核对归属、占用和删除后的名册下限，失败不改资产。 */
    private List<HeroProfile> eligible(String roleId, List<String> ids, long now) {
        var roster = heroes.list(roleId).stream().collect(Collectors.toMap(HeroProfile::id, Function.identity()));
        if (!roster.keySet().containsAll(ids)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ALTAR_INVALID_HERO");
        }
        occupancy.requireMutable(roleId, ids);
        Set<String> blocked = Set.copyOf(occupancy.altarBlocked(roleId, now));
        var selected = ids.stream().map(roster::get).toList();
        if (selected.stream().anyMatch(hero -> hero.locked() || blocked.contains(hero.id()))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ALTAR_HERO_PROTECTED");
        }
        if (roster.size() == selected.size()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ALTAR_LAST_HERO");
        }
        return selected;
    }

    /** 更新独立阵容，随后按共用卸装规则返包及删除实际英雄。 */
    private void consume(String roleId, List<String> ids, List<HeroProfile> selected) {
        var removed = Set.copyOf(ids);
        repository.markFormationChanges(roleId, ids);
        dreamland.removeAltarHeroes(roleId, removed);
        trial.removeAltarHeroes(roleId, removed);
        guildWar.removeAltarHeroes(roleId, removed);
        if (!materials.remove(roleId, selected)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ALTAR_HERO_PROTECTED");
        }
    }

    /** 装备自动返包随资产快照交付，奖励提示登记本次实际祭坛公式发放。 */
    private Notice settle(String roleId, String requestId, long now, List<Reward> rewards) {
        var actual = grants.grant(roleId, rewards, new RewardGrantService.Context(now, 0),
                ThreadLocalRandom.current());
        sync.changed(roleId);
        return feedback.publish(UUID.randomUUID().toString(), roleId, roles.revision(roleId),
                RewardFeedbackService.Mode.POPUP, actual, requestId);
    }

    /** 角色行锁内复核连接凭证，防止等待期间旧会话被接管。 */
    private String lockRole(String token) {
        String roleId = sessions.requireRole(token);
        roles.lock(roleId);
        if (!roleId.equals(sessions.requireRole(token))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED");
        }
        return roleId;
    }

    private static void requireRequestId(String requestId) {
        if (!RewardReceiptPayloads.validId(requestId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "INVALID_MESSAGE");
        }
    }
}
