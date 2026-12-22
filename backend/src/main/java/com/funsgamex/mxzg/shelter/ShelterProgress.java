/** 月神庇护所单角色事务内进度。只有这里持有未揭开的事件、守军快照和保底计数。 */
package com.funsgamex.mxzg.shelter;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.shelter.ShelterCombat.Fighter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

final class ShelterProgress {
    static final int KEY = 901601;
    static final int HEAL = 901602;
    static final int DISPEL = 901603;
    static final int MERCHANT = 901604;
    static final int LAST_FLOOR = 200;

    final String role;
    final String server;
    int best;
    long bestAt;
    long roundId;
    int start;
    int floor;
    long revision;
    int wins;
    List<Fighter> team = new ArrayList<>();
    List<Fighter> bosses = new ArrayList<>();
    List<ShelterGrid.Cell> cells = new ArrayList<>();
    Map<Integer, Integer> misses = new TreeMap<>();
    Map<Integer, Long> buffs = new TreeMap<>();
    List<ShelterState.Offer> shop = new ArrayList<>();
    List<Integer> claimed = new ArrayList<>();
    Map<Integer, Long> earnings = new TreeMap<>();
    final Map<Integer, ShelterState.Stock> inventory = new TreeMap<>();

    ShelterProgress(String role, String server) {
        this.role = role;
        this.server = server;
    }

    /** 只在换轮时创建新进度，历史最高和剩余道具从原记录转交，不携带本轮次数。 */
    ShelterProgress restart(long current, int resetFloors) {
        var next = new ShelterProgress(role, server);
        next.best = best;
        next.bestAt = bestAt;
        next.roundId = current;
        next.revision = Math.incrementExact(revision);
        next.start = Math.max(1, best - resetFloors + 1);
        next.floor = next.start;
        for (int id = KEY; id <= MERCHANT; id++) {
            var previous = inventory.get(id);
            next.inventory.put(id, new ShelterState.Stock(id, previous == null ? 0 : previous.quantity(), 0));
        }
        return next;
    }

    /** 仅首次超过个人记录时刷新达成时间，同层重过不改变榜序。 */
    void clear(long now) {
        if (floor > best) {
            best = floor;
            bestAt = now;
        }
    }

    boolean alive(int index) {
        return bosses.get(index - 1).hp() > 0;
    }

    /** 槽号从 1 起，中心即使以药水驱散也要先解锁。 */
    Fighter boss(int index) {
        if (index < 1 || index > 5 || !alive(index)) {
            throw rejected("SHELTER_BOSS_INVALID");
        }
        if (index == 5 && ShelterGrid.locked(3, 3, this::alive)) {
            throw rejected("SHELTER_BOSS_LOCKED");
        }
        return bosses.get(index - 1);
    }

    Fighter hero(int slot) {
        if (slot < 1 || slot > team.size() || team.get(slot - 1).hp() <= 0) {
            throw rejected("SHELTER_HERO_INVALID");
        }
        return team.get(slot - 1);
    }

    /** 只允许处理非守军格，重叠区域由所有相邻角共同解锁。 */
    int cell(int x, int y) {
        for (int i = 0; i < cells.size(); i++) {
            var cell = cells.get(i);
            if (cell.x() == x && cell.y() == y) {
                if (ShelterGrid.locked(x, y, this::alive)) {
                    throw rejected("SHELTER_GRID_LOCKED");
                }
                return i;
            }
        }
        throw rejected("SHELTER_GRID_INVALID");
    }

    /** 专属库存不进入普通背包。只有两种药品需要校验本轮次数。 */
    void consume(int item, int limit) {
        var row = inventory.get(item);
        if (row.quantity() <= 0) {
            throw rejected("SHELTER_ITEM_INSUFFICIENT");
        }
        if ((item == HEAL || item == DISPEL) && row.usedInRound() >= limit) {
            throw rejected("SHELTER_MEDICINE_LIMIT");
        }
        inventory.put(item, new ShelterState.Stock(item, row.quantity() - 1, Math.incrementExact(row.usedInRound())));
    }

    void credit(Reward item) {
        var row = inventory.get(item.itemId());
        inventory.put(item.itemId(), new ShelterState.Stock(item.itemId(),
                Math.addExact(row.quantity(), item.quantity()), row.usedInRound()));
    }
}
