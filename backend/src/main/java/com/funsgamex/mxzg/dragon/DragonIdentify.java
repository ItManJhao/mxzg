/** 圣龙鉴定室。开槽查特权，结转和领取保留过期前已投料的权利。 */
package com.funsgamex.mxzg.dragon;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.hero.*;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.lineup.MainFormationStateService;
import com.funsgamex.mxzg.role.RoleRepository;
import java.util.*;
import java.util.function.ToIntFunction;
import java.util.random.RandomGenerator;
import org.springframework.stereotype.Component;

@Component
final class DragonIdentify {
    private final HeroRepository heroes;
    private final HeroOccupancy occupancy;
    private final HeroMaterialService materials;
    private final MainFormationStateService formations;
    private final RoleRepository roles;
    private final InventoryService inventory;

    DragonIdentify(HeroRepository heroes, HeroOccupancy occupancy, HeroMaterialService materials,
                   MainFormationStateService formations, RoleRepository roles, InventoryService inventory) {
        this.heroes = heroes;
        this.occupancy = occupancy;
        this.materials = materials;
        this.formations = formations;
        this.roles = roles;
        this.inventory = inventory;
    }

    /** 只认当前角色恰五星可用实例。先按旧速结算秒数，再更改室速。 */
    void upgrade(DragonData data, DragonCommand.Room command, long now, long recharge) {
        var room = DragonRules.room(data.room);
        if (command.expectedRoomLevel() != data.room || DragonRules.room(data.room + 1) == null) {
            throw rejected("DRAGON_ROOM_INVALID");
        }
        if (recharge < room.recharge()) {
            throw rejected("DRAGON_RECHARGE_REQUIRED");
        }
        var ids = command.heroIds();
        if (ids.size() != room.heroes() || new HashSet<>(ids).size() != ids.size()) {
            throw rejected("DRAGON_HERO_COUNT");
        }
        var selected = new ArrayList<HeroProfile>();
        for (var id : ids) {
            var hero = heroes.find(data.role, id).orElseThrow(() -> rejected("DRAGON_HERO_UNAVAILABLE"));
            if (hero.star() != 5 || hero.locked() || hero.deployed()) {
                throw rejected("DRAGON_HERO_UNAVAILABLE");
            }
            selected.add(hero);
        }
        occupancy.requireConsumable(data.role, ids, now);
        data.slots.replaceAll((index, slot) -> slot.carry(now, room.speed(), 0));
        data.slotsChanged = true;
        data.room++;
        materials.consumeWithRefund(data.role, selected).forEach(data::reward);
        formations.refresh(data.role);
        data.powerChanged = true;
    }

    void start(DragonData data, DragonCommand.Start command, long now, boolean active) {
        int slot = command.slot();
        var rule = DragonRules.remains(command.remainsId());
        if (slot < 1 || slot > 2 || data.slots.containsKey(slot) || rule == null || rule.type() != 1) {
            throw rejected("DRAGON_SLOT_INVALID");
        }
        if (slot == 2 && !active) {
            throw rejected("DRAGON_PRIVILEGE_REQUIRED");
        }
        if (!inventory.debit(data.role, rule.itemId(), 1)) {
            throw rejected("DRAGON_ITEM_INSUFFICIENT");
        }
        data.slots.put(slot, new DragonData.Slot(slot, rule.itemId(), now, 0, rule.points()));
        data.slotsChanged = true;
    }

    /** 加速包先用库存，补购只收差额。最后一包可溢出，拒绝多扣整包。 */
    void speed(DragonData data, DragonCommand.Speed command, long now) {
        var slot = data.slots.get(command.slot());
        var pack = DragonRules.remains(command.itemId());
        if (slot == null || pack == null || pack.type() != 2 || command.count() < 1) {
            throw rejected("DRAGON_SPEED_INVALID");
        }
        int speed = DragonRules.room(data.room).speed();
        int left = slot.targetPoints() - slot.progress(now, speed);
        if (left <= 0 || command.count() > Math.ceilDiv(left, pack.points())) {
            throw rejected("DRAGON_SPEED_EXCESS");
        }
        long used = Math.min(command.count(), inventory.find(data.role, pack.itemId()).map(i -> i.quantity()).orElse(0L));
        long cost = (command.count() - used) * pack.price();
        if (cost > 0 && !command.autoBuy()) {
            throw rejected("DRAGON_ITEM_INSUFFICIENT");
        }
        if (cost != command.expectedCostDiamonds()) {
            throw rejected("DRAGON_PRICE_CHANGED");
        }
        if (used > 0 && !inventory.debit(data.role, pack.itemId(), used)) {
            throw rejected("DRAGON_ITEM_INSUFFICIENT");
        }
        if (cost > 0 && !roles.debitDiamonds(data.role, cost)) {
            throw rejected("INSUFFICIENT_DIAMONDS");
        }
        data.costDiamonds = cost;
        data.slots.put(slot.slot(), slot.carry(now, speed, (long) command.count() * pack.points()));
        data.slotsChanged = true;
    }

    /** 两个槽按槽序消耗同一档计数，未完成槽位保留原起点。 */
    void finish(DragonData data, long now, RandomGenerator random) {
        var slots = data.slots.values().iterator();
        while (slots.hasNext()) {
            var slot = slots.next();
            if (slot.progress(now, DragonRules.room(data.room).speed()) < slot.targetPoints()) {
                continue;
            }
            int tier = DragonRules.remains(slot.remainsId()).tier();
            int draw = data.pity.get(tier - 1) + 1;
            var chance = draw(tier, draw, random);
            data.pity.set(tier - 1, chance.max() > 0 ? 0 : draw);
            var relic = choose(DragonRules.rewards(chance.group()), DragonRules.Reward::weight, random);
            data.reward(relic.itemId(), 1);
            data.discover(relic.itemId());
            slots.remove();
            data.slotsChanged = true;
        }
        if (!data.slotsChanged) {
            throw rejected("DRAGON_NOT_READY");
        }
    }

    static DragonRules.Chance draw(int tier, int n, RandomGenerator random) {
        var eligible = DragonRules.chances(tier).stream().filter(c -> c.min() <= n).toList();
        return eligible.stream().filter(c -> c.max() > 0 && n >= c.max()).findFirst()
                .orElseGet(() -> choose(eligible, DragonRules.Chance::weight, random));
    }

    private static <T> T choose(List<T> values, ToIntFunction<T> weight, RandomGenerator random) {
        int ticket = random.nextInt(values.stream().mapToInt(weight).sum());
        for (var value : values) {
            ticket -= weight.applyAsInt(value);
            if (ticket < 0) {
                return value;
            }
        }
        throw new IllegalStateException("圣龙鉴定权重为空");
    }
}
