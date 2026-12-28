/** 单次角色事务内的圣龙工作副本，计时精度为秒，图鉴仅追加。 */
package com.funsgamex.mxzg.dragon;

import java.util.*;

final class DragonData {
    final String role;
    boolean exists;
    int level = 1;
    int room = 1;
    int purchased;
    long costDiamonds;
    boolean slotsChanged;
    boolean powerChanged;
    List<Integer> relics = new ArrayList<>(List.of(0, 0, 0, 0));
    final List<Integer> pity = new ArrayList<>(List.of(0, 0, 0));
    final TreeMap<Integer, Slot> slots = new TreeMap<>();
    final Set<Integer> collection = new TreeSet<>();
    final List<Integer> discovered = new ArrayList<>();
    final Map<Integer, Long> rewards = new TreeMap<>();

    DragonData(String role) {
        this.role = role;
    }

    void discover(int id) {
        if (collection.add(id)) {
            discovered.add(id);
        }
    }

    void reward(int id, long count) {
        if (count > 0) {
            rewards.merge(id, count, Math::addExact);
        }
    }

    /** 升室时把旧速度赚得的点数固定下来，已经满点的槽位保留至主动结算。 */
    record Slot(int slot, int remainsId, long startedAtSeconds, int speedPoints, int targetPoints) {
        int progress(long now, int speed) {
            long elapsed = Math.clamp(now - startedAtSeconds, 0L, (long) targetPoints);
            return (int) Math.min(targetPoints, speedPoints + elapsed * speed);
        }

        Slot carry(long now, int speed, long bonus) {
            return new Slot(slot, remainsId, now, (int) Math.min(targetPoints, progress(now, speed) + bonus), targetPoints);
        }
    }
}
