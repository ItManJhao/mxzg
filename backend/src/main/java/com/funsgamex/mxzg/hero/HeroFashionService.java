/** 英雄皮肤协议的事务入口。角色权益决定全模板加成，实例外观只影响显示。 */
package com.funsgamex.mxzg.hero;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.commerce.FashionShopService;
import com.funsgamex.mxzg.hero.HeroFashionRepository.Fashion;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class HeroFashionService {
    static final String STATE = "heroFashion.state";
    static final String ACTIVATE = "heroFashion.activate";
    static final String EQUIP = "heroFashion.equip";
    static final String UPGRADE = "heroFashion.upgrade";
    static final String DECOMPOSE = "heroFashion.decompose";
    private static final String INVALID = "HERO_FASHION_INVALID";

    public record State(String roleId, long assetRevision, List<Fashion> fashions, FashionShopService.Status shop) {}
    public record Command(String requestId, int itemId, String heroId, int fashionId, int expectedLevel, int quantity) {}
    /** fragments 在强化时为实扣数量，在分解时为实发数量，其余为零。 */
    public record Receipt(String roleId, long assetRevision, String requestId, String operation,
                          int fashionId, int level, long endTimeSeconds, int fragments) {}
    private record Change(int fashionId, int level, long end, int fragments) {}

    private final SessionService sessions;
    private final RoleRepository roles;
    private final HeroFashionRepository repository;
    private final HeroFashionRules rules;
    private final HeroFashionExpiry expiry;
    private final FashionShopService shop;
    private final HeroOccupancy occupancy;
    private final HeroMainPowerService powers;
    private final InventoryService inventory;
    private final RewardReceiptPayloads payloads;
    private final AssetSyncService sync;
    private final GameClock clock;

    HeroFashionService(SessionService sessions, RoleRepository roles, HeroFashionRepository repository,
                       HeroFashionRules rules, HeroFashionExpiry expiry, FashionShopService shop,
                       HeroOccupancy occupancy, HeroMainPowerService powers, InventoryService inventory,
                       RewardReceiptPayloads payloads, AssetSyncService sync, GameClock clock) {
        this.sessions = sessions;
        this.roles = roles;
        this.repository = repository;
        this.rules = rules;
        this.expiry = expiry;
        this.shop = shop;
        this.occupancy = occupancy;
        this.powers = powers;
        this.inventory = inventory;
        this.payloads = payloads;
        this.sync = sync;
        this.clock = clock;
    }

    /** 仅当有到期权益时回收并同步，正常查询不改变版本。 */
    public State state(String token) {
        String role = lock(token);
        long now = clock.epochSeconds();
        expiry.settle(role, now);
        return new State(role, roles.revision(role), repository.active(role, now), shop.status(role));
    }

    /** 扣调用方选择的券，永久券可直接覆盖体验。 */
    public Receipt activate(String token, Command command) {
        return execute(token, ACTIVATE, command);
    }

    /** 仅本人的匹配实例可换装，零表示恢复原皮。 */
    public Receipt equip(String token, Command command) {
        return execute(token, EQUIP, command);
    }

    /** 一次只升一级，使用当前档位价格。 */
    public Receipt upgrade(String token, Command command) {
        return execute(token, UPGRADE, command);
    }

    /** 分解库存券并回执碎片数量，不重复发送通用奖窗。 */
    public Receipt decompose(String token, Command command) {
        return execute(token, DECOMPOSE, command);
    }

    private String lock(String token) {
        String role = sessions.requireRole(token);
        roles.lock(role);
        if (!role.equals(sessions.requireRole(token))) {
            throw rejected("UNAUTHENTICATED");
        }
        return role;
    }

    /** 在清理到期与检查库存前先重放原单，避免同请求重复扣发或放大版本。 */
    private Receipt execute(String token, String operation, Command command) {
        if (command == null || !RewardReceiptPayloads.validId(command.requestId())
                || command.itemId() < 0 || command.fashionId() < 0 || command.expectedLevel() < 0 || command.quantity() < 0) {
            throw rejected(INVALID);
        }
        String role = lock(token);
        String fingerprint = payloads.freeze(List.of(operation, command)).hash();
        var previous = repository.replay(role, command.requestId(), fingerprint);
        if (previous != null) {
            return previous;
        }
        long now = clock.epochSeconds();
        expiry.settle(role, now);
        var change = switch (operation) {
            case ACTIVATE -> unlock(role, command.itemId(), now);
            case EQUIP -> wear(role, command, now);
            case UPGRADE -> enhance(role, command, now);
            case DECOMPOSE -> recycle(role, command);
            default -> throw rejected(INVALID);
        };
        if (operation.equals(ACTIVATE) || operation.equals(UPGRADE)) {
            powers.observe(role);
        }
        sync.changed(role);
        var result = new Receipt(role, roles.revision(role), command.requestId(), operation, change.fashionId(),
                change.level(), change.end(), change.fragments());
        repository.record(result, fingerprint, now);
        return result;
    }

    private Change unlock(String role, int itemId, long now) {
        var voucher = ticket(itemId);
        if (!repository.ownsTemplate(role, voucher.templateId())) {
            throw rejected("HERO_FASHION_NO_HERO");
        }
        var previous = find(role, voucher.fashionId(), now);
        if (previous != null) {
            if (previous.endTimeSeconds() == 0) {
                throw rejected("HERO_FASHION_ALREADY_PERMANENT");
            }
            if (voucher.seconds() != 0) {
                throw rejected("HERO_FASHION_TRIAL_ACTIVE");
            }
        }
        long end = voucher.seconds() == 0 ? 0 : Math.addExact(now, voucher.seconds());
        debit(role, itemId, 1);
        repository.activate(role, new Fashion(voucher.fashionId(), voucher.templateId(), 0, end), previous != null);
        return new Change(voucher.fashionId(), 0, end, 0);
    }

    private Change wear(String role, Command command, long now) {
        if (!RewardReceiptPayloads.validId(command.heroId())) {
            throw rejected(INVALID);
        }
        occupancy.requireMutable(role, command.heroId());
        int id = command.fashionId();
        var current = id == 0 ? null : requireActive(role, id, now);
        repository.equip(role, command.heroId(), id);
        return current == null ? new Change(0, 0, 0, 0) : new Change(id, current.level(), current.endTimeSeconds(), 0);
    }

    private Change enhance(String role, Command command, long now) {
        var current = requireActive(role, command.fashionId(), now);
        if (current.endTimeSeconds() != 0) {
            throw rejected("HERO_FASHION_TRIAL_NO_UPGRADE");
        }
        if (current.level() == HeroFashionRules.MAX_LEVEL) {
            throw rejected("HERO_FASHION_MAX_LEVEL");
        }
        if (command.expectedLevel() != current.level()) {
            throw rejected("HERO_FASHION_CHANGED");
        }
        int cost = rules.cost(current.fashionId(), current.level());
        debit(role, HeroFashionRules.FRAGMENT, cost);
        repository.upgrade(role, current);
        return new Change(current.fashionId(), current.level() + 1, 0, cost);
    }

    private Change recycle(String role, Command command) {
        var voucher = ticket(command.itemId());
        int quantity = command.quantity();
        if (quantity <= 0 || quantity > Integer.MAX_VALUE / voucher.fragments()) {
            throw rejected(INVALID);
        }
        int fragments = quantity * voucher.fragments();
        debit(role, command.itemId(), quantity);
        inventory.credit(role, HeroFashionRules.FRAGMENT, fragments);
        return new Change(voucher.fashionId(), 0, 0, fragments);
    }

    private void debit(String role, int item, int quantity) {
        if (!inventory.debit(role, item, quantity)) {
            throw rejected("HERO_FASHION_ITEM_LACK");
        }
    }

    private HeroFashionRules.Voucher ticket(int item) {
        var voucher = rules.voucher(item);
        if (voucher == null) {
            throw rejected(INVALID);
        }
        return voucher;
    }

    private Fashion find(String role, int id, long now) {
        return repository.active(role, now).stream().filter(f -> f.fashionId() == id).findFirst().orElse(null);
    }

    private Fashion requireActive(String role, int id, long now) {
        var current = find(role, id, now);
        if (current == null) {
            throw rejected("HERO_FASHION_INACTIVE");
        }
        return current;
    }
}
