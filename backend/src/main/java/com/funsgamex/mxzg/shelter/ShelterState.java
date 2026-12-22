/** 公开的月神庇护所快照。只投影可见格及战斗摘要，禁止透传战斗输入和隐藏掉落。 */
package com.funsgamex.mxzg.shelter;

import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.util.List;
import java.util.stream.IntStream;

public record ShelterState(String roleId, long roundId, long startedAtSeconds, long endsAtSeconds,
        int maxClearedFloor, long maxClearedAtSeconds, int startFloor, int currentFloor, long revision,
        int winTimes, boolean teamLocked, List<Fighter> team, List<Fighter> bosses, List<Grid> grids,
        List<Buff> buffs, List<Stock> inventory, List<Offer> shop, List<Integer> claimedKillRewards,
        List<Reward> earnings, String mapId) {

    public record Fighter(int slot, String heroId, int templateId, int star, int level,
                          long hp, long maxHp, int hpRate, long power) {}
    public record Grid(int gridX, int gridY, boolean unlocked, boolean flipped, boolean collected,
                       int eventId, int gridType) {}
    public record Buff(int attrId, int value) {}
    public record Stock(int itemId, long quantity, int usedInRound) {}
    public record Offer(int shopIndex, int configId, Reward reward, long cost, int discount, boolean purchased) {}

    /** 按锁队顺序和配置守军序号分别从 1 编号。未翻格不返回事件编号或类别。 */
    static ShelterState from(ShelterProgress p, ShelterRepository.Round round) {
        var team = fighters(p.team);
        var bosses = fighters(p.bosses);
        var grids = p.cells.stream().map(c -> new Grid(c.x(), c.y(), !ShelterGrid.locked(c.x(), c.y(), p::alive),
                c.flipped(), c.collected(), c.flipped() ? c.eventId() : 0, c.flipped() ? c.gridType() : 0)).toList();
        var buffs = p.buffs.entrySet().stream().map(e -> new Buff(e.getKey(), Math.toIntExact(e.getValue()))).toList();
        var earnings = p.earnings.entrySet().stream().map(e -> new Reward(e.getKey(), e.getValue())).toList();
        return new ShelterState(p.role, p.roundId, round.start(), round.end(), p.best, p.bestAt, p.start, p.floor,
                p.revision, p.wins, !team.isEmpty(), team, bosses, grids, buffs, List.copyOf(p.inventory.values()),
                List.copyOf(p.shop), List.copyOf(p.claimed), earnings, "map38");
    }

    private static List<Fighter> fighters(List<ShelterCombat.Fighter> units) {
        return IntStream.range(0, units.size()).mapToObj(i -> {
            var unit = units.get(i);
            return new Fighter(i + 1, unit.heroId(), unit.templateId(), unit.star(), unit.level(),
                    unit.hp(), unit.maxHp(), unit.hpRate(), unit.power());
        }).toList();
    }
}
