/** 遗迹角色在一次角色锁事务内的可变进度。最佳目标保存整组，累计星数只记增量。 */
package com.funsgamex.mxzg.ruins;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.ruins.GodRelicRules.Mission;
import java.time.LocalDate;
import java.util.List;
import java.util.TreeMap;
import java.util.TreeSet;

final class GodRelicProgress {
    final String roleId;
    final TreeMap<Integer, List<Integer>> best = new TreeMap<>();
    final TreeSet<Integer> claimed = new TreeSet<>();
    LocalDate day;
    int chapter;
    int level;
    int stars;
    int remaining;
    int bought;
    long reachedAt;

    GodRelicProgress(String roleId, LocalDate day, int chapter, int level, int stars,
                     int remaining, int bought, long reachedAt) {
        this.roleId = roleId;
        this.day = day;
        this.chapter = chapter;
        this.level = level;
        this.stars = stars;
        this.remaining = remaining;
        this.bought = bought;
        this.reachedAt = reachedAt;
    }

    /** 每章十关，首通只能推进一关。跨章还要满足累计星数，推荐战力仅供展示。 */
    boolean firstClear(Mission mission, int unlockStars) {
        int current = (chapter - 1) * 10 + level;
        if (mission.missionId() > current + 1) {
            throw rejected("GOD_RELIC_LOCKED");
        }
        if (mission.chapter() > chapter && stars < unlockStars) {
            throw rejected("GOD_RELIC_STARS");
        }
        return mission.missionId() > current;
    }

    /** 同星也以最近一次覆盖，不把多次挑战的不同目标合并成更高星。 */
    boolean recordWin(Mission mission, boolean firstClear, List<Integer> targets, long now) {
        if (firstClear) {
            chapter = mission.chapter();
            level = mission.level();
        }
        remaining--;
        int delta = targets.size() - best.getOrDefault(mission.missionId(), List.of()).size();
        if (delta < 0) {
            return false;
        }
        best.put(mission.missionId(), List.copyOf(targets));
        if (delta > 0) {
            stars += delta;
            reachedAt = now;
        }
        return true;
    }

    /** 星箱只统计指定章十关各自的历史最佳星数。 */
    int chapterStars(int chapter) {
        return best.subMap((chapter - 1) * 10 + 1, chapter * 10 + 1).values().stream()
                .mapToInt(List::size).sum();
    }
}
