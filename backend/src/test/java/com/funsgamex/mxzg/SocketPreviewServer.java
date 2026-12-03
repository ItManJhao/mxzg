/** Creator 长连接隔离预览宿主：仅测试类路径可运行，强制内存 H2、回环随机端口和随机实例身份。 */
package com.funsgamex.mxzg;

import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import com.funsgamex.mxzg.goddess.GoddessService;
import com.funsgamex.mxzg.guild.GuildService;
import com.funsgamex.mxzg.guild.GuildWarBattleService;
import com.funsgamex.mxzg.guild.GuildWarLineupService;
import com.funsgamex.mxzg.guild.GuildWarService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationStateService;
import com.funsgamex.mxzg.time.GameClock;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;

public class SocketPreviewServer {
    private static final String RUN = UUID.randomUUID().toString().replace("-", "");

    /** 只启动隔离内存服，女神实战夹具与既有实时夹具共用可固定的游戏时钟。 */
    public static void main(String[] args) throws Exception {
        var flags = Arrays.asList(args);
        boolean guildWarGoddessPrepare = flags.contains("--guild-war-goddess-prepare-fixture");
        boolean guildWarGoddessFighting = flags.contains("--guild-war-goddess-fighting-fixture");
        boolean guildWarFighting = flags.contains("--guild-war-fighting-fixture") || guildWarGoddessFighting;
        var sources = guildWarFighting
                ? new Class<?>[] {GameApplication.class, Identity.class, PinnedPreviewClock.class}
                : new Class<?>[] {GameApplication.class, Identity.class};
        var context = SpringApplication.run(sources, new String[] {
            "--spring.profiles.active=local", "--server.address=127.0.0.1", "--server.port=0",
            "--spring.datasource.url=jdbc:h2:mem:socket_preview_" + RUN + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
            "--spring.datasource.username=sa", "--spring.datasource.password=", "--mxzg.websocket.enabled=true",
            "--mxzg.gm.enabled=" + Arrays.asList(args).contains("--lineup-battle-fixture")
        });
        // 加载体验专用：仅本进程随机内存库准备四类库存，不开启GM或任何领取入口。
        if (Arrays.asList(args).contains("--bag-loading-fixture")) {
            var player = context.getBean(com.funsgamex.mxzg.auth.DevelopmentLoginService.class).login("loading_review");
            var jdbc = context.getBean(org.springframework.jdbc.core.JdbcTemplate.class);
            // 普通装备同时覆盖配置包中的评分/属性显示表；只准备本进程库存，不开放穿脱。
            for (int itemId : new int[] {1001001, 908101, 900102, 950001}) {
                jdbc.update("INSERT INTO game_inventory(role_id,item_id,quantity,instance_id) VALUES (?,?,?,?)",
                    player.role().id(), itemId, 3, UUID.randomUUID().toString());
            }
            prepareSpirits(context, player.role().id(), 3);
        }
        if (Arrays.asList(args).contains("--spirit-fixture")) {
            var player = context.getBean(com.funsgamex.mxzg.auth.DevelopmentLoginService.class).login("spirit_review");
            prepareSpirits(context, player.role().id(), 8);
        }
        if (Arrays.asList(args).contains("--summon-fixture")) {
            prepareSummon(context);
        }
        if (Arrays.asList(args).contains("--hero-equipment-fixture")) {
            prepareHeroEquipment(context);
        }
        if (Arrays.asList(args).contains("--dungeon-hall-fixture")) {
            prepareDungeonHall(context);
        }
        if (Arrays.asList(args).contains("--gold-dungeon-fixture")) {
            prepareGoldDungeon(context);
        }
        boolean guildDungeonPurchase = Arrays.asList(args).contains("--guild-dungeon-purchase-fixture");
        if (guildDungeonPurchase || Arrays.asList(args).contains("--guild-dungeon-fixture")) {
            prepareGuildDungeon(context, guildDungeonPurchase);
        }
        boolean worldBossPlunder = Arrays.asList(args).contains("--guild-world-boss-plunder-fixture");
        if (worldBossPlunder || Arrays.asList(args).contains("--guild-world-boss-fixture")) {
            try {
                prepareGuildWorldBoss(context, worldBossPlunder);
            } catch (RuntimeException failure) {
                context.close();
                throw failure;
            }
        }
        boolean guildWarMatching = flags.contains("--guild-war-matching-fixture");
        boolean guildWarAdjust = flags.contains("--guild-war-adjust-fixture");
        boolean guildWarSettled = flags.contains("--guild-war-settled-fixture");
        if (guildWarMatching || guildWarAdjust || guildWarFighting || guildWarSettled || guildWarGoddessPrepare
                || flags.contains("--guild-war-rest-fixture")) {
            try {
                prepareGuildWar(context, guildWarMatching || guildWarAdjust || guildWarFighting || guildWarSettled
                                || guildWarGoddessPrepare, guildWarAdjust, guildWarFighting, guildWarSettled,
                        guildWarGoddessPrepare || guildWarGoddessFighting);
            } catch (RuntimeException | InterruptedException failure) {
                context.close();
                throw failure;
            }
        }
                if(Arrays.asList(args).contains("--equipment-fixture")) {
            var player=context.getBean(com.funsgamex.mxzg.auth.DevelopmentLoginService.class).login("equipment_review");
            var jdbc=context.getBean(org.springframework.jdbc.core.JdbcTemplate.class);
            String hero=UUID.randomUUID().toString(),empty=UUID.randomUUID().toString();
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10101001,1,1)",hero,player.role().id());
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10301001,1,1)",empty,player.role().id());
            for(int slot=1;slot<=4;slot++)jdbc.update("INSERT INTO game_equipment(id,role_id,template_id,slot,soul_level,hero_id) VALUES (?,?,?,?,?,?)","922337203685477580"+slot,player.role().id(),1000001+slot*1000,slot,slot==1?3:0,hero);
        }
        // 只读试战验收专用：通过真实保存服务设置两名已支持英雄，仅作用于本进程内存库。
        if (Arrays.asList(args).contains("--lineup-battle-fixture")) {
            var player = context.getBean(com.funsgamex.mxzg.auth.DevelopmentLoginService.class).login("battle_review");
            var jdbc = context.getBean(org.springframework.jdbc.core.JdbcTemplate.class);
            var slots = new ArrayList<com.funsgamex.mxzg.lineup.Lineup.Slot>();
            for (int index = 0; index < 2; index++) {
                String hero = UUID.randomUUID().toString();
                jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,?,1,?)",
                    hero, player.role().id(), index == 0 ? 10101001 : 10104004, index == 0 ? 1 : 4);
                slots.add(new com.funsgamex.mxzg.lineup.Lineup.Slot(index + 2, hero));
            }
            String token = "Bearer " + player.session().accessToken();
            var snapshot = context.getBean(com.funsgamex.mxzg.network.SessionSnapshotService.class).snapshot(token);
            context.getBean(com.funsgamex.mxzg.lineup.MainFormationCommandService.class).save(token,
                new com.funsgamex.mxzg.lineup.MainFormationCommandService.Save(UUID.randomUUID().toString(),
                    snapshot.mainFormation().version(), 1, slots));
        }
        // 真实主线协议验收：强队只在本进程随机H2创建，不开启GM或英雄升级。
        if (Arrays.asList(args).contains("--main-chapter-fixture") || Arrays.asList(args).contains("--idle-loop-fixture")) {
            var player = context.getBean(com.funsgamex.mxzg.auth.DevelopmentLoginService.class).login("chapter_review");
            var jdbc = context.getBean(org.springframework.jdbc.core.JdbcTemplate.class);
            boolean idleLoop = Arrays.asList(args).contains("--idle-loop-fixture");
            // 治疗实机复验仅给当前独立内存角色准备一级冰晶女巫，不开放养成操作。
            boolean healingLineup = Arrays.asList(args).contains("--healing-lineup-fixture");
            var idleSlots = new ArrayList<com.funsgamex.mxzg.lineup.Lineup.Slot>();
            int[] templates = {10101001,10104004,10505005}, stars = {1,4,5}, positions = {2,3,5};
            // 复现负责人反馈的树精、火系英雄、布鲁组合；仅独立内存夹具生效，不改日常玩家。
            if (Arrays.asList(args).contains("--reported-lineup-fixture")) {
                templates = new int[] {10301001, 10101001, 10201001};
                stars = new int[] {1, 1, 1};
            }
            if (healingLineup) {
                templates = new int[] {10203003};
                stars = new int[] {3};
                positions = new int[] {2};
            }
            for (int i = 0; i < (idleLoop && !healingLineup ? 3 : 1); i++) {
                String hero = UUID.randomUUID().toString();
                int level = healingLineup || Arrays.asList(args).contains("--reported-lineup-fixture") ? 1 : 100;
                jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,?,?,?)",
                    hero, player.role().id(), templates[i], level, stars[i]);
                idleSlots.add(new com.funsgamex.mxzg.lineup.Lineup.Slot(positions[i], hero));
            }
            // 仅本进程随机内存库准备进度，第三关按钮专项保留两关已通状态，不伪造挑战或发首通奖励。
            if (idleLoop) {
                int cleared = Arrays.asList(args).contains("--chapter-third-fixture") ? 2 : 1;
                jdbc.update("INSERT INTO game_main_chapter(role_id,max_cleared) VALUES (?,?)", player.role().id(), cleared);
                // 已通关的独立测试数据同时建立计时，生产快照不再替缺行补免费起点。
                jdbc.update("INSERT INTO game_main_chapter_idle(role_id,started_at) VALUES (?,?)",
                    player.role().id(), java.time.Instant.now().getEpochSecond() - 60);
                // 旧对话排除等级1；仅独立内存夹具设为2以验证真实对话筛选。
                jdbc.update("UPDATE game_role SET role_level=2 WHERE id=?", player.role().id());
            }
            String token = "Bearer " + player.session().accessToken();
            var snapshot = context.getBean(com.funsgamex.mxzg.network.SessionSnapshotService.class).snapshot(token);
            context.getBean(com.funsgamex.mxzg.lineup.MainFormationCommandService.class).save(token,
                new com.funsgamex.mxzg.lineup.MainFormationCommandService.Save(UUID.randomUUID().toString(),
                    snapshot.mainFormation().version(), 1, idleSlots));
        }
        // 仅本次独立内存预览准备主线布阵实例，不修改日常角色或数据库。
        if(Arrays.asList(args).contains("--formation-fixture")) {
            var player=context.getBean(com.funsgamex.mxzg.auth.DevelopmentLoginService.class).login("formation_review");
            var jdbc=context.getBean(org.springframework.jdbc.core.JdbcTemplate.class);
            for(int template:new int[]{10105008,10101001,10102002})
                jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,?,1,10,0)",UUID.randomUUID().toString(),player.role().id(),template);
        }
        // 仅独立内存预览夹具：同模板未进化/进化角色，用于检查切换和技能说明。
        if(Arrays.asList(args).contains("--evolution-fixture")) {
            var player=context.getBean(com.funsgamex.mxzg.auth.DevelopmentLoginService.class).login("evolution_review");
            var jdbc=context.getBean(org.springframework.jdbc.core.JdbcTemplate.class);
            for(int level:new int[]{0,2})jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage,evolve_type,evolve_level) VALUES (?,?,10105008,1,5,0,?,?)",UUID.randomUUID().toString(),player.role().id(),level==0?0:1,level);
        }
        if(Arrays.asList(args).contains("--skill-panel-fixture")) {
            var player=context.getBean(com.funsgamex.mxzg.auth.DevelopmentLoginService.class).login("skill_panel_review");
            var jdbc=context.getBean(org.springframework.jdbc.core.JdbcTemplate.class);
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10103003,30,3,1)",UUID.randomUUID().toString(),player.role().id());
        }        int port = ((WebServerApplicationContext) context).getWebServer().getPort();
        Path manifest = Path.of("..", "client", "temp", "socket-preview.json");
        Files.createDirectories(manifest.getParent());
        Files.writeString(manifest, "{\"port\":" + port + ",\"run\":\"" + RUN + "\",\"pid\":" + ProcessHandle.current().pid() + "}");
        System.out.println("[SOCKET-PREVIEW] isolated instance ready at port " + port);
        System.out.println("http://localhost:7456/?mxzgTestApi=http%3A%2F%2F127.0.0.1%3A" + port
            + "&mxzgTestRun=" + RUN);
    }

    /** 仅在强制内存预览内用真实领域服务生成精灵，固定种子便于画面对照，不写普通堆叠或开放GM。 */
    private static void prepareSpirits(org.springframework.context.ConfigurableApplicationContext context,
            String role, int quantity) {
        var transactions = context.getBean(org.springframework.transaction.PlatformTransactionManager.class);
        var spirits = context.getBean(com.funsgamex.mxzg.spirit.SpiritInventoryService.class);
        new org.springframework.transaction.support.TransactionTemplate(transactions).executeWithoutResult(status ->
                spirits.grant(role, 2000002, quantity, new Random(20261113)));
    }

    /** 为独立内存角色准备真实召唤券、友情点和钻石，保留未充值和未召唤状态。 */
    private static void prepareSummon(org.springframework.context.ConfigurableApplicationContext context) {
        var login = context.getBean(com.funsgamex.mxzg.auth.DevelopmentLoginService.class);
        var player = login.login("summon_review");
        var jdbc = context.getBean(org.springframework.jdbc.core.JdbcTemplate.class);
        String role = player.role().id();
        jdbc.update("UPDATE game_role SET diamonds=6000 WHERE id=?", role);
        Map.of(900201, 30, 900301, 1100, 900202, 3).forEach((itemId, count) ->
                jdbc.update("INSERT INTO game_inventory(role_id,item_id,quantity,instance_id) VALUES (?,?,?,?)",
                        role, itemId, count, UUID.randomUUID().toString()));
    }

    /** 准备普通穿脱的独立内存角色，保留原首登命名和领取流程，不影响日常角色。 */
    private static void prepareHeroEquipment(org.springframework.context.ConfigurableApplicationContext context) {
        var login = context.getBean(com.funsgamex.mxzg.auth.DevelopmentLoginService.class);
        var player = login.login("hero_equipment_review");
        var jdbc = context.getBean(org.springframework.jdbc.core.JdbcTemplate.class);
        String roleId = player.role().id();
        String emptyHero = UUID.randomUUID().toString();
        String wornHero = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10304012,12,4)",
                emptyHero, roleId);
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10101001,12,1)",
                wornHero, roleId);
        for (int slot = 1; slot <= 4; slot++) {
            jdbc.update("INSERT INTO game_equipment(id,role_id,template_id,slot,soul_level,hero_id) VALUES (?,?,?,?,?,?)",
                    "922337203685477581" + slot, roleId, 1000001 + slot * 1000, slot, slot == 1 ? 3 : 0, wornHero);
        }
        Map.of(1001001, 2, 1001002, 1, 1002001, 1, 1003001, 1, 1004001, 1).forEach((itemId, count) ->
                jdbc.update("INSERT INTO game_inventory(role_id,item_id,quantity,instance_id) VALUES (?,?,?,?)",
                        roleId, itemId, count, "stack:" + roleId + ":" + itemId));
    }

    /** 独立内存服覆盖副本入口前后的等级边界，以及四张卡全部解锁的显示。 */
    private static void prepareDungeonHall(org.springframework.context.ConfigurableApplicationContext context) {
        var login = context.getBean(com.funsgamex.mxzg.auth.DevelopmentLoginService.class);
        var jdbc = context.getBean(org.springframework.jdbc.core.JdbcTemplate.class);
        for (int level : new int[] {14, 15, 35}) {
            var role = login.login("dungeon_hall_" + level).role();
            jdbc.update("UPDATE game_role SET role_level=?,first_named=TRUE WHERE id=?", level, role.id());
        }
    }

    /** 只在隔离 H2 准备能挑战的两支真实阵容，覆盖首胜扫荡和反复失败。 */
    private static void prepareGoldDungeon(org.springframework.context.ConfigurableApplicationContext context) {
        var login = context.getBean(com.funsgamex.mxzg.auth.DevelopmentLoginService.class);
        var jdbc = context.getBean(org.springframework.jdbc.core.JdbcTemplate.class);
        var snapshots = context.getBean(com.funsgamex.mxzg.network.SessionSnapshotService.class);
        var formations = context.getBean(com.funsgamex.mxzg.lineup.MainFormationCommandService.class);
        for (var sample : Map.of("gold_dungeon_win", 100, "gold_dungeon_loss", 1).entrySet()) {
            var player = login.login(sample.getKey());
            var role = player.role().id();
            jdbc.update("UPDATE game_role SET role_level=15,first_named=TRUE,goddess_vip=2,diamonds=300 WHERE id=?", role);
            var hero = UUID.randomUUID().toString();
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10104004,?,4)",
                    hero, role, sample.getValue());
            var token = "Bearer " + player.session().accessToken();
            var formation = snapshots.snapshot(token).mainFormation();
            formations.save(token, new com.funsgamex.mxzg.lineup.MainFormationCommandService.Save(
                    UUID.randomUUID().toString(), formation.version(), 1,
                    List.of(new com.funsgamex.mxzg.lineup.Lineup.Slot(2, hero))));
        }
    }

    /**
     * 在本次内存库建立两名同会成员和各自的可选英雄。
     * 购买验收模式让普通成员实际打完免费次数，便于检查伤害榜与首笔购买。
     */
    private static void prepareGuildDungeon(org.springframework.context.ConfigurableApplicationContext context,
                                            boolean purchase) {
        var login = context.getBean(com.funsgamex.mxzg.auth.DevelopmentLoginService.class);
        var jdbc = context.getBean(org.springframework.jdbc.core.JdbcTemplate.class);
        var guilds = context.getBean(com.funsgamex.mxzg.guild.GuildService.class);
        String leader = login.login("guild_dungeon_leader").role().id();
        String member = login.login("guild_dungeon_member").role().id();
        String memberHero = UUID.randomUUID().toString();
        for (String roleId : List.of(leader, member)) {
            jdbc.update("UPDATE game_role SET role_level=18,first_named=TRUE,diamonds=300 WHERE id=?", roleId);
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10104004,10,4)",
                    roleId.equals(member) ? memberHero : UUID.randomUUID().toString(), roleId);
        }
        var result = guilds.change(leader, new com.funsgamex.mxzg.guild.GuildService.Command(
                UUID.randomUUID().toString(), com.funsgamex.mxzg.guild.GuildService.Action.CREATE,
                null, null, "首领演练", "", 0));
        String guildId = result.guild().id();
        guilds.change(member, new com.funsgamex.mxzg.guild.GuildService.Command(
                UUID.randomUUID().toString(), com.funsgamex.mxzg.guild.GuildService.Action.APPLY,
                guildId, null, null, null, null));
        guilds.change(leader, new com.funsgamex.mxzg.guild.GuildService.Command(
                UUID.randomUUID().toString(), com.funsgamex.mxzg.guild.GuildService.Action.APPROVE,
                guildId, member, null, null, null));
        if (purchase) {
            var dungeon = context.getBean(com.funsgamex.mxzg.guild.GuildDungeonService.class);
            var state = dungeon.info(member);
            var formation = dungeon.saveFormation(member, UUID.randomUUID().toString(), state.formation().version(),
                    state.formation().formationId(), List.of(new com.funsgamex.mxzg.lineup.Lineup.Slot(6, memberHero)));
            while (state.remainingAttempts() > 0) {
                var command = new com.funsgamex.mxzg.guild.GuildDungeonService.Challenge(UUID.randomUUID().toString(),
                        state.boss().id(), state.version(), formation.version(), guildId);
                state = dungeon.challenge(member, command).state();
            }
        }
    }

    /** 独立内存库准备两会及80级以上的真实英雄，掠夺模式先实际打首领冻结双方阵容。 */
    private static void prepareGuildWorldBoss(org.springframework.context.ConfigurableApplicationContext context,
                                              boolean plunder) {
        var login = context.getBean(com.funsgamex.mxzg.auth.DevelopmentLoginService.class);
        var jdbc = context.getBean(org.springframework.jdbc.core.JdbcTemplate.class);
        var guilds = context.getBean(com.funsgamex.mxzg.guild.GuildService.class);
        var worldBoss = context.getBean(com.funsgamex.mxzg.guild.GuildWorldBossService.class);
        var clock = context.getBean(com.funsgamex.mxzg.time.GameClock.class);
        long challengeTime = java.time.Instant.parse("2026-11-30T00:05:00Z").getEpochSecond();
        clock.setEpochSeconds(challengeTime);
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id='local-1'",
                challengeTime - 7 * 86_400L);
        for (int index = 0; index < 2; index++) {
            boolean attacker = index == 0;
            String account = attacker ? "guild_world_boss_review" : "guild_world_boss_rival";
            String role = login.login(account).role().id();
            String hero = UUID.randomUUID().toString();
            jdbc.update("UPDATE game_role SET role_level=85,first_named=TRUE,diamonds=1000 WHERE id=?", role);
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105008,?,5,4)",
                    hero, role, attacker ? 180 : 80);
            var created = guilds.change(role, new com.funsgamex.mxzg.guild.GuildService.Command(
                    UUID.randomUUID().toString(), com.funsgamex.mxzg.guild.GuildService.Action.CREATE,
                    null, null, attacker ? "远征先锋" : "苍穹守卫", "", 0));
            var state = worldBoss.info(role);
            var formation = worldBoss.saveFormation(role, UUID.randomUUID().toString(), state.formation().version(),
                    state.formation().formationId(), List.of(new com.funsgamex.mxzg.lineup.Lineup.Slot(6, hero)));
            if (plunder) {
                var command = new com.funsgamex.mxzg.guild.GuildWorldBossService.BattleCommand(
                        UUID.randomUUID().toString(), created.guild().id(), state.roundStartSeconds(),
                        formation.version(), null);
                worldBoss.challenge(role, command);
            }
        }
        if (plunder) {
            clock.setEpochSeconds(challengeTime + 6 * 3600);
        }
    }

    /** 准备各隔离赛程。女神备战保留空阵，实战使用已冻结女神的真实对局。 */
    private static void prepareGuildWar(ConfigurableApplicationContext context, boolean matching,
                                        boolean adjusting, boolean fighting, boolean settled, boolean goddess)
            throws InterruptedException {
        var login = context.getBean(com.funsgamex.mxzg.auth.DevelopmentLoginService.class);
        var jdbc = context.getBean(JdbcTemplate.class);
        var guilds = context.getBean(GuildService.class);
        var clock = context.getBean(GameClock.class);
        long monday = Instant.parse("2026-11-30T04:00:00Z").getEpochSecond();
        clock.setEpochSeconds(monday);
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id='local-1'", monday - 7 * 86_400L);

        var accounts = List.of("guild_war_review", "guild_war_rival", "guild_war_bye");
        var names = List.of("苍月远征", "曙光联盟", "晨星之庭");
        var enrolled = List.of(new LinkedHashMap<String, List<Lineup.Slot>>(), new LinkedHashMap<String, List<Lineup.Slot>>());
        boolean simulate = fighting || settled;
        int guildCount = matching ? accounts.size() : 1;
        for (int team = 0; team < guildCount; team++) {
            String account = accounts.get(team);
            String leader = login.login(account).role().id();
            jdbc.update("UPDATE game_role SET role_level=85,first_named=TRUE,diamonds=1000 WHERE id=?", leader);
            var created = guilds.change(leader, new com.funsgamex.mxzg.guild.GuildService.Command(
                    UUID.randomUUID().toString(), com.funsgamex.mxzg.guild.GuildService.Action.CREATE,
                    null, null, names.get(team), "", team + 1));
            String guildId = created.guild().id();
            List<Lineup.Slot> leaderSlots;
            if (goddess && team < 2) {
                if (team == 0) {
                    prepareGuildWarGoddess(context, jdbc, leader, fighting);
                }
                // 双方都有真实战中生命上限增益，使用相近强度保证可进入女神第三回合。
                String hero = prepareGuildWarHero(jdbc, leader, 10701003, team == 0 ? 169 : 170, 9, 1);
                leaderSlots = List.of(new Lineup.Slot(2, hero));
            } else {
                leaderSlots = team == 0 && (adjusting || simulate) ? prepareGuildWarAssistance(context, jdbc, leader)
                        : List.of(new Lineup.Slot(2, prepareGuildWarHero(jdbc, leader, 10105008, team == 0 ? 125 : 100)));
            }
            if (team < enrolled.size()) {
                enrolled.get(team).put(leader, leaderSlots);
            }
            for (int member = 1; member < 5; member++) {
                String roleId = login.login(account + "_" + member).role().id();
                jdbc.update("UPDATE game_role SET role_level=85,first_named=TRUE,current_main_power=? WHERE id=?",
                        50_000 - 5_000 * team, roleId);
                jdbc.update("INSERT INTO game_guild_member(role_id,guild_id,joined_at_seconds) VALUES (?,?,?)",
                        roleId, guildId, monday);
                int level = simulate && team == 1 ? 99 + member : 111 + member;
                String hero = prepareGuildWarHero(jdbc, roleId, 10105008, level);
                if (team < enrolled.size() && member <= (simulate ? 3 : 2)) {
                    enrolled.get(team).put(roleId, List.of(new Lineup.Slot(2, hero)));
                }
                if (adjusting && team == 0 && member == 1) {
                    guilds.change(leader, new GuildService.Command(UUID.randomUUID().toString(),
                            GuildService.Action.SET_DEPUTY, guildId, null, null, null, null, roleId));
                }
            }
        }
        if (matching) {
            clock.setEpochSeconds(monday + 86_400L);
        }
        if (adjusting || simulate || goddess) {
            var wars = context.getBean(GuildWarService.class);
            var lineups = context.getBean(GuildWarLineupService.class);
            var battles = context.getBean(GuildWarBattleService.class);
            String leader = enrolled.getFirst().firstEntry().getKey();
            var state = wars.info(leader);
            for (int attempt = 0; state.lineup() == null && attempt < 160; attempt++) {
                Thread.sleep(100);
                state = wars.info(leader);
            }
            if (state.lineup() == null) {
                throw new IllegalStateException("公会战调整预览未完成配对");
            }
            if (goddess && !fighting) {
                if (!state.lineup().canSave() || !state.stage().equals("PREPARE")) {
                    throw new IllegalStateException("女神备战预览未进入可保存阶段");
                }
                return;
            }
            for (var teams : simulate ? enrolled : List.of(enrolled.getFirst())) {
                int index = 0;
                int[] roads = simulate ? new int[]{1, 1, 2, 3} : new int[]{1, 2, 3};
                for (var team : teams.entrySet()) {
                    var own = wars.info(team.getKey());
                    int goddessType = goddess && team.getKey().equals(leader) ? 10101 : 0;
                    lineups.saveFormation(team.getKey(), UUID.randomUUID().toString(), own.guildId(),
                            own.roundStartSeconds(), own.lineup().revision(), roads[index++], 1,
                            team.getValue(), goddessType);
                }
            }
            long firstBattle = monday + 86_400L + 8 * 3_600L;
            if (fighting) {
                context.getBean(PinnedPreviewClock.class).pin(firstBattle + 1);
                awaitLiveGuildWar(wars, battles, leader, state.roundStartSeconds(), goddess);
            } else {
                clock.setEpochSeconds(settled ? firstBattle + 6 * 60L : firstBattle - 59 * 60L);
            }
            if (settled) {
                for (int attempt = 0; !wars.info(leader).rewardAvailable() && attempt < 220; attempt++) {
                    Thread.sleep(100);
                }
                if (!wars.info(leader).rewardAvailable()) {
                    throw new IllegalStateException("公会战结算预览没有生成战果宝箱");
                }
                var duel = battles.results(leader, state.roundStartSeconds(), 1).roads().getFirst().duels().getFirst();
                requireGuildWarAssistanceReplay(battles, leader, duel);
            }
        }
    }

    /** 核对真实首分钟队列，女神或助战均须在首场战报确实施放对应动作。 */
    private static void awaitLiveGuildWar(GuildWarService wars, GuildWarBattleService battles,
                                         String leader, long round, boolean goddess) throws InterruptedException {
        var state = wars.info(leader);
        for (int attempt = 0; state.battle() == null && attempt < 220; attempt++) {
            Thread.sleep(100);
            state = wars.info(leader);
        }
        var active = battles.activeRoad(leader, round, 1);
        if (active.currentDuel() == null || active.ownTeams().size() < 2 || active.opponentTeams().size() < 2) {
            throw new IllegalStateException("公会战实时预览缺少真实双边队列或首场战报");
        }
        var member = battles.memberFormation(leader, round, leader);
        if (goddess) {
            var replay = battles.replay(leader, active.currentDuel().battleId());
            boolean cast = replay.getPhasesList().stream().flatMap(phase -> phase.getEventsList().stream())
                    .anyMatch(event -> event.getKind().equals("skill.begin") && event.getConfigId() == 200010001);
            if (member.goddess() == null || member.goddess().type() != 10101 || !cast) {
                throw new IllegalStateException("女神公会战预览没有生成第三回合原技能战报");
            }
            return;
        }
        if (member.heroes().stream().noneMatch(hero -> hero.position() == 9)) {
            throw new IllegalStateException("公会战实时预览缺少已报名的第九位英雄");
        }
        requireGuildWarAssistanceReplay(battles, leader, active.currentDuel());
    }

    /** 在隔离库准备满档 VIP 和可花费的原材料，实战用一次已提交的基础培养冻结属性。 */
    private static void prepareGuildWarGoddess(ConfigurableApplicationContext context, JdbcTemplate jdbc,
                                               String leader, boolean fighting) {
        jdbc.update("UPDATE game_role SET goddess_vip=13,gold=4000000 WHERE id=?", leader);
        var inventory = context.getBean(InventoryService.class);
        var transactions = new TransactionTemplate(context.getBean(PlatformTransactionManager.class));
        transactions.executeWithoutResult(status -> {
            inventory.credit(leader, 901501, 500);
            inventory.credit(leader, 901502, 10);
            inventory.credit(leader, 901503, 30);
            inventory.credit(leader, 901504, 150_000);
        });
        if (fighting) {
            context.getBean(GoddessService.class).train(leader, UUID.randomUUID().toString(), 0, 10101, "LEVEL");
        }
    }

    /** 核对第一场左路战斗由真实引擎产生了助战换位，不能以只提交第九位冒充回放效果。 */
    private static void requireGuildWarAssistanceReplay(GuildWarBattleService battles, String leader,
                                                        GuildWarBattleService.Duel battle) {
        var replay = battles.replay(leader, battle.battleId());
        boolean promoted = replay.getPhasesList().stream().flatMap(phase -> phase.getEventsList().stream())
                .anyMatch(event -> "helper-enter".equals(event.getKind()));
        if (!promoted) {
            throw new IllegalStateException("公会战预览的首场战报没有产生助战换位");
        }
    }

    /** 用原条件解锁第九位，再使前排与助战的真实战力差足够大，以稳定复现先落败、后助战。 */
    private static List<Lineup.Slot> prepareGuildWarAssistance(ConfigurableApplicationContext context,
                                                             JdbcTemplate jdbc, String leader) {
        for (int index = 0; index < 6; index++) {
            prepareGuildWarHero(jdbc, leader, 10105008, 1, 10, 0);
        }
        var transactions = new TransactionTemplate(context.getBean(PlatformTransactionManager.class));
        transactions.executeWithoutResult(status -> context.getBean(MainFormationStateService.class).refresh(leader));
        String front = prepareGuildWarHero(jdbc, leader, 10101001, 80, 5, 0);
        String helper = prepareGuildWarHero(jdbc, leader, 10105008, 170, 9, 0);
        return List.of(new Lineup.Slot(2, front), new Lineup.Slot(9, helper));
    }

    /** 固定测试英雄在隔离名册中入库，角色仍须由正式报名入口保存阵容。 */
    private static String prepareGuildWarHero(JdbcTemplate jdbc, String roleId, int template, int level) {
        return prepareGuildWarHero(jdbc, roleId, template, level, 5, 0);
    }

    /** 只向隔离库写入指定品阶，报名时仍由正式服务验证阵位、角色及等级。 */
    private static String prepareGuildWarHero(JdbcTemplate jdbc, String roleId, int template, int level, int star, int stage) {
        String hero = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,?,?,?,?)",
                hero, roleId, template, level, star, stage);
        return hero;
    }

    /** 只在实时战况夹具装配，停在真实首分钟以便浏览器重复验证候补列表。 */
    @TestComponent
    @Primary
    public static class PinnedPreviewClock extends GameClock {
        /** 为空时仍按原游戏时钟走时，完成备战后固定为首场战斗的指定时间。 */
        private volatile Instant pinned;

        public PinnedPreviewClock(@Value("${mxzg.server.timezone}") String timezone) {
            super(timezone);
        }

        /** 保存隔离预览需要重复访问的时间点，不改主服务时钟。 */
        void pin(long seconds) {
            pinned = Instant.ofEpochSecond(seconds);
        }

        /** 在准备阶段使用实际时钟，首场战斗后始终返回夹具的固定时间。 */
        @Override
        public Instant instant() {
            var fixed = pinned;
            return fixed == null ? super.instant() : fixed;
        }
    }

    /** 只在显式导入的预览上下文提供身份接口，不进入普通测试或产品包组件扫描。 */
    @TestComponent
    @RestController
    public static class Identity {
        /** 隔离客户端必须核对随机运行标识后才能发送登录请求。 */
        @GetMapping("/api/v1/test-identity")
        public Map<String, String> identity() { return Map.of("kind", "mxzg-owned-socket-it", "run", RUN); }
    }
}
