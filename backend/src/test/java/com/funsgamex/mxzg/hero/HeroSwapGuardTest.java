/**
 * 先知置换与其他英雄写操作的互斥回归。使用独立 H2 角色，经真实服务发起、重放和释放挂起，
 * 直接布置外部阵位只用于模拟已有存档或待确认期间出现的冲突。
 */
package com.funsgamex.mxzg.hero;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.funsgamex.mxzg.altar.AltarService;
import com.funsgamex.mxzg.altar.AltarShopService;
import com.funsgamex.mxzg.arena.ArenaService;
import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.dreamland.DreamlandService;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.prophet.ProphetService;
import com.funsgamex.mxzg.prophet.ProphetService.Decision;
import com.funsgamex.mxzg.rainbow.RainbowCombat;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.tavern.TavernDispatchService;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.tower.TowerService;
import com.funsgamex.mxzg.trial.TrialService;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:hero_swap_guard;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
class HeroSwapGuardTest {
    private record Player(String role, String token, String hero) {}

    @Autowired private DevelopmentLoginService login;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private RoleRepository roles;
    @Autowired private GameClock clock;
    @Autowired private ProphetService prophet;
    @Autowired private AltarService altar;
    @Autowired private AltarShopService shop;
    @Autowired private HeroRepository heroes;
    @Autowired private HeroLockService locks;
    @Autowired private HeroLevelService levels;
    @Autowired private HeroStarService stars;
    @Autowired private HeroEquipmentService equipment;
    @Autowired private HeroJewelService jewels;
    @Autowired private HeroGodEquipmentService divine;
    @Autowired private HeroArtifactService artifacts;
    @Autowired private MainFormationCommandService main;
    @Autowired private ArenaService arena;
    @Autowired private TowerService tower;
    @Autowired private RainbowCombat rainbow;
    @Autowired private TavernDispatchService tavern;
    @Autowired private DreamlandService dreamland;
    @Autowired private TrialService trial;

    /** 挂起后禁止消耗本体和素材，允许此前成功的同键命令重放以及其他实例正常变更。 */
    @Test
    void protectsGrowthAndLoadoutBeforeAnyDebitOrRemoval() {
        var player = player();
        String token = player.token();
        String source = player.hero();
        String other = hero(player.role());
        String oldRequest = id();
        var replay = locks.set(token, oldRequest, source, false);
        var begin = begin(player);
        long revision = roles.revision(player.role());
        assertTrue(shop.list(token).blockedHeroIds().contains(source));
        assertEquals(replay, locks.set(token, oldRequest, source, false));
        pending(() -> altar.sacrifice(token, id(), List.of(other, source)));
        pending(() -> altar.reborn(token, id(), source));
        pending(() -> locks.set(token, id(), source, true));
        pending(() -> levels.upgrade(token, source, new HeroLevelService.Request(id(), 40)));
        pending(() -> levels.advanceStage(token, new HeroLevelService.StageRequest(id(), source, 1)));
        pending(() -> stars.upgrade(token, new HeroStarService.Request(id(), source, 4, List.of())));
        pending(() -> stars.upgrade(token, new HeroStarService.Request(id(), other, 4,
                List.of(new HeroStarService.Materials(0, List.of(source), false)))));
        pending(() -> equipment.change(token, new HeroEquipmentService.Request(id(), source,
                HeroEquipmentService.Action.UNEQUIP_ALL, null, 0, 0)));
        pending(() -> jewels.change(token, new HeroJewelService.Request(id(), source,
                HeroJewelService.Action.EQUIP_ALL, 0, 0, 0, 0)));
        pending(() -> divine.change(token, new HeroGodEquipmentService.Request(id(), source, 1,
                HeroGodEquipmentService.Action.EQUIP, id(), null)));
        pending(() -> artifacts.change(token, new HeroArtifactService.Request(id(), source, 1,
                HeroArtifactService.Action.ACTIVATE, null, null, 0, List.of(), List.of(), List.of())));
        pending(() -> artifacts.change(token, new HeroArtifactService.Request(id(), other, 1,
                HeroArtifactService.Action.UPGRADE, id(), null, 1, List.of(), List.of(source), List.of())));
        assertEquals(revision, roles.revision(player.role()));
        assertEquals(2, heroes.list(player.role()).size());
        assertTrue(locks.set(token, id(), other, true).locked());
        prophet.swapResolve(token, id(), begin.requestId(), Decision.DISCARD);
        assertFalse(shop.list(token).blockedHeroIds().contains(source));
        assertTrue(locks.set(token, id(), source, true).locked());
    }

