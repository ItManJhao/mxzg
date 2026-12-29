/** 共鸣魔方角色锁事务入口。真实培养永远留在英雄表，魔方只记槽位、占用、到期秒和冻结回执。 */
package com.funsgamex.mxzg.magiccube;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.hero.HeroArtifactRepository;
import com.funsgamex.mxzg.hero.HeroArtifactRules;
import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.hero.HeroOccupancy;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.world.WorldLevelService;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class MagicCubeService implements AssetSyncService.Projection {
    static final String STATE = "magicCube.state";
    static final String PLACE = "magicCube.place";
    static final String REMOVE = "magicCube.remove";
    static final String UNLOCK = "magicCube.unlock";
    static final String CLEAR = "magicCube.clearCooldown";

    public record Slot(int slotIndex, String heroId, long cooldownUntilSeconds) {}
    public record State(String roleId, long assetRevision, int openSlots, int anchorLevel, int anchorStage,
                        List<String> guardians, List<Slot> slots) {}
    public record Receipt(String roleId, long assetRevision, String requestId, String operation, State state) {}

    private final SessionService sessions;
    private final RoleRepository roles;
    private final WorldLevelService worlds;
    private final MagicCubeRepository repository;
    private final MagicCubeRules rules;
    private final HeroRepository heroes;
    private final HeroOccupancy occupancy;
    private final HeroMainPowerService powers;
    private final HeroArtifactRepository artifacts;
    private final HeroArtifactRules artifactRules;
    private final InventoryService inventory;
    private final AssetSyncService sync;
    private final RewardReceiptPayloads payloads;
    private final GameClock clock;

    MagicCubeService(SessionService sessions, RoleRepository roles, WorldLevelService worlds,
                     MagicCubeRepository repository, MagicCubeRules rules, HeroRepository heroes,
                     HeroOccupancy occupancy, HeroMainPowerService powers, HeroArtifactRepository artifacts,
                     HeroArtifactRules artifactRules, InventoryService inventory, AssetSyncService sync,
                     RewardReceiptPayloads payloads, GameClock clock) {
        this.sessions = sessions;
        this.roles = roles;
        this.worlds = worlds;
        this.repository = repository;
        this.rules = rules;
        this.heroes = heroes;
        this.occupancy = occupancy;
        this.powers = powers;
        this.artifacts = artifacts;
        this.artifactRules = artifactRules;
        this.inventory = inventory;
        this.sync = sync;
        this.payloads = payloads;
        this.clock = clock;
    }

    /** 未建档按一空槽返回。查询与写入共用锁内身份复核，读路径不补行、不清冷却。 */
    public State state(String token) {
        String role = lock(token);
        requireOpen(role);
        return snapshot(role, clock.epochSeconds());
    }

    /** 槽号从 1 开始，允许同模板不同实例。 */
    public Receipt place(String token, String requestId, int slotIndex, String heroId) {
        return execute(token, requestId, PLACE, slotIndex, heroId);
    }

    /** 手动取下才开启冷却，失去等级门槛的圣器随本次事务退回。 */
    public Receipt remove(String token, String requestId, int slotIndex) {
        return execute(token, requestId, REMOVE, slotIndex, "");
    }

    /** 期望值是当前已开数量，重试不得误开下一格。 */
    public Receipt unlock(String token, String requestId, int expectedOpenCount) {
        return execute(token, requestId, UNLOCK, expectedOpenCount, "");
    }

    /** 到期秒即可免费放入，拒绝在到期时多扣钻。 */
    public Receipt clearCooldown(String token, String requestId, int slotIndex) {
        return execute(token, requestId, CLEAR, slotIndex, "");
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
        if (profile.level() < rules.minimumLevel()
                || worlds.current(profile.serverId()).level() < rules.minimumWorldLevel()) {
            throw rejected("MAGIC_CUBE_LOCKED");
        }
    }

    private State snapshot(String role, long now) {
        var roster = heroes.roster(role, now);
        // 同级英雄的体验皮肤可能刚过期。读路径计算虚拟出槽，绝不在查询中落库。
        var active = roster.heroes().stream().filter(HeroProfile::inMagicCubeSlot)
                .map(HeroProfile::id).collect(java.util.stream.Collectors.toSet());
        var slots = repository.board(role).slots().stream()
                .map(slot -> slot.heroId() == null || active.contains(slot.heroId())
                        ? slot : new Slot(slot.slotIndex(), null, 0)).toList();
        return new State(role, roles.revision(role), slots.size(), roster.anchorLevel(), roster.anchorStage(),
                roster.guardians(), slots);
    }

    /** 四个写入口共享同一幂等域。先恢复原单，再看实时门槛、目标与费用。 */
    private Receipt execute(String token, String id, String operation, int index, String hero) {
        if (!RewardReceiptPayloads.validId(id) || hero == null) {
            throw rejected("INVALID_MESSAGE");
        }
        String role = lock(token);
        String fingerprint = payloads.freeze(List.of(operation, index, hero)).hash();
        var saved = repository.replay(role, id, fingerprint);
        if (saved != null) {
            return saved;
        }
        requireOpen(role);
        long now = clock.epochSeconds();
        // 先按本次操作的时点收敛，再校验槽位。保证回执和同版本名册一致。
        settle(role, now);
        var board = repository.board(role);
        int count = board.slots().size();
        if (UNLOCK.equals(operation)) {
            expand(role, board, index);
        } else {
            if (index <= 0 || index > count) {
                throw rejected("MAGIC_CUBE_INVALID_SLOT");
            }
            Slot slot = board.slots().get(index - 1);
            switch (operation) {
                case PLACE -> insert(role, board, slot, hero, now);
                case REMOVE -> takeOut(role, slot, now);
                case CLEAR -> clear(role, slot, now);
                default -> throw rejected("INVALID_MESSAGE");
            }
        }
        if (PLACE.equals(operation) || REMOVE.equals(operation)) {
            powers.observe(role);
        }
        sync.changed(role);
        var state = snapshot(role, now);
        var receipt = new Receipt(role, state.assetRevision(), id, operation, state);
        repository.record(receipt, fingerprint, now);
        return receipt;
    }

    private void expand(String role, MagicCubeRepository.Board board, int expected) {
        int count = board.slots().size();
        if (count != expected) {
            throw rejected("MAGIC_CUBE_CHANGED");
        }
        if (count >= rules.maxSlots()) {
            throw rejected("MAGIC_CUBE_FULL");
        }
        if (!inventory.debit(role, rules.crystalItemId(), rules.unlockCost(count + 1))) {
            throw rejected("MAGIC_CUBE_CRYSTAL_LACK");
        }
        repository.saveCount(role, board, count + 1);
    }

    private void insert(String role, MagicCubeRepository.Board board, Slot slot, String hero, long now) {
        if (slot.heroId() != null) {
            throw rejected("MAGIC_CUBE_SLOT_OCCUPIED");
        }
        if (now < slot.cooldownUntilSeconds()) {
            throw rejected("MAGIC_CUBE_COOLDOWN");
        }
        var roster = heroes.roster(role, now);
        if (roster.guardians().size() < rules.guardianCount()) {
            throw rejected("MAGIC_CUBE_NOT_READY");
        }
        if (roster.heroes().stream().noneMatch(row -> row.id().equals(hero))) {
            throw rejected("HERO_NOT_FOUND");
        }
        if (roster.guardians().contains(hero)) {
            throw rejected("MAGIC_CUBE_GUARDIAN");
        }
        if (board.slots().stream().anyMatch(row -> hero.equals(row.heroId()))) {
            throw rejected("MAGIC_CUBE_IN_SLOT");
        }
        occupancy.requireMutable(role, hero);
        repository.saveCount(role, board, board.slots().size());
        repository.set(role, slot.slotIndex(), hero, 0);
    }

    private void takeOut(String role, Slot slot, long now) {
        if (slot.heroId() == null) {
            throw rejected("MAGIC_CUBE_EMPTY");
        }
        repository.set(role, slot.slotIndex(), null, Math.addExact(now, rules.cooldownSeconds()));
        heroes.find(role, slot.heroId()).ifPresent(hero -> returnArtifacts(role, hero, artifacts.list(role)));
    }

    private void clear(String role, Slot slot, long now) {
        if (slot.heroId() != null || now >= slot.cooldownUntilSeconds()) {
            throw rejected("MAGIC_CUBE_NO_COOLDOWN");
        }
        if (!roles.debitDiamonds(role, rules.clearCost())) {
            throw rejected("INSUFFICIENT_DIAMONDS");
        }
        repository.set(role, slot.slotIndex(), null, 0);
    }

    /** 在持锁的资产事务提交前按最终名册收敛。晋榜、名册不足或实例消失都释放槽位，无冷却。 */
    @Override
    public void reconcile(String role) {
        var roster = settle(role, clock.epochSeconds());
        if (!roster.isEmpty()) {
            // 仅投影当前值，不因购物、到期等无关资产事务更新战力峰值与任务。
            powers.projectCurrentFromRoster(role, roster);
        }
    }

    /** 返回已排除失效圣器与晋榜占用的名册。无槽员时不读取英雄及穿戴。 */
    private List<HeroProfile> settle(String role, long now) {
        var members = repository.members(role);
        if (members.isEmpty()) {
            return List.of();
        }
        var roster = heroes.list(role, now);
        var items = artifacts.list(role);
        for (String id : members) {
            var current = roster.stream().filter(hero -> hero.id().equals(id)).findFirst();
            if (current.isEmpty() || !current.get().inMagicCubeSlot()) {
                repository.release(role, id);
            }
            current.ifPresent(hero -> returnArtifacts(role, hero, items));
        }
        return roster;
    }

    /** 精灵尚无合法穿戴行。圣器只解除不再满足条件的穿戴，保留付费激活记录和原实例。 */
    private void returnArtifacts(String role, HeroProfile hero, List<HeroArtifactRepository.Item> items) {
        for (var item : items) {
            if (hero.id().equals(item.heroId()) && !artifactRules.eligible(hero, item.slot())) {
                artifacts.remove(role, item);
            }
        }
    }
}
