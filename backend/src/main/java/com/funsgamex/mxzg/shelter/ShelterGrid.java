/** 庇护所地图生成与锁格。轮内保底计数由角色状态持久化，格子内容只在进入本层时抽取。 */
package com.funsgamex.mxzg.shelter;

import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.shelter.ShelterRules.Buff;
import com.funsgamex.mxzg.shelter.ShelterRules.Event;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.IntPredicate;
import java.util.random.RandomGenerator;
import org.springframework.stereotype.Component;

@Component
final class ShelterGrid {
    private static final int[] POSITIONS = {11, 12, 13, 14, 15, 21, 23, 25, 31, 32, 34, 35, 41, 43, 45, 51, 52, 53, 54, 55};
    private static final int[] GUARDS = {22, 24, 42, 44, 33};
    private final ShelterRules rules;

    record Cell(int x, int y, int gridType, int eventId, Reward reward, int buffAttr, int buffValue,
                boolean flipped, boolean collected) {
        /** 商店和空格在翻开时处理，其余事件须另行领取。 */
        Cell flip(boolean consumed) {
            return new Cell(x, y, gridType, eventId, reward, buffAttr, buffValue, true, consumed);
        }

        Cell collect() {
            return flip(true);
        }
    }

    ShelterGrid(ShelterRules rules) {
        this.rules = rules;
    }

    static int bossPosition(int bossIndex) {
        return GUARDS[bossIndex - 1];
    }

    /** 坐标从 1 起，四名外圈守军各锁周围八格，中心同时受四人约束。 */
    static boolean locked(int x, int y, IntPredicate livingBossIndex) {
        for (int index = 1; index <= 4; index++) {
            int pos = bossPosition(index);
            int distance = Math.max(Math.abs(x - pos / 10), Math.abs(y - pos % 10));
            if (distance == 1 && livingBossIndex.test(index)) {
                return true;
            }
        }
        return false;
    }

    /** 原地更新跨层保底，每格先累加。预占的钥匙箱也走一次计数，但不再抽取。 */
    List<Cell> generate(int floor, Map<Integer, Integer> misses, RandomGenerator random) {
        var cells = new ArrayList<Cell>(Collections.nCopies(POSITIONS.length, null));
        var counts = new HashMap<Integer, Integer>();
        for (int i = 0; i < POSITIONS.length; i++) {
            for (Event event : rules.config().events()) {
                misses.merge(event.eventId(), 1, Integer::sum);
            }
            if (cells.get(i) != null) {
                continue;
            }
            int eventId = choose(misses, counts, random);
            cells.set(i, create(i, eventId, floor, random));
            counts.merge(eventId, 1, Integer::sum);
            misses.put(eventId, 0);
            if (eventId == 104) {
                // 旧服 rand 上界不含。末格命中钥匙时回写下标 0–17，原事件已消耗的保底不回退。
                int partner = i == POSITIONS.length - 1 ? random.nextInt(POSITIONS.length - 2)
                        : random.nextInt(i + 1, POSITIONS.length);
                cells.set(partner, create(partner, 105, floor, random));
                misses.put(105, 0);
            }
        }
        return cells;
    }

    /** 先按本层次数剔除满额事件，再从到期事件中按权重抽取；到期池空时回到可用池。 */
    private int choose(Map<Integer, Integer> misses, Map<Integer, Integer> counts, RandomGenerator random) {
        var available = new ArrayList<Event>();
        var due = new ArrayList<Event>();
        for (Event event : rules.config().events()) {
            int id = event.eventId();
            if (event.weight() == 0 || counts.getOrDefault(id, 0) >= event.limit()) {
                continue;
            }
            available.add(event);
            if (event.guarantee() > 0 && misses.get(id) >= event.guarantee()) {
                due.add(event);
            }
        }
        return ShelterRules.draw(due.isEmpty() ? available : due, Event::weight, random).eventId();
    }

    private Cell create(int index, int eventId, int floor, RandomGenerator random) {
        int pos = POSITIONS[index];
        Reward reward = rules.drawReward(eventId, floor, random);
        Buff buff = eventId == 106 ? ShelterRules.draw(rules.config().buffs(), Buff::weight, random) : null;
        return new Cell(pos / 10, pos % 10, random.nextInt(1, 4), eventId, reward,
                buff == null ? 0 : buff.attr(), buff == null ? 0 : buff.value(), false, false);
    }
}