    /** 所有阵位和派遣都在角色行锁内检查同一实例，失败不留位置、派遣或奖励。 */
    @Test
    void rejectsNewAssignmentsAndReleasesOnDiscard() {
        var player = player();
        String token = player.token();
        String hero = player.hero();
        var slots = List.of(new Lineup.Slot(2, hero));
        var save = new MainFormationCommandService.Save(id(), 0L, 1, slots);
        String task = tavern.state(token).tasks().getFirst().taskId();
        var begin = begin(player);
        pending(() -> main.save(token, save));
        pending(() -> arena.saveDefense(token, id(), 0, 1, slots));
        pending(() -> tower.saveFormation(token, 0, 1, slots));
        pending(() -> rainbow.saveFormation(token, id(), 0, 1, slots));
        pending(() -> tavern.dispatch(token, id(), task, List.of(hero)));
        pending(() -> dreamland.act(token, new DreamlandService.Command(id(), 0, "SAVE_FORMATION", 0, 1, slots)));
        pending(() -> dreamland.act(token, dreamDispatch(hero)));
        pending(() -> trial.act(token, new TrialService.Command(id(), 0, "saveFormation", 0, 1, slots, null, List.of())));
        pending(() -> trial.act(token, trialDispatch(hero)));
        assertEquals(begin.assetRevision(), roles.revision(player.role()));
        assertEquals(begin.state(), prophet.state(token));
        prophet.swapResolve(token, id(), begin.requestId(), Decision.DISCARD);
        assertEquals(1, main.save(token, save).version());
        occupied(player);
    }

    /** 独立阵容逐个验证，最后一名英雄仍能置换，确认时冲突也必须无损回滚。 */
    @Test
    void checksIndependentSlotsAtBeginAndAgainAtAcceptance() {
        var player = player();
        String role = player.role();
        jdbc.update("""
                INSERT INTO game_tower(role_id,highest_cleared,energy,energy_time_seconds,sweep_times,
                    sweep_reset_at_seconds,formation_version,formation_id) VALUES (?,0,0,0,0,1,1,1)
                """, role);
        for (String table : List.of("game_rainbow_formation", "game_guild_dungeon_formation",
                "game_guild_world_boss_formation", "game_arena_defense")) {
            jdbc.update("INSERT INTO " + table + "(role_id,version,formation_id) VALUES (?,1,1)", role);
        }
        for (String table : List.of("game_tower_formation_slot", "game_rainbow_formation_slot",
                "game_guild_dungeon_formation_slot", "game_guild_world_boss_slot", "game_arena_defense_slot")) {
            jdbc.update("INSERT INTO " + table + "(role_id,position,hero_id) VALUES (?,2,?)", role, player.hero());
            occupied(player);
            jdbc.update("DELETE FROM " + table + " WHERE role_id=?", role);
        }
        var begin = begin(player);
        jdbc.update("INSERT INTO game_arena_defense_slot(role_id,position,hero_id) VALUES (?,2,?)", role, player.hero());
        String accept = id();
        assertEquals("PROPHET_HERO_OCCUPIED", assertThrows(ResponseStatusException.class,
                () -> prophet.swapResolve(player.token(), accept, begin.requestId(), Decision.ACCEPT)).getReason());
        assertEquals(begin.state(), prophet.state(player.token()));
        assertEquals(begin.assetRevision(), roles.revision(role));
        assertEquals(10104004, heroes.find(role, player.hero()).orElseThrow().templateId());
        jdbc.update("DELETE FROM game_arena_defense_slot WHERE role_id=?", role);
        prophet.swapResolve(player.token(), accept, begin.requestId(), Decision.ACCEPT);
        assertEquals(begin.state().pending().targetTemplateId(), heroes.find(role, player.hero()).orElseThrow().templateId());
    }

    /** 真实派遣当日占用源英雄，过期时原助战档案仍保留且不再阻止换模。 */
    @Test
    void honorsOnlyCurrentAssistsAndPersistentFormationSlots() {
        var player = player();
        String role = player.role();
        dreamland.act(player.token(), dreamDispatch(player.hero()));
        occupied(player);
        jdbc.update("UPDATE game_dreamland_dispatch SET reset_at_seconds=1 WHERE role_id=?", role);
        trial.act(player.token(), trialDispatch(player.hero()));
        occupied(player);
        jdbc.update("UPDATE game_trial_dispatch SET reset_at=1 WHERE role_id=?", role);
        var slots = List.of(new Lineup.Slot(2, player.hero()));
        dreamland.act(player.token(), new DreamlandService.Command(id(), 1, "SAVE_FORMATION", 0, 1, slots));
        occupied(player);
        jdbc.update("DELETE FROM game_dreamland WHERE role_id=?", role);
        trial.act(player.token(), new TrialService.Command(id(), 1, "saveFormation", 0, 1, slots, null, List.of()));
        occupied(player);
        jdbc.update("DELETE FROM game_trial WHERE role_id=?", role);
        assertEquals(player.hero(), begin(player).state().pending().sourceInstanceId());
    }

