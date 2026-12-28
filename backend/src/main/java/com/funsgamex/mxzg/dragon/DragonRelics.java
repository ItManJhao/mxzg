/** 圣龙养成与日商的扣退计算。只在角色锁事务中使用，新增背包奖励统一交由调用方发放。 */
package com.funsgamex.mxzg.dragon;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.role.RoleRepository;
import java.util.*;
import org.springframework.stereotype.Component;

@Component
final class DragonRelics {
    private final InventoryService inventory;
    private final RoleRepository roles;

    DragonRelics(InventoryService inventory, RoleRepository roles) {
        this.inventory = inventory;
        this.roles = roles;
    }

    /** 上海自然日已购数由仓储加载时折算，限额检查先于乘法。 */
    void buy(DragonData data, int count) {
        var shop = DragonRules.shop();
        if (count < 1 || count > shop.limit() - data.purchased) {
            throw rejected("DRAGON_SHOP_LIMIT");
        }
        spend(data.role, 900001, (long) count * shop.price());
        data.purchased += count;
        data.reward(shop.itemId(), count);
    }

    void level(DragonData data, int expected) {
        if (expected != data.level || DragonRules.level(data.level + 1) == null) {
            throw rejected("DRAGON_LEVEL_INVALID");
        }
        DragonRules.level(data.level).costs().forEach((id, count) -> spend(data.role, id, count));
        data.level++;
        data.powerChanged = true;
    }

    void equip(DragonData data, DragonCommand.Equip command) {
        requireUnlocked(data, command.slot());
        var target = new ArrayList<>(data.relics);
        target.set(command.slot() - 1, command.relicId());
        swap(data, target);
    }

    /** 按完整四槽计算净额，纯换位不需要另持一份。先完成全部校验再扣差额。 */
    void swap(DragonData data, List<Integer> target) {
        if (target.size() != 4 || target.equals(data.relics)) {
            throw rejected("DRAGON_SLOTS_INVALID");
        }
        var kinds = new HashSet<Integer>();
        var changes = new TreeMap<Integer, Integer>();
        for (int index = 0; index < 4; index++) {
            int id = target.get(index);
            if (id != 0) {
                requireUnlocked(data, index + 1);
                if (!kinds.add(relic(id).kind())) {
                    throw rejected("DRAGON_RELIC_DUPLICATE");
                }
                changes.merge(id, -1, Integer::sum);
            }
            int old = data.relics.get(index);
            if (old != 0) {
                changes.merge(old, 1, Integer::sum);
            }
        }
        changes.forEach((id, count) -> {
            if (count < 0) {
                spend(data.role, id, -count);
            } else if (count > 0) {
                inventory.credit(data.role, id, count);
            }
        });
        data.relics = new ArrayList<>(target);
        data.powerChanged = true;
    }

    /** 槽号 0 指背包，需要额外扣本体。原位升星不得消费已被替换的圣物。 */
    void upgrade(DragonData data, DragonCommand.Upgrade command) {
        var rule = relic(command.relicId());
        if (rule.next() == 0) {
            throw rejected("DRAGON_RELIC_MAX");
        }
        if (command.slot() == 0) {
            spend(data.role, rule.id(), 1);
            data.reward(rule.next(), 1);
        } else {
            requireUnlocked(data, command.slot());
            if (data.relics.get(command.slot() - 1) != rule.id()) {
                throw rejected("DRAGON_RELIC_CHANGED");
            }
            data.relics.set(command.slot() - 1, rule.next());
            data.powerChanged = true;
        }
        rule.costs().forEach((id, count) -> spend(data.role, id, count));
        data.discover(rule.next());
    }

    void dismantle(DragonData data, DragonCommand.Dismantle command) {
        int sell = relic(command.relicId()).sell();
        if (command.count() < 1 || command.count() > 9_007_199_254_740_991L / sell) {
            throw rejected("DRAGON_COUNT_INVALID");
        }
        spend(data.role, command.relicId(), command.count());
        data.reward(902001, Math.multiplyExact(command.count(), sell));
    }

    private static void requireUnlocked(DragonData data, int slot) {
        if (slot < 1 || slot > DragonRules.level(data.level).relicUnlock()) {
            throw rejected("DRAGON_RELIC_LOCKED");
        }
    }

    private static DragonRules.Relic relic(int id) {
        var rule = DragonRules.relic(id);
        if (rule == null) {
            throw rejected("DRAGON_RELIC_INVALID");
        }
        return rule;
    }

    private void spend(String role, int id, long count) {
        if (id == 900001) {
            if (!roles.debitGold(role, count)) {
                throw rejected("INSUFFICIENT_GOLD");
            }
        } else if (!inventory.debit(role, id, count)) {
            throw rejected("DRAGON_ITEM_INSUFFICIENT");
        }
    }
}
