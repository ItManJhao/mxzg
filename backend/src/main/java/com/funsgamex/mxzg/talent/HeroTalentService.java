/** 英雄天赋领悟、升级与遗忘。三种操作共享角色锁及请求号，资产变动与天赋回执同事务提交。 */
package com.funsgamex.mxzg.talent;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.hero.HeroOccupancy;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.talent.HeroTalentState.Slot;
import com.funsgamex.mxzg.time.GameClock;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class HeroTalentService {
    static final String INVALID = "HERO_TALENT_REQUEST_INVALID";
    private static final int MANA = 901401;
    private enum Operation { LEARN, UPGRADE, FORGET }
    private record Command(String requestId, Operation operation, String heroId, int slot, int skillType) {}

    /** 技能和等级为操作后的槽状态，仅遗忘携带实际返还。 */
    public record Receipt(String roleId, String requestId, String receiptId, String operation, String heroId,
                          int slot, int skillType, int level, long assetRevision, RewardGrantResult actual,
                          HeroProfile hero) {}

    private final SessionService sessions;
    private final RoleRepository roles;
    private final HeroRepository heroes;
    private final HeroOccupancy occupancy;
    private final HeroMainPowerService powers;
    private final HeroTalentRules rules;
    private final InventoryService inventory;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final RewardReceiptPayloads payloads;
    private final AssetSyncService sync;
    private final JdbcTemplate jdbc;
    private final GameClock clock;

    HeroTalentService(SessionService sessions, RoleRepository roles, HeroRepository heroes, HeroOccupancy occupancy,
                      HeroMainPowerService powers, HeroTalentRules rules, InventoryService inventory,
                      RewardGrantService grants, RewardFeedbackService feedback, RewardReceiptPayloads payloads,
                      AssetSyncService sync, JdbcTemplate jdbc, GameClock clock) {
        this.sessions = sessions;
        this.roles = roles;
        this.heroes = heroes;
        this.occupancy = occupancy;
        this.powers = powers;
        this.rules = rules;
        this.inventory = inventory;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.sync = sync;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** 两个槽独立解锁，历史空槽重学不再要求当前星级。 */
    public Receipt learn(String token, String requestId, String heroId, int slot, int skillType) {
        return settle(token, new Command(requestId, Operation.LEARN, heroId, slot, skillType));
    }

    /** 只允许按天赋表逐级培养。 */
    public Receipt upgrade(String token, String requestId, String heroId, int slot) {
        return settle(token, new Command(requestId, Operation.UPGRADE, heroId, slot, 0));
    }

    /** 消耗钻石返还魔力，保留解锁记录。 */
    public Receipt forget(String token, String requestId, String heroId, int slot) {
        return settle(token, new Command(requestId, Operation.FORGET, heroId, slot, 0));
    }

    /** 先重放再查名册，保证英雄已被消耗或处于待置换中仍可恢复原回执。 */
    private Receipt settle(String token, Command command) {
        if (!RewardReceiptPayloads.validId(command.requestId()) || !RewardReceiptPayloads.validId(command.heroId())) {
            throw rejected(INVALID);
        }
        String role = sessions.requireRole(token);
        roles.lock(role);
        if (!role.equals(sessions.requireRole(token))) {
            throw rejected("UNAUTHENTICATED");
        }
        var previous = replay(role, command);
        if (previous != null) {
            return previous;
        }
        if (command.slot() < 1 || command.slot() > 2) {
            throw rejected(INVALID);
        }
        occupancy.requireMutable(role, command.heroId());
        var hero = heroes.find(role, command.heroId()).orElseThrow(() -> rejected("HERO_TALENT_HERO_NOT_FOUND"));
        var current = hero.talents().slots().stream().filter(s -> s.slot() == command.slot()).findFirst().orElse(null);
        var entry = quote(hero, current, command);
        long now = clock.epochSeconds();
        boolean forget = command.operation() == Operation.FORGET;
        var actual = pay(role, entry, forget, now);
        var result = new Slot(command.slot(), forget ? 0 : entry.skillType(), forget ? 0 : entry.level());
        write(role, hero.id(), result, current == null);
        powers.observe(role);
        sync.changed(role);
        var receipt = new Receipt(role, command.requestId(), UUID.randomUUID().toString(), command.operation().name(),
                hero.id(), result.slot(), result.skillType(), result.level(), roles.revision(role), actual,
                heroes.find(role, hero.id()).orElseThrow());
        var frozen = save(receipt, command.skillType(), now);
        if (forget) {
            feedback.publish(receipt.receiptId(), role, receipt.assetRevision(), RewardFeedbackService.Mode.POPUP,
                    actual, command.requestId());
        }
        return frozen;
    }

    /** 领悟和升级按目标级报价，遗忘按当前级报价。 */
    private HeroTalentRules.Entry quote(HeroProfile hero, Slot current, Command command) {
        if (command.operation() == Operation.LEARN) {
            if (current == null && hero.star() < rules.unlockStar(command.slot())) {
                throw rejected("HERO_TALENT_STAR_REQUIRED");
            }
            if (current != null && current.level() > 0) {
                throw rejected("HERO_TALENT_NOT_EMPTY");
            }
            var entry = rules.find(command.skillType(), 1);
            if (entry == null) {
                throw rejected("HERO_TALENT_SKILL_INVALID");
            }
            if (hero.talents().slots().stream().anyMatch(s -> s.skillType() == entry.skillType())) {
                throw rejected("HERO_TALENT_DUPLICATE");
            }
            return entry;
        }
        if (current == null || current.level() == 0) {
            throw rejected("HERO_TALENT_NOT_LEARNED");
        }
        int level = command.operation() == Operation.UPGRADE ? current.level() + 1 : current.level();
        var entry = rules.find(current.skillType(), level);
        if (entry == null) {
            throw rejected("HERO_TALENT_MAX_LEVEL");
        }
        return entry;
    }

    private RewardGrantResult pay(String role, HeroTalentRules.Entry entry, boolean forget, long now) {
        if (forget) {
            if (!roles.debitDiamonds(role, entry.diamondCost())) {
                throw rejected("HERO_TALENT_DIAMONDS_INSUFFICIENT");
            }
            return grants.grant(role, List.of(new RewardGrantService.Reward(MANA, entry.manaRefund())),
                    new RewardGrantService.Context(now, 0), ThreadLocalRandom.current());
        }
        if (!inventory.debit(role, entry.stoneItemId(), entry.stoneCount())
                || (entry.manaCost() > 0 && !inventory.debit(role, MANA, entry.manaCost()))) {
            throw rejected("HERO_TALENT_MATERIAL_INSUFFICIENT");
        }
        return null;
    }

    private void write(String role, String hero, Slot slot, boolean first) {
        if (first) {
            jdbc.update("INSERT INTO game_hero_talent(role_id,hero_id,slot,skill_type,level) VALUES (?,?,?,?,?)",
                    role, hero, slot.slot(), slot.skillType(), slot.level());
        } else if (jdbc.update("""
                UPDATE game_hero_talent SET skill_type=?, level=?
                WHERE role_id=? AND hero_id=? AND slot=?
                """, slot.skillType(), slot.level(), role, hero, slot.slot()) != 1) {
            throw new IllegalStateException("角色锁内天赋记录丢失");
        }
    }

    /** 只冻结可下发的英雄投影，首个响应和重放都不携带内部战斗字段。 */
    private Receipt save(Receipt receipt, int requestedSkill, long now) {
        var frozen = payloads.freeze(receipt);
        jdbc.update("""
                INSERT INTO game_hero_talent_receipt(role_id, request_id, receipt_id, operation, hero_id,
                  slot, skill_type, asset_revision, payload_json, payload_hash, created_at_seconds)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, receipt.roleId(), receipt.requestId(), receipt.receiptId(), receipt.operation(), receipt.heroId(),
                receipt.slot(), requestedSkill, receipt.assetRevision(), frozen.json(), frozen.hash(), now);
        return payloads.read(frozen.json(), frozen.hash(), Receipt.class);
    }

    /** 角色、请求号跨三类操作共享。以原始请求参数判冲突，结果中的技能等级与冻结英雄相互核验。 */
    private Receipt replay(String role, Command command) {
        return jdbc.query("""
                SELECT receipt_id, operation, hero_id, slot, skill_type, asset_revision, payload_json, payload_hash
                FROM game_hero_talent_receipt WHERE role_id=? AND request_id=?
                """, row -> {
            if (!row.next()) {
                return null;
            }
            if (!command.operation().name().equals(row.getString("operation"))
                    || !command.heroId().equals(row.getString("hero_id")) || command.slot() != row.getInt("slot")
                    || command.skillType() != row.getInt("skill_type")) {
                throw rejected("HERO_TALENT_REQUEST_CONFLICT");
            }
            var saved = payloads.read(row.getString("payload_json"), row.getString("payload_hash"), Receipt.class);
            if (!role.equals(saved.roleId()) || !command.requestId().equals(saved.requestId())
                    || !row.getString("receipt_id").equals(saved.receiptId())
                    || !command.operation().name().equals(saved.operation()) || !command.heroId().equals(saved.heroId())
                    || !saved.heroId().equals(saved.hero().id()) || command.slot() != saved.slot()
                    || (command.operation() == Operation.LEARN && command.skillType() != saved.skillType())
                    || (command.operation() == Operation.FORGET) != (saved.actual() != null)
                    || (saved.actual() != null && !role.equals(saved.actual().roleId()))
                    || !saved.hero().talents().slots().contains(new Slot(saved.slot(), saved.skillType(), saved.level()))
                    || row.getLong("asset_revision") != saved.assetRevision()) {
                throw new IllegalStateException("天赋冻结回执与原交易不一致");
            }
            return saved;
        }, role, command.requestId());
    }
}