    /** 真实手锁和酒馆接单均阻止发起，任务到期即释放，无需先领取派遣奖励。 */
    @Test
    void respectsManualLockAndTavernUntilExpiry() {
        var player = player();
        String role = player.role();
        String token = player.token();
        String hero = player.hero();
        String partner = id();
        jdbc.update("UPDATE game_hero SET template_id=10204004 WHERE role_id=? AND id=?", role, hero);
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10203003,1,3)",
                partner, role);
        locks.set(token, id(), hero, true);
        assertEquals("PROPHET_HERO_LOCKED", assertThrows(ResponseStatusException.class,
                () -> prophet.swapBegin(token, id(), hero, 10204004, 4)).getReason());
        locks.set(token, id(), hero, false);
        var task = tavern.state(token).tasks().stream().filter(row -> row.configId() == 5).findFirst().orElseThrow();
        jdbc.update("UPDATE game_tavern_point SET adventure_count=8000 WHERE role_id=?", role);
        tavern.dispatch(token, id(), task.taskId(), List.of(hero, partner));
        assertTrue(shop.list(token).blockedHeroIds().contains(hero));
        assertEquals("PROPHET_HERO_OCCUPIED", assertThrows(ResponseStatusException.class,
                () -> prophet.swapBegin(token, id(), hero, 10204004, 4)).getReason());
        jdbc.update("UPDATE game_tavern_dispatch SET ends_at=? WHERE role_id=? AND task_id=?",
                clock.epochSeconds(), role, task.taskId());
        assertFalse(shop.list(token).blockedHeroIds().contains(hero));
        assertEquals(hero, prophet.swapBegin(token, id(), hero, 10204004, 4).state().pending().sourceInstanceId());
    }

    /** 公会战先读旧数组格式，再读含女神的新预设，不让旧轮冻结输入长期占用原英雄。 */
    @Test
    void onlyTheLatestGuildWarPresetBlocksSwapping() {
        var player = player();
        String role = player.role();
        String oldSlots = "[{\"position\":2,\"heroId\":\"" + player.hero() + "\"}]";
        guildPreset(role, 1, oldSlots);
        occupied(player);
        guildPreset(role, 2, "{\"goddessId\":1,\"slots\":[{\"position\":2,\"heroId\":\"" + hero(role) + "\"}]}");
        assertEquals(player.hero(), begin(player).state().pending().sourceInstanceId());
        assertEquals(oldSlots, jdbc.queryForObject("""
                SELECT slots_json FROM game_guild_war_lineup WHERE role_id=? AND start_at=1
                """, String.class, role));
    }

    /** 只布置预设读取所需的公会战轮次、成员及报名存档，冻结战斗列不参与置换。 */
    private void guildPreset(String role, long start, String slots) {
        String group = role.substring(0, 12);
        String guild = id();
        jdbc.update("INSERT INTO game_guild_war_round(group_id,start_at) VALUES (?,?)", group, start);
        jdbc.update("""
                INSERT INTO game_guild_war_entry(group_id,start_at,guild_id,guild_name,server_id,badge_id,power,
                        active_members,match_status,main_attacker) VALUES (?,?,?,'测试','local-1',1,1,1,'BYE',FALSE)
                """, group, start, guild);
        jdbc.update("INSERT INTO game_guild_war_member(group_id,start_at,guild_id,role_id) VALUES (?,?,?,?)",
                group, start, guild, role);
        jdbc.update("""
                INSERT INTO game_guild_war_lineup(group_id,start_at,guild_id,role_id,road,road_sort,nickname,role_level,
                        avatar_id,frame_id,template_id,hero_level,hero_star,power,formation_id,slots_json,battle_json,battle_hash)
                VALUES (?,?,?,?,1,1,'测试',100,0,0,10104004,80,4,1,1,?,'{}',?)
                """, group, start, guild, role, slots, "0".repeat(64));
    }

    /** 新角色仅有一名原生四星，并给足实际置换消耗。 */
    private Player player() {
        var player = login.login("swap_guard_" + id().substring(0, 8));
        String role = player.role().id();
        jdbc.update("UPDATE game_role SET role_level=100 WHERE id=?", role);
        jdbc.update("INSERT INTO game_inventory(instance_id,role_id,item_id,quantity) VALUES (?,?,900602,20)", id(), role);
        return new Player(role, "Bearer " + player.session().accessToken(), hero(role));
    }

    private String hero(String role) {
        String hero = id();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10104004,40,4,1)",
                hero, role);
        return hero;
    }

    private ProphetService.Receipt begin(Player player) {
        return prophet.swapBegin(player.token(), id(), player.hero(), 10104004, 4);
    }

    private void occupied(Player player) {
        assertEquals("PROPHET_HERO_OCCUPIED", assertThrows(ResponseStatusException.class,
                () -> begin(player)).getReason());
    }

    private static DreamlandService.Command dreamDispatch(String hero) {
        return new DreamlandService.Command(id(), 0, "DISPATCH_ASSIST", 0, 0, List.of(), hero);
    }

    private static TrialService.Command trialDispatch(String hero) {
        return new TrialService.Command(id(), 0, "dispatchAssist", 0, 0, List.of(), hero, List.of());
    }

    private static void pending(Executable action) {
        assertEquals("HERO_PROPHET_SWAP_PENDING", assertThrows(ResponseStatusException.class, action).getReason());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
