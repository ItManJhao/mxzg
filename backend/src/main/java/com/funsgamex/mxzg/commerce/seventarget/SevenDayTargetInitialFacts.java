/**
 * 七日目标在角色锁内首次进入本轮时读取的存量事实。只读取名册等级和星级，
 * 不计算战力，不补记历史流水。调用方将基数和初始化标记一起落库。
 */
package com.funsgamex.mxzg.commerce.seventarget;

import com.funsgamex.mxzg.dreamland.DreamlandRepository;
import com.funsgamex.mxzg.goddess.GoddessService;
import com.funsgamex.mxzg.tower.TowerRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
class SevenDayTargetInitialFacts {
    private record Hero(int level, int star) {}

    private final JdbcTemplate jdbc;
    private final TowerRepository tower;
    private final DreamlandRepository dreamland;
    private final GoddessService goddesses;

    SevenDayTargetInitialFacts(JdbcTemplate jdbc, TowerRepository tower, DreamlandRepository dreamland,
            GoddessService goddesses) {
        this.jdbc = jdbc;
        this.tower = tower;
        this.dreamland = dreamland;
        this.goddesses = goddesses;
    }

    /** 名册按不低于目标的现有人数初始化，后续获取和升级改用事件增量。 */
    SevenDayTargetFacts.Fact load(String roleId, int roleLevel) {
        var heroes = jdbc.query("SELECT hero_level,star FROM game_hero WHERE role_id=?",
                (row, index) -> new Hero(row.getInt(1), row.getInt(2)), roleId);
        int cleared = tower.highestCleared(roleId);
        int highest = dreamland.highestFloor(roleId);
        int goddessLevel = SevenDayTargetFacts.ownedLevel(goddesses.current(roleId));
        return (task, prior) -> switch (task.metric()) {
            case ADVENTURE_LEVEL -> roleLevel;
            case TOWER_LEVEL -> cleared;
            case INFINITE_LEVEL -> highest;
            case GODDESS_LEVEL -> goddessLevel;
            case HAD_HIGH_LEVEL_HERO -> heroes.stream().filter(hero -> hero.level() >= task.condition()).count();
            case HAD_HIGH_STAR_HERO -> heroes.stream().filter(hero -> hero.star() >= task.condition()).count();
            default -> prior;
        };
    }
}
