/**
 * 独立 MySQL 8.4 集成验收：每次创建全新本机实例与受限库账号，使用真实迁移及 Spring 业务。
 * 只由 mysql-it Maven profile 执行；不接受外部 JDBC 地址或玩家库凭据，不注册生产故障注入入口。
 */
package com.funsgamex.mxzg;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.AppenderBase;
import com.funsgamex.mxzg.arena.ArenaSeasonConcurrencyTest;
import com.funsgamex.mxzg.timetower.TimeTowerServiceTest;
import com.funsgamex.mxzg.timetower.TimeTowerSettlementConcurrencyTest;
import com.funsgamex.mxzg.floating.FloatingIslandsService;
import com.funsgamex.mxzg.floating.FloatingIslandsSettlementConcurrencyTest;
import com.funsgamex.mxzg.protocol.GameProtocol.FloatingIslandsBuyCountRequest;
import com.funsgamex.mxzg.protocol.GameProtocol.FloatingIslandsChallengeRequest;
import com.funsgamex.mxzg.comment.HeroCommentService;
import com.funsgamex.mxzg.hades.HadesService;
import com.funsgamex.mxzg.protocol.GameProtocol.HadesChallengeRequest;
import com.funsgamex.mxzg.protocol.GameProtocol.HadesSweepRequest;
import com.funsgamex.mxzg.ruins.GodRelicService;
import com.funsgamex.mxzg.role.GameplayTriggerFact;
import com.funsgamex.mxzg.commerce.triggergift.TriggerGiftService;
import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.blackmarket.BlackMarketService;
import com.funsgamex.mxzg.goddess.GoddessFashionService;
import com.funsgamex.mxzg.magiccube.MagicCubeService;
import com.funsgamex.mxzg.campaign.CampaignService;
import com.funsgamex.mxzg.campaign.CampaignBattle;
import com.funsgamex.mxzg.campaign.MainChapterFirstRewardService;
import com.funsgamex.mxzg.campaign.MainChapterService;
import com.funsgamex.mxzg.chat.ChatChannel;
import com.funsgamex.mxzg.chat.ChatService;
import com.funsgamex.mxzg.commerce.CommerceOrders;
import com.funsgamex.mxzg.commerce.PaymentVerifier;
import com.funsgamex.mxzg.commerce.adventurediary.AdventureDiaryService;
import com.funsgamex.mxzg.commerce.firstrecharge.FirstRechargeService;
import com.funsgamex.mxzg.commerce.fund.FundService;
import com.funsgamex.mxzg.commerce.growthgift.GrowthGiftService;
import com.funsgamex.mxzg.commerce.heropass.HeroPassService;
import com.funsgamex.mxzg.commerce.monthcard.MonthCardService;
import com.funsgamex.mxzg.commerce.packs.CommercePacksService;
import com.funsgamex.mxzg.commerce.retention.RetentionMySqlIT;
import com.funsgamex.mxzg.commerce.secretshop.SecretShopService;
import com.funsgamex.mxzg.commerce.seventarget.SevenDayTargetMySqlIT;
import com.funsgamex.mxzg.dungeon.DailyDungeonService;
import com.funsgamex.mxzg.dungeon.DailyDungeonType;
import com.funsgamex.mxzg.goddess.GoddessService;
import com.funsgamex.mxzg.guild.GuildDonationService;
import com.funsgamex.mxzg.guild.GuildHistoryService;
import com.funsgamex.mxzg.guild.GuildService;
import com.funsgamex.mxzg.hero.HeroAdviceBenchmark;
import com.funsgamex.mxzg.hero.HeroAdviceService;
import com.funsgamex.mxzg.hero.HeroPrayerService;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.hero.HeroQueries;
import com.funsgamex.mxzg.hero.GodEquipmentImproveService;
import com.funsgamex.mxzg.hero.GodEquipmentRepository;
import com.funsgamex.mxzg.hero.HeroGodEquipmentService;
import com.funsgamex.mxzg.hero.HeroGodEquipmentService.AffixRef;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.hero.HeroFashionService;
import com.funsgamex.mxzg.hero.TimeTempleService;
import com.funsgamex.mxzg.hero.HeroAwakenService;
import com.funsgamex.mxzg.dragon.DragonCommand;
import com.funsgamex.mxzg.dragon.DragonService;
import com.funsgamex.mxzg.hero.HeroStarService;
import com.funsgamex.mxzg.heropalace.HeroPalaceService;
import com.funsgamex.mxzg.astrolabe.HeroAstrolabeService;
import com.funsgamex.mxzg.shelter.ShelterService;
import com.funsgamex.mxzg.talent.HeroTalentService;
import com.funsgamex.mxzg.talent.TalentShopService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.GameSocketPresence;
import com.funsgamex.mxzg.network.GameSocketPresence.Phase;
import com.funsgamex.mxzg.network.GameSocketPresence.Session;
import com.funsgamex.mxzg.network.SessionSnapshotService;
import com.funsgamex.mxzg.onlinereward.OnlineRewardService;
import com.funsgamex.mxzg.network.SocketRejectedException;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.LineupService;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.prophet.ProphetService;
import com.funsgamex.mxzg.rank.RankService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.role.RoleService;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.smith.SmithService;
import com.funsgamex.mxzg.smith.SmithUpgradeService;
import com.funsgamex.mxzg.spirit.SpiritInventoryService;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.vip.VipService;
import com.funsgamex.mxzg.video.VideoService;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.stream.LongStream;
import org.junit.jupiter.api.*;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.context.ApplicationEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.PayloadApplicationEvent;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class MySqlIT {
    /** V3 旧角色夹具沿用至 V53，在迁移前补入已通过的金币副本和冻结战报。 */
    private static final String LEGACY_GOLD_ROLE = "00000000-0000-4000-8000-000000000001";
    /** 已结算的旧挑战编号，仅用于检查迁移后原记录能否读取。 */
    private static final String LEGACY_GOLD_REQUEST = "00000000-0000-4000-8000-000000000053";
    /** 固定的旧重置秒，只验证字段搬迁，避免验证跨越真实日期而影响断言。 */
    private static final long LEGACY_GOLD_RESET_AT = 1_795_449_600;
    /** 迁移前发过五星英雄、当前名册为空的独立角色。 */
    private static final String LEGACY_HERO_ROLE = "00000000-0000-4000-8000-000000000058";
    /** 已在 V56 领取第 10 层奖励的角色，校验独立档位迁移。 */
    private static final String LEGACY_TOWER_ROLE = "00000000-0000-4000-8000-000000000056";
    /** V71 世界频道的原发信角色，用来验证 V72 保留消息与回执。 */
    private static final String LEGACY_CHAT_ACTOR = "00000000-0000-4000-8000-000000000071";
    /** V71 世界频道的已读角色，迁移后必须保留当前读水位。 */
    private static final String LEGACY_CHAT_READER = "00000000-0000-4000-8000-000000000072";
    /** V71 发言的固定请求号，以同一正文重试时必须回放原消息。 */
    private static final String LEGACY_CHAT_REQUEST = "00000000-0000-4000-8000-000000000073";
    /** 迁移前的真实消息自增编号，迁移后分配的新编号必须更大。 */
    private static final long LEGACY_CHAT_ID = 101;
    /** 旧聊天夹具使用另一服，和其余用例产生的本服公告隔离。 */
    private static final String LEGACY_CHAT_WORLD = "local-2";
    /** V102 检查约束仍在时保存 V20 持有和 V100 发货记录。 */
    private static final String LEGACY_PRIVILEGE_ROLE = "00000000-0000-4000-8000-000000000103";
    private static final String LEGACY_RECHARGE_ORDER = "00000000-0000-4000-8000-000000000104";

    private OwnedMysql mysql;
    private ConfigurableApplicationContext app;
    private JdbcTemplate jdbc;
    private DevelopmentLoginService login;
    private CampaignService campaign;
    private LineupService lineups;
    private RoleService roles;
    private HeroQueries heroes;
    private SessionSnapshotService snapshots;
    /** 在原事务快照入口验证库存，不重新暴露已退役的 HTTP 查询。 */
    /** 按配置 ID、记录 ID 和 long 数量比较 Protobuf 结果，忽略 JSON IntNode 与 Protobuf int64 投影的节点类型差异。 */
    private static java.util.List<com.funsgamex.mxzg.inventory.InventoryService.Item> inventoryValues(tools.jackson.databind.JsonNode items) {
        var result = new java.util.ArrayList<com.funsgamex.mxzg.inventory.InventoryService.Item>();
        for (var item : items) result.add(new com.funsgamex.mxzg.inventory.InventoryService.Item(item.path("itemId").asInt(), item.path("quantity").asLong(), item.path("instanceId").asString()));
        return result;
    }

    private java.util.List<com.funsgamex.mxzg.inventory.InventoryService.Item> inventory(String token) { return snapshots.snapshot(token).inventory(); }
    /** 期限测试成功后才允许保留隔离预览；默认测试不创建预览账号。 */
    private boolean previewEligible;
    private record Player(String account, String id, String token) {}

    /** 在任何迁移前创建独占实例并校验版本、身份、库名、权限和服务器 UUID。 */
    @BeforeAll void start() throws Exception {
        mysql = new OwnedMysql();
        try {
            mysql.initialize();
            // 本批全新库先到 V3，写入明确合成夹具，再由真实应用迁移 V5，验证已有数据保留。
            org.flywaydb.core.Flyway.configure().dataSource(mysql.url(),mysql.user,mysql.password).cleanDisabled(true).target("3").load().migrate();
            try(var connection=mysql.connect();var statement=connection.createStatement()) {
                statement.executeUpdate("INSERT INTO game_role(id,account_key,nickname,role_level,gold,diamonds,login_account,server_id) VALUES ('00000000-0000-4000-8000-000000000001','it_v3_migration','it_v3_migration',1,500,0,'it_v3_migration','local-1')");
                statement.executeUpdate("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001',10101001,2,1)");
                statement.executeUpdate("INSERT INTO game_inventory(role_id,item_id,quantity) VALUES ('00000000-0000-4000-8000-000000000001',900101,100)");
            }
            seedLegacyGoldBeforeMigration();
            seedLegacyTowerBeforeMigration();
            seedLegacyHeroBeforeMigration();
            seedLegacyChatBeforeMigration();
            seedLegacyPrivilegeBeforeMigration();
            org.flywaydb.core.Flyway.configure().dataSource(mysql.url(), mysql.user, mysql.password)
                    .cleanDisabled(true).target("103").load().migrate();
            try (var connection = mysql.connect(); var statement = connection.createStatement()) {
                statement.executeUpdate("""
                        INSERT INTO game_black_market_purchase(role_id,product_id,reset_at,purchased)
                        VALUES ('00000000-0000-4000-8000-000000000001',1,1800000000,2)
                        """);
                // V94 旧表已有一次基础培养，V119 迁移必须保留原经验和回执。
                statement.executeUpdate("""
                        INSERT INTO game_goddess_training(role_id,version,goddess_level,goddess_experience,
                            skill_level,break_level,refine_level)
                        VALUES ('00000000-0000-4000-8000-000000000001',1,1,10,1,0,0)
                        """);
                statement.executeUpdate("""
                        INSERT INTO game_goddess_training_receipt(role_id,request_id,goddess_type,action_type,
                            previous_version,asset_revision)
                        VALUES ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000094',
                            10101,'LEVEL',0,1)
                        """);
                // 存量名册与升星收据都没有发生时间，升级不能据此给老号补造名次。
                statement.executeUpdate("""
                        INSERT INTO game_hero(id,role_id,template_id,hero_level,star)
                        VALUES ('00000000-0000-4000-8000-000000000122','%s',10105008,1,10)
                        """.formatted(LEGACY_PRIVILEGE_ROLE));
                statement.executeUpdate("""
                        INSERT INTO game_hero_star_request(role_id,request_id,hero_id,from_star,to_star,
                            material_fingerprint,refunded_json,asset_revision)
                        VALUES ('%s','00000000-0000-4000-8000-000000000123','00000000-0000-4000-8000-000000000122',
                            9,10,SHA2('legacy-9-to-10',256),'[]',1)
                        """.formatted(LEGACY_PRIVILEGE_ROLE));
            }
            if (mysql.fastFixtureMigrations) {
                // V104 由按默认持久化策略重启的实例执行，业务用例也沿用默认策略。
                mysql.restart();
            }
            boot();
        }
        catch (Exception | AssertionError failure) { close(); throw failure; }
    }

    /** 用 V103 之前的真实库结构保存未受商城管理的 V20 权益和正数钻石历史回执。 */
    private void seedLegacyPrivilegeBeforeMigration() throws Exception {
        org.flywaydb.core.Flyway.configure().dataSource(mysql.url(), mysql.user, mysql.password)
                .cleanDisabled(true).target("102").load().migrate();
        try (var connection = mysql.connect(); var statement = connection.createStatement()) {
            statement.executeUpdate("""
                    INSERT INTO game_role(id,account_key,nickname,role_level,gold,diamonds,login_account,server_id,
                        total_recharge,state_revision)
                    VALUES ('%s','it_v102_privilege','it_v102_privilege',70,0,120,'it_v102_privilege','local-1',600,1)
                    """.formatted(LEGACY_PRIVILEGE_ROLE));
            statement.executeUpdate("""
                    INSERT INTO game_privilege_gift(id,role_id,gift_id,purchased_at_seconds,ends_at_seconds,
                        purchase_count,active)
                    VALUES ('legacy-v20-privilege','%s',100610,1795000000,0,1,1)
                    """.formatted(LEGACY_PRIVILEGE_ROLE));
            statement.executeUpdate("""
                    INSERT INTO payment_order(order_id,server_id,role_id,client_request_id,request_digest,product_id,
                        category,catalog_version,channel_scope,channel_sku,currency,price_minor,base_diamonds,
                        first_bonus_diamonds,recharge_credit,status,provider_payment_ref,receipt_id,actual_base_diamonds,
                        actual_bonus_diamonds,actual_total_recharge,asset_revision,created_at,paid_at,fulfilled_at,updated_at)
                    VALUES ('%s','local-1','%s',X'1030',SHA2('legacy-v100-checkout',256),'recharge_gem_1',
                        'RECHARGE_DIAMOND','stage0-cn-1','standard','recharge_gem_1','CNY',600,60,60,600,
                        'FULFILLED',X'1031','legacy-v100-receipt',60,60,600,1,1,2,3,3)
                    """.formatted(LEGACY_RECHARGE_ORDER, LEGACY_PRIVILEGE_ROLE));
        }
    }

    /** 先运行原 V71 结构并写入固定的世界发言、回执和已读，再由应用执行 V72。 */
    private void seedLegacyChatBeforeMigration() throws Exception {
        org.flywaydb.core.Flyway.configure().dataSource(mysql.url(), mysql.user, mysql.password)
                .cleanDisabled(true).target("71").load().migrate();
        long sentAt = Instant.now().getEpochSecond();
        try (var connection = mysql.connect(); var statement = connection.createStatement()) {
            statement.executeUpdate("""
                    INSERT INTO game_role(id,account_key,nickname,role_level,gold,diamonds,login_account,server_id)
                    VALUES ('%s','it_world_chat_sender','聊天旧角色',35,0,0,'it_world_chat_sender','%s'),
                           ('%s','it_world_chat_reader','已读旧角色',35,0,0,'it_world_chat_reader','%s')
                    """.formatted(LEGACY_CHAT_ACTOR, LEGACY_CHAT_WORLD, LEGACY_CHAT_READER, LEGACY_CHAT_WORLD));
            statement.executeUpdate("INSERT INTO game_world_chat_channel (server_id) VALUES ('" + LEGACY_CHAT_WORLD + "')");
            statement.executeUpdate("""
                    INSERT INTO game_world_chat_message (id,server_id,sender_id,sender_name,avatar_id,border_id,
                        sender_level,content,sent_at_seconds)
                    VALUES (%d,'%s','%s','聊天旧角色',0,0,35,'legacy chat',%d)
                    """.formatted(LEGACY_CHAT_ID, LEGACY_CHAT_WORLD, LEGACY_CHAT_ACTOR, sentAt));
            statement.executeUpdate("""
                    INSERT INTO game_world_chat_receipt (message_id,server_id,sender_id,request_id,content_hash,sent_at_seconds)
                    VALUES (%d,'%s','%s','%s',SHA2('legacy chat',256),%d)
                    """.formatted(LEGACY_CHAT_ID, LEGACY_CHAT_WORLD, LEGACY_CHAT_ACTOR, LEGACY_CHAT_REQUEST, sentAt));
            statement.executeUpdate("""
                    INSERT INTO game_world_chat_read (role_id,read_through_id) VALUES ('%s',%d)
                    """.formatted(LEGACY_CHAT_READER, LEGACY_CHAT_ID));
        }
    }

    /** 在独占 MySQL 上创建真正的 V56 单里程碑记录，让应用启动时执行迁移。 */
    private void seedLegacyTowerBeforeMigration() throws Exception {
        org.flywaydb.core.Flyway.configure().dataSource(mysql.url(), mysql.user, mysql.password)
                .cleanDisabled(true).target("56").load().migrate();
        try (var connection = mysql.connect(); var statement = connection.createStatement()) {
            statement.executeUpdate("""
                    INSERT INTO game_role(id,account_key,nickname,role_level,gold,diamonds,login_account,server_id)
                    VALUES ('%s','it_v56_tower','it_v56_tower',16,0,0,'it_v56_tower','local-1')
                    """.formatted(LEGACY_TOWER_ROLE));
            statement.executeUpdate("""
                    INSERT INTO game_tower(role_id,highest_cleared,energy,energy_time_seconds,
                        sweep_times,sweep_reset_at_seconds,milestone_claimed)
                    VALUES ('%s',10,20,0,0,1,TRUE)
                    """.formatted(LEGACY_TOWER_ROLE));
        }
    }

    /** 保留 V58 之前真实存在的开发发放回执格式，模拟英雄后来被消耗。 */
    private void seedLegacyHeroBeforeMigration() throws Exception {
        try (var connection = mysql.connect(); var statement = connection.createStatement()) {
            statement.executeUpdate("""
                INSERT INTO game_role(id,account_key,nickname,role_level,gold,diamonds,login_account,server_id)
                VALUES ('%s','it_v58_migration','it_v58_migration',25,0,0,'it_v58_migration','local-1')
                """.formatted(LEGACY_HERO_ROLE));
            statement.executeUpdate("""
                INSERT INTO game_gm_grant(role_id,request_id,kind,config_id,quantity)
                VALUES ('%s','00000000-0000-4000-8000-000000000059','hero',10205020,2)
                """.formatted(LEGACY_HERO_ROLE));
        }
    }

    /** 将独占库迁到 V53 后保存旧式金币进度和原始回执，供实际 V54 升级验证。 */
    private void seedLegacyGoldBeforeMigration() throws Exception {
        org.flywaydb.core.Flyway.configure().dataSource(mysql.url(), mysql.user, mysql.password)
                .cleanDisabled(true).target("53").load().migrate();
        try (var connection = mysql.connect();
             var progress = connection.prepareStatement(
                     "INSERT INTO game_daily_gold(role_id,wins,cleared,reset_at_seconds) VALUES (?,2,TRUE,?)");
             var receipt = connection.prepareStatement("""
                     INSERT INTO game_daily_gold_request
                       (role_id, request_id, sweep, max_diamonds, report_bytes, receipt_json, receipt_hash)
                     VALUES (?,?,FALSE,0,?,?,?)
                     """)) {
            progress.setString(1, LEGACY_GOLD_ROLE);
            progress.setLong(2, LEGACY_GOLD_RESET_AT);
            progress.executeUpdate();
            receipt.setString(1, LEGACY_GOLD_ROLE);
            receipt.setString(2, LEGACY_GOLD_REQUEST);
            receipt.setBytes(3, new byte[]{1, 25, 127});
            receipt.setString(4, "{}");
            receipt.setString(5, "e".repeat(64));
            receipt.executeUpdate();
        }
    }

    /** 每次重启都先执行隔离检查；最高优先级进程内配置不允许环境中的业务库覆盖。 */
    private void boot() throws Exception {
        // 直接重开应用的用例也必须先释放旧调度线程和连接池，避免它们跨越 MySQL 重启。
        if (app != null && app.isActive()) {
            app.close();
        }
        mysql.guard();
        app = openApplication(mysql.url(), mysql.user, mysql.password, mysql.database, false);
        jdbc = app.getBean(JdbcTemplate.class);
        login = app.getBean(DevelopmentLoginService.class);
        campaign = app.getBean(CampaignService.class);
        lineups = app.getBean(LineupService.class);
        roles = app.getBean(RoleService.class);
        heroes = app.getBean(HeroQueries.class);
        snapshots = app.getBean(SessionSnapshotService.class);
    }

    /** 父测试与独立 JVM 共用真实应用启动配置，排除外部环境并固定专用数据源；HTTP 仅绑定随机回环端口。 */
    static ConfigurableApplicationContext openApplication(String url, String user, String password, String database, boolean http) {
        var spring = new SpringApplication(GameApplication.class);
        spring.setWebApplicationType(http ? WebApplicationType.SERVLET : WebApplicationType.NONE);
        spring.setAdditionalProfiles("local", "mysql-it");
        var environment = new StandardEnvironment();
        // 不继承终端中的业务库、独立 Flyway 连接或外部配置位置；只读本工程 classpath 配置。
        environment.getPropertySources().remove(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME);
        environment.getPropertySources().remove(StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME);
        environment.getPropertySources().addFirst(new MapPropertySource("owned-mysql-it", Map.ofEntries(
                Map.entry("spring.config.location", "classpath:/"),
                Map.entry("server.address", "127.0.0.1"),
                Map.entry("server.port", "0"),
                // 仅此测试类创建并核验的独立实例开启 GM；不继承外部业务配置。
                Map.entry("mxzg.gm.enabled", "true"),
                // 共享用例会改开服锚点和时钟，竞技场及浮空岛结算只由受控专测推进。
                Map.entry("mxzg.arena-maintenance.enabled", "false"),
                Map.entry("mxzg.floating-maintenance.enabled", "false"),
                Map.entry("mxzg.time-tower-maintenance.enabled", "false"),
                Map.entry("spring.datasource.url", url),
                Map.entry("spring.datasource.username", user),
                Map.entry("spring.datasource.password", password),
                Map.entry("spring.datasource.hikari.maximum-pool-size", "12"),
                Map.entry("spring.flyway.url", url),
                Map.entry("spring.flyway.user", user),
                Map.entry("spring.flyway.password", password),
                Map.entry("spring.flyway.schemas", database),
                Map.entry("spring.flyway.default-schema", database),
                Map.entry("spring.flyway.create-schemas", "false"),
                Map.entry("spring.flyway.clean-disabled", "true"),
                Map.entry("spring.main.banner-mode", "off"),
                Map.entry("logging.level.root", "WARN"))));
        spring.setEnvironment(environment);
        var context = spring.run();
        watchBackgroundFailures();
        return context;
    }

    /** 日志系统在应用重启时会重置，跨上下文保留调度异常，避免只看 JUnit 前台结果。 */
    private static final Queue<String> BACKGROUND_FAILURES = new ConcurrentLinkedQueue<>();

    private static void watchBackgroundFailures() {
        var root = (Logger) org.slf4j.LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME);
        if (root.getAppender("mysql-it-scheduler") != null) {
            return;
        }
        var errors = new AppenderBase<ILoggingEvent>() {
            @Override
            protected void append(ILoggingEvent event) {
                if (event.getLevel().isGreaterOrEqual(Level.ERROR)
                        && (event.getThreadName().startsWith("scheduling-")
                            || event.getLoggerName().endsWith("Maintenance")
                            || event.getLoggerName().contains("TaskUtils$LoggingErrorHandler"))) {
                    BACKGROUND_FAILURES.add(event.getLoggerName() + " " + event.getMessage());
                }
            }
        };
        errors.setName("mysql-it-scheduler");
        errors.start();
        root.addAppender(errors);
    }

    /** 独立 HTTP 子进程不共享父进程日志器，同步检查每代子进程的调度异常。 */
    private void checkBackgroundFailures() throws Exception {
        try (var files = Files.walk(mysql.root)) {
            for (var path : files.filter(file -> file.getFileName().toString().matches("http-jvm-\\d+\\.log")).toList()) {
                try (var log = Files.lines(path, java.nio.charset.StandardCharsets.ISO_8859_1)) {
                    log.filter(line -> line.contains("ArenaSeasonRepository.savePrize")
                            || (line.contains("ERROR") && (line.contains("scheduling-")
                            || line.contains("Maintenance") || line.contains("Unexpected error occurred in scheduled task"))))
                        .forEach(line -> BACKGROUND_FAILURES.add(path.getFileName().toString()));
                }
            }
        }
        assertTrue(BACKGROUND_FAILURES.isEmpty(), () -> "非预期后台错误 " + BACKGROUND_FAILURES);
        System.out.println("[MYSQL-IT] V139 scheduler errors=0, arena/floating/time-tower auto-maintenance=false");
    }

    /** 关闭本批上下文和持有的原生进程句柄；不删除库或猜测其他进程的归属。 */
    @AfterAll void close() throws Exception {
        try {
            if (previewEligible && Boolean.getBoolean("mxzg.mysql.preview")) prepareTimedPreview();
            if (app != null) { app.close(); app = null; }
            if(previewEligible && Boolean.getBoolean("mxzg.mysql.preview")) {
                mysql.guard();Path root=Files.createDirectory(mysql.root.resolve("creator-preview"));
                try(var http=new MySqlHttpProcess(mysql.url(),mysql.user,mysql.password,mysql.database,mysql.uuid,mysql.port,mysql.run,root)) {
                    http.start();http.writePreviewManifest();
                    System.out.println("[MYSQL-IT] Preview retained for at most 45 minutes; create exact stop file: "+root.resolve("stop-preview"));
                    long deadline=System.nanoTime()+TimeUnit.MINUTES.toNanos(45);
                    while(!Files.exists(root.resolve("stop-preview")) && System.nanoTime()<deadline)Thread.sleep(250);
                }
            }
        } finally {
            try { if (app != null) { app.close(); app = null; } }
            finally {
                if (mysql != null) {
                    try {
                        checkBackgroundFailures();
                    } finally {
                        mysql.close();
                    }
                }
            }
        }
    }

    /** 创建只存在于本批专用库的随机合成测试账号。 */
    private Player player() {
        String account = "it_" + UUID.randomUUID().toString().replace("-", "").substring(0, 20);
        var result = login.login(account, "local-1");
        return new Player(account, result.role().id(), "Bearer " + result.session().accessToken());
    }

    /** 真 MySQL 验证期限同配置不同实例、事务回滚、到期回收与重启保留。 */
    @Test @Order(13) void timedInventoryIdentityAndExpiry() throws Exception {
        boot();var p=player();
        var timed=app.getBean(com.funsgamex.mxzg.inventory.TimedInventoryService.class);
        var repository=app.getBean(com.funsgamex.mxzg.role.RoleRepository.class);
        var tx=new org.springframework.transaction.support.TransactionTemplate(app.getBean(org.springframework.transaction.PlatformTransactionManager.class));
        long now=Instant.now().getEpochSecond();
        tx.executeWithoutResult(status->{repository.lock(p.id());timed.grantOne(p.id(),902025,now-86400);timed.grantOne(p.id(),902025,now);});
        var original=snapshots.snapshot(p.token()).timedInventory().items();assertEquals(2,original.size());
        assertNotEquals(original.get(0).instanceId(),original.get(1).instanceId());
        long end=original.stream().mapToLong(com.funsgamex.mxzg.inventory.TimedInventoryService.Item::expiresAtSeconds).min().orElseThrow();
        long revision=snapshots.snapshot(p.token()).revision();
        tx.executeWithoutResult(status->{repository.lock(p.id());assertEquals(1,timed.current(p.id(),end).items().size());status.setRollbackOnly();});
        assertEquals(revision,snapshots.snapshot(p.token()).revision());assertEquals(original,snapshots.snapshot(p.token()).timedInventory().items());
        boot();assertEquals(original,snapshots.snapshot(p.token()).timedInventory().items());
        var refreshed=app.getBean(com.funsgamex.mxzg.inventory.TimedInventoryService.class);
        var locks=app.getBean(com.funsgamex.mxzg.role.RoleRepository.class);
        var transaction=new org.springframework.transaction.support.TransactionTemplate(app.getBean(org.springframework.transaction.PlatformTransactionManager.class));
        transaction.executeWithoutResult(status->{locks.lock(p.id());assertEquals(1,refreshed.current(p.id(),end).items().size());});
        assertEquals(revision+1,snapshots.snapshot(p.token()).revision());
        assertEquals(1,snapshots.snapshot(p.token()).timedInventory().items().size());
        previewEligible=true;
    }

    /** 仅在本轮专用库创建可视夹具：角色经验 66、两张同配置周卡、36 个只读英雄，其中一张卡四分钟到期；绝不进入业务发放入口。 */
    private void prepareTimedPreview() throws Exception {
        mysql.guard();
        var player=login.login("bag_timed_preview","local-1");
        var timed=app.getBean(com.funsgamex.mxzg.inventory.TimedInventoryService.class);
        var inventory=app.getBean(com.funsgamex.mxzg.inventory.InventoryService.class);
        var locks=app.getBean(com.funsgamex.mxzg.role.RoleRepository.class);
        var tx=new org.springframework.transaction.support.TransactionTemplate(app.getBean(org.springframework.transaction.PlatformTransactionManager.class));
        long now=Instant.now().getEpochSecond();
        tx.executeWithoutResult(status->{
            locks.lock(player.role().id());
            // 仅独立预览库：长列表用于滚动和复用验证，不接入业务发放入口。
            for(int i=0;i<36;i++)jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,is_locked) VALUES (?,?,10101001,?,1,?)",UUID.randomUUID().toString(),player.role().id(),1+i%7,i%3==0);
            inventory.credit(player.role().id(),900601,5);
            assertEquals(1,jdbc.update("UPDATE game_role SET role_experience=66 WHERE id=?",player.role().id()));
            var shortItem=timed.grantOne(player.role().id(),902025,now);
            timed.grantOne(player.role().id(),902025,now);
            assertEquals(1,jdbc.update("UPDATE game_timed_inventory SET expires_at_seconds=? WHERE role_id=? AND instance_id=?",now+240,player.role().id(),shortItem.instanceId()));
        });
        System.out.println("[MYSQL-IT] synthetic preview account=bag_timed_preview, one short fixture expires="+(now+240));
    }
    /** 重启后资产完全一致，读取时刻允许前进；不能将运行时钟当持久资产比较。 */
    private static void assertStoredState(SessionSnapshotService.Snapshot before, SessionSnapshotService.Snapshot after) {
        assertEquals(before.role(),after.role());assertEquals(before.heroes(),after.heroes());assertEquals(before.inventory(),after.inventory());
        assertEquals(before.mainFormation(),after.mainFormation());assertEquals(before.revision(),after.revision());assertEquals(before.timedInventory().items(),after.timedInventory().items());
        assertTrue(after.timedInventory().serverTimeSeconds()>=before.timedInventory().serverTimeSeconds());
    }
    /** 查询当前专用库中的标量，不接受外部连接。 */
    private long number(String sql, Object... args) { return jdbc.queryForObject(sql, Long.class, args); }

    /** 比较业务拒绝状态，不泄露会话值。 */
    private void rejected(int code, Runnable action) {
        assertEquals(code, assertThrows(ResponseStatusException.class, action::run).getStatusCode().value());
    }

    /** 从 V3 存量结构升级至 V139，真实 MySQL 列类型、索引和约束须可查询。 */
    @Test @Order(1) void emptySchemaMigratesWithRealMysqlTypesAndConstraints() {
        assertEquals(500,number("SELECT gold FROM game_role WHERE login_account='it_v3_migration'"));
        assertEquals(2,number("SELECT hero_level FROM game_hero WHERE id='00000000-0000-4000-8000-000000000002'"));
        assertEquals(0,number("SELECT stage FROM game_hero WHERE id='00000000-0000-4000-8000-000000000002'"));
        assertEquals(100,number("SELECT quantity FROM game_inventory WHERE role_id='00000000-0000-4000-8000-000000000001' AND item_id=900101"));
        assertEquals("stack:00000000-0000-4000-8000-000000000001:900101",jdbc.queryForObject("SELECT instance_id FROM game_inventory WHERE role_id='00000000-0000-4000-8000-000000000001' AND item_id=900101",String.class));
        assertEquals(0,number("SELECT created_at_seconds FROM game_role WHERE login_account='it_v3_migration'"));
        assertEquals(0,number("SELECT role_experience FROM game_role WHERE login_account='it_v3_migration'"));
        assertEquals(0,number("SELECT evolve_type FROM game_hero WHERE id='00000000-0000-4000-8000-000000000002'"));
        assertEquals(0,number("SELECT evolve_level FROM game_hero WHERE id='00000000-0000-4000-8000-000000000002'"));
        assertEquals(1, number("SELECT @@GLOBAL.innodb_flush_log_at_trx_commit"));
        assertEquals("139", appliedMigrations().getLast());
        assertEquals(4, number("""
                SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN
                ('game_time_tower_season','game_time_tower_role','game_time_tower_request','game_time_tower_prize')
                """));
        assertEquals(1, number("""
                SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
                AND TABLE_NAME='game_time_tower_request' AND COLUMN_NAME='report_bytes' AND DATA_TYPE='mediumblob'
                """));
        assertEquals("server_id:A,current_layer:D,reached_at:A,best_power:D,role_id:A", jdbc.queryForObject("""
                SELECT GROUP_CONCAT(CONCAT(COLUMN_NAME,':',COLLATION) ORDER BY SEQ_IN_INDEX)
                FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE()
                AND TABLE_NAME='game_time_tower_role' AND INDEX_NAME='ix_time_tower_rank'
                """, String.class));
        assertEquals(0, number("""
                SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE()
                AND TABLE_NAME='game_time_tower_prize' AND REFERENCED_TABLE_NAME='game_role'
                """));
        assertEquals(4, number("""
                SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN
                ('game_floating_session','game_floating_role','game_floating_request','game_floating_prize')
                """));
        assertEquals(5, number("""
                SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE()
                AND TABLE_NAME='game_floating_role' AND INDEX_NAME='ix_floating_rank'
                """));
        assertEquals(1, number("""
                SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
                AND TABLE_NAME='game_floating_request' AND COLUMN_NAME='report_bytes' AND DATA_TYPE='mediumblob'
                """));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hades_role WHERE role_id=?", LEGACY_GOLD_ROLE));
        assertEquals(8, number("""
                SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE()
                AND TABLE_NAME='game_hades_role' AND INDEX_NAME IN ('idx_hades_rank1','idx_hades_rank2')
                """));
        assertEquals(1, number("""
                SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
                AND TABLE_NAME='game_hades_request' AND COLUMN_NAME='report_bytes' AND DATA_TYPE='mediumblob'
                """));
        assertEquals(0, number("SELECT COUNT(*) FROM game_goddess_fashion WHERE role_id=?", LEGACY_GOLD_ROLE));
        assertEquals(4, number("""
                SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE()
                AND DELETE_RULE='CASCADE' AND REFERENCED_TABLE_NAME='game_role'
                AND TABLE_NAME IN ('game_goddess_fashion','game_goddess_fashion_unlock',
                                   'game_goddess_fashion_task','game_goddess_fashion_request')
                """));
        assertEquals(0, number("SELECT COUNT(*) FROM game_magic_cube WHERE role_id=?", LEGACY_GOLD_ROLE));
        assertEquals(3, number("""
                SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE()
                AND DELETE_RULE='CASCADE' AND (
                    (TABLE_NAME IN ('game_magic_cube','game_magic_cube_request') AND REFERENCED_TABLE_NAME='game_role')
                    OR (TABLE_NAME='game_magic_cube_slot' AND REFERENCED_TABLE_NAME='game_magic_cube'))
                """));
        assertEquals(0, number("SELECT fashion_id FROM game_hero WHERE id='00000000-0000-4000-8000-000000000002'"));
        assertEquals(3, number("""
                SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE()
                AND TABLE_NAME IN ('game_hero_fashion','game_hero_fashion_request','game_hero_fashion_purchase')
                AND REFERENCED_TABLE_NAME='game_role' AND DELETE_RULE='CASCADE'
                """));
        assertEquals(0, number("SELECT COUNT(*) FROM game_time_temple_request"));
        assertEquals(1, number("""
                SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE()
                AND TABLE_NAME='game_time_temple_request' AND REFERENCED_TABLE_NAME='game_role' AND DELETE_RULE='CASCADE'
                """));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hero_comment_pool"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hero_comment_entry"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hero_comment_role_like"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hero_comment_role_vote"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hero_comment_role_quota"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hero_comment_request"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_god_relic_role"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_god_relic_level"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_god_relic_star_reward"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_god_relic_request"));
        assertEquals(1, number("""
                SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
                AND TABLE_NAME='game_god_relic_request' AND COLUMN_NAME='report_bytes' AND DATA_TYPE='mediumblob'
                """));
        assertEquals(0, number("SELECT COUNT(*) FROM game_god_equipment_wash_candidate"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_god_equipment_improve_request"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_video_replay"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_video_hall"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_video_role_entry"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_chat_share"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_video_share_receipt"));
        assertEquals(1, number("""
                SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
                AND TABLE_NAME='game_video_replay' AND COLUMN_NAME='replay_bytes' AND DATA_TYPE='mediumblob'
                """));
        assertEquals(0, number("SELECT COUNT(*) FROM game_shelter_progress"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_shelter_receipt"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hero_talent"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_talent_shop"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hero_astrolabe"));
        assertEquals(1, number("""
                SELECT COUNT(*) FROM game_hero_star_request r
                JOIN game_hero h ON h.role_id=r.role_id AND h.id=r.hero_id
                WHERE r.role_id=? AND r.to_star=10 AND h.star=10
                """, LEGACY_PRIVILEGE_ROLE));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hero_palace_rank"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hero_palace_claim"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hero_palace_worship"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hero_palace_receipt"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_growth_gift_purchase"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_growth_gift_daily_claim"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_growth_gift_receipt"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_secret_shop_receipt"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hero_prayer"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hero_prayer_receipt"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_online_reward"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hero_advice_benchmark"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_prophet_state"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_prophet_swap_pending"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_prophet_request"));
        String legacy = "00000000-0000-4000-8000-000000000001";
        assertEquals(1, number("""
                SELECT COUNT(*) FROM game_goddess_training g
                JOIN game_goddess_training_receipt r ON r.role_id=g.role_id
                WHERE g.role_id=? AND g.version=1 AND g.goddess_experience=10
                  AND g.soul_count=0 AND g.wash_level=0 AND g.reset_count=0
                  AND r.action_type='LEVEL' AND r.action_quantity=1 AND r.reward_payload IS NULL
                """, legacy));
        for (String sql : List.of(
                "UPDATE game_goddess_training SET soul_count=-1 WHERE role_id=?",
                "UPDATE game_goddess_training SET wash_level=-1 WHERE role_id=?",
                "UPDATE game_goddess_training SET reset_count=-1 WHERE role_id=?",
                "UPDATE game_goddess_training_receipt SET action_quantity=0 WHERE role_id=?")) {
            var error = assertThrows(DataAccessException.class, () -> jdbc.update(sql, legacy));
            assertEquals(3819, assertInstanceOf(SQLException.class, error.getMostSpecificCause()).getErrorCode(), sql);
        }
        jdbc.update("""
                INSERT INTO game_black_market_purchase(role_id,shop_type,product_id,reset_at,purchased)
                VALUES (?,101000,1,1800000000,3)
                """, legacy);
        assertEquals(List.of(2, 3), jdbc.queryForList("""
                SELECT purchased FROM game_black_market_purchase
                WHERE role_id=? AND product_id=1 AND reset_at=1800000000 AND shop_type IN (100800,101000)
                ORDER BY shop_type
                """, Integer.class, legacy));
        assertEquals(0, number("SELECT COUNT(*) FROM game_tower_self_report"));
        assertEquals(0, number("SELECT COUNT(*) FROM game_tower_lowest_report"));
        System.out.println("[MYSQL-IT] V122 retained legacy role, 10-star receipt, inventory and stall limits; no fabricated ranks or replays");
        assertEquals("bigint", jdbc.queryForObject("SELECT DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='game_inventory' AND COLUMN_NAME='quantity'", String.class));
        assertEquals("timestamp", jdbc.queryForObject("SELECT DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='game_session' AND COLUMN_NAME='expires_at'", String.class));
        assertEquals(1, number("SELECT COUNT(DISTINCT INDEX_NAME) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='game_role' AND INDEX_NAME='uq_role_account_server' AND NON_UNIQUE=0"));
        assertTrue(number("SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND CONSTRAINT_TYPE='FOREIGN KEY'") >= 7);
        var p = player(); campaign.initialize(p.token());
        assertThrows(RuntimeException.class, () -> jdbc.update("UPDATE game_inventory SET quantity=-1 WHERE role_id=?", p.id()));
        assertThrows(RuntimeException.class, () -> jdbc.update("INSERT INTO game_inventory(role_id,item_id,quantity,instance_id) VALUES (?,1,1,'missing-role')", UUID.randomUUID().toString()));
    }

    /** 伪造预期 UUID 只读验证本批实例，确认身份不符时启动保护确实中止。 */
    @Test @Order(0) void startupGuardRejectsWrongServerIdentity() throws Exception {
        String expected = mysql.uuid;
        try {
            mysql.uuid = UUID.randomUUID().toString();
            assertThrows(AssertionError.class, mysql::guard);
        } finally { mysql.uuid = expected; }
        mysql.guard();
    }

    /** 福利专项共用独占实例的锁观察和重启边界，重启后重新绑定整套应用依赖。 */
    @Test @Order(44)
    void retentionConcurrencyAndRestart() throws Exception {
        RetentionMySqlIT.verify(app, this::overlap, () -> {
            app.close();
            app = null;
            mysql.restart();
            boot();
            return app;
        });
    }


    /** 018 在独占实例核验扣钻、领箱、支付交错以及跨重启的冻结回执。 */
    @Test @Order(45)
    void sevenDayTargetConcurrencyAndRestart() throws Exception {
        SevenDayTargetMySqlIT.verify(app, this::overlap, () -> {
            app.close();
            app = null;
            mysql.restart();
            boot();
            return app;
        });
    }

    /** 两个不同角色同时布阵争同一模板的首条记录，重启存储与进程后仍保持高分者整行。 */
    @Test @Order(46)
    void heroAdviceConcurrencyAndRestart() throws Exception {
        String server = "advice-it";
        jdbc.update("INSERT INTO game_server (id,region_id,region_name,server_name,enabled) VALUES (?,?,?,?,TRUE)",
                server, "local", "独立区", "英雄推荐测试服");
        var saves = new ArrayList<Callable<Lineup>>();
        for (int level : List.of(1, 10)) {
            var owner = login.login("advice_it_" + level, server);
            String hero = UUID.randomUUID().toString();
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10105008,?,5)",
                    hero, owner.role().id(), level);
            saves.add(() -> lineups.save("Bearer " + owner.session().accessToken(),
                    new Lineup.Save(0L, List.of(new Lineup.Slot(2, hero)))));
        }
        overlap("advice same template", saves);
        var owner = login.login("advice_it_10", server);
        var hero = app.getBean(HeroAdviceService.class).status("Bearer " + owner.session().accessToken(),
                owner.role().id(), server).heroes().getFirst();
        assertEquals(550, hero.currentScore().levelScore());
        assertEquals(hero.currentScore(), hero.serverPeakScore());
        app.close();
        app = null;
        mysql.restart();
        boot();
        assertEquals(Map.of(hero.templateId(), hero.currentScore()), app.getBean(HeroAdviceBenchmark.class)
                .find(server, List.of(hero.templateId())));
        System.out.println("[MYSQL-IT] V116 concurrent MAIN observations and server peak survived DB + app restart");
    }

    /** 末档与月卡二领竞争同一权益，双重启验证补信、原回执和另一个角色的崩溃残段。 */
    @Test @Order(47)
    void onlineRewardConcurrencyAndRestart() throws Exception {
        assertTrue(appliedMigrations().contains("117"));
        var p = player();
        var ongoing = player();
        var commerce = app.getBean(CommerceOrders.class);
        var clock = app.getBean(GameClock.class);
        var rewards = app.getBean(OnlineRewardService.class);
        var presence = app.getBean(GameSocketPresence.class);
        long now = clock.epochSeconds();
        presence.recordSession(new Session(ongoing.id(), "old", Phase.OPEN, now - 500));
        presence.recordSession(new Session(ongoing.id(), "old", Phase.CLOSED, now - 480));
        presence.recordSession(new Session(ongoing.id(), "crashed", Phase.OPEN, now - 400));
        presence.recordSession(new Session(ongoing.id(), "crashed", Phase.ACTIVE, now - 350));
        presence.recordSession(new Session(p.id(), "player", Phase.OPEN, now - 15_000));
        String version = commerce.catalog("local-1", p.id(), false).catalogVersion();
        var order = commerce.createOrder("local-1", p.id(), "recharge_gem_5", version, UUID.randomUUID().toString(), false);
        var paid = commerce.applyVerifiedPayment("local-1", p.id(), order.orderId(),
                (quote, proof) -> new PaymentVerifier.VerifiedPayment(quote.orderId(), quote.channelScope(),
                        quote.channelSku(), quote.currency(), quote.priceMinor(), PaymentVerifier.PaymentOutcome.PAID,
                        ((CommerceProof) proof).reference(), clock.millis()), new CommerceProof(UUID.randomUUID().toString()));
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, paid.status());
        assertTrue(rewards.status(p.token(), p.id()).hasActiveMonthCard());
        for (int tier = 100100; tier <= 101200; tier += 100) {
            if (tier != 101000) {
                rewards.claim(p.token(), p.id(), UUID.randomUUID().toString(), tier, 1);
            }
        }
        long diamonds = number("SELECT diamonds FROM game_role WHERE id=?", p.id());
        String last = UUID.randomUUID().toString();
        String bonus = UUID.randomUUID().toString();
        List<OnlineRewardService.ClaimReceipt> result = overlap("V117 final normal vs card", List.of(
            () -> rewards.claim(p.token(), p.id(), last, 101000, 1),
            () -> {
                try {
                    return rewards.claim(p.token(), p.id(), bonus, 100100, 2);
                } catch (ResponseStatusException error) {
                    assertEquals("ONLINE_REWARD_ALREADY_CLAIMED", error.getReason());
                    return null;
                }
            }));
        var receipt = result.getFirst();
        assertTrue(receipt.state().completed());
        assertTrue(receipt.bonusMailQueued());
        int direct = result.getLast() == null ? 0 : 50;
        assertEquals(diamonds + direct, number("SELECT diamonds FROM game_role WHERE id=?", p.id()));
        assertEquals(350 - direct, number("SELECT diamonds FROM game_online_reward_mail_outbox WHERE role_id=?", p.id()));
        assertEquals(3, number("SELECT COUNT(*) FROM game_online_reward_claim WHERE role_id=? AND track=2", p.id()));
        String mail = jdbc.queryForObject("SELECT mail_id FROM game_online_reward_mail_outbox WHERE role_id=?",
                String.class, p.id());
        assertNotNull(mail);
        for (int pass = 1; pass <= 2; pass++) {
            app.close();
            app = null;
            mysql.restart();
            boot();
            var resumed = app.getBean(OnlineRewardService.class);
            var sessions = app.getBean(GameSocketPresence.class);
            if (pass == 1) {
                assertEquals(70, resumed.status(ongoing.token(), ongoing.id()).onlineSeconds());
                sessions.recordSession(new Session(ongoing.id(), "resumed", Phase.OPEN, now));
                sessions.recordSession(new Session(ongoing.id(), "resumed", Phase.CLOSED, now + 31));
            }
            assertEquals(101, resumed.status(ongoing.token(), ongoing.id()).onlineSeconds());
            sessions.authenticated(p.id(), "local-1");
            assertEquals(receipt, resumed.claim(p.token(), p.id(), last, 101000, 1));
            assertEquals(receipt.state().onlineSeconds(), resumed.status(p.token(), p.id()).onlineSeconds());
            assertEquals(List.of(mail), jdbc.queryForList("""
                    SELECT id FROM game_mail WHERE role_id=? AND title_lang_id=990000921 AND attachment_count=1
                    """, String.class, p.id()));
            assertEquals(diamonds + direct, number("SELECT diamonds FROM game_role WHERE id=?", p.id()));
        }
        System.out.println("[MYSQL-IT] V117 two DB + app restarts; elapsed 70/101s, one mail, unchanged receipt");
    }

    /** 真订单激活，两个不同编号竞争仅够一次的点数。双重启后恢复原回执而不再扣点。 */
    @Test @Order(48)
    void heroPrayerConcurrencyAndRestart() throws Exception {
        assertTrue(appliedMigrations().contains("118"));
        var p = player();
        var commerce = app.getBean(CommerceOrders.class);
        var clock = app.getBean(GameClock.class);
        var prayer = app.getBean(HeroPrayerService.class);
        var state = prayer.status(p.token(), p.id());
        assertFalse(state.active());
        var order = commerce.createOrder("local-1", p.id(), state.productId(),
                commerce.catalog("local-1", p.id(), false).catalogVersion(), UUID.randomUUID().toString(), false);
        assertTrue(prayer.status(p.token(), p.id()).orderPending());
        var paid = commerce.applyVerifiedPayment("local-1", p.id(), order.orderId(),
                (quote, proof) -> new PaymentVerifier.VerifiedPayment(quote.orderId(), quote.channelScope(),
                        quote.channelSku(), quote.currency(), quote.priceMinor(), PaymentVerifier.PaymentOutcome.PAID,
                        ((CommerceProof) proof).reference(), clock.millis()), new CommerceProof(UUID.randomUUID().toString()));
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, paid.status());
        var active = prayer.status(p.token(), p.id());
        assertTrue(active.active());
        assertFalse(active.orderPending());
        assertEquals(active.endsAtSeconds(), snapshots.snapshot(p.token()).heroSummon().prayerEndsAtSeconds());
        jdbc.update("INSERT INTO game_inventory(role_id,item_id,instance_id,quantity) VALUES (?,900303,?,30)",
                p.id(), UUID.randomUUID().toString());
        long revision = number("SELECT state_revision FROM game_role WHERE id=?", p.id());
        Callable<HeroPrayerService.Receipt> draw = () -> {
            try {
                return prayer.draw(p.token(), p.id(), UUID.randomUUID().toString(), 2);
            } catch (ResponseStatusException error) {
                assertEquals("HERO_PRAYER_POINTS_NOT_ENOUGH", error.getReason());
                return null;
            }
        };
        var results = overlap("V118 two draws for 30 points", List.of(draw, draw));
        var success = results.stream().filter(java.util.Objects::nonNull).toList();
        assertEquals(1, success.size());
        var receipt = success.getFirst();
        assertEquals(revision + 1, receipt.assetRevision());
        int item = receipt.actual().items().getFirst().itemId();
        assertNotEquals(20205014, item);
        for (int pass = 1; pass <= 2; pass++) {
            app.close();
            app = null;
            mysql.restart();
            boot();
            var restored = app.getBean(HeroPrayerService.class);
            var current = restored.status(p.token(), p.id());
            assertEquals(active.endsAtSeconds(), current.endsAtSeconds());
            assertEquals(0, current.points());
            assertEquals(receipt, restored.draw(p.token(), p.id(), receipt.requestId(), 2));
            assertEquals("IDEMPOTENCY_CONFLICT", assertThrows(ResponseStatusException.class,
                    () -> restored.draw(p.token(), p.id(), receipt.requestId(), 3)).getReason());
            assertEquals(50, number("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=?", p.id(), item));
            assertEquals(revision + 1, number("SELECT state_revision FROM game_role WHERE id=?", p.id()));
            assertEquals(1, number("SELECT COUNT(*) FROM game_hero_prayer_receipt WHERE role_id=?", p.id()));
            assertEquals(3000, number("SELECT total_recharge FROM game_role WHERE id=?", p.id()));
        }
        System.out.println("[MYSQL-IT] V118 two DB + app restarts; one draw, 50 fragments, same receipt and expiry");
    }

    /** 双请求争用最后一批铸魂额度，同号和异号重置各只结算一次，重启后仍还原首笔返还。 */
    @Test @Order(49)
    void goddessSoulResetConcurrencyAndRestart() throws Exception {
        assertTrue(appliedMigrations().contains("119"));
        var service = app.getBean(GoddessService.class);
        String role = player().id();
        String stack = UUID.randomUUID().toString();
        jdbc.update("UPDATE game_role SET goddess_vip=13,diamonds=500 WHERE id=?", role);
        jdbc.update("INSERT INTO game_inventory(role_id,item_id,instance_id,quantity) VALUES (?,901811,?,60)",
                role, stack);
        long revision = number("SELECT state_revision FROM game_role WHERE id=?", role);
        String stock = "SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=901811";
        String diamonds = "SELECT diamonds FROM game_role WHERE id=?";
        var notices = new CopyOnWriteArrayList<RewardFeedbackService.Notice>();
        var listener = rewardListener(role, notices);
        app.addApplicationListener(listener);
        try {
            // 余额足够两次，只有基础等级对应的 30 魂上限和版本锁能拦住第二次。
            var soul = raceGoddessTraining(service, role, 0, "SOUL", 30);
            assertEquals(30, soul.state().soulCount());
            assertEquals(revision + 1, soul.assetRevision());
            assertEquals(30, number(stock, role));
            assertEquals("GODDESS_TRAINING_MAX", assertThrows(ResponseStatusException.class,
                    () -> service.train(role, UUID.randomUUID().toString(), 1, 10101, "SOUL", 1)).getReason());
            assertEquals("GODDESS_REQUEST_CONFLICT", assertThrows(ResponseStatusException.class,
                    () -> service.train(role, soul.requestId(), 0, 10101, "SOUL", 29)).getReason());
            assertTrue(notices.isEmpty());

            String request = UUID.randomUUID().toString();
            Callable<GoddessService.Receipt> reset = () -> service.train(role, request, 1, 10101, "RESET", 1);
            var duplicates = overlap("V119 same RESET request", List.of(reset, reset));
            var first = duplicates.getFirst();
            assertEquals(first, duplicates.getLast());
            assertEquals(revision + 2, first.assetRevision());
            assertEquals(0, first.state().soulCount());
            assertEquals(1, first.state().resetCount());
            assertEquals(List.of(new RewardGrantResult.Outcome(901811, 30, 30, 0, RewardGrantResult.Reduction.NONE)),
                    first.actual().items());
            assertEquals(List.of(new InventoryService.Credit(901811, stack, 30, 30, 60)), first.actual().stacks());
            assertEquals(400, number(diamonds, role));
            assertEquals(60, number(stock, role));
            assertEquals(1, notices.size());
            assertEquals(RewardFeedbackService.Mode.POPUP, notices.getFirst().mode());
            assertEquals(request, notices.getFirst().receiptId());
            assertEquals(List.of(new RewardFeedbackService.Item(901811, 30)), notices.getFirst().items());

            // 第二轮改用不同请求号和返还量，使首笔回放无法拿最新余额或末笔回执冒充。
            service.train(role, UUID.randomUUID().toString(), 2, 10101, "SOUL", 7);
            var second = raceGoddessTraining(service, role, 3, "RESET", 1);
            assertEquals(2, second.state().resetCount());
            assertEquals(7, second.actual().items().getFirst().credited());
            assertEquals(300, number(diamonds, role));
            assertEquals(60, number(stock, role));
            assertEquals(2, notices.size());

            app.close();
            app = null;
            mysql.restart();
            boot();
            app.addApplicationListener(listener);
            var restored = app.getBean(GoddessService.class);
            var replay = restored.train(role, request, 1, 10101, "RESET", 1);
            assertEquals(first.actual(), replay.actual());
            assertEquals(first.assetRevision(), replay.assetRevision());
            assertEquals(second.state(), replay.state());
            assertEquals("GODDESS_REQUEST_CONFLICT", assertThrows(ResponseStatusException.class,
                    () -> restored.train(role, request, 1, 10201, "RESET", 1)).getReason());
            assertEquals(2, notices.size());
            assertEquals(300, number(diamonds, role));
            assertEquals(60, number(stock, role));
            assertEquals(revision + 4, number("SELECT state_revision FROM game_role WHERE id=?", role));
            assertEquals(List.of(30, 1, 7, 1), jdbc.queryForList("""
                    SELECT action_quantity FROM game_goddess_training_receipt
                    WHERE role_id=? ORDER BY previous_version
                    """, Integer.class, role));
            assertEquals(List.of("RESET", "RESET"), jdbc.queryForList("""
                    SELECT action_type FROM game_goddess_training_receipt
                    WHERE role_id=? AND reward_payload IS NOT NULL
                    """, String.class, role));
        } finally {
            if (app != null) {
                app.removeApplicationListener(listener);
            }
        }
    }

    /** 两个独立请求竞争同一培养版本，仅接受一个成功和一个过期版本拒绝。 */
    private GoddessService.Receipt raceGoddessTraining(GoddessService service, String role, long version,
            String action, int quantity) throws Exception {
        Callable<GoddessService.Receipt> train = () -> {
            try {
                return service.train(role, UUID.randomUUID().toString(), version, 10101, action, quantity);
            } catch (ResponseStatusException rejection) {
                assertEquals("GODDESS_VERSION_CHANGED", rejection.getReason());
                return null;
            }
        };
        var results = overlap("V119 competing " + action, List.of(train, train));
        var success = results.stream().filter(Objects::nonNull).toList();
        assertEquals(1, success.size());
        return success.getFirst();
    }

    /** 两个请求争用最后 70 枚彩虹灵石。数据库和应用一起重启，重放也只能收到原回执。 */
    @Test @Order(50)
    void secretShopConcurrencyAndRestart() throws Exception {
        assertTrue(appliedMigrations().contains("120"));
        var p = player();
        var shop = app.getBean(SecretShopService.class);
        var offer = shop.list(p.token()).offers().stream().filter(row -> row.costQuantity() == 35)
                .findFirst().orElseThrow();
        app.getBean(com.funsgamex.mxzg.gm.GmService.class)
                .grant(p.token(), UUID.randomUUID().toString(), "item", 901817, 70);
        long revision = number("SELECT state_revision FROM game_role WHERE id=?", p.id());
        var notices = new CopyOnWriteArrayList<RewardFeedbackService.Notice>();
        var listener = rewardListener(p.id(), notices);
        app.addApplicationListener(listener);
        try {
            Callable<SecretShopService.Receipt> buy = () -> {
                try {
                    return shop.buy(p.token(), UUID.randomUUID().toString(), offer.productId(), 2);
                } catch (ResponseStatusException error) {
                    assertEquals("SECRET_SHOP_COST_INSUFFICIENT", error.getReason());
                    return null;
                }
            };
            var results = overlap("V120 two purchases for 70 stones", List.of(buy, buy));
            var successes = results.stream().filter(Objects::nonNull).toList();
            assertEquals(1, successes.size());
            var receipt = successes.getFirst();
            assertEquals(revision + 1, receipt.assetRevision());
            assertEquals(1, notices.size());
            var notice = notices.getFirst();
            assertEquals(RewardFeedbackService.Mode.POPUP, notice.mode());
            assertEquals(receipt.requestId(), notice.requestId());
            assertEquals(receipt.receiptId(), notice.receiptId());
            assertEquals(List.of(new RewardFeedbackService.Item(offer.itemId(), 100)), notice.items());
            assertMysqlCheck("ck_secret_shop_count", () -> jdbc.update(
                    "UPDATE game_secret_shop_receipt SET purchase_count=0 WHERE role_id=?", p.id()));
            assertMysqlCheck("ck_secret_shop_cost", () -> jdbc.update(
                    "UPDATE game_secret_shop_receipt SET cost_quantity=0 WHERE role_id=?", p.id()));

            app.close();
            app = null;
            mysql.restart();
            boot();
            app.addApplicationListener(listener);
            var restored = app.getBean(SecretShopService.class);
            assertEquals(receipt, restored.buy(p.token(), receipt.requestId(), offer.productId(), 2));
            assertEquals("SECRET_SHOP_REQUEST_CONFLICT", assertThrows(ResponseStatusException.class,
                    () -> restored.buy(p.token(), receipt.requestId(), offer.productId(), 1)).getReason());
            assertEquals(1, notices.size());
            assertEquals(1, number("SELECT COUNT(*) FROM game_secret_shop_receipt WHERE role_id=?", p.id()));
            assertEquals(revision + 1, number("SELECT state_revision FROM game_role WHERE id=?", p.id()));
            String stock = "SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=?";
            assertEquals(0, number(stock, p.id(), 901817));
            assertEquals(100, number(stock, p.id(), offer.itemId()));
        } finally {
            if (app != null) {
                app.removeApplicationListener(listener);
            }
        }
    }

    /** 同档永久购买和同日额外奖分别做两笔真实竞争，跨库重启及月卡到期后核对幂等回放。 */
    @Test @Order(51)
    void growthGiftConcurrencyAndRestart() throws Exception {
        assertTrue(appliedMigrations().contains("121"));
        var p = player();
        var service = app.getBean(GrowthGiftService.class);
        var clock = app.getBean(GameClock.class);
        var date = clock.localDate();
        var notices = new CopyOnWriteArrayList<RewardFeedbackService.Notice>();
        var listener = rewardListener(p.id(), notices);
        app.addApplicationListener(listener);
        try {
            clock.setEpochSeconds(date.atTime(12, 0).atZone(clock.zone()).toEpochSecond());
            jdbc.update("UPDATE game_role SET total_recharge=99, diamonds=238 WHERE id=?", p.id());
            jdbc.update("""
                    INSERT INTO commerce_month_card_cycle
                        (server_id, role_id, card_type, cycle_no, threshold_credit, cycle_credit, starts_on,
                         ends_on_exclusive, duration_days, daily_diamonds, activated_order_id, created_at, updated_at)
                    VALUES ('local-1', ?, 2, 1, 9800, 9800, ?, ?, 30, 380, ?, ?, ?)
                    """, p.id(), date.minusDays(29), date.plusDays(1), UUID.randomUUID().toString(),
                    clock.millis(), clock.millis());
            long before = number("SELECT state_revision FROM game_role WHERE id=?", p.id());
            String stock = "SELECT COALESCE(SUM(quantity),0) FROM game_inventory WHERE role_id=? AND item_id=900701";
            long original = number(stock, p.id());
            var buy = growthGiftRace("BUY", "GROWTH_GIFT_ALREADY_BOUGHT",
                    () -> service.buy(p.token(), UUID.randomUUID().toString(), 1));
            assertEquals(before + 1, buy.assetRevision());
            assertEquals(0, number("SELECT diamonds FROM game_role WHERE id=?", p.id()));
            assertEquals(original + 3, number(stock, p.id()));
            var daily = growthGiftRace("DAILY_CLAIM", "GROWTH_GIFT_DAILY_CLAIMED",
                    () -> service.dailyClaim(p.token(), UUID.randomUUID().toString()));
            assertEquals(before + 2, daily.assetRevision());
            assertEquals(date.toString(), daily.claimDate());
            assertEquals(List.of(buy.receiptId(), daily.receiptId()),
                    notices.stream().map(RewardFeedbackService.Notice::receiptId).toList());
            assertTrue(notices.stream().allMatch(n -> n.mode() == RewardFeedbackService.Mode.POPUP));
            assertMysqlCheck("ck_growth_gift_purchase_tier", () -> jdbc.update(
                    "UPDATE game_growth_gift_purchase SET tier_id=0 WHERE role_id=?", p.id()));
            assertMysqlCheck("ck_growth_gift_purchase_cost", () -> jdbc.update(
                    "UPDATE game_growth_gift_purchase SET cost_diamonds=0 WHERE role_id=?", p.id()));
            assertMysqlCheck("ck_growth_gift_daily_tier", () -> jdbc.update(
                    "UPDATE game_growth_gift_daily_claim SET tier_id=20 WHERE role_id=?", p.id()));
            assertMysqlCheck("ck_growth_gift_receipt_action", () -> jdbc.update(
                    "UPDATE game_growth_gift_receipt SET action_type='UNKNOWN' WHERE role_id=?", p.id()));

            app.close();
            app = null;
            mysql.restart();
            boot();
            app.addApplicationListener(listener);
            var restored = app.getBean(GrowthGiftService.class);
            var newClock = app.getBean(GameClock.class);
            newClock.setEpochSeconds(date.plusDays(1).atTime(12, 0).atZone(newClock.zone()).toEpochSecond());
            var state = restored.status(p.token());
            assertFalse(state.supremeCardActive());
            assertFalse(state.dailyClaimed());
            assertTrue(state.tiers().getFirst().purchased());
            assertEquals(buy, restored.buy(p.token(), buy.requestId(), 1));
            assertEquals(daily, restored.dailyClaim(p.token(), daily.requestId()));
            assertEquals(2, notices.size());
            assertEquals(1, number("SELECT COUNT(*) FROM game_growth_gift_purchase WHERE role_id=?", p.id()));
            assertEquals(1, number("SELECT COUNT(*) FROM game_growth_gift_daily_claim WHERE role_id=?", p.id()));
            assertEquals(2, number("SELECT COUNT(*) FROM game_growth_gift_receipt WHERE role_id=?", p.id()));
            assertEquals(before + 2, number("SELECT state_revision FROM game_role WHERE id=?", p.id()));
            assertEquals(20, number("SELECT diamonds FROM game_role WHERE id=?", p.id()));
            assertEquals(original + 4, number(stock, p.id()));
            System.out.println("[MYSQL-IT] V121 buy + daily races, DB and app restart, 2 frozen receipts, 2 popups");
        } finally {
            if (app != null) {
                app.getBean(GameClock.class).reset();
                app.removeApplicationListener(listener);
            }
        }
    }

    /** 与 H2 共用真实结算、权限、镜像与三类裁尾场景，再让不同角色并发争用即将过期的榜尾。 */
    @Test @Order(56)
    void videoRetentionAndCompetingReferences() throws Exception {
        new VideoServiceTest.Scenario(app).permissions();
        new VideoServiceTest.Scenario(app).sharing();
        var fixture = new VideoServiceTest.Scenario(app);
        fixture.retention();
        var video = fixture.video;
        String token = fixture.a.token();
        var oldest = video.hall(token, 1).entries().getLast();
        var kept = video.personal(token, 2).entries().getLast();
        assertEquals(oldest.replayId(), kept.replayId());
        video.unkeep(token, UUID.randomUUID().toString(), kept.entryId());
        String other = fixture.player(fixture.server, 18).token();
        var arena = app.getBean(com.funsgamex.mxzg.arena.ArenaService.class);
        Callable<String> prune = () -> arena.challenge(token, UUID.randomUUID().toString(),
                0, oldest.defender().roleId()).record().battleId();
        Callable<String> keep = () -> acceptedBeforeTrim(() -> video.keep(fixture.b.token(),
                UUID.randomUUID().toString(), oldest.entryId()).entryId());
        Callable<String> share = () -> acceptedBeforeTrim(() -> video.shareVideo(other,
                UUID.randomUUID().toString(), oldest.entryId(), 2).shareId());
        var results = overlap("V126 trim/keep/share", List.of(prune, keep, share));
        assertFalse(video.hall(token, 1).entries().contains(oldest));
        assertTrue(video.personal(token, 1).entries().stream().noneMatch(row -> row.replayId().equals(oldest.replayId())));
        if (results.get(1) != null) {
            assertEquals(oldest.replayId(), video.replay(fixture.b.token(), results.get(1), null).summary().replayId());
        }
        if (results.get(2) != null) {
            assertEquals(oldest.replayId(), video.replay(token, null, results.get(2)).summary().replayId());
        }
        boolean retained = results.get(1) != null || results.get(2) != null;
        assertEquals(retained ? 1 : 0, number("SELECT COUNT(*) FROM game_video_replay WHERE replay_id=?", oldest.replayId()));
        assertEquals(results.get(2) == null ? 0 : 1, number(
                "SELECT COUNT(*) FROM game_chat_share WHERE replay_id=?", oldest.replayId()));
    }

    /** 榜尾先被移除只允许入口已失效，其他错误和锁超时仍中止测试。 */
    private static String acceptedBeforeTrim(Callable<String> call) throws Exception {
        try {
            return call.call();
        } catch (ResponseStatusException expired) {
            assertEquals("VIDEO_ENTRY_NOT_FOUND", expired.getReason());
            return null;
        }
    }

    /** 同一请求同时到达，四类业务均只提交一次；关闭数据库并重启后仍能精确恢复，不重复发消息。 */
    @Test @Order(57)
    void videoConcurrentWriteAndRestart() throws Exception {
        var fixture = new VideoServiceTest.Scenario(app);
        var video = fixture.video;
        var row = fixture.fight(fixture.b);
        String role = fixture.a.id();
        String token = fixture.a.token();
        String hero = fixture.a.hero();
        String keepId = UUID.randomUUID().toString();
        String battleId = UUID.randomUUID().toString();
        String heroId = UUID.randomUUID().toString();
        String unkeepId = UUID.randomUUID().toString();
        var kept = simultaneousVideo("keep", () -> video.keep(token, keepId, row.entryId()));
        assertEquals(1, video.personal(token, 2).entries().size());
        assertMysqlCheck("ck_video_entry_kind", () -> jdbc.update(
                "UPDATE game_video_role_entry SET kind=3 WHERE entry_id=?", kept.entryId()));
        assertThrows(DuplicateKeyException.class, () -> jdbc.update("""
                INSERT INTO game_video_role_entry(entry_id,role_id,kind,replay_id,created_at_seconds)
                VALUES (?,?,2,?,?)
                """, UUID.randomUUID().toString(), role, row.replayId(), row.createdAtSeconds()));
        var battle = simultaneousVideo("share", () -> video.shareVideo(token, battleId, kept.entryId(), 2));
        var mirror = simultaneousVideo("hero", () -> video.shareHero(token, heroId, hero, 2));
        var removed = simultaneousVideo("unkeep", () -> video.unkeep(token, unkeepId, kept.entryId()));
        var detail = video.heroDetail(fixture.b.token(), mirror.shareId());
        var replay = video.replay(fixture.b.token(), null, battle.shareId());
        assertMysqlCheck("ck_chat_share_scope", () -> jdbc.update(
                "UPDATE game_chat_share SET channel=6 WHERE share_id=?", battle.shareId()));
        app.close();
        app = null;
        mysql.restart();
        boot();
        var restored = app.getBean(VideoService.class);
        assertEquals(kept, restored.keep(token, keepId, row.entryId()));
        assertEquals(battle, restored.shareVideo(token, battleId, kept.entryId(), 2));
        assertEquals(mirror, restored.shareHero(token, heroId, hero, 2));
        assertEquals(removed, restored.unkeep(token, unkeepId, kept.entryId()));
        assertTrue(restored.personal(token, 2).entries().isEmpty());
        assertEquals(detail, restored.heroDetail(fixture.b.token(), mirror.shareId()));
        assertEquals(replay, restored.replay(fixture.b.token(), null, battle.shareId()));
        assertEquals(4, number("SELECT COUNT(*) FROM game_video_share_receipt WHERE role_id=?", role));
        assertEquals(2, number("SELECT COUNT(*) FROM game_chat_share WHERE sender_role_id=?", role));
        assertEquals(2, app.getBean(ChatService.class).history(fixture.b.id(), 0, 0).messages().size());
        assertEquals("IDEMPOTENCY_CONFLICT", assertThrows(ResponseStatusException.class,
                () -> restored.shareVideo(token, battleId, kept.entryId(), 3)).getReason());
        System.out.println("[MYSQL-IT] V126 restart; four persisted receipts, two cards and one shared replay");
    }

    private VideoService.Receipt simultaneousVideo(String label, Callable<VideoService.Receipt> write) throws Exception {
        var receipts = overlap("V126 " + label, List.of(write, write));
        assertEquals(receipts.getFirst(), receipts.getLast());
        return receipts.getFirst();
    }

    /** 庇护所对同一角色真正竞争行锁，验证双写、冻结重放及数据库重启。 */
    @Test @Order(55)
    void shelterConcurrentWriteAndRestart() throws Exception {
        var player = player();
        String role = player.id();
        String token = player.token();
        var shelter = app.getBean(ShelterService.class);
        jdbc.update("UPDATE game_role SET role_level=50,diamonds=200000 WHERE id=?", role);
        String hero = palaceHero(player, 10105008, 6);
        var first = shelter.state(token);
        assertEquals(5, first.bosses().size());
        assertEquals(20, first.grids().size());
        long round = first.roundId();
        var lock = new ShelterService.Command(UUID.randomUUID().toString(), round, 1,
                ShelterService.Operation.LOCK_TEAM, List.of(hero), 0, 0, false, 0, 0, 0, 0, 0);
        Callable<ShelterService.Receipt> team = () -> shelter.execute(token, lock);
        var locked = overlap("V125 lock", List.of(team, team));
        assertEquals(locked.getFirst(), locked.getLast());
        jdbc.update("UPDATE game_shelter_inventory SET quantity=3 WHERE role_id=?", role);
        var summon = new ShelterService.Command(UUID.randomUUID().toString(), round, 1,
                ShelterService.Operation.USE_ITEM, List.of(), 0, 0, false, 0, 0, 901604, 0, 0);
        var stock = shelter.execute(token, summon).state().shop().getFirst();
        var order = new ShelterService.Command(UUID.randomUUID().toString(), round, 1,
                ShelterService.Operation.SHOP_BUY, List.of(), 0, 0, false, 0, 0, 0, 0, 1);
        Callable<ShelterService.Receipt> buy = () -> shelter.execute(token, order);
        var bought = overlap("V125 buy", List.of(buy, buy));
        assertEquals(bought.getFirst(), bought.getLast());
        assertEquals(200000 - stock.cost(), number("SELECT diamonds FROM game_role WHERE id=?", role));
        assertEquals(3, number("SELECT COUNT(*) FROM game_shelter_receipt WHERE role_id=?", role));
        assertMysqlCheck("ck_shelter_dose", () -> jdbc.update(
                "UPDATE game_shelter_inventory SET used_in_round=6 WHERE role_id=? AND item_id=901603", role));
        assertMysqlCheck("ck_shelter_floor", () -> jdbc.update(
                "UPDATE game_shelter_progress SET current_floor=201 WHERE role_id=?", role));
        var duel = new ShelterService.Command(UUID.randomUUID().toString(), round, 1,
                ShelterService.Operation.CHALLENGE, List.of(), 1, 1, true, 0, 0, 0, 0, 0);
        var fought = shelter.execute(token, duel);
        assertNotNull(fought.battleReport());
        assertEquals(role, shelter.rank(token).own().id());
        long version = number("SELECT state_revision FROM game_role WHERE id=?", role);
        app.close();
        app = null;
        mysql.restart();
        boot();
        var restored = app.getBean(ShelterService.class);
        assertEquals(fought, restored.execute(token, duel));
        assertEquals(bought.getFirst(), restored.execute(token, order));
        assertEquals(locked.getFirst(), restored.execute(token, lock));
        var different = new ShelterService.Command(order.requestId(), round, 1,
                ShelterService.Operation.SHOP_BUY, List.of(), 0, 0, false, 0, 0, 0, 0, 2);
        assertEquals("IDEMPOTENCY_CONFLICT", assertThrows(ResponseStatusException.class,
                () -> restored.execute(token, different)).getReason());
        assertEquals(version, number("SELECT state_revision FROM game_role WHERE id=?", role));
        assertEquals(fought.state(), restored.state(token));
        System.out.println("[MYSQL-IT] V125 restart; lock, purchase, duel replayed; conflict rejected");
    }

    /** 让同一命令的两个连接实际排队抢锁，换架和遗忘后再跨进程重放旧回执。 */
    @Test @Order(54)
    void talentConcurrentWriteAndRestart() throws Exception {
        var player = player();
        String role = player.id();
        String token = player.token();
        var shop = app.getBean(TalentShopService.class);
        var talents = app.getBean(HeroTalentService.class);
        jdbc.update("UPDATE game_role SET diamonds=3000 WHERE id=?", role);
        jdbc.update("""
                INSERT INTO game_inventory(role_id,item_id,quantity,instance_id)
                VALUES (?,901401,40000,?),(?,920001,9,?)
                """, role, UUID.randomUUID().toString(), role, UUID.randomUUID().toString());
        var notices = new CopyOnWriteArrayList<RewardFeedbackService.Notice>();
        var listener = rewardListener(role, notices);
        app.addApplicationListener(listener);
        var initial = shop.status(token);
        String buyId = UUID.randomUUID().toString();
        Callable<TalentShopService.Receipt> buy = () -> shop.buy(token, buyId, initial.shelfVersion(), 1);
        var purchases = overlap("V124 buy", List.of(buy, buy));
        assertEquals(purchases.getFirst(), purchases.getLast());
        assertEquals(1, notices.size());
        var refreshed = shop.refresh(token, UUID.randomUUID().toString(), initial.shelfVersion());
        String hero = palaceHero(player, 10105008, 6);
        String learnId = UUID.randomUUID().toString();
        Callable<HeroTalentService.Receipt> learn = () -> talents.learn(token, learnId, hero, 1, 150010001);
        var learned = overlap("V124 learn", List.of(learn, learn));
        assertEquals(learned.getFirst(), learned.getLast());
        var upgraded = talents.upgrade(token, UUID.randomUUID().toString(), hero, 1);
        assertTalentConstraints(role, hero);
        String forgetId = UUID.randomUUID().toString();
        Callable<HeroTalentService.Receipt> forget = () -> talents.forget(token, forgetId, hero, 1);
        var forgotten = overlap("V124 forget", List.of(forget, forget));
        assertEquals(forgotten.getFirst(), forgotten.getLast());
        assertEquals(2, notices.size());
        long revision = number("SELECT state_revision FROM game_role WHERE id=?", role);
        app.close();
        app = null;
        mysql.restart();
        boot();
        app.addApplicationListener(listener);
        try {
            var restored = app.getBean(HeroTalentService.class);
            var shelf = app.getBean(TalentShopService.class);
            assertEquals(learned.getFirst(), restored.learn(token, learnId, hero, 1, 150010001));
            assertEquals(upgraded, restored.upgrade(token, upgraded.requestId(), hero, 1));
            assertEquals(forgotten.getFirst(), restored.forget(token, forgetId, hero, 1));
            assertEquals(purchases.getFirst(), shelf.buy(token, buyId, initial.shelfVersion(), 1));
            assertEquals(refreshed, shelf.refresh(token, refreshed.requestId(), initial.shelfVersion()));
            assertEquals(refreshed.state(), shelf.status(token));
            assertEquals("HERO_TALENT_REQUEST_CONFLICT", assertThrows(ResponseStatusException.class,
                    () -> restored.learn(token, learnId, hero, 1, 150020001)).getReason());
            assertEquals("TALENT_SHOP_REQUEST_CONFLICT", assertThrows(ResponseStatusException.class,
                    () -> shelf.buy(token, buyId, initial.shelfVersion(), 2)).getReason());
            assertEquals(0, number("SELECT level FROM game_hero_talent WHERE hero_id=?", hero));
            assertEquals(revision, number("SELECT state_revision FROM game_role WHERE id=?", role));
            assertEquals(2, notices.size());
            System.out.println("[MYSQL-IT] V124 DB+app restart; frozen=5 conflicts=2 popups=2");
        } finally {
            app.removeApplicationListener(listener);
        }
    }

    private void assertTalentConstraints(String role, String hero) {
        assertMysqlCheck("ck_talent_slot", () -> jdbc.update(
                "UPDATE game_hero_talent SET slot=3 WHERE hero_id=?", hero));
        assertMysqlCheck("ck_talent_level", () -> jdbc.update(
                "UPDATE game_hero_talent SET level=4 WHERE hero_id=?", hero));
        assertMysqlCheck("ck_talent_skill", () -> jdbc.update(
                "UPDATE game_hero_talent SET skill_type=0 WHERE hero_id=?", hero));
        assertMysqlCheck("ck_talent_shop_paid", () -> jdbc.update(
                "UPDATE game_talent_shop SET paid_refresh_used=21 WHERE role_id=?", role));
        assertMysqlCheck("ck_talent_shop_free", () -> jdbc.update(
                "UPDATE game_talent_shop SET free_refresh_count=4 WHERE role_id=?", role));
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                "INSERT INTO game_hero_talent VALUES (?,?,1,0,0)", role, hero));
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                "INSERT INTO game_hero_talent VALUES (?,?,2,0,0)", player().id(), hero));
        long config = number("SELECT config_id FROM game_talent_shop_slot WHERE role_id=? AND slot_index=1", role);
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                "UPDATE game_talent_shop_slot SET config_id=? WHERE role_id=? AND slot_index=2", config, role));
    }

    /** 真实角色锁下双连接重试抽取与重置。重启后重放旧点亮不能复建已清空的盘面。 */
    @Test @Order(53)
    void astrolabeConcurrentWriteAndRestart() throws Exception {
        var player = player();
        String role = player.id();
        String token = player.token();
        var service = app.getBean(HeroAstrolabeService.class);
        jdbc.update("UPDATE game_role SET role_level=30 WHERE id=?", role);
        int position = 5;
        for (int template : List.of(10105008, 10105010, 10205020)) {
            jdbc.update("INSERT INTO game_lineup_slot(role_id,position,hero_id) VALUES (?,?,?)",
                    role, position++, palaceHero(player, template, 10));
        }
        jdbc.update("""
                INSERT INTO game_inventory(role_id,item_id,quantity,instance_id)
                VALUES (?,908001,50,?),(?,908002,10,?),(?,908004,20,?)
                """, role, UUID.randomUUID().toString(), role, UUID.randomUUID().toString(),
                role, UUID.randomUUID().toString());
        long initial = number("SELECT state_revision FROM game_role WHERE id=?", role);
        assertEquals(30, service.status(token).maxStar());
        String drawId = UUID.randomUUID().toString();
        Callable<HeroAstrolabeService.Receipt> draw = () -> service.drawElement(token, drawId);
        var draws = overlap("V123 draw", List.of(draw, draw));
        assertEquals(draws.getFirst(), draws.getLast());
        assertEquals(1, draws.getFirst().drawnElement());
        assertEquals(40, number("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=908001", role));
        for (int n = 1; n < 5; n++) {
            service.drawElement(token, UUID.randomUUID().toString());
        }
        var active = service.activate(token, UUID.randomUUID().toString());
        service.light(token, UUID.randomUUID().toString(), 1, 0);
        service.light(token, UUID.randomUUID().toString(), 2, 0);
        var lit = service.light(token, UUID.randomUUID().toString(), 3, 11);
        assertAstrolabeConstraints(role, lit);
        var notices = new CopyOnWriteArrayList<RewardFeedbackService.Notice>();
        var listener = rewardListener(role, notices);
        app.addApplicationListener(listener);
        String resetId = UUID.randomUUID().toString();
        Callable<HeroAstrolabeService.Receipt> reset = () -> service.reset(token, resetId);
        var resets = overlap("V123 reset", List.of(reset, reset));
        assertEquals(resets.getFirst(), resets.getLast());
        assertEquals(initial + 10, resets.getFirst().assetRevision());
        assertEquals(1, notices.size());
        assertEquals(resets.getFirst().receiptId(), notices.getFirst().receiptId());
        app.close();
        app = null;
        mysql.restart();
        boot();
        app.addApplicationListener(listener);
        try {
            var restored = app.getBean(HeroAstrolabeService.class);
            assertEquals(draws.getFirst(), restored.drawElement(token, drawId));
            assertEquals(active, restored.activate(token, active.requestId()));
            assertEquals(lit, restored.light(token, lit.requestId(), 3, 11));
            assertEquals(resets.getFirst(), restored.reset(token, resetId));
            assertEquals("ASTROLABE_REQUEST_CONFLICT", assertThrows(ResponseStatusException.class,
                    () -> restored.light(token, lit.requestId(), 3, 12)).getReason());
            assertEquals("ASTROLABE_REQUEST_CONFLICT", assertThrows(ResponseStatusException.class,
                    () -> restored.activate(token, resetId)).getReason());
            assertEquals(resets.getFirst().state(), restored.status(token));
            assertEquals(1, notices.size());
            assertEquals(initial + 10, number("SELECT state_revision FROM game_role WHERE id=?", role));
            assertEquals(10, number("SELECT COUNT(*) FROM game_hero_astrolabe_receipt WHERE role_id=?", role));
            assertEquals(10, number("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=908002", role));
            assertEquals(0, number("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=908004", role));
            System.out.println("[MYSQL-IT] V123 DB+app restart; frozen=4 conflicts=2 revisions=10 popups=1");
        } finally {
            app.removeApplicationListener(listener);
        }
    }

    private void assertAstrolabeConstraints(String role, HeroAstrolabeService.Receipt lit) {
        assertMysqlCheck("ck_astrolabe_star", () -> jdbc.update(
                "UPDATE game_hero_astrolabe SET max_star=-1 WHERE role_id=?", role));
        assertMysqlCheck("ck_astrolabe_element", () -> jdbc.update(
                "UPDATE game_hero_astrolabe_element SET element=6 WHERE role_id=? AND element=1", role));
        assertMysqlCheck("ck_astrolabe_node", () -> jdbc.update(
                "UPDATE game_hero_astrolabe_node SET node_index=31 WHERE role_id=? AND node_index=1", role));
        assertMysqlCheck("ck_astrolabe_skill", () -> jdbc.update(
                "UPDATE game_hero_astrolabe_node SET skill_id=16 WHERE role_id=? AND node_index=3", role));
        assertMysqlCheck("ck_astrolabe_revision", () -> jdbc.update(
                "UPDATE game_hero_astrolabe_receipt SET asset_revision=0 WHERE receipt_id=?", lit.receiptId()));
        assertMysqlCheck("ck_astrolabe_operation", () -> jdbc.update(
                "UPDATE game_hero_astrolabe_receipt SET operation='BAD' WHERE role_id=? AND operation='ACTIVATE'", role));
        assertMysqlCheck("ck_astrolabe_target", () -> jdbc.update(
                "UPDATE game_hero_astrolabe_receipt SET node_index=31 WHERE receipt_id=?", lit.receiptId()));
        assertMysqlCheck("ck_astrolabe_drawn", () -> jdbc.update(
                "UPDATE game_hero_astrolabe_receipt SET drawn_element=1 WHERE receipt_id=?", lit.receiptId()));
        assertThrows(DuplicateKeyException.class, () -> jdbc.update(
                "INSERT INTO game_hero_astrolabe_element(role_id,element) VALUES (?,1)", role));
        assertThrows(DuplicateKeyException.class, () -> jdbc.update(
                "INSERT INTO game_hero_astrolabe_node(role_id,node_index,skill_id) VALUES (?,1,0)", role));
        assertThrows(DuplicateKeyException.class, () -> jdbc.update(
                "UPDATE game_hero_astrolabe_receipt SET receipt_id=? WHERE role_id=? AND operation='ACTIVATE'",
                lit.receiptId(), role));
        assertThrows(DuplicateKeyException.class, () -> jdbc.update(
                "UPDATE game_hero_astrolabe_receipt SET request_id=? WHERE role_id=? AND operation='ACTIVATE'",
                lit.requestId(), role));
    }

    /** 四个角色各自真实升星，后两人抢火榜第三名。重启后只允许原请求重放两份已冻结的回执。 */
    @Test @Order(52)
    void heroPalaceLastRankAndRestart() throws Exception {
        var first = player();
        var second = player();
        assertEquals(10, firePromotion(first).call().toStar());
        assertEquals(10, firePromotion(second).call().toStar());
        String board = "SELECT role_id FROM game_hero_palace_rank WHERE origin_server_id='local-1' "
                + "AND palace_type=1 ORDER BY rank_no";
        assertEquals(List.of(first.id(), second.id()), jdbc.queryForList(board, String.class));
        var left = player();
        var right = player();
        raceForThirdRank(left, right);
        var podium = jdbc.queryForList(board, String.class);
        assertEquals(3, podium.size());
        var third = podium.getLast().equals(left.id()) ? left : right;
        assertEquals(List.of(first.id(), second.id(), third.id()), podium);
        assertEquals(3, number("SELECT rank_no FROM game_hero_palace_rank WHERE role_id=?", third.id()));
        assertEquals(3, number("SELECT COUNT(*) FROM game_chat_message WHERE server_id='local-1' AND notice_id=181"));
        assertEquals(6, number("""
                SELECT COUNT(*) FROM game_chat_notice_arg a JOIN game_chat_message m ON m.id=a.message_id
                WHERE m.server_id='local-1' AND m.notice_id=181
                """));
        assertPalaceConstraints(first, third);
        var palace = app.getBean(HeroPalaceService.class);
        var notices = new CopyOnWriteArrayList<RewardFeedbackService.Notice>();
        var listener = rewardListener(third.id(), notices);
        app.addApplicationListener(listener);
        var clock = app.getBean(GameClock.class);
        var date = clock.localDate();
        try {
            clock.setEpochSeconds(date.atTime(12, 0).atZone(clock.zone()).toEpochSecond());
            long gold = number("SELECT gold FROM game_role WHERE id=?", third.id());
            long version = number("SELECT state_revision FROM game_role WHERE id=?", third.id());
            var worship = palace.worship(third.token(), UUID.randomUUID().toString(), "local-1", 1);
            var claim = palace.claim(third.token(), UUID.randomUUID().toString(), 1);
            assertEquals(3, claim.rankNo());
            assertMysqlCheck("ck_palace_worship_type", () -> jdbc.update(
                    "UPDATE game_hero_palace_worship SET palace_type=0 WHERE role_id=?", third.id()));
            assertMysqlCheck("ck_palace_receipt_action", () -> jdbc.update(
                    "UPDATE game_hero_palace_receipt SET operation='OTHER' WHERE role_id=?", third.id()));
            assertMysqlCheck("ck_palace_receipt_revision", () -> jdbc.update(
                    "UPDATE game_hero_palace_receipt SET asset_revision=0 WHERE role_id=?", third.id()));
            assertEquals(version + 1, worship.assetRevision());
            assertEquals(version + 2, claim.assetRevision());
            assertEquals(List.of(worship.receiptId(), claim.receiptId()),
                    notices.stream().map(RewardFeedbackService.Notice::receiptId).toList());
            assertTrue(notices.stream().allMatch(n -> n.mode() == RewardFeedbackService.Mode.POPUP));

            app.close();
            app = null;
            mysql.restart();
            boot();
            app.addApplicationListener(listener);
            var restored = app.getBean(HeroPalaceService.class);
            var nextClock = app.getBean(GameClock.class);
            nextClock.setEpochSeconds(date.plusDays(1).atStartOfDay(nextClock.zone()).toEpochSecond());
            var state = restored.status(third.token());
            assertEquals(List.of(1), state.claimedTypes());
            assertTrue(state.worshippedTypes().isEmpty());
            assertEquals(podium, jdbc.queryForList(board, String.class));
            assertEquals(worship, restored.worship(third.token(), worship.requestId(), "local-1", 1));
            assertEquals(claim, restored.claim(third.token(), claim.requestId(), 1));
            assertEquals("HERO_PALACE_REQUEST_CONFLICT", assertThrows(ResponseStatusException.class,
                    () -> restored.worship(third.token(), worship.requestId(), "local-2", 1)).getReason());
            assertEquals("HERO_PALACE_REQUEST_CONFLICT", assertThrows(ResponseStatusException.class,
                    () -> restored.claim(third.token(), claim.requestId(), 2)).getReason());
            assertEquals(2, notices.size());
            assertEquals(1, number("SELECT COUNT(*) FROM game_hero_palace_claim WHERE role_id=?", third.id()));
            assertEquals(1, number("SELECT COUNT(*) FROM game_hero_palace_worship WHERE role_id=?", third.id()));
            assertEquals(2, number("SELECT COUNT(*) FROM game_hero_palace_receipt WHERE role_id=?", third.id()));
            assertEquals(version + 2, number("SELECT state_revision FROM game_role WHERE id=?", third.id()));
            assertEquals(gold + 30_000, number("SELECT gold FROM game_role WHERE id=?", third.id()));
            assertEquals(1, number("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=1005016", third.id()));
            System.out.println("[MYSQL-IT] V122 ranks=1,2,3; rank4=0; DB+app restart; frozen=2 conflicts=2 "
                    + "checks=5 unique=2 notices181=3 gold=+30000 item=1005016x1 revisions=+2 popups=2");
        } finally {
            if (app != null) {
                app.getBean(GameClock.class).reset();
                app.removeApplicationListener(listener);
            }
        }
    }

    /** 在已存在的分榜行上持锁，以 MySQL 自己报告的两个独立等待会话证明竞争，释放后双方升星都得成功。 */
    private void raceForThirdRank(Player left, Player right) throws Exception {
        var tasks = List.of(firePromotion(left), firePromotion(right));
        String stars = "SELECT COUNT(*) FROM game_hero WHERE role_id IN (?,?) AND star=10";
        try (var blocker = mysql.connect(); var lock = blocker.createStatement();
             var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            blocker.setAutoCommit(false);
            try (var row = lock.executeQuery("""
                    SELECT palace_type FROM game_hero_palace_board
                    WHERE origin_server_id='local-1' AND palace_type=1 FOR UPDATE
                    """)) {
                assertTrue(row.next());
            }
            var jobs = tasks.stream().map(pool::submit).toList();
            try {
                long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(12);
                long waiting;
                do {
                    waiting = number("""
                            SELECT COUNT(DISTINCT ID) FROM information_schema.PROCESSLIST
                            WHERE USER=? AND DB=DATABASE() AND ID<>CONNECTION_ID()
                              AND TIME>=1 AND LOWER(INFO) LIKE '%game_hero_palace_board%'
                            """, mysql.user);
                    if (waiting == 2) {
                        break;
                    }
                    Thread.sleep(30);
                } while (System.nanoTime() < until);
                assertEquals(2, waiting, "两笔升星应同时阻塞在火榜锁行");
                assertEquals(0, number(stars, left.id(), right.id()));
                System.out.println("[MYSQL-IT] V122 local-1 fire rank #3, MySQL board row waiting=" + waiting);
            } finally {
                blocker.rollback();
            }
            for (var job : jobs) {
                assertEquals(10, job.get(20, TimeUnit.SECONDS).toStar());
            }
        }
        assertEquals(2, number(stars, left.id(), right.id()));
    }

    /** 按火系 9→10 星配方准备四名材料英雄，抢榜时只调用正式升星服务。 */
    private Callable<HeroStarService.Receipt> firePromotion(Player p) {
        jdbc.update("UPDATE game_role SET role_level=20 WHERE id=?", p.id());
        jdbc.update("INSERT INTO game_inventory(role_id,item_id,quantity,instance_id) VALUES (?,900102,10000,?)",
                p.id(), UUID.randomUUID().toString());
        var request = new HeroStarService.Request(UUID.randomUUID().toString(), palaceHero(p, 10105008, 9), 9,
                List.of(new HeroStarService.Materials(0,
                                List.of(palaceHero(p, 10105008, 5), palaceHero(p, 10105008, 5)), false),
                        new HeroStarService.Materials(1, List.of(palaceHero(p, 10105010, 6)), false),
                        new HeroStarService.Materials(2, List.of(palaceHero(p, 10105010, 9)), false)));
        var stars = app.getBean(HeroStarService.class);
        return () -> stars.upgrade(p.token(), request);
    }

    /** 专用测试库的未上阵英雄，一级零阶不会产生额外返还。 */
    private String palaceHero(Player p, int template, int star) {
        String id = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,?,1,?)",
                id, p.id(), template, star);
        return id;
    }

    /** 确认数据库拒绝越界与重复名次，不能靠服务端分支掩盖缺失的物理约束。 */
    private void assertPalaceConstraints(Player first, Player third) {
        assertMysqlCheck("ck_palace_rank_type", () -> jdbc.update(
                "UPDATE game_hero_palace_rank SET palace_type=7 WHERE role_id=?", third.id()));
        assertMysqlCheck("ck_palace_rank_no", () -> jdbc.update(
                "UPDATE game_hero_palace_rank SET rank_no=4 WHERE role_id=?", third.id()));
        assertThrows(DuplicateKeyException.class, () -> jdbc.update(
                "UPDATE game_hero_palace_rank SET rank_no=1 WHERE role_id=?", third.id()));
        assertThrows(DuplicateKeyException.class, () -> jdbc.update(
                "UPDATE game_hero_palace_rank SET role_id=? WHERE role_id=?", first.id(), third.id()));
    }

    /** 两笔不同请求号争同一权益，失败方必须命中指定业务拒绝，不能泄漏唯一键冲突。 */
    private <T> T growthGiftRace(String action, String reason, Callable<T> write) throws Exception {
        Callable<T> attempt = () -> {
            try {
                return write.call();
            } catch (ResponseStatusException error) {
                assertEquals(reason, error.getReason());
                return null;
            }
        };
        var results = overlap("V121 " + action, List.of(attempt, attempt));
        var successes = results.stream().filter(Objects::nonNull).toList();
        assertEquals(1, successes.size());
        return successes.getFirst();
    }

    /** 仅收集当前测试角色的提交后通知，重启时将原监听器挂到新上下文。 */
    private static ApplicationListener<ApplicationEvent> rewardListener(
            String role, List<RewardFeedbackService.Notice> notices) {
        return event -> {
            if (event instanceof PayloadApplicationEvent<?> payload
                    && payload.getPayload() instanceof RewardFeedbackService.Committed committed
                    && role.equals(committed.notice().roleId())) {
                notices.add(committed.notice());
            }
        };
    }

    /** 用专用表锁观察至少两个真实数据库请求同时等待，再释放执行竞争。 */
    private <T> List<T> overlap(String label, List<Callable<T>> tasks) throws Exception {
        try (var blocker = mysql.connect(); var lock = blocker.createStatement();
             var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            lock.execute("LOCK TABLES game_role WRITE");
            var barrier = new CyclicBarrier(tasks.size());
            var jobs = tasks.stream().map(task -> pool.submit(() -> { barrier.await(10, TimeUnit.SECONDS); return task.call(); })).toList();
            int waiting = 0;
            try {
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(15);
                while (System.nanoTime() < deadline) {
                    waiting = (int) number("SELECT COUNT(*) FROM information_schema.PROCESSLIST WHERE USER=? AND DB=DATABASE() AND LOWER(STATE) LIKE '%lock%' AND LOWER(INFO) LIKE '%game_role%'", mysql.user);
                    if (waiting >= tasks.size()) break;
                    Thread.sleep(20);
                }
                assertTrue(waiting >= tasks.size(), "未观察到真实 MySQL 请求重叠：" + label);
                assertTrue(jobs.stream().noneMatch(Future::isDone));
                System.out.println("[MYSQL-IT] overlap " + label + " waiting=" + waiting);
            } finally { lock.execute("UNLOCK TABLES"); }
            var results = new ArrayList<T>();
            for (var job : jobs) results.add(job.get(20, TimeUnit.SECONDS));
            return results;
        }
    }

    /** 使用真实 MySQL 验证同服并发创角、V42 存量编号、重登稳定性和跨服编号隔离。 */
    @Test @Order(2) void concurrentRoleCreationAndWorldIsolation() throws Exception {
        String account = "race_" + UUID.randomUUID().toString().substring(0, 12);
        String sequenceSql = "SELECT last_sequence FROM game_role_public_sequence WHERE server_id=?";
        long firstWorldSequence = number(sequenceSql, "local-1");
        long secondWorldSequence = number(sequenceSql, "local-2");
        Callable<String> create = () -> login.login(account, "local-1").role().id();
        var ids = overlap("role-create", List.of(create, create));
        assertEquals(ids.getFirst(), ids.getLast());
        assertEquals(1, number("SELECT COUNT(*) FROM game_role WHERE login_account=? AND server_id='local-1'", account));
        var first = login.login(account, "local-1").role();
        assertEquals(ids.getFirst(), first.id());
        assertEquals("1001000001", jdbc.queryForObject(
            "SELECT public_id FROM game_role_public_number WHERE role_id='00000000-0000-4000-8000-000000000001'",
            String.class));
        assertEquals(Long.toString(1_001_000_001L + firstWorldSequence), first.publicId());
        assertEquals(firstWorldSequence + 1, number(sequenceSql, "local-1"));
        assertEquals(first.publicId(), login.login(account, "local-1").role().publicId());
        var second = login.login(account, "local-2");
        assertNotEquals(ids.getFirst(), second.role().id());
        assertEquals(Long.toString(1_002_000_001L + secondWorldSequence), second.role().publicId());
        assertEquals(secondWorldSequence + 1, number(sequenceSql, "local-2"));
        assertEquals(firstWorldSequence + 1, number(sequenceSql, "local-1"));
        assertNotEquals(ids.getFirst(), player().id());
        assertTrue(inventory("Bearer " + second.session().accessToken()).isEmpty());
        rejected(401, () -> roles.current(null));
        rejected(401, () -> roles.current("Bearer " + "a".repeat(43)));
    }

    /** 同版本并发保存只能有一个胜者；外来英雄、非法阵位和旧版本都不能覆盖。 */
    @Test @Order(3) void lineupVersionsOwnershipAndConcurrentSave() throws Exception {
        var p = player(); var other = player(); campaign.initialize(p.token()); campaign.initialize(other.token());
        var original = lineups.current(p.token());
        var owned = heroes.list(p.token());
        var foreign = heroes.list(other.token()).getFirst().id();
        rejected(400, () -> lineups.save(p.token(), new Lineup.Save(original.version(), List.of(new Lineup.Slot(2, foreign)))));
        rejected(400, () -> lineups.save(p.token(), new Lineup.Save(original.version(), List.of(new Lineup.Slot(1, owned.getFirst().id())))));
        var tasks = new ArrayList<Callable<Integer>>();
        for (var hero : owned.subList(0, 2)) tasks.add(() -> {
            try { lineups.save(p.token(), new Lineup.Save(original.version(), List.of(new Lineup.Slot(2, hero.id())))); return 200; }
            catch (ResponseStatusException failure) { return failure.getStatusCode().value(); }
        });
        var results = overlap("lineup-save", tasks); Collections.sort(results);
        assertEquals(List.of(200, 409), results);
        var saved = lineups.current(p.token()); assertEquals(original.version() + 1, saved.version());
        assertEquals(saved, lineups.current(p.token()));
        rejected(409, () -> lineups.save(p.token(), new Lineup.Save(original.version(), List.of())));
        assertEquals(saved, lineups.current(p.token()));
    }

    /** 挑战与领取均制造数据库等待重叠，检查战报、货币、库存、经验及关卡仅变化一次。 */
    @Test @Order(4) void concurrentChallengesAndClaimsAreIdempotent() throws Exception {
        var p = player(); campaign.initialize(p.token()); String request = UUID.randomUUID().toString();
        var reports = this.<CampaignBattle.Report>overlap("challenge", List.of(() -> campaign.challenge(p.token(), request), () -> campaign.challenge(p.token(), request)));
        assertEquals(reports.getFirst(), reports.getLast()); var report = reports.getFirst(); assertTrue(report.won());
        assertEquals(1, number("SELECT COUNT(*) FROM game_battle WHERE role_id=?", p.id()));
        rejected(404, () -> campaign.claim(player().token(), report.id()));
        var results = this.<CampaignService.Settlement>overlap("claim", List.of(() -> campaign.claim(p.token(), report.id()), () -> campaign.claim(p.token(), report.id())));
        assertEquals(results.getFirst(), results.getLast());
        assertEquals(results.getFirst(), campaign.claim(p.token(), report.id()));
        assertEquals(4000, roles.current(p.token()).gold()); assertEquals(0, roles.current(p.token()).diamonds());
        assertEquals(550, number("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=900101", p.id()));
        assertEquals(200, number("SELECT role_exp FROM game_campaign WHERE role_id=?", p.id()));
        assertEquals(2, campaign.current(p.token()).stageId()); assertNull(campaign.current(p.token()).pending());
        assertEquals(1, number("SELECT COUNT(*) FROM game_battle WHERE role_id=? AND claimed=1", p.id()));
        assertTrue(campaign.challenge(p.token(), request).claimed());
    }

    /** 用本批合成库存溢出在发奖中途触发失败，证明整个真实事务回滚，无生产故障钩子。 */
    @Test @Order(5) void midAwardFailureRollsBackEveryWrite() {
        var p = player(); campaign.initialize(p.token()); var report = campaign.challenge(p.token(), UUID.randomUUID().toString());
        jdbc.update("UPDATE game_inventory SET quantity=? WHERE role_id=? AND item_id=900101", Long.MAX_VALUE, p.id());
        var before = inventory(p.token());
        assertThrows(RuntimeException.class, () -> campaign.claim(p.token(), report.id()));
        assertEquals(before, inventory(p.token())); assertEquals(0, roles.current(p.token()).gold());
        assertEquals(0, number("SELECT role_exp FROM game_campaign WHERE role_id=?", p.id()));
        assertEquals(1, campaign.current(p.token()).stageId()); assertFalse(campaign.current(p.token()).pending().claimed());
        assertEquals(0, number("SELECT COUNT(*) FROM game_inventory WHERE role_id=? AND item_id=900401", p.id()));
        System.out.println("[MYSQL-IT] rollback verified: inventory/gold/experience/stage/claim");
    }

    /** 明确 UTC 会话，核验 TIMESTAMP 往返误差及过期拒绝，不修改系统时钟。 */
    @Test @Order(6) void utcTimestampRoundTripAndExpiry() {
        assertEquals(ZoneOffset.UTC, ZoneId.systemDefault().normalized());
        assertEquals("+00:00", jdbc.queryForObject("SELECT @@session.time_zone", String.class));
        var p = player();
        var expires = jdbc.queryForObject("SELECT expires_at FROM game_session WHERE role_id=?", Timestamp.class, p.id()).toInstant();
        assertTrue(Math.abs(Duration.between(Instant.now().plusSeconds(3600), expires).toSeconds()) <= 2);
        jdbc.update("UPDATE game_session SET expires_at=? WHERE role_id=?", Timestamp.from(Instant.now().minusSeconds(10)), p.id());
        rejected(401, () -> inventory(p.token())); rejected(401, () -> roles.current(p.token()));
        System.out.println("[MYSQL-IT] timezone JVM=UTC JDBC=UTC MySQL=+00:00; expired session rejected");
    }

    /** 关闭重建完整应用上下文和连接池，并终止重启本批 MySQL，核验未领/已领奖持久化与迁移不重放。 */
    @Test @Order(7) void applicationAndOwnedDatabaseRestartPreserveData() throws Exception {
        var migrations = appliedMigrations();
        var p = player(); campaign.initialize(p.token()); var lineup = lineups.current(p.token());
        var heroRows = heroes.list(p.token()); var report = campaign.challenge(p.token(), UUID.randomUUID().toString());
        app.close(); app = null; boot();
        assertEquals(report, campaign.current(p.token()).pending()); assertEquals(lineup, lineups.current(p.token()));
        var settled = campaign.claim(p.token(), report.id());
        app.close(); app = null; mysql.restart(); boot();
        var again = login.login(p.account(), "local-1"); String token = "Bearer " + again.session().accessToken();
        assertEquals(p.id(), again.role().id());
        var previous=settled.role();var current=again.role();
        assertEquals(previous.gold(),current.gold());assertEquals(previous.diamonds(),current.diamonds());assertEquals(previous.level(),current.level());
        assertEquals(previous.basics().createdAtSeconds(),current.basics().createdAtSeconds());assertEquals(previous.basics().experience(),current.basics().experience());
        assertTrue(current.basics().lastLoginAtSeconds()>=previous.basics().lastLoginAtSeconds());
        assertEquals(settled.inventory(), inventory(token)); assertEquals(lineup, lineups.current(token));
        assertEquals(heroRows, heroes.list(token)); assertEquals(2, campaign.current(token).stageId());
        assertEquals(200, number("SELECT role_exp FROM game_campaign WHERE role_id=?", p.id()));
        assertEquals(migrations, appliedMigrations());
        // 读取库存已触发统一快照的战力首次投影，重放需返回此时的持久资料。
        var projected = app.getBean(com.funsgamex.mxzg.role.RoleRepository.class).findById(p.id()).orElseThrow();
        var replay=campaign.claim(token,report.id());
        assertEquals(settled.battle(),replay.battle());assertEquals(settled.inventory(),replay.inventory());assertEquals(settled.stageId(),replay.stageId());
        assertEquals(projected, replay.role());
        assertEquals(current.basics().lastLoginAtSeconds(), replay.role().basics().lastLoginAtSeconds(),
                "重放携带当前登录时间");
        System.out.println("[MYSQL-IT] application contexts restarted=2; owned mysqld restarted=1; pending/claimed persisted; migrations="
                + migrations.size());
    }

    /** 通过独立 JVM 的真实 HTTP 完成业务链，在未领奖和已领奖两个阶段分别终止进程再登录核验恢复。 */
    /** 独立 JVM 使用 WS 完成选服/登录/角色背包初始化；重启后凭证和版本持久恢复。 */
    @Test @Order(8) void websocketInitializationSurvivesIndependentJvmRestarts() throws Exception {
        try(var process=new MySqlHttpProcess(mysql.url(),mysql.user,mysql.password,mysql.database,mysql.uuid,mysql.port,mysql.run,mysql.root)) {
            process.start();assertTrue(process.exchange("servers.list",Map.of()).path("body").path("items").size()>=2);
            String account="ws_"+mysql.run.substring(0,12);
            var accepted=process.exchange("session.login",Map.of("account",account,"serverId","local-1","clientInstanceId",UUID.randomUUID().toString()));
            assertTrue(accepted.path("ok").asBoolean());String token=accepted.path("body").path("session").path("accessToken").asString();
            var initial=accepted.path("body").path("initial");assertTrue(initial.path("inventory").isEmpty());assertTrue(initial.path("revision").asLong()>=0);
            var basics=initial.path("role").path("basics");assertEquals(1000,basics.path("cup").asInt());assertEquals(410304012,basics.path("imageId").asInt());assertEquals(120,basics.path("experienceToNextLevel").asLong());assertTrue(basics.path("createdAtSeconds").asLong()>0);
            campaign.initialize("Bearer "+token);
            var state=snapshots.snapshot("Bearer "+token);assertTrue(state.revision()>0);
            process.restart();assertEquals(state.inventory(),inventoryValues(process.inventory(token,200)));
            var restored=process.exchange("session.authenticate",Map.of("accessToken",token,"clientInstanceId",UUID.randomUUID().toString())).path("body").path("initial");
            assertEquals(basics,restored.path("role").path("basics"));
            assertEquals(state.revision(),restored.path("revision").asLong());assertEquals(state.role().id(),restored.path("role").path("id").asString());
            process.restart();assertEquals(state.inventory(),inventoryValues(process.inventory(token,200)));
            jdbc.update("UPDATE game_session SET expires_at=TIMESTAMP '2000-01-01 00:00:00' WHERE role_id=?",state.role().id());process.inventory(token,401);
            System.out.println("[MYSQL-IT] WS+PB unified init persisted across independent JVM restarts; no game HTTP");
        }
    }

    /** 真 MySQL 锁等待证明升级重复请求和不同请求真正重叠；收据失败必须回滚全部资产/等级。 */
    @Test @Order(9) void heroUpgradeConcurrencyAndRollback() throws Exception {
        boot(); var levels=app.getBean(com.funsgamex.mxzg.hero.HeroLevelService.class);
        var p=player();campaign.initialize(p.token());var battle=campaign.challenge(p.token(),UUID.randomUUID().toString());
        assertTrue(battle.won());campaign.claim(p.token(),battle.id());String hero=heroes.list(p.token()).getFirst().id();
        var request=new com.funsgamex.mxzg.hero.HeroLevelService.Request(UUID.randomUUID().toString(),1);
        Callable<com.funsgamex.mxzg.hero.HeroLevelService.Receipt> upgrade=()->levels.upgrade(p.token(),hero,request);
        var repeated=overlap("hero-upgrade-same-request",List.of(upgrade,upgrade));
        assertEquals(repeated.getFirst(),repeated.getLast());assertEquals(3947,roles.current(p.token()).gold());
        var jobs=new ArrayList<Callable<Integer>>();
        for(int i=0;i<2;i++)jobs.add(()->{
            try {levels.upgrade(p.token(),hero,new com.funsgamex.mxzg.hero.HeroLevelService.Request(UUID.randomUUID().toString(),2));return 200;}
            catch(ResponseStatusException failure){assertEquals("HERO_LEVEL_CHANGED",failure.getReason());return failure.getStatusCode().value();}
        });
        var outcomes=overlap("hero-upgrade-different-request",jobs);Collections.sort(outcomes);assertEquals(List.of(200,409),outcomes);
        assertEquals(3,levels.preview(p.token(),hero).hero().level());assertEquals(2,number("SELECT COUNT(*) FROM game_hero_level_request WHERE role_id=?",p.id()));
        var before=levels.preview(p.token(),hero);
        // 已有收据也包含该英雄，故故障约束仅针对下一等级，避免给有效历史数据制造冲突。
        jdbc.execute("ALTER TABLE game_hero_level_request ADD CONSTRAINT it_upgrade_failure CHECK (hero_id <> '"+hero+"' OR from_level <> 3)");
        try {assertThrows(RuntimeException.class,()->levels.upgrade(p.token(),hero,new com.funsgamex.mxzg.hero.HeroLevelService.Request(UUID.randomUUID().toString(),3)));}
        finally {jdbc.execute("ALTER TABLE game_hero_level_request DROP CHECK it_upgrade_failure");}
        assertEquals(before,levels.preview(p.token(),hero));assertEquals(2,number("SELECT COUNT(*) FROM game_hero_level_request WHERE role_id=?",p.id()));
        System.out.println("[MYSQL-IT] hero upgrade concurrency=2 observed groups; receipt failure rolls back gold/experience/level");
    }

    /** 正常 HTTP 首胜奖励足够升级；第二场使用新属性，独立 JVM 重启后重登/重放不再扣费。 */
    /** 一笔事务的多处资产写入共享一个持久版本，回滚不增加版本，应用重启保留已提交数据。 */
    @Test @Order(10) void assetRevisionCommitRollbackAndRestart() throws Exception {
        var p=player();var repo=app.getBean(com.funsgamex.mxzg.role.RoleRepository.class);var inventory=app.getBean(com.funsgamex.mxzg.inventory.InventoryService.class);
        var tx=new org.springframework.transaction.support.TransactionTemplate(app.getBean(org.springframework.transaction.PlatformTransactionManager.class));
        long before=repo.revision(p.id());
        tx.executeWithoutResult(status->{repo.lock(p.id());repo.creditCurrency(p.id(),17,3);inventory.credit(p.id(),900101,8);inventory.credit(p.id(),900101,4);});
        assertEquals(before+1,repo.revision(p.id()));var committed=snapshots.snapshot(p.token());
        tx.executeWithoutResult(status->{repo.lock(p.id());inventory.credit(p.id(),900101,99);repo.creditCurrency(p.id(),99,0);status.setRollbackOnly();});
        assertStoredState(committed,snapshots.snapshot(p.token()));
        app.close();boot();assertStoredState(committed,snapshots.snapshot(p.token()));
        assertEquals("bigint",jdbc.queryForObject("SELECT DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='game_role' AND COLUMN_NAME='state_revision'",String.class));
    }

    /** 独立 MySQL 经 HTTP 并发领取后重启 JVM 和数据库，验证计时、随机收据和资产均不重复。 */
    /** 暂停的挂机仍保留真实 MySQL 领域幂等与重启测试，不发布网络入口。 */
    @Test @Order(11) void idleDomainClaimAndRestart() throws Exception {
        var p=player();campaign.initialize(p.token());var idle=app.getBean(com.funsgamex.mxzg.campaign.IdleService.class);
        var state=idle.current(p.token());assertTrue(state.claimable());
        var request=new com.funsgamex.mxzg.campaign.IdleService.Request(UUID.randomUUID().toString(),state.revision());
        var first=idle.claim(p.token(),request);assertEquals(first.receipt(),idle.claim(p.token(),request).receipt());
        var assets=snapshots.snapshot(p.token());app.close();mysql.restart();boot();
        var restored=app.getBean(com.funsgamex.mxzg.campaign.IdleService.class).claim(p.token(),request);
        assertEquals(first.receipt(),restored.receipt());assertStoredState(assets,snapshots.snapshot(p.token()));
    }

    /** 角色基础字段与版本持久化，应用重启后完整恢复，回滚不影响经验和外观。 */
    @Test @Order(14) void roleBasicsPersistAndRollback() throws Exception {
        var p=player();var repo=app.getBean(com.funsgamex.mxzg.role.RoleRepository.class);
        var sync=app.getBean(com.funsgamex.mxzg.network.AssetSyncService.class);
        var tx=new org.springframework.transaction.support.TransactionTemplate(app.getBean(org.springframework.transaction.PlatformTransactionManager.class));
        // 首份快照先初始化冒险点余额，其版本变化归独立的快照事务。
        long before=snapshots.snapshot(p.token()).revision();
        tx.executeWithoutResult(status->{repo.lock(p.id());jdbc.update("UPDATE game_role SET role_experience=66,cup=1450,head_id=12,image_id=410304012,border_id=34 WHERE id=?",p.id());sync.changed(p.id());});
        var committed=snapshots.snapshot(p.token());assertEquals(before+1,committed.revision());
        tx.executeWithoutResult(status->{repo.lock(p.id());jdbc.update("UPDATE game_role SET role_experience=99 WHERE id=?",p.id());sync.changed(p.id());status.setRollbackOnly();});
        assertStoredState(committed,snapshots.snapshot(p.token()));
        app.close();boot();var restored=snapshots.snapshot(p.token());assertStoredState(committed,restored);
        assertEquals(66,restored.role().basics().experience());assertEquals(1450,restored.role().basics().cup());
        assertEquals(12,restored.role().basics().headId());assertEquals(34,restored.role().basics().borderId());assertEquals(410304012,restored.role().basics().imageId());
        System.out.println("[MYSQL-IT] role basics persisted; rollback/restart preserve role and unified revision");
    }


    /** 独立 MySQL 验证 GM 英雄、道具发放及重启后的持久幂等，不连接玩家库。 */
    @Test @Order(15) void gmGrantsPersistAndRetrySafely() throws Exception {
        var p=player();var other=player();var gm=app.getBean(com.funsgamex.mxzg.gm.GmService.class);
        String itemRequest=UUID.randomUUID().toString(),heroRequest=UUID.randomUUID().toString();
        gm.grant(p.token(),itemRequest,"item",900101,5);
        gm.grant(p.token(),heroRequest,"hero",10102002,2);
        var committed=snapshots.snapshot(p.token());
        app.close();boot();gm=app.getBean(com.funsgamex.mxzg.gm.GmService.class);
        gm.grant(p.token(),itemRequest,"item",900101,5);gm.grant(p.token(),heroRequest,"hero",10102002,2);
        assertStoredState(committed,snapshots.snapshot(p.token()));
        assertEquals(5,number("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=900101",p.id()));
        assertEquals(2,number("SELECT COUNT(*) FROM game_hero WHERE role_id=? AND star=2 AND hero_level=1",p.id()));
        assertEquals(2,number("SELECT COUNT(*) FROM game_gm_grant WHERE role_id=?",p.id()));
        assertEquals(0,number("SELECT COUNT(*) FROM game_gm_grant WHERE role_id=?",other.id()));
        System.out.println("[MYSQL-IT] GM hero/item persisted; retry after restart does not duplicate grants");
    }

    /** 普通装备在独立 MySQL 中验证归属、同槽约束及应用重启恢复。 */
    @Test @Order(16) void equipmentOwnershipAndRestart() throws Exception {
        var p=player();var other=player();String hero=UUID.randomUUID().toString(),foreign=UUID.randomUUID().toString(),item=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10101001,1,1)",hero,p.id());
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10101001,1,1)",foreign,other.id());
        jdbc.update("INSERT INTO game_equipment(id,role_id,template_id,slot,soul_level,hero_id) VALUES (?,?,1001001,1,2,?)",item,p.id(),hero);
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class,()->jdbc.update("INSERT INTO game_equipment(id,role_id,template_id,slot,soul_level,hero_id) VALUES (?,?,1001001,1,0,?)",UUID.randomUUID().toString(),p.id(),hero));
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class,()->jdbc.update("INSERT INTO game_equipment(id,role_id,template_id,slot,soul_level,hero_id) VALUES (?,?,1001001,1,0,?)",UUID.randomUUID().toString(),p.id(),foreign));
        var before=snapshots.snapshot(p.token());assertEquals(item,before.heroes().getFirst().equipment().items().getFirst().instanceId());
        app.close();boot();assertStoredState(before,snapshots.snapshot(p.token()));
        jdbc.update("UPDATE game_equipment SET hero_id=NULL WHERE id=?",item);
        assertTrue(snapshots.snapshot(p.token()).heroes().getFirst().equipment().items().isEmpty());
        System.out.println("[MYSQL-IT] equipment ownership, unique slot, restart and empty state verified");
    }
    /** 独立MySQL验证进化默认值、约束和应用重启后统一快照不丢失。 */
    @Test @Order(17) void evolutionSurvivesRestart() throws Exception {
        var p=player();String id=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10105008,1,5)",id,p.id());
        assertEquals(0,snapshots.snapshot(p.token()).heroes().getFirst().evolution().type());
        var rejected=assertThrows(org.springframework.jdbc.UncategorizedSQLException.class,()->jdbc.update("UPDATE game_hero SET evolve_type=1 WHERE id=?",id));
        assertEquals(3819,rejected.getSQLException().getErrorCode());
        assertEquals(0,number("SELECT evolve_type FROM game_hero WHERE id=?",id));
        jdbc.update("UPDATE game_hero SET evolve_type=1,evolve_level=2 WHERE id=?",id);
        var before=snapshots.snapshot(p.token());
        app.close();boot();assertStoredState(before,snapshots.snapshot(p.token()));
        assertEquals(5,snapshots.snapshot(p.token()).heroes().getFirst().evolution().skill().level());
        System.out.println("[MYSQL-IT] evolution state, constraints and restart verified");
    }
    /** 独立MySQL确认永久解锁、选中阵型和重启恢复，英雄消耗不回收助战资格。 */
    @Test @Order(18) void formationUnlocksSurviveRestart() throws Exception {
        var p=player();assertEquals(List.of(1),snapshots.snapshot(p.token()).mainFormation().unlockedIds());
        for(int i=0;i<6;i++)jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10105008,1,10)",UUID.randomUUID().toString(),p.id());
        assertTrue(snapshots.snapshot(p.token()).mainFormation().assistanceUnlocked());
        jdbc.update("UPDATE game_role SET main_formation_id=2 WHERE id=?",p.id());
        jdbc.update("DELETE FROM game_hero WHERE role_id=?",p.id());
        var before=snapshots.snapshot(p.token());app.close();boot();
        assertStoredState(before,snapshots.snapshot(p.token()));assertEquals(2,before.mainFormation().formationId());
        assertTrue(before.mainFormation().assistanceUnlocked());assertEquals(8,before.mainFormation().unlockedIds().size());
        System.out.println("[MYSQL-IT] permanent formation and assistance unlocks survive restart and hero removal");
    }
    /** 独立MySQL验证真实保存回执及阵型版本跨应用重启保持。 */
    @Test @Order(19) void formationSaveReceiptSurvivesRestart() throws Exception {
        var p=player();String hero=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10105008,1,5)",hero,p.id());
        var service=app.getBean(com.funsgamex.mxzg.lineup.MainFormationCommandService.class);
        long expected=snapshots.snapshot(p.token()).mainFormation().version();
        var request=new com.funsgamex.mxzg.lineup.MainFormationCommandService.Save(UUID.randomUUID().toString(),expected,1,List.of(new Lineup.Slot(2,hero)));
        var receipt=service.save(p.token(),request);var before=snapshots.snapshot(p.token());
        app.close();boot();
        assertEquals(receipt,app.getBean(com.funsgamex.mxzg.lineup.MainFormationCommandService.class).save(p.token(),request));
        assertStoredState(before,snapshots.snapshot(p.token()));assertEquals(expected+1,snapshots.snapshot(p.token()).mainFormation().version());
        System.out.println("[MYSQL-IT] V15 formation receipt replay and snapshot survive application restart");
    }

    /** 全新独立MySQL验证待领奖与二进制战报跨进程恢复、并发结算及结算后重启去重。 */
    @Test @Order(20) void mainChapterPersistenceSurvivesRestarts() throws Exception {
        var migrations = appliedMigrations();
        var p = player();
        String hero = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105011,100,9,3)", hero, p.id());
        var formation = app.getBean(com.funsgamex.mxzg.lineup.MainFormationCommandService.class);
        long version = snapshots.snapshot(p.token()).mainFormation().version();
        formation.save(p.token(), new com.funsgamex.mxzg.lineup.MainFormationCommandService.Save(
            UUID.randomUUID().toString(), version, 1, List.of(new Lineup.Slot(2, hero))));
        var service = app.getBean(com.funsgamex.mxzg.campaign.MainChapterService.class);
        String request = UUID.randomUUID().toString();
        var before = snapshots.snapshot(p.token());
        var battle = service.challenge(p.token(), request);
        var replay = service.replay(p.token(), battle.battleId());
        assertEquals("ATTACKER_WIN", replay.replay().getOutcome());
        assertEquals(before.role(), snapshots.snapshot(p.token()).role());
        app.close(); app = null; mysql.restart(); boot();
        var restored = app.getBean(com.funsgamex.mxzg.campaign.MainChapterService.class);
        assertEquals(battle, restored.challenge(p.token(), request));
        assertEquals(replay, restored.replay(p.token(), battle.battleId()));
        assertEquals(battle.battleId(), restored.current(p.token()).pendingBattleId());
        com.funsgamex.mxzg.campaign.MainChapterService.Receipt claimed;
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> restored.claim(p.token(), battle.battleId()));
            var second = pool.submit(() -> restored.claim(p.token(), battle.battleId()));
            claimed = first.get(20, TimeUnit.SECONDS);
            assertEquals(claimed, second.get(20, TimeUnit.SECONDS));
        }
        var awarded = snapshots.snapshot(p.token());
        assertEquals(before.role().gold() + 4000, awarded.role().gold());
        assertEquals(before.role().diamonds() + 10, awarded.role().diamonds());
        assertEquals(before.revision() + 2, awarded.revision());
        assertEquals(2, awarded.role().level());
        assertEquals(80, awarded.role().basics().experience());
        app.close(); app = null; mysql.restart(); boot();
        var afterRestart = app.getBean(com.funsgamex.mxzg.campaign.MainChapterService.class);
        assertEquals(claimed, afterRestart.claim(p.token(), battle.battleId()));
        assertStoredState(awarded, snapshots.snapshot(p.token()));
        assertEquals(replay, afterRestart.replay(p.token(), battle.battleId()));
        var secondBattle = afterRestart.challenge(p.token(), UUID.randomUUID().toString());
        assertEquals(2, secondBattle.state().maxCleared());
        assertEquals(migrations, appliedMigrations());
        System.out.println("[MYSQL-IT] main chapter V16: pending/replay/reward receipt survive two owned database and application restarts; concurrent claim grants once");
    }

    /** 在隔离 MySQL 验证公会与徽章迁移，重启后仍能恢复成员关系和选定徽章。 */
    @Test @Order(21)
    void guildMembershipSurvivesApplicationRestart() throws Exception {
        var leader = player();
        var applicant = player();
        jdbc.update("UPDATE game_role SET role_level=18, diamonds=100 WHERE id IN (?,?)", leader.id(), applicant.id());
        var guilds = app.getBean(GuildService.class);
        var create = new GuildService.Command(UUID.randomUUID().toString(), GuildService.Action.CREATE,
            null, null, "晨风", "欢迎新成员", 12);
        var created = guilds.change(leader.id(), create);
        var guildId = created.guild().id();
        assertEquals(0, snapshots.snapshot(leader.token()).role().diamonds());
        var listed = guilds.list(applicant.id(), "晨", 1).guilds().getFirst();
        assertEquals(guildId, listed.id());
        assertEquals(12, listed.badgeId());
        guilds.change(applicant.id(), new GuildService.Command(UUID.randomUUID().toString(), GuildService.Action.APPLY,
            guildId, null, null, null));
        assertEquals(applicant.id(), guilds.list(leader.id(), "", 1).applications().getFirst().id());
        guilds.change(leader.id(), new GuildService.Command(UUID.randomUUID().toString(), GuildService.Action.APPROVE,
            guildId, applicant.id(), null, null));
        app.close();
        boot();
        guilds = app.getBean(GuildService.class);
        var restored = guilds.change(leader.id(), create);
        assertEquals(2, restored.members().size());
        assertEquals(12, restored.guild().badgeId());
        assertEquals("晨风", snapshots.snapshot(applicant.token()).role().guildName());
        guilds.change(applicant.id(), new GuildService.Command(UUID.randomUUID().toString(), GuildService.Action.LEAVE,
            guildId, null, null, null));
        assertEquals("", snapshots.snapshot(applicant.token()).role().guildName());
    }

    /** V53 真实发奖记录在应用重启后仍可恢复，同任务不会重复发放。 */
    @Test @Order(22)
    void vipClaimSurvivesApplicationRestart() throws Exception {
        var player = player();
        jdbc.update("UPDATE game_role SET role_level=5 WHERE id=?", player.id());
        var before = snapshots.snapshot(player.token());
        assertEquals(0, before.vip().level());
        var requestId = UUID.randomUUID().toString();
        var vip = app.getBean(com.funsgamex.mxzg.vip.VipService.class);
        var receipt = vip.claim(player.token(), requestId, 100200);
        app.close();
        boot();
        vip = app.getBean(com.funsgamex.mxzg.vip.VipService.class);
        assertEquals(receipt, vip.claim(player.token(), requestId, 100200));
        var restored = snapshots.snapshot(player.token());
        assertEquals(before.role().diamonds() + 20, restored.role().diamonds());
        assertEquals(receipt.assetRevision(), restored.revision());
        assertTrue(restored.vip().tasks().stream().anyMatch(task -> task.id() == 100200 && task.claimed()));
    }

    /** 检查 MySQL 实际升级后首关资格、旧日次、日期和冻结回执都保留。 */
    @Test @Order(23)
    void dailyGoldMigrationKeepsLegacyProgressAndReceipt() {
        assertEquals(1, number("SELECT COUNT(*) FROM flyway_schema_history WHERE version='54' AND success=1"));
        assertEquals(1, number("SELECT COUNT(*) FROM flyway_schema_history WHERE version='55' AND success=1"));
        assertEquals(1, number("SELECT COUNT(*) FROM game_daily_dungeon WHERE role_id=?", LEGACY_GOLD_ROLE));
        var progress = jdbc.queryForMap("""
                SELECT wins, highest_cleared, reset_at_seconds
                  FROM game_daily_dungeon
                 WHERE role_id=? AND dungeon_type='gold'
                """, LEGACY_GOLD_ROLE);
        assertEquals(2, ((Number) progress.get("wins")).intValue());
        assertEquals(1, ((Number) progress.get("highest_cleared")).intValue());
        assertEquals(LEGACY_GOLD_RESET_AT, ((Number) progress.get("reset_at_seconds")).longValue());
        var receipt = jdbc.queryForMap("""
                SELECT report_bytes, receipt_json, receipt_hash
                  FROM game_daily_dungeon_request
                 WHERE role_id=? AND request_id=? AND dungeon_type='gold'
                """, LEGACY_GOLD_ROLE, LEGACY_GOLD_REQUEST);
        assertArrayEquals(new byte[]{1, 25, 127}, (byte[]) receipt.get("report_bytes"));
        assertEquals("{}", receipt.get("receipt_json"));
        assertEquals("e".repeat(64), receipt.get("receipt_hash"));
    }

    /** 用真实 MySQL 核对两类次数独立，战斗及扫荡到账与原回执在应用重启后保留。 */
    @Test @Order(24)
    void experienceDungeonKeepsRewardsAndIndependentProgressAfterRestart() throws Exception {
        var player = player();
        String heroId = UUID.randomUUID().toString();
        jdbc.update("UPDATE game_role SET role_level=17 WHERE id=?", player.id());
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10104004,100,4)",
                heroId, player.id());
        long beforeExp = inventory(player.token()).stream().filter(item -> item.itemId() == 900101)
                .mapToLong(item -> item.quantity()).sum();
        long formationVersion = snapshots.snapshot(player.token()).mainFormation().version();
        app.getBean(MainFormationCommandService.class).save(player.token(), new MainFormationCommandService.Save(
                UUID.randomUUID().toString(), formationVersion, 1, List.of(new Lineup.Slot(2, heroId))));

        var dungeons = app.getBean(DailyDungeonService.class);
        String challengeId = UUID.randomUUID().toString();
        var fight = dungeons.challenge(player.token(), DailyDungeonType.EXPERIENCE, challengeId, 1, false, 0);
        assertTrue(fight.won());
        assertEquals("dungeon:experience:1", fight.replay().getScenario());
        var conflict = assertThrows(ResponseStatusException.class,
                () -> dungeons.challenge(player.token(), DailyDungeonType.GOLD, challengeId, 1, false, 0));
        assertEquals("DUNGEON_REQUEST_CONFLICT", conflict.getReason());
        String sweepId = UUID.randomUUID().toString();
        var sweep = dungeons.challenge(player.token(), DailyDungeonType.EXPERIENCE, sweepId, 1, true, 0);
        assertEquals(2, sweep.state().wins());
        assertEquals(0, dungeons.current(player.token(), DailyDungeonType.GOLD).wins());

        app.close();
        boot();
        var restored = app.getBean(DailyDungeonService.class);
        assertEquals(sweep, restored.challenge(player.token(), DailyDungeonType.EXPERIENCE, sweepId, 1, true, 0));
        assertEquals(2, restored.current(player.token(), DailyDungeonType.EXPERIENCE).wins());
        assertEquals(0, restored.current(player.token(), DailyDungeonType.GOLD).wins());
        long afterExp = inventory(player.token()).stream().filter(item -> item.itemId() == 900101)
                .mapToLong(item -> item.quantity()).sum();
        assertEquals(beforeExp + 120_000, afterExp);
    }

    /** 验证旧塔领奖迁移、竞技场和塔战报原回执及重启后的 VIP 进度。 */
    @Test @Order(25)
    void towerAndArenaKeepReceiptsAndVipProgressAfterRestart() throws Exception {
        assertEquals(1, number("SELECT COUNT(*) FROM flyway_schema_history WHERE version='56' AND success=1"));
        assertEquals(1, number("SELECT COUNT(*) FROM flyway_schema_history WHERE version='57' AND success=1"));
        assertEquals(1, number("SELECT COUNT(*) FROM flyway_schema_history WHERE version='60' AND success=1"));
        assertEquals(List.of(1), jdbc.queryForList("SELECT milestone_id FROM game_tower_milestone_claim WHERE role_id=?",
                Integer.class, LEGACY_TOWER_ROLE));
        assertEquals(10, app.getBean(com.funsgamex.mxzg.tower.TowerRepository.class).highestCleared(LEGACY_TOWER_ROLE));
        var player = player();
        jdbc.update("UPDATE game_role SET role_level=16,goddess_vip=1 WHERE id=?", player.id());
        var slots = new java.util.ArrayList<Lineup.Slot>();
        int[] templates = {10104004, 10505005, 10204005, 10204004, 10405005};
        int[] positions = {2, 3, 5, 6, 7};
        for (int index = 0; index < templates.length; index++) {
            String hero = UUID.randomUUID().toString();
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,?,?,?)",
                    hero, player.id(), templates[index], 100, index == 1 || index == 4 ? 5 : 4);
            slots.add(new Lineup.Slot(positions[index], hero));
        }
        long version = snapshots.snapshot(player.token()).mainFormation().version();
        app.getBean(MainFormationCommandService.class).save(player.token(), new MainFormationCommandService.Save(
                UUID.randomUUID().toString(), version, 1, slots));
        var tower = app.getBean(com.funsgamex.mxzg.tower.TowerService.class);
        var arena = app.getBean(com.funsgamex.mxzg.arena.ArenaService.class);
        assertEquals(1300, tower.current(player.token()).maxFloor());
        tower.saveFormation(player.token(), tower.current(player.token()).formationVersion(), 1, slots);
        String climbId = UUID.randomUUID().toString();
        var climb = tower.challenge(player.token(), climbId, 1);
        assertTrue(climb.won());
        int opponent = arena.current(player.token()).opponents().getFirst().id();
        String fightId = UUID.randomUUID().toString();
        var fight = arena.challenge(player.token(), fightId, opponent);
        var before = snapshots.snapshot(player.token());
        assertTrue(before.vip().tasks().stream().anyMatch(task -> task.id() == 100700 && task.progress() == 1));
        assertTrue(before.vip().tasks().stream().anyMatch(task -> task.id() == 100800 && task.progress() == 1));

        app.close();
        boot();
        var restoredTower = app.getBean(com.funsgamex.mxzg.tower.TowerService.class);
        var restoredArena = app.getBean(com.funsgamex.mxzg.arena.ArenaService.class);
        assertEquals(climb, restoredTower.challenge(player.token(), climbId, 1));
        assertEquals(fight, restoredArena.challenge(player.token(), fightId, opponent));
        assertEquals(fight.replay(), restoredArena.replay(player.token(), fight.record().battleId()));
        assertEquals(slots, restoredTower.current(player.token()).slots());
        var restored = snapshots.snapshot(player.token());
        assertEquals(before.vip(), restored.vip());
        assertEquals(before.revision(), restored.revision());
        assertEquals(before.inventory(), restored.inventory());
    }

    /** MySQL 跨版本恢复参与和五星获得，重启后保留升档、到账和同一回执。 */
    @Test @Order(26)
    void vipThreeProgressAndClaimsSurviveApplicationRestart() throws Exception {
        assertEquals(1, number("SELECT COUNT(*) FROM flyway_schema_history WHERE version='58.1' AND success=1"));
        var dungeon = app.getBean(com.funsgamex.mxzg.dungeon.DailyDungeonRepository.class);
        var roster = app.getBean(HeroRepository.class);
        assertEquals(1, dungeon.participationCount(LEGACY_GOLD_ROLE));
        assertTrue(roster.list(LEGACY_HERO_ROLE).isEmpty());
        assertEquals(2, roster.countFiveStarAcquisitions(LEGACY_HERO_ROLE));

        var player = player();
        jdbc.update("UPDATE game_role SET role_level=25,goddess_vip=2 WHERE id=?", player.id());
        jdbc.update("INSERT INTO game_main_chapter(role_id,max_cleared) VALUES (?,70)", player.id());
        var time = app.getBean(GameClock.class);
        jdbc.update("INSERT INTO game_main_chapter_idle(role_id,started_at) VALUES (?,?)", player.id(), time.epochSeconds());
        var slot = new Lineup.Slot(2, UUID.randomUUID().toString());
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10505005,100,5)",
            slot.heroId(), player.id());
        long version = snapshots.snapshot(player.token()).mainFormation().version();
        app.getBean(MainFormationCommandService.class).save(player.token(), new MainFormationCommandService.Save(
            UUID.randomUUID().toString(), version, 1, List.of(slot)));
        String battleId = UUID.randomUUID().toString();
        var battle = app.getBean(DailyDungeonService.class).challenge(player.token(), DailyDungeonType.GOLD,
            battleId, 1, false, 0);
        assertTrue(battle.won());

        var grants = app.getBean(RewardGrantService.class);
        new TransactionTemplate(app.getBean(PlatformTransactionManager.class)).executeWithoutResult(status ->
            grants.grant(player.id(), List.of(new RewardGrantService.Reward(10205020, 3)),
                new RewardGrantService.Context(time.epochSeconds(), 0), ThreadLocalRandom.current()));
        var before = snapshots.snapshot(player.token());
        assertEquals(List.of(70, 25, 1, 3), before.vip().tasks().stream().map(VipService.Task::progress).toList());
        var vip = app.getBean(VipService.class);
        for (int task : List.of(100900, 101000, 101100)) {
            vip.claim(player.token(), UUID.randomUUID().toString(), task);
        }
        String claimId = UUID.randomUUID().toString();
        var receipt = vip.claim(player.token(), claimId, 101200);

        app.close();
        boot();
        var restored = snapshots.snapshot(player.token());
        assertEquals(3, restored.vip().level());
        assertEquals(before.role().diamonds() + 120, restored.role().diamonds());
        assertEquals(3, app.getBean(HeroRepository.class).countFiveStarAcquisitions(player.id()));
        assertEquals(battle, app.getBean(DailyDungeonService.class).challenge(player.token(), DailyDungeonType.GOLD,
            battleId, 1, false, 0));
        assertEquals(receipt, app.getBean(VipService.class).claim(player.token(), claimId, 101200));
        assertEquals(restored.revision(), snapshots.snapshot(player.token()).revision());
    }

    /** 真实 MySQL 核对 V71 升级后仍能回放发言和游标，新频道写入后重启恢复。 */
    @Test @Order(27)
    void chatRoomsMigrateFromV71AndPersistAfterRestart() throws Exception {
        assertEquals(1, number("SELECT COUNT(*) FROM flyway_schema_history WHERE version='72' AND success=1"));
        var chat = app.getBean(ChatService.class);
        var world = chat.history(LEGACY_CHAT_READER, 0, 0);
        assertEquals(LEGACY_CHAT_ID, world.readThroughId());
        assertEquals(0, world.unreadCount());
        assertEquals(world.messages().getFirst(), chat.send(LEGACY_CHAT_ACTOR, LEGACY_CHAT_REQUEST, "legacy chat"));

        jdbc.update("INSERT INTO game_friend_relation(role_id,target_id) VALUES (?,?),(?,?)",
                LEGACY_CHAT_ACTOR, LEGACY_CHAT_READER, LEGACY_CHAT_READER, LEGACY_CHAT_ACTOR);
        var privateMessage = chat.send(LEGACY_CHAT_ACTOR, ChatChannel.PRIVATE, LEGACY_CHAT_READER,
                UUID.randomUUID().toString(), "升级后的私聊");
        assertTrue(privateMessage.id() > LEGACY_CHAT_ID);
        assertEquals(1, chat.overview(LEGACY_CHAT_READER).conversations().getFirst().unreadCount());
        chat.read(LEGACY_CHAT_READER, ChatChannel.PRIVATE, LEGACY_CHAT_ACTOR, privateMessage.id());

        app.close();
        boot();
        var restored = app.getBean(ChatService.class);
        var history = restored.history(LEGACY_CHAT_READER, ChatChannel.PRIVATE, LEGACY_CHAT_ACTOR, 0, 0);
        assertEquals(List.of(privateMessage), history.messages());
        assertEquals(privateMessage.id(), history.readThroughId());
        assertEquals(0, history.unreadCount());
        assertEquals(LEGACY_CHAT_ID, restored.history(LEGACY_CHAT_READER, 0, 0).readThroughId());
    }

    /** 真实行锁竞争下只产生一份首抽和一笔置换扣款，重启后仍返回原结果。 */
    @Test @Order(3)
    void prophetConcurrentDrawAndSwapSurviveRestart() throws Exception {
        var player = player();
        String role = player.id();
        String hero = UUID.randomUUID().toString();
        jdbc.update("UPDATE game_role SET role_level=20 WHERE id=?", role);
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,10104004,1,4)",
                hero, role);
        var stock = app.getBean(InventoryService.class);
        new TransactionTemplate(app.getBean(PlatformTransactionManager.class)).executeWithoutResult(status ->
                stock.credit(role, 900601, 2));
        var prophet = app.getBean(ProphetService.class);
        var draws = overlap("prophet first draw", List.<Callable<ProphetService.Receipt>>of(
                () -> prophet.draw(player.token(), UUID.randomUUID().toString(), 1),
                () -> prophet.draw(player.token(), UUID.randomUUID().toString(), 1)));
        assertEquals(List.of(1L, 2L), draws.stream().map(r -> r.state().totalDraws()).sorted().toList());
        var first = draws.stream().filter(r -> r.state().totalDraws() == 1).findFirst().orElseThrow();
        assertEquals(50, first.actual().items().getFirst().credited());
        assertEquals(List.of(2, 0, 0, 0), prophet.state(player.token()).poolMiss());
        assertEquals(60, stock.find(role, 900602).orElseThrow().quantity());
        assertEquals(2, stock.find(role, 900603).orElseThrow().quantity());
        Callable<String> begin = () -> {
            try {
                return prophet.swapBegin(player.token(), UUID.randomUUID().toString(), hero, 10104004, 4).requestId();
            } catch (ResponseStatusException error) {
                assertEquals("PROPHET_SWAP_PENDING", error.getReason());
                return "blocked";
            }
        };
        var starts = overlap("prophet swap begin", List.of(begin, begin));
        assertEquals(1, Collections.frequency(starts, "blocked"));
        var pending = prophet.state(player.token()).pending();
        assertTrue(starts.contains(pending.beginRequestId()));
        assertEquals(40, stock.find(role, 900602).orElseThrow().quantity());
        assertEquals(3, number("SELECT COUNT(*) FROM game_prophet_request WHERE role_id=?", role));

        app.close();
        app = null;
        mysql.restart();
        boot();
        var restored = app.getBean(ProphetService.class);
        var token = "Bearer " + login.login(player.account(), "local-1").session().accessToken();
        assertEquals(first, restored.draw(token, first.requestId(), 1));
        assertEquals(pending, restored.state(token).pending());
        assertEquals(pending, restored.swapBegin(token, pending.beginRequestId(), hero, 10104004, 4).state().pending());
        var decisions = overlap("prophet accept or discard", Arrays.stream(ProphetService.Decision.values())
                .<Callable<String>>map(decision -> () -> {
                    try {
                        restored.swapResolve(token, UUID.randomUUID().toString(), pending.beginRequestId(), decision);
                        return decision.name();
                    } catch (ResponseStatusException error) {
                        assertEquals("PROPHET_SWAP_NOT_FOUND", error.getReason());
                        return "blocked";
                    }
                }).toList());
        assertEquals(1, Collections.frequency(decisions, "blocked"));
        assertEquals(decisions.contains("ACCEPT") ? pending.targetTemplateId() : 10104004,
                number("SELECT template_id FROM game_hero WHERE role_id=? AND id=?", role, hero));
        assertEquals(4, restored.state(token).revision());
        assertNull(restored.state(token).pending());
        assertEquals(40, number("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=900602", role));
        assertEquals(2, number("SELECT total_draws FROM game_prophet_state WHERE role_id=?", role));
    }

    /** 实际 MySQL 上验证 V73 成交、任务原始计数以及应用重启后的幂等回执。 */
    @Test @Order(28)
    void blackMarketPurchaseSurvivesApplicationRestart() throws Exception {
        var player = player();
        jdbc.update("UPDATE game_role SET role_level=9,diamonds=1000 WHERE id=?", player.id());
        var market = app.getBean(BlackMarketService.class);
        int shopType = 100800;
        long shelfVersion = market.list(player.token(), shopType).shelfVersion();
        String requestId = UUID.randomUUID().toString();
        var bought = market.buy(player.token(), requestId, shopType, shelfVersion, 1, 2);
        assertEquals(2, bought.state().offers().getFirst().purchased());
        assertEquals(20, inventory(player.token()).stream().filter(item -> item.itemId() == 901812)
                .findFirst().orElseThrow().quantity());

        app.close();
        app = null;
        boot();
        var restored = login.login(player.account(), "local-1");
        String token = "Bearer " + restored.session().accessToken();
        var receipt = app.getBean(BlackMarketService.class).buy(token, requestId, shopType, shelfVersion, 1, 2);
        assertEquals(bought, receipt);
        assertEquals(504L, jdbc.queryForObject("SELECT diamonds FROM game_role WHERE id=?", Long.class, player.id()));
        assertEquals(2L, jdbc.queryForObject("""
                SELECT amount FROM game_quest_counter WHERE role_id=? AND period_end_seconds=?
                    AND metric='SHOP_BUY' AND condition_value=?
                """, Long.class, player.id(), shelfVersion, shopType));
    }

    /** 独立 MySQL 验证 V74 一键多档实际到账及重启后的原报价重试。 */
    @Test @Order(29)
    void smithForgeSurvivesApplicationRestart() throws Exception {
        var player = player();
        jdbc.update("UPDATE game_role SET role_level=25,gold=100000 WHERE id=?", player.id());
        var stock = app.getBean(InventoryService.class);
        new TransactionTemplate(app.getBean(PlatformTransactionManager.class)).executeWithoutResult(status ->
                stock.credit(player.id(), 1001001, 10));
        var smith = app.getBean(SmithService.class);
        var quote = smith.preview(player.token(), 1);
        String requestId = UUID.randomUUID().toString();
        var forged = smith.forgeAll(player.token(), requestId, 1, quote.assetRevision());
        assertEquals(10_982, forged.goldCost());
        assertEquals(List.of(new RewardGrantService.Reward(1001003, 1)), forged.rewards());

        app.close();
        app = null;
        boot();
        var restored = login.login(player.account(), "local-1");
        String token = "Bearer " + restored.session().accessToken();
        assertEquals(forged, app.getBean(SmithService.class).forgeAll(token, requestId, 1, quote.assetRevision()));
        assertEquals(89_018L, jdbc.queryForObject("SELECT gold FROM game_role WHERE id=?", Long.class, player.id()));
        assertEquals(1, inventory(token).stream().filter(item -> item.itemId() == 1001001)
                .findFirst().orElseThrow().quantity());
        assertTrue(inventory(token).stream().noneMatch(item -> item.itemId() == 1001002));
        assertEquals(1, inventory(token).stream().filter(item -> item.itemId() == 1001003)
                .findFirst().orElseThrow().quantity());
    }

    /** 在独占 MySQL 核对交易迁移、同档位真实加锁竞争和支付引用唯一键。 */
    @Test @Order(30)
    void commerceConcurrentFulfillmentAndUniqueReferences() throws Exception {
        assertEquals(1, number("SELECT COUNT(*) FROM flyway_schema_history WHERE version='100' AND success=1"));
        var player = player();
        var commerce = app.getBean(CommerceOrders.class);
        String server = "local-1";
        String role = player.id();
        String product = "recharge_gem_1";
        String version = commerce.catalog(server, role, false).catalogVersion();
        var before = snapshots.snapshot(player.token());
        String request = UUID.randomUUID().toString();
        var first = commerce.createOrder(server, role, product, version, request, false);
        assertEquals(first, commerce.createOrder(server, role, product, version, request, false));
        var second = commerce.createOrder(server, role, product, version, UUID.randomUUID().toString(), false);
        var firstProof = new CommerceProof(UUID.randomUUID().toString());
        var secondProof = new CommerceProof(UUID.randomUUID().toString());
        PaymentVerifier verifier = (expected, proof) -> new PaymentVerifier.VerifiedPayment(expected.orderId(),
                expected.channelScope(), expected.channelSku(), expected.currency(), expected.priceMinor(),
                PaymentVerifier.PaymentOutcome.PAID, ((CommerceProof) proof).reference(), app.getBean(GameClock.class).millis());
        List<CommerceOrders.OrderData> results = overlap("commerce same-tier", List.of(
                () -> commerce.applyVerifiedPayment(server, role, first.orderId(), verifier, firstProof),
                () -> commerce.applyVerifiedPayment(server, role, second.orderId(), verifier, secondProof)));
        assertEquals(List.of(0L, 60L), results.stream().map(result -> result.receipt().actualBonusDiamonds())
                .sorted().toList());
        assertEquals(results.getFirst(), commerce.applyVerifiedPayment(server, role, first.orderId(), verifier, firstProof));
        var other = player();
        var unpaid = commerce.createOrder(server, other.id(), product, version, UUID.randomUUID().toString(), false);
        assertEquals("COMMERCE_PAYMENT_CONFLICT", assertThrows(CommerceOrders.Rejected.class,
                () -> commerce.applyVerifiedPayment(server, other.id(), unpaid.orderId(), verifier, firstProof)).code());
        assertEquals("PENDING", jdbc.queryForObject("SELECT status FROM payment_order WHERE order_id=?", String.class,
                unpaid.orderId()));
        assertEquals(before.role().diamonds() + 180, number("SELECT diamonds FROM game_role WHERE id=?", role));
        assertEquals(1200, number("SELECT total_recharge FROM game_role WHERE id=?", role));
        assertEquals(before.revision() + 2, number("SELECT state_revision FROM game_role WHERE id=?", role));
    }

    /** 通过独占 MySQL 的真实锁冲突及数据库唯一键、外键，验证首充回执只发放一次。 */
    @Test @Order(31)
    void firstRechargeMigrationConstraintsAndConcurrentClaim() throws Exception {
        assertEquals(1, number("SELECT COUNT(*) FROM flyway_schema_history WHERE version='101' AND success=1"));
        var player = player();
        String role = player.id();
        String server = "local-1";
        var commerce = app.getBean(CommerceOrders.class);
        var firstRecharge = app.getBean(FirstRechargeService.class);
        var clock = app.getBean(GameClock.class);
        clock.setEpochSeconds(Instant.parse("2030-05-20T08:00:00Z").getEpochSecond());
        try {
            String version = commerce.catalog(server, role, false).catalogVersion();
            var order = commerce.createOrder(server, role, "recharge_gem_4", version, UUID.randomUUID().toString(), false);
            var fulfilled = commerce.applyVerifiedPayment(server, role, order.orderId(),
                    (expected, proof) -> new PaymentVerifier.VerifiedPayment(expected.orderId(), expected.channelScope(),
                            expected.channelSku(), expected.currency(), expected.priceMinor(), PaymentVerifier.PaymentOutcome.PAID,
                            ((CommerceProof) proof).reference(), app.getBean(GameClock.class).millis()), new CommerceProof(UUID.randomUUID().toString()));
            assertEquals(CommerceOrders.OrderStatus.FULFILLED, fulfilled.status());
            assertEquals(List.of(1, 2), jdbc.queryForList("""
                    SELECT tier_id FROM first_recharge_tier_progress
                    WHERE server_id=? AND role_id=? AND qualified_order_id=? AND qualified_on='2030-05-20'
                      AND qualification_source='ORDER_FULFILLMENT' ORDER BY tier_id
                    """, Integer.class, server, role, order.orderId()));
            assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("""
                    INSERT INTO first_recharge_tier_progress
                    SELECT * FROM first_recharge_tier_progress WHERE server_id=? AND role_id=? AND tier_id=1
                    """, server, role));

            long before = number("SELECT state_revision FROM game_role WHERE id=?", role);
            long beforeFragments = number("SELECT COALESCE(SUM(quantity),0) FROM game_inventory WHERE role_id=? AND item_id=20205021", role);
            long beforeTickets = number("SELECT COALESCE(SUM(quantity),0) FROM game_inventory WHERE role_id=? AND item_id=900202", role);
            List<FirstRechargeClaimAttempt> outcomes = overlap("first-recharge same-tier", List.of(
                    () -> attemptFirstRecharge(firstRecharge, server, role),
                    () -> attemptFirstRecharge(firstRecharge, server, role)));
            var receipts = outcomes.stream().map(FirstRechargeClaimAttempt::receipt).filter(Objects::nonNull).toList();
            assertEquals(1, receipts.size());
            assertEquals(List.of("FIRST_RECHARGE_NOTHING_CLAIMABLE"), outcomes.stream()
                    .map(FirstRechargeClaimAttempt::rejection).filter(Objects::nonNull).toList());
            var receipt = receipts.getFirst();
            assertEquals(List.of(1), receipt.claimedDays());
            assertEquals(before + 1, receipt.assetRevision());
            assertEquals(before + 1, number("SELECT state_revision FROM game_role WHERE id=?", role));
            assertEquals(beforeFragments + 50, number("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=20205021", role));
            assertEquals(beforeTickets + 1, number("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=900202", role));
            assertEquals(1, number("SELECT COUNT(*) FROM first_recharge_claim_receipt WHERE role_id=?", role));
            assertEquals(1, number("SELECT COUNT(*) FROM first_recharge_claim WHERE role_id=?", role));
            assertEquals(receipt, firstRecharge.claim(server, role, 1, receipt.requestId()));

            assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("""
                    INSERT INTO first_recharge_claim_receipt
                        (receipt_id,server_id,role_id,tier_id,client_request_id,claimed_days,asset_revision,reward_payload,claimed_at)
                    SELECT ?,server_id,role_id,2,client_request_id,claimed_days,asset_revision,reward_payload,claimed_at
                    FROM first_recharge_claim_receipt WHERE receipt_id=?
                    """, UUID.randomUUID().toString(), receipt.receiptId()));
            assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("""
                    INSERT INTO first_recharge_claim SELECT * FROM first_recharge_claim WHERE receipt_id=?
                    """, receipt.receiptId()));
            assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("""
                    UPDATE first_recharge_claim SET tier_id=2 WHERE receipt_id=?
                    """, receipt.receiptId()));
            assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("""
                    INSERT INTO first_recharge_claim_receipt
                        (receipt_id,server_id,role_id,tier_id,client_request_id,claimed_days,asset_revision,reward_payload,claimed_at)
                    SELECT ?,server_id,role_id,3,?,claimed_days,asset_revision,reward_payload,claimed_at
                    FROM first_recharge_claim_receipt WHERE receipt_id=?
                    """, UUID.randomUUID().toString(), UUID.randomUUID().toString().getBytes(java.nio.charset.StandardCharsets.UTF_8),
                    receipt.receiptId()));
            System.out.println("[MYSQL-IT] first-recharge migration=101 tiers=2 claim-receipts=1 claim-days=1 revision=+1");
        } finally {
            clock.reset();
        }
    }

    private record FirstRechargeClaimAttempt(FirstRechargeService.Receipt receipt, String rejection) {}

    /** 在自有 MySQL 8.4 上确认 V102 物理约束和两个不同请求争抢同卡同日奖励。 */
    @Test @Order(32)
    void monthCardMigrationConstraintsAndConcurrentClaim() throws Exception {
        assertEquals(1, number("SELECT COUNT(*) FROM flyway_schema_history WHERE version='102' AND success=1"));
        String role = player().id();
        String server = "local-1";
        var commerce = app.getBean(CommerceOrders.class);
        var monthCard = app.getBean(MonthCardService.class);
        var clock = app.getBean(GameClock.class);
        clock.setEpochSeconds(Instant.parse("2030-05-20T08:00:00Z").getEpochSecond());
        try {
            String version = commerce.catalog(server, role, false).catalogVersion();
            var order = commerce.createOrder(server, role, "recharge_gem_5", version, UUID.randomUUID().toString(), false);
            var fulfilled = commerce.applyVerifiedPayment(server, role, order.orderId(),
                    (expected, proof) -> new PaymentVerifier.VerifiedPayment(expected.orderId(), expected.channelScope(),
                            expected.channelSku(), expected.currency(), expected.priceMinor(), PaymentVerifier.PaymentOutcome.PAID,
                            ((CommerceProof) proof).reference(), app.getBean(GameClock.class).millis()), new CommerceProof(UUID.randomUUID().toString()));
            assertEquals(CommerceOrders.OrderStatus.FULFILLED, fulfilled.status());
            assertEquals(List.of(1, 2), jdbc.queryForList("""
                    SELECT card_type FROM commerce_month_card_cycle
                    WHERE server_id=? AND role_id=? AND activated_order_id=? AND starts_on='2030-05-20'
                      AND ends_on_exclusive='2030-06-19' ORDER BY card_type
                    """, Integer.class, server, role, order.orderId()));
            assertThrows(DuplicateKeyException.class, () -> jdbc.update("""
                    INSERT INTO commerce_month_card_cycle
                        (server_id,role_id,card_type,cycle_no,threshold_credit,cycle_credit,starts_on,ends_on_exclusive,
                         duration_days,daily_diamonds,activated_order_id,created_at,updated_at)
                    SELECT server_id,role_id,card_type,2,threshold_credit,cycle_credit,starts_on,ends_on_exclusive,
                           duration_days,daily_diamonds,activated_order_id,created_at,updated_at
                    FROM commerce_month_card_cycle WHERE server_id=? AND role_id=? AND card_type=1 AND cycle_no=1
                    """, server, role));
            var invalidClaimedDays = assertThrows(org.springframework.jdbc.UncategorizedSQLException.class, () -> jdbc.update("""
                    UPDATE commerce_month_card_cycle SET claimed_days=-1 WHERE server_id=? AND role_id=? AND card_type=1
                    """, server, role));
            assertEquals(3819, invalidClaimedDays.getSQLException().getErrorCode());
            assertTrue(invalidClaimedDays.getSQLException().getMessage().contains("ck_month_card_claimed_days"));

            long versionBefore = number("SELECT state_revision FROM game_role WHERE id=?", role);
            long diamondsBefore = number("SELECT diamonds FROM game_role WHERE id=?", role);
            String firstRequest = UUID.randomUUID().toString();
            String secondRequest = UUID.randomUUID().toString();
            List<MonthCardClaimAttempt> outcomes = overlap("month-card same-day", List.of(
                    () -> attemptMonthCard(monthCard, server, role, firstRequest),
                    () -> attemptMonthCard(monthCard, server, role, secondRequest)));
            var receipts = outcomes.stream().map(MonthCardClaimAttempt::receipt).filter(Objects::nonNull).toList();
            assertEquals(1, receipts.size());
            assertEquals(List.of("MONTH_CARD_NOTHING_CLAIMABLE"), outcomes.stream()
                    .map(MonthCardClaimAttempt::rejection).filter(Objects::nonNull).toList());
            var receipt = receipts.getFirst();
            assertTrue(Set.of(firstRequest, secondRequest).contains(receipt.requestId()));
            assertEquals(1, receipt.claimedDaysDelta());
            assertEquals(versionBefore + 1, receipt.assetVersion());
            assertEquals(versionBefore + 1, number("SELECT state_revision FROM game_role WHERE id=?", role));
            assertEquals(diamondsBefore + 120, number("SELECT diamonds FROM game_role WHERE id=?", role));
            assertEquals(1, number("""
                    SELECT claimed_days FROM commerce_month_card_cycle WHERE server_id=? AND role_id=? AND card_type=1 AND cycle_no=1
                    """, server, role));
            assertEquals(1, number("SELECT COUNT(*) FROM commerce_month_card_claim_receipt WHERE role_id=?", role));
            assertEquals(receipt, monthCard.claim(server, role, 1, receipt.requestId()));

            // 绕过服务层写入不同请求与回执 ID，证明数据库会拒绝同周期、同日的第二次领取。
            assertThrows(DuplicateKeyException.class, () -> jdbc.update("""
                    INSERT INTO commerce_month_card_claim_receipt
                        (server_id,role_id,request_id,request_digest,card_type,cycle_no,claim_on,claimed_days_delta,
                         diamonds_granted,receipt_id,asset_version,rewards_json,created_at)
                    SELECT server_id,role_id,?,request_digest,card_type,cycle_no,claim_on,claimed_days_delta,
                           diamonds_granted,?,asset_version,rewards_json,created_at
                    FROM commerce_month_card_claim_receipt WHERE receipt_id=?
                    """, UUID.randomUUID().toString().getBytes(java.nio.charset.StandardCharsets.UTF_8),
                    UUID.randomUUID().toString(), receipt.receiptId()));
            System.out.println("[MYSQL-IT] month-card migration=102 cards=2 claim-receipts=1 diamonds=+120 revision=+1");
        } finally {
            clock.reset();
        }
    }

    /** 验证 V102 到 V103 保留历史权益及正数钻石约束，两条真实连接争抢同一现金档位。 */
    @Test @Order(33)
    void privilegeMigrationConstraintsAndConcurrentCashReservation() throws Exception {
        assertTrue(appliedMigrations().contains("103"));
        assertEquals(1, number("""
                SELECT COUNT(*) FROM game_privilege_gift WHERE id='legacy-v20-privilege' AND role_id=?
                    AND gift_id=100610 AND purchased_at_seconds=1795000000 AND ends_at_seconds=0 AND active=1
                """, LEGACY_PRIVILEGE_ROLE));
        var service = app.getBean(CommerceOrders.class);
        String server = "local-1";
        var legacy = service.syncOrders(server, LEGACY_PRIVILEGE_ROLE, LEGACY_RECHARGE_ORDER, 1, null).receipts().getFirst();
        assertEquals("legacy-v100-receipt", legacy.receiptId());
        assertEquals(60, legacy.actualBaseDiamonds());
        assertEquals(60, legacy.actualBonusDiamonds());
        assertMysqlCheck("ck_payment_quote", () -> jdbc.update(
                "UPDATE payment_order SET base_diamonds=0 WHERE order_id=?", LEGACY_RECHARGE_ORDER));
        assertMysqlCheck("ck_payment_receipt", () -> jdbc.update(
                "UPDATE payment_order SET actual_base_diamonds=0 WHERE order_id=?", LEGACY_RECHARGE_ORDER));

        String role = player().id();
        jdbc.update("UPDATE game_role SET role_level=70 WHERE id=?", role);
        long versionBefore = number("SELECT state_revision FROM game_role WHERE id=?", role);
        long diamondsBefore = number("SELECT diamonds FROM game_role WHERE id=?", role);
        long rechargeBefore = number("SELECT total_recharge FROM game_role WHERE id=?", role);
        String product = "privilege_gift_100210";
        String version = service.catalog(server, role, false).catalogVersion();
        Callable<CashReservationAttempt> create = () -> {
            try {
                var order = service.createOrder(server, role, product, version, UUID.randomUUID().toString(), false);
                return new CashReservationAttempt(order, null);
            } catch (SocketRejectedException rejection) {
                return new CashReservationAttempt(null, rejection.code());
            }
        };
        var attempts = overlap("privilege cash reservation", List.of(create, create));
        var orders = attempts.stream().map(CashReservationAttempt::order).filter(Objects::nonNull).toList();
        assertEquals(1, orders.size());
        assertEquals(List.of("PRIVILEGE_PAYMENT_PENDING"), attempts.stream().map(CashReservationAttempt::rejection)
                .filter(Objects::nonNull).toList());
        var order = orders.getFirst();
        assertEquals(0, order.baseDiamonds());
        assertEquals(1, number("SELECT COUNT(*) FROM payment_order WHERE role_id=?", role));
        assertEquals(order.orderId(), jdbc.queryForObject("""
                SELECT pending_order_id FROM game_privilege_shop_slot WHERE server_id=? AND role_id=? AND gift_id=100210
                """, String.class, server, role));
        assertThrows(DuplicateKeyException.class, () -> jdbc.update("""
                INSERT INTO game_privilege_shop_slot (server_id,role_id,gift_id,pending_order_id) VALUES (?,?,100200,?)
                """, server, role, order.orderId()));

        PaymentVerifier verifier = (expected, proof) -> new PaymentVerifier.VerifiedPayment(expected.orderId(),
                expected.channelScope(), expected.channelSku(), expected.currency(), expected.priceMinor(),
                PaymentVerifier.PaymentOutcome.PAID, ((CommerceProof) proof).reference(), app.getBean(GameClock.class).millis());
        var proof = new CommerceProof(UUID.randomUUID().toString());
        var fulfilled = service.applyVerifiedPayment(server, role, order.orderId(), verifier, proof);
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, fulfilled.status());
        assertEquals("PRIVILEGE_GIFT", fulfilled.receipt().category());
        assertEquals(0, fulfilled.receipt().actualBaseDiamonds());
        assertEquals(0, fulfilled.receipt().actualBonusDiamonds());
        assertEquals(3000, fulfilled.receipt().rechargeCredit());
        assertEquals(versionBefore + 1, fulfilled.receipt().assetRevision());
        assertEquals(versionBefore + 1, number("SELECT state_revision FROM game_role WHERE id=?", role));
        assertEquals(diamondsBefore, number("SELECT diamonds FROM game_role WHERE id=?", role));
        assertEquals(rechargeBefore + 3000, number("SELECT total_recharge FROM game_role WHERE id=?", role));
        assertEquals(1, number("""
                SELECT COUNT(*) FROM game_privilege_shop_slot WHERE server_id=? AND role_id=? AND gift_id=100210
                    AND gift_record_id IS NOT NULL AND pending_order_id IS NULL
                """, server, role));
        assertEquals(fulfilled, service.applyVerifiedPayment(server, role, order.orderId(), verifier, proof));
        System.out.println("[MYSQL-IT] privilege migration=103 cash-orders=1 base-diamonds=0 recharge=+3000 revision=+1");
    }

    /** 在真实 MySQL 上校验 V104 报价和回执约束，并让两条连接竞争预留和同一发货。 */
    @Test @Order(34)
    void fundMigrationConstraintsAndConcurrentCashReservation() throws Exception {
        assertEquals(1, number("SELECT COUNT(*) FROM flyway_schema_history WHERE version='104' AND success=1"));
        for (String table : List.of("game_fund_growth_purchase", "game_fund_month_purchase")) {
            assertEquals(1, number("""
                    SELECT COUNT(*) FROM (
                        SELECT INDEX_NAME FROM information_schema.STATISTICS
                        WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND NON_UNIQUE=0
                        GROUP BY INDEX_NAME HAVING COUNT(*)=1 AND MAX(COLUMN_NAME)='pending_order_id'
                    ) pending_order_unique_keys
                    """, table), table);
        }

        var service = app.getBean(CommerceOrders.class);
        String server = "local-1";
        String role = player().id();
        String product = "growth_fund";
        jdbc.update("UPDATE game_role SET role_level=6 WHERE id=?", role);
        long revision = number("SELECT state_revision FROM game_role WHERE id=?", role);
        long diamonds = number("SELECT diamonds FROM game_role WHERE id=?", role);
        long recharge = number("SELECT total_recharge FROM game_role WHERE id=?", role);
        String version = service.catalog(server, role, false).catalogVersion();
        Callable<CashReservationAttempt> create = () -> {
            try {
                return new CashReservationAttempt(service.createOrder(server, role, product, version,
                        UUID.randomUUID().toString(), false), null);
            } catch (SocketRejectedException rejection) {
                return new CashReservationAttempt(null, rejection.code());
            }
        };
        var attempts = overlap("fund cash reservation", List.of(create, create));
        var orders = attempts.stream().map(CashReservationAttempt::order).filter(Objects::nonNull).toList();
        assertEquals(1, orders.size());
        assertEquals(List.of("FUND_ORDER_PENDING"), attempts.stream().map(CashReservationAttempt::rejection)
                .filter(Objects::nonNull).toList());
        var order = orders.getFirst();
        assertEquals("FUND", order.category());
        assertEquals(6800, order.priceMinor());
        assertEquals(0, order.baseDiamonds());
        assertEquals(0, order.firstBonusDiamonds());
        assertEquals(1, number("SELECT COUNT(*) FROM payment_order WHERE role_id=?", role));
        assertEquals(order.orderId(), jdbc.queryForObject("""
                SELECT pending_order_id FROM game_fund_growth_purchase WHERE server_id=? AND role_id=?
                """, String.class, server, role));
        assertMysqlCheck("ck_payment_quote", () -> jdbc.update(
                "UPDATE payment_order SET first_bonus_diamonds=1 WHERE order_id=?", order.orderId()));

        PaymentVerifier verifier = (expected, proof) -> new PaymentVerifier.VerifiedPayment(expected.orderId(),
                expected.channelScope(), expected.channelSku(), expected.currency(), expected.priceMinor(),
                PaymentVerifier.PaymentOutcome.PAID, ((CommerceProof) proof).reference(), app.getBean(GameClock.class).millis());
        var proof = new CommerceProof(UUID.randomUUID().toString());
        Callable<CommerceOrders.OrderData> pay = () -> service.applyVerifiedPayment(server, role, order.orderId(), verifier, proof);
        var payments = overlap("fund same-order fulfillment", List.of(pay, pay));
        var fulfilled = payments.getFirst();
        assertEquals(fulfilled, payments.getLast());
        assertEquals(CommerceOrders.OrderStatus.FULFILLED, fulfilled.status());
        assertEquals("FUND", fulfilled.receipt().category());
        assertEquals(0, fulfilled.receipt().actualBaseDiamonds());
        assertEquals(0, fulfilled.receipt().actualBonusDiamonds());
        assertEquals(6800, fulfilled.receipt().rechargeCredit());
        assertEquals(revision + 1, fulfilled.receipt().assetRevision());
        assertEquals(revision + 1, number("SELECT state_revision FROM game_role WHERE id=?", role));
        assertEquals(diamonds, number("SELECT diamonds FROM game_role WHERE id=?", role));
        assertEquals(recharge + 6800, number("SELECT total_recharge FROM game_role WHERE id=?", role));
        assertEquals(1, number("""
                SELECT COUNT(*) FROM game_fund_growth_purchase WHERE server_id=? AND role_id=? AND product_id=?
                    AND purchase_order_id=? AND pending_order_id IS NULL
                """, server, role, product, order.orderId()));
        assertMysqlCheck("ck_payment_receipt", () -> jdbc.update(
                "UPDATE payment_order SET actual_bonus_diamonds=1 WHERE order_id=?", order.orderId()));
        assertEquals("FUND_ALREADY_OWNED", assertThrows(SocketRejectedException.class, () -> service.createOrder(
                server, role, product, version, UUID.randomUUID().toString(), false)).code());
        System.out.println("[MYSQL-IT] fund migration=104 cash-orders=1 base-diamonds=0 recharge=+6800 revision=+1");
    }

    /** 两档月度基金在同轮的真实 MySQL 发货只发各自的 D0，一次回放后不重发且不延至尊月卡。 */
    @Test @Order(35)
    void monthFundsCreditExactDayZeroOnMysql() {
        String server = "local-1";
        String role = player().id();
        jdbc.update("UPDATE game_role SET role_level=10 WHERE id=?", role);
        var commerce = app.getBean(CommerceOrders.class);
        var funds = app.getBean(FundService.class);
        var clock = app.getBean(GameClock.class);
        clock.setEpochSeconds(Instant.parse("2030-05-20T08:00:00Z").getEpochSecond());
        try {
            PaymentVerifier verifier = (expected, proof) -> new PaymentVerifier.VerifiedPayment(expected.orderId(),
                    expected.channelScope(), expected.channelSku(), expected.currency(), expected.priceMinor(),
                    PaymentVerifier.PaymentOutcome.PAID, ((CommerceProof) proof).reference(), app.getBean(GameClock.class).millis());
            String version = commerce.catalog(server, role, false).catalogVersion();
            var topUp = commerce.createOrder(server, role, "recharge_gem_5", version, UUID.randomUUID().toString(), false);
            assertEquals(CommerceOrders.OrderStatus.FULFILLED, commerce.applyVerifiedPayment(server, role,
                    topUp.orderId(), verifier, new CommerceProof(UUID.randomUUID().toString())).status());
            var month = funds.getStatus(server, role).month();
            assertTrue(month.passActive());
            assertTrue(month.purchaseOpen());
            long revision = number("SELECT state_revision FROM game_role WHERE id=?", role);
            long recharge = number("SELECT total_recharge FROM game_role WHERE id=?", role);
            for (var expected : List.of(new MonthFundD0("month_fund_21", 12_800, 2_560),
                    new MonthFundD0("month_fund_22", 32_800, 6_560))) {
                long before = number("SELECT diamonds FROM game_role WHERE id=?", role);
                var order = commerce.createOrder(server, role, expected.productId(), version, UUID.randomUUID().toString(), false);
                var proof = new CommerceProof(UUID.randomUUID().toString());
                var paid = commerce.applyVerifiedPayment(server, role, order.orderId(), verifier, proof);
                assertEquals(CommerceOrders.OrderStatus.FULFILLED, paid.status());
                assertEquals(0, paid.receipt().actualBaseDiamonds());
                assertEquals(0, paid.receipt().actualBonusDiamonds());
                assertEquals(expected.priceMinor(), paid.receipt().rechargeCredit());
                assertEquals(paid, commerce.applyVerifiedPayment(server, role, order.orderId(), verifier, proof));
                assertEquals(before + expected.diamonds(), number("SELECT diamonds FROM game_role WHERE id=?", role));
            }
            assertEquals(revision + 2, number("SELECT state_revision FROM game_role WHERE id=?", role));
            assertEquals(recharge + 45_600, number("SELECT total_recharge FROM game_role WHERE id=?", role));
            assertEquals(2, number("""
                    SELECT COUNT(*) FROM game_fund_month_purchase WHERE server_id=? AND role_id=? AND cycle_id=?
                        AND purchase_order_id IS NOT NULL AND pending_order_id IS NULL
                    """, server, role, month.cycleId()));
            assertEquals(1, number("""
                    SELECT COUNT(*) FROM commerce_month_card_cycle WHERE server_id=? AND role_id=? AND card_type=2
                        AND activated_order_id=? AND ends_on_exclusive='2030-06-19'
                    """, server, role, topUp.orderId()));
            System.out.println("[MYSQL-IT] fund month D0=2560/6560 recharge=+45600 revision=+2 pass-expiry=2030-06-19");
        } finally {
            clock.reset();
        }
    }

    /** 同一真实库内验证周期预留、独立角色和跨午夜的付款归属。 */
    @Test @Order(36)
    void limitedPackReservationAndPaidArrivalAcrossMidnight() throws Exception {
        String server = "local-1";
        String role = player().id();
        String other = player().id();
        jdbc.update("UPDATE game_role SET role_level=10 WHERE id IN (?,?)", role, other);
        var service = app.getBean(CommerceOrders.class);
        var packs = app.getBean(CommercePacksService.class);
        var clock = app.getBean(GameClock.class);
        long opening = LocalDate.of(2030, 5, 1).atStartOfDay(clock.zone()).toEpochSecond();
        long boundary = LocalDate.of(2030, 5, 16).atStartOfDay(clock.zone()).toEpochSecond();
        Long previousOpening = jdbc.queryForObject("SELECT opened_at_seconds FROM game_server WHERE id=?", Long.class, server);
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", opening, server);
        clock.setEpochSeconds(boundary - 60);
        try {
            String productId = "limited_pack_32";
            String version = service.catalog(server, role, false).catalogVersion();
            Callable<CashReservationAttempt> make = () -> {
                try {
                    return new CashReservationAttempt(service.createOrder(server, role, productId, version,
                            UUID.randomUUID().toString(), false), null);
                } catch (SocketRejectedException error) {
                    return new CashReservationAttempt(null, error.code());
                }
            };
            var attempts = overlap("limited pack same-SKU reservation", List.of(make, make));
            assertEquals(1, attempts.stream().filter(attempt -> attempt.rejection() != null).count());
            var first = attempts.stream().map(CashReservationAttempt::order).filter(Objects::nonNull).findFirst().orElseThrow();
            assertMysqlCheck("ck_payment_quote", () -> jdbc.update(
                    "UPDATE payment_order SET base_diamonds=1 WHERE order_id=?", first.orderId()));
            PaymentVerifier cancel = (quote, proof) -> new PaymentVerifier.VerifiedPayment(quote.orderId(),
                    quote.channelScope(), quote.channelSku(), quote.currency(), quote.priceMinor(),
                    PaymentVerifier.PaymentOutcome.CANCELLED, null, 0);
            assertEquals(CommerceOrders.OrderStatus.CANCELLED, service.applyVerifiedPayment(server, role,
                    first.orderId(), cancel, new CommerceProof(UUID.randomUUID().toString())).status());
            String request = UUID.randomUUID().toString();
            Callable<CommerceOrders.OrderData> same = () -> service.createOrder(server, role, productId, version, request, false);
            var replays = overlap("limited pack same request", List.of(same, same));
            assertEquals(replays.getFirst(), replays.getLast());
            var old = replays.getFirst();
            assertNotEquals(old.orderId(), service.createOrder(server, other, productId, version, request, false).orderId());
            assertEquals("COMMERCE_ORDER_NOT_FOUND", assertThrows(CommerceOrders.Rejected.class, () ->
                    service.syncOrders(server, other, old.orderId(), 1, null)).code());
            long before = number("SELECT diamonds FROM game_role WHERE id=?", role);
            long revision = number("SELECT state_revision FROM game_role WHERE id=?", role);
            long paidBeforeMidnight = clock.millis();
            clock.setEpochSeconds(boundary + 1);
            var today = service.createOrder(server, role, productId, version, UUID.randomUUID().toString(), false);
            assertNotEquals(old.orderId(), today.orderId());
            assertEquals(boundary * 1000, number("""
                    SELECT expired_at_ms FROM game_commerce_pack_purchase WHERE order_id=? AND active_slot IS NULL
                    """, old.orderId()));
            assertEquals("COMMERCE_PAYMENT_INVALID", assertThrows(CommerceOrders.Rejected.class, () ->
                    provePackPayment(service, server, role, old, old.createdAt() - 1)).code());
            var paid = provePackPayment(service, server, role, old, paidBeforeMidnight);
            assertEquals(CommerceOrders.OrderStatus.FULFILLED, paid.status());
            assertEquals(0, paid.receipt().actualBaseDiamonds());
            assertEquals(0, paid.receipt().actualBonusDiamonds());
            assertEquals(revision + 1, paid.receipt().assetRevision());
            assertEquals(before + 240, number("SELECT diamonds FROM game_role WHERE id=?", role));
            assertEquals(600, number("""
                    SELECT accrued_minor FROM game_commerce_daily_progress WHERE server_id=? AND role_id=? AND paid_on='2030-05-15'
                    """, server, role));
            assertEquals(0, packs.dailyStatus(server, role).accruedMinor());
            assertEquals(1, number("""
                    SELECT COUNT(*) FROM game_commerce_pack_purchase WHERE role_id=? AND period_key='2030-05-16' AND active_slot=TRUE
                    """, role));
            var second = provePackPayment(service, server, role, today, clock.millis());
            assertEquals(1200, second.receipt().totalRecharge());
            assertEquals(before + 360, number("SELECT diamonds FROM game_role WHERE id=?", role));
            assertEquals(600, packs.dailyStatus(server, role).accruedMinor());
            String claim = UUID.randomUUID().toString();
            Callable<CommercePacksService.FreeReceipt> free = () -> packs.claimFree(server, role, "2030-05-16", claim);
            var freeClaims = overlap("limited pack same free claim", List.of(free, free));
            assertEquals(freeClaims.getFirst(), freeClaims.getLast());
            assertNotEquals(freeClaims.getFirst().receiptId(), packs.claimFree(server, other, "2030-05-16", claim).receiptId());
            assertEquals(1, number("""
                    SELECT COUNT(*) FROM game_commerce_daily_claim WHERE role_id=? AND period_key='2030-05-16' AND tier_id=0
                    """, role));
            System.out.println("[MYSQL-IT] packs migration=105 concurrent reservation and claims, late PAID uses original period and exact +240/+120 rewards");
        } finally {
            clock.reset();
            jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", previousOpening, server);
        }
    }

    /** 真实 MySQL 用两条连接争抢同一限时礼；跨过期确认只读取原预约。 */
    @Test @Order(37)
    void triggerGiftLastSlotAndFrozenPayment() throws Exception {
        String server = "local-1";
        String role = player().id();
        jdbc.update("UPDATE game_role SET role_level=10 WHERE id=?", role);
        var service = app.getBean(CommerceOrders.class);
        var gifts = app.getBean(TriggerGiftService.class);
        var clock = app.getBean(GameClock.class);
        var tx = new TransactionTemplate(app.getBean(PlatformTransactionManager.class));
        var date = LocalDate.of(2030, 5, 16);
        long start = date.atTime(10, 0).atZone(clock.zone()).toEpochSecond();
        Long previousOpening = jdbc.queryForObject("SELECT opened_at_seconds FROM game_server WHERE id=?",
                Long.class, server);
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?",
                date.minusDays(9).atStartOfDay(clock.zone()).toEpochSecond(), server);
        clock.setEpochSeconds(start);
        try {
            tx.executeWithoutResult(ignored -> app.publishEvent(new GameplayTriggerFact(
                    role, GameplayTriggerFact.Source.HERO_ACQUIRED, "mysql-hero-new", 0, 5)));
            var offer = gifts.status(server, role).offers().stream().filter(item -> item.skuId() == 102)
                    .findFirst().orElseThrow();
            String version = service.catalog(server, role, false).catalogVersion();
            Callable<CashReservationAttempt> make = () -> {
                try {
                    return new CashReservationAttempt(service.createOrder(server, role, offer.productId(), version,
                            UUID.randomUUID().toString(), false, offer.offerId()), null);
                } catch (CommerceOrders.Rejected error) {
                    return new CashReservationAttempt(null, error.code());
                }
            };
            var attempts = overlap("trigger gift last slot", List.of(make, make));
            assertEquals(1, attempts.stream().filter(value -> "COMMERCE_TRIGGER_GIFT_LIMIT".equals(value.rejection())).count());
            var original = attempts.stream().map(CashReservationAttempt::order).filter(Objects::nonNull)
                    .findFirst().orElseThrow();
            assertMysqlCheck("ck_payment_quote", () -> jdbc.update(
                    "UPDATE payment_order SET base_diamonds=1 WHERE order_id=?", original.orderId()));
            assertMysqlCheck("ck_payment_quote", () -> jdbc.update(
                    "UPDATE payment_order SET recharge_credit=1 WHERE order_id=?", original.orderId()));
            PaymentVerifier cancel = (quote, proof) -> new PaymentVerifier.VerifiedPayment(quote.orderId(),
                    quote.channelScope(), quote.channelSku(), quote.currency(), quote.priceMinor(),
                    PaymentVerifier.PaymentOutcome.CANCELLED, null, 0);
            assertEquals(CommerceOrders.OrderStatus.CANCELLED, service.applyVerifiedPayment(server, role,
                    original.orderId(), cancel, new CommerceProof(UUID.randomUUID().toString())).status());
            assertEquals(offer, gifts.status(server, role).offers().stream().filter(item -> item.skuId() == 102)
                    .findFirst().orElseThrow());
            var old = service.createOrder(server, role, offer.productId(), version, UUID.randomUUID().toString(),
                    false, offer.offerId());
            long inWindow = clock.millis();

            clock.setEpochSeconds(offer.expiresAtMs() / 1000 + 2);
            tx.executeWithoutResult(ignored -> app.publishEvent(new GameplayTriggerFact(
                    role, GameplayTriggerFact.Source.HERO_ACQUIRED, "mysql-hero-later", 0, 5)));
            var next = gifts.status(server, role).offers().stream().filter(item -> item.skuId() == 102)
                    .findFirst().orElseThrow();
            assertNotEquals(offer.offerId(), next.offerId());
            assertEquals("COMMERCE_TRIGGER_GIFT_PAYMENT_OUTSIDE_WINDOW",
                    assertThrows(CommerceOrders.Rejected.class, () ->
                            provePackPayment(service, server, role, old, offer.expiresAtMs())).code());
            assertEquals("COMMERCE_TRIGGER_GIFT_STALE",
                    assertThrows(CommerceOrders.Rejected.class, () -> service.createOrder(server, role,
                            offer.productId(), version, UUID.randomUUID().toString(), false, offer.offerId())).code());

            long revision = number("SELECT state_revision FROM game_role WHERE id=?", role);
            var paid = provePackPayment(service, server, role, old, inWindow);
            assertEquals(CommerceOrders.OrderStatus.FULFILLED, paid.status());
            assertEquals(3000, paid.receipt().totalRecharge());
            assertEquals(revision + 1, paid.receipt().assetRevision());
            assertEquals(0, paid.receipt().actualBaseDiamonds());
            assertTrue(paid.receipt().notice().items().stream().anyMatch(item -> item.itemId() == 905303));
            assertEquals(next, gifts.status(server, role).offers().stream().filter(item -> item.skuId() == 102)
                    .findFirst().orElseThrow());
            assertEquals(paid.receipt(), service.syncOrders(server, role, old.orderId(), 1, null).receipts().getFirst());
            assertEquals(1L, number("""
                    SELECT COUNT(*) FROM game_commerce_trigger_reservation
                    WHERE role_id=? AND fulfilled_at_ms IS NOT NULL AND active_slot=FALSE
                    """, role));
            System.out.println("[MYSQL-IT] V106 last-slot concurrency, cancellation return, frozen expiration, late PAID and new-generation stock passed");
        } finally {
            clock.reset();
            jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", previousOpening, server);
        }
    }

    /** 真实 MySQL 并发验证战令季槽、跨季发货、扣钻与一键领奖的角色锁。 */
    @Test @Order(38)
    void heroPassReservationLatePaymentLevelsAndRewardClaim() throws Exception {
        String server = "local-1";
        String role = player().id();
        String productId = "hero_pass_premium";
        jdbc.update("UPDATE game_role SET role_level=10,diamonds=0 WHERE id=?", role);
        var orders = app.getBean(CommerceOrders.class);
        var passes = app.getBean(HeroPassService.class);
        var clock = app.getBean(GameClock.class);
        var opening = LocalDate.of(2030, 5, 16);
        var nextSeason = opening.plusDays(37);
        long boundary = nextSeason.atStartOfDay(clock.zone()).toEpochSecond();
        Long previousOpening = jdbc.queryForObject("SELECT opened_at_seconds FROM game_server WHERE id=?",
                Long.class, server);
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?",
                opening.atStartOfDay(clock.zone()).toEpochSecond(), server);
        clock.setEpochSeconds(boundary - 60);
        try {
            String version = orders.catalog(server, role, false).catalogVersion();
            Callable<CashReservationAttempt> create = () -> {
                try {
                    return new CashReservationAttempt(orders.createOrder(server, role, productId, version,
                            UUID.randomUUID().toString(), false), null);
                } catch (CommerceOrders.Rejected failure) {
                    return new CashReservationAttempt(null, failure.code());
                }
            };
            var attempts = overlap("hero pass same-season reservation", List.of(create, create));
            assertEquals(1, attempts.stream().filter(value -> "COMMERCE_HERO_PASS_LIMIT".equals(value.rejection())).count());
            var winner = attempts.stream().map(CashReservationAttempt::order).filter(Objects::nonNull)
                    .findFirst().orElseThrow();
            assertMysqlCheck("ck_payment_quote", () -> jdbc.update(
                    "UPDATE payment_order SET price_minor=1 WHERE order_id=?", winner.orderId()));
            assertMysqlCheck("ck_payment_quote", () -> jdbc.update(
                    "UPDATE payment_order SET recharge_credit=1 WHERE order_id=?", winner.orderId()));
            assertMysqlCheck("ck_payment_quote", () -> jdbc.update(
                    "UPDATE payment_order SET base_diamonds=1 WHERE order_id=?", winner.orderId()));

            PaymentVerifier cancel = (quote, proof) -> new PaymentVerifier.VerifiedPayment(quote.orderId(),
                    quote.channelScope(), quote.channelSku(), quote.currency(), quote.priceMinor(),
                    PaymentVerifier.PaymentOutcome.CANCELLED, null, 0);
            assertEquals(CommerceOrders.OrderStatus.CANCELLED, orders.applyVerifiedPayment(server, role,
                    winner.orderId(), cancel, new CommerceProof(UUID.randomUUID().toString())).status());
            var original = orders.createOrder(server, role, productId, version, UUID.randomUUID().toString(), false);
            clock.setEpochSeconds(boundary + 30);
            var next = orders.createOrder(server, role, productId, version, UUID.randomUUID().toString(), false);
            assertEquals(2, number("SELECT active_season_id FROM game_commerce_hero_pass_purchase WHERE order_id=?",
                    next.orderId()));
            assertEquals("COMMERCE_HERO_PASS_PAYMENT_OUTSIDE_WINDOW",
                    assertThrows(CommerceOrders.Rejected.class, () ->
                            provePackPayment(orders, server, role, original, boundary * 1000)).code());
            var paid = provePackPayment(orders, server, role, original, boundary * 1000 - 1);
            assertEquals(CommerceOrders.OrderStatus.FULFILLED, paid.status());
            assertEquals(19800, paid.receipt().totalRecharge());
            assertEquals(3960, number("SELECT diamonds FROM game_role WHERE id=?", role));
            assertMysqlCheck("ck_payment_receipt", () -> jdbc.update(
                    "UPDATE payment_order SET actual_base_diamonds=1 WHERE order_id=?", original.orderId()));
            var fresh = passes.status(server, role);
            assertEquals(2, fresh.seasonId());
            assertFalse(fresh.premiumUnlocked());
            assertEquals(0, fresh.xp());
            assertEquals(0, fresh.weeklyTasks().stream().filter(task -> "GEM_GAIN".equals(task.kind()))
                    .findFirst().orElseThrow().progress());

            jdbc.update("UPDATE game_role SET diamonds=600 WHERE id=?", role);
            long revision = number("SELECT state_revision FROM game_role WHERE id=?", role);
            Callable<Boolean> buy = () -> {
                try {
                    passes.buyLevels(server, role, fresh.seasonId(), 1, UUID.randomUUID().toString());
                    return true;
                } catch (ResponseStatusException failure) {
                    assertEquals("HERO_PASS_DIAMONDS_INSUFFICIENT", failure.getReason());
                    return false;
                }
            };
            assertEquals(1, overlap("hero pass same-wallet level purchase", List.of(buy, buy)).stream()
                    .filter(Boolean::booleanValue).count());
            assertEquals(0, number("SELECT diamonds FROM game_role WHERE id=?", role));
            assertEquals(19800, number("SELECT total_recharge FROM game_role WHERE id=?", role));
            assertEquals(1, passes.status(server, role).level());
            assertEquals(revision + 1, number("SELECT state_revision FROM game_role WHERE id=?", role));

            String request = UUID.randomUUID().toString();
            Callable<HeroPassService.RewardReceipt> claim = () ->
                    passes.claimReward(server, role, fresh.seasonId(), true, 0, null, request);
            var claims = overlap("hero pass same-request claim-all", List.of(claim, claim));
            assertEquals(claims.getFirst(), claims.getLast());
            assertEquals(1, number("SELECT COUNT(*) FROM game_commerce_hero_pass_reward WHERE role_id=? "
                    + "AND season_id=2 AND tier_level=1 AND track='FREE'", role));
            assertEquals(revision + 2, number("SELECT state_revision FROM game_role WHERE id=?", role));
            System.out.println("[MYSQL-IT] V107 hero pass season slot, late payment, level purchase and claim-all passed");
        } finally {
            clock.reset();
            jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", previousOpening, server);
        }
    }

    /** V127 真实锁费、保存、未保存候选级联与回收后的回执重放。 */
    @Test @Order(59)
    void godEquipmentWashSaveAndRecycle() {
        var player = player();
        var roles = app.getBean(RoleRepository.class);
        var inventory = app.getBean(InventoryService.class);
        var gear = app.getBean(GodEquipmentRepository.class);
        var improve = app.getBean(GodEquipmentImproveService.class);
        var tx = new TransactionTemplate(app.getBean(PlatformTransactionManager.class));
        jdbc.update("UPDATE game_role SET role_level=70,gold=500000,diamonds=500 WHERE id=?", player.id());
        tx.executeWithoutResult(status -> {
            roles.lock(player.id());
            inventory.credit(player.id(), 901814, 20);
            app.getBean(HeroGodEquipmentService.class).grant(player.id(), 1042101, 1);
        });
        var id = gear.list(player.id()).getFirst().instanceId();
        var revision = roles.revision(player.id());
        var wash = new GodEquipmentImproveService.WashRequest(UUID.randomUUID().toString(), id, List.of(1, 2));
        var first = improve.wash(player.token(), wash);
        assertEquals(first, improve.wash(player.token(), wash));
        assertEquals(1, first.candidateRevision());
        var save = new GodEquipmentImproveService.SaveRequest(UUID.randomUUID().toString(), id, 1);
        var saved = improve.save(player.token(), save);
        var effective = gear.list(player.id()).getFirst();
        assertEquals(first.washModifiers(), effective.modifiers());
        assertTrue(effective.washModifiers().isEmpty());
        improve.wash(player.token(), new GodEquipmentImproveService.WashRequest(
                UUID.randomUUID().toString(), id, List.of()));
        assertEquals(2, number("SELECT COUNT(*) FROM game_god_equipment_wash_candidate WHERE instance_id=?", id));
        var sell = new GodEquipmentImproveService.RecycleRequest(UUID.randomUUID().toString(), List.of(id));
        var receipt = improve.recycle(player.token(), sell);
        assertEquals(receipt, improve.recycle(player.token(), sell));
        assertEquals(saved, improve.save(player.token(), save));
        assertEquals(first, improve.wash(player.token(), wash));
        assertEquals(0, number("SELECT COUNT(*) FROM game_god_equipment_wash_candidate WHERE instance_id=?", id));
        assertTrue(gear.list(player.id()).isEmpty());
        assertEquals(500000, number("SELECT gold FROM game_role WHERE id=?", player.id()));
        assertEquals(300, number("SELECT diamonds FROM game_role WHERE id=?", player.id()));
        assertEquals(revision + 4, roles.revision(player.id()));
        assertEquals(4, number("SELECT COUNT(*) FROM game_god_equipment_improve_request WHERE role_id=?", player.id()));
    }

    /** 在真实 MySQL 事务上核对世界和公会英雄分享的独立开启键。 */
    @Test @Order(70)
    void heroShareGatesByChannel() {
        new VideoServiceTest.Scenario(app).heroShareGates();
    }

    /** 两个真实服务实例竞争同一份赛季快照，再重启原生数据库验证邮件补投。 */
    @Test @Order(71)
    void arenaSeasonExactlyOnceAcrossRestart() throws Exception {
        ArenaSeasonConcurrencyTest.Checkpoint saved;
        mysql.guard();
        try (var peer = openApplication(mysql.url(), mysql.user, mysql.password, mysql.database, false)) {
            saved = ArenaSeasonConcurrencyTest.race(app, peer, true);
        }
        app.close();
        app = null;
        mysql.restart();
        boot();
        ArenaSeasonConcurrencyTest.resume(app, saved);
    }

    /** 时空魔塔的真实挑战回执、资产、排名与周常货架分别走完整业务入口。 */
    @Test @Order(74)
    void timeTowerChallenge() throws Exception {
        TimeTowerServiceTest.verifyTimeTower(app);
    }

    @Test @Order(75)
    void timeTowerShopPurchases() throws Exception {
        BlackMarketServiceTest.verifyTimeTowerShop(app);
    }

    /** 两个应用竞争同一周榜和信件。关闭应用后重启真实 MySQL，验证未投与已投记录分别恢复。 */
    @Test @Order(76)
    void timeTowerSettlementAcrossRestart() throws Exception {
        TimeTowerSettlementConcurrencyTest.Checkpoint saved;
        mysql.guard();
        try (var peer = openApplication(mysql.url(), mysql.user, mysql.password, mysql.database, false)) {
            saved = TimeTowerSettlementConcurrencyTest.race(app, peer, true);
        }
        app.close();
        app = null;
        mysql.restart();
        boot();
        TimeTowerSettlementConcurrencyTest.resume(app, saved);
    }

    /** 常驻浮空商店在活动关闭日仍可用浮空战令兑换，批购、重复和缺币均走真实库存。 */
    @Test @Order(72)
    void floatingShopPurchases() {
        BlackMarketServiceTest.verifyFloatingShop(app);
    }

    /** 真实双实例在截止秒竞争场次锁与邮件待办，再重启数据库验证两类邮件的独立幂等。 */
    @Test @Order(73)
    void floatingSettlementAcrossRestart() throws Exception {
        var p = player();
        jdbc.update("UPDATE game_role SET role_level=85,diamonds=1500 WHERE id=?", p.id());
        String hero = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10104004,1,4,0)",
                hero, p.id());
        var formations = app.getBean(com.funsgamex.mxzg.lineup.MainFormationCommandService.class);
        formations.save(p.token(), new com.funsgamex.mxzg.lineup.MainFormationCommandService.Save(
                UUID.randomUUID().toString(), snapshots.snapshot(p.token()).mainFormation().version(), 1,
                List.of(new Lineup.Slot(2, hero))));
        var service = app.getBean(FloatingIslandsService.class);
        var clock = app.getBean(GameClock.class);
        var day = "2026-12-29";
        var first = FloatingIslandsBuyCountRequest.newBuilder().setRequestId(UUID.randomUUID().toString())
                .setExpectedSessionDay(day).setExpectedBoughtCount(0).setExpectedPrice(100).build();
        var attack = FloatingIslandsChallengeRequest.newBuilder().setRequestId(UUID.randomUUID().toString())
                .setExpectedSessionDay(day).build();
        byte[] bought;
        byte[] report;
        long revision;
        try {
            clock.setEpochSeconds(java.time.Instant.parse("2026-12-29T06:00:00Z").getEpochSecond());
            revision = service.info(p.token()).getAssetRevision();
            bought = service.buyCount(p.token(), first).toByteArray();
            for (int i = 1; i < 10; i++) {
                service.buyCount(p.token(), first.toBuilder().setRequestId(UUID.randomUUID().toString())
                        .setExpectedBoughtCount(i).setExpectedPrice(i < 5 ? 100 : 200).build());
            }
            var receipt = service.challenge(p.token(), attack);
            report = receipt.toByteArray();
            assertEquals(receipt.getBattleReport().getSerializedSize(), number(
                    "SELECT OCTET_LENGTH(report_bytes) FROM game_floating_request WHERE role_id=? AND request_id=?",
                    p.id(), attack.getRequestId()));
            for (int i = 1; i < 13; i++) {
                var result = service.challenge(p.token(), attack.toBuilder()
                        .setRequestId(UUID.randomUUID().toString()).build());
                assertEquals(12 - i, result.getState().getRemainingAttempts());
            }
            assertEquals("FLOATING_ATTEMPTS_EXHAUSTED", assertThrows(ResponseStatusException.class,
                    () -> service.challenge(p.token(), attack.toBuilder().setRequestId(UUID.randomUUID().toString())
                            .build())).getReason());
            assertEquals(0, number("SELECT diamonds FROM game_role WHERE id=?", p.id()));
            assertEquals(6500, number("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=902034", p.id()));
            assertEquals(revision + 23, service.info(p.token()).getAssetRevision());
            assertMysqlCheck("ck_floating_attempts", () -> jdbc.update(
                    "UPDATE game_floating_role SET used_count=14 WHERE role_id=?", p.id()));
            assertMysqlCheck("ck_floating_receipt", () -> jdbc.update(
                    "UPDATE game_floating_request SET report_hash=NULL WHERE role_id=? AND action='CHALLENGE'", p.id()));
        } finally {
            clock.reset();
        }
        FloatingIslandsSettlementConcurrencyTest.Checkpoint saved;
        mysql.guard();
        try (var peer = openApplication(mysql.url(), mysql.user, mysql.password, mysql.database, false)) {
            saved = FloatingIslandsSettlementConcurrencyTest.race(app, peer, true);
        }
        app.close();
        app = null;
        mysql.restart();
        boot();
        FloatingIslandsSettlementConcurrencyTest.resume(app, saved);
        var resumed = app.getBean(FloatingIslandsService.class);
        assertArrayEquals(bought, resumed.buyCount(p.token(), first).toByteArray());
        assertArrayEquals(report, resumed.challenge(p.token(), attack).toByteArray());
        assertEquals(revision + 23, resumed.info(p.token()).getAssetRevision());
        assertEquals(23, number("SELECT COUNT(*) FROM game_floating_request WHERE role_id=?", p.id()));
        System.out.println("[floating] MySQL restart: 10 buys, 13 fights, 1500 diamonds, 6500 tokens and 2 binary replays OK");
    }

    /** V137 从黑市购券，挑战扣费与战报同生共灭，两类回执在 MySQL 进程重启后仍只读重放。 */
    @Test @Order(69)
    void hadesTicketsAndBinaryReportSurviveRestart() throws Exception {
        var p = player();
        jdbc.update("UPDATE game_role SET role_level=140,diamonds=300 WHERE id=?", p.id());
        var shop = app.getBean(BlackMarketService.class);
        for (int goods : List.of(22, 23)) {
            shop.buy(p.token(), UUID.randomUUID().toString(), 100800,
                    shop.list(p.token(), 100800).shelfVersion(), goods, goods == 22 ? 2 : 1);
        }
        String hero = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10104004,1,4,0)",
                hero, p.id());
        var formations = app.getBean(com.funsgamex.mxzg.lineup.MainFormationCommandService.class);
        formations.save(p.token(), new com.funsgamex.mxzg.lineup.MainFormationCommandService.Save(
                UUID.randomUUID().toString(), snapshots.snapshot(p.token()).mainFormation().version(), 1,
                List.of(new Lineup.Slot(2, hero))));
        var service = app.getBean(HadesService.class);
        var initial = service.info(p.token());
        assertMysqlCheck("ck_hades_domain1", () -> jdbc.update(
                "UPDATE game_hades_role SET domain1_floor=13 WHERE role_id=?", p.id()));
        assertMysqlCheck("ck_hades_domain2", () -> jdbc.update(
                "UPDATE game_hades_role SET domain2_power=-1 WHERE role_id=?", p.id()));
        assertMysqlCheck("ck_hades_sweeps", () -> jdbc.update(
                "UPDATE game_hades_role SET sweep_count=7 WHERE role_id=?", p.id()));
        var attack = HadesChallengeRequest.newBuilder().setRequestId(UUID.randomUUID().toString())
                .setDomain(1).setExpectedFloor(1).build();
        var tx = new TransactionTemplate(app.getBean(PlatformTransactionManager.class));
        tx.executeWithoutResult(status -> {
            service.challenge(p.token(), attack);
            status.setRollbackOnly();
        });
        assertEquals(initial, service.info(p.token()));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hades_request WHERE role_id=?", p.id()));
        var loss = service.challenge(p.token(), attack);
        assertFalse(loss.getWon());
        assertEquals(loss.getBattleReport().getSerializedSize(), number(
                "SELECT OCTET_LENGTH(report_bytes) FROM game_hades_request WHERE role_id=?", p.id()));
        jdbc.update("UPDATE game_hades_role SET domain2_floor=1,domain2_reached_at=1,domain2_power=2 WHERE role_id=?",
                p.id());
        var sweep = HadesSweepRequest.newBuilder().setRequestId(UUID.randomUUID().toString())
                .setDomain(2).setExpectedSweepCount(0).build();
        var rewards = service.sweep(p.token(), sweep);
        assertEquals(3, rewards.getRewardsCount());
        assertEquals(initial.getAssetRevision() + 2, rewards.getState().getAssetRevision());
        app.close();
        app = null;
        mysql.restart();
        boot();
        var resumed = app.getBean(HadesService.class);
        assertEquals(loss, resumed.challenge(p.token(), attack));
        assertEquals(rewards, resumed.sweep(p.token(), sweep));
        assertEquals(0, number("SELECT COALESCE(SUM(quantity),0) FROM game_inventory WHERE role_id=? "
                + "AND item_id IN (901826,901827)", p.id()));
        assertEquals(2, number("SELECT COUNT(*) FROM game_hades_request WHERE role_id=?", p.id()));
        System.out.println("[MYSQL-IT] V137 hades: tickets, constraints, rollback, binary report and sweep restart OK");
    }

    /** V136 用商品 21 验证真实扣发、约束、事务回滚和数据库重启后的四类重放。 */
    @Test @Order(68)
    void goddessFashionSurvivesRollbackAndRestart() throws Exception {
        var owner = player();
        String role = owner.id();
        String token = owner.token();
        jdbc.update("UPDATE game_role SET role_level=70,goddess_vip=13,diamonds=200 WHERE id=?", role);
        var market = app.getBean(BlackMarketService.class);
        market.buy(token, UUID.randomUUID().toString(), 100800, market.list(token, 100800).shelfVersion(), 21, 1);
        var service = app.getBean(GoddessFashionService.class);
        var initial = service.state(token);
        String heart = "SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=902036";
        String spirit = "SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=902037";
        assertEquals(2, number(heart, role));
        var tx = new TransactionTemplate(app.getBean(PlatformTransactionManager.class));
        String smeltId = UUID.randomUUID().toString();
        tx.executeWithoutResult(status -> {
            service.smelt(token, smeltId, 1, 2);
            assertEquals(200, number(spirit, role));
            status.setRollbackOnly();
        });
        assertEquals(initial, service.state(token));
        assertEquals(2, number(heart, role));
        assertEquals(0, number("SELECT COUNT(*) FROM game_goddess_fashion_request WHERE role_id=?", role));
        var smelt = service.smelt(token, smeltId, 1, 2);
        var claim = service.claimTask(token, UUID.randomUUID().toString(), 100100);
        jdbc.update("UPDATE game_inventory SET quantity=quantity+5800 WHERE role_id=? AND item_id=902037", role);
        var active = service.activate(token, UUID.randomUUID().toString(), 2);
        var equipped = service.equip(token, UUID.randomUUID().toString(), 2);
        assertEquals(2, equipped.state().equippedType());
        assertMysqlCheck("ck_goddess_fashion_equip", () -> jdbc.update(
                "UPDATE game_goddess_fashion SET equipped_type=4 WHERE role_id=?", role));
        assertMysqlCheck("ck_goddess_fashion_unlock", () -> jdbc.update(
                "INSERT INTO game_goddess_fashion_unlock(role_id,fashion_type) VALUES (?,0)", role));
        assertMysqlCheck("ck_goddess_fashion_task", () -> jdbc.update(
                "INSERT INTO game_goddess_fashion_task(role_id,task_id) VALUES (?,1)", role));
        app.close();
        app = null;
        mysql.restart();
        boot();
        var resumed = app.getBean(GoddessFashionService.class);
        assertEquals(smelt, resumed.smelt(token, smeltId, 1, 2));
        assertEquals(claim, resumed.claimTask(token, claim.requestId(), 100100));
        assertEquals(active, resumed.activate(token, active.requestId(), 2));
        assertEquals(equipped, resumed.equip(token, equipped.requestId(), 2));
        assertEquals(equipped.state(), resumed.state(token));
        assertEquals(0, number(heart, role));
        assertEquals(0, number(spirit, role));
        assertEquals(50, number("SELECT diamonds FROM game_role WHERE id=?", role));
        assertEquals(4, number("SELECT COUNT(*) FROM game_goddess_fashion_request WHERE role_id=?", role));
        System.out.println("[MYSQL-IT] V136 goddess fashion: shop, rollback, CHECK and four restart replays verified");
    }

    /** V135 用真实晶石流水验证扩槽回滚，并跨 MySQL 实例重启重放已冻结的扩槽与放入回执。 */
    @Test @Order(67)
    void magicCubeSurvivesRollbackAndRestart() throws Exception {
        var owner = player();
        String role = owner.id();
        jdbc.update("UPDATE game_role SET role_level=110,diamonds=100 WHERE id=?", role);
        for (int i = 0; i < 6; i++) {
            String guardian = palaceHero(owner, 10105008, 5);
            jdbc.update("UPDATE game_hero SET hero_level=2 WHERE id=?", guardian);
        }
        String hero = palaceHero(owner, 10105008, 5);
        var market = app.getBean(BlackMarketService.class);
        market.buy(owner.token(), UUID.randomUUID().toString(), 100800,
                market.list(owner.token(), 100800).shelfVersion(), 20, 1);
        var cube = app.getBean(MagicCubeService.class);
        var initial = cube.state(owner.token());
        assertEquals(1, initial.openSlots());
        assertEquals(2, initial.anchorLevel());
        assertEquals(0, number("SELECT COUNT(*) FROM game_magic_cube WHERE role_id=?", role));
        String crystalSql = "SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=902047";
        assertEquals(100, number(crystalSql, role));
        String unlockId = UUID.randomUUID().toString();
        String placeId = UUID.randomUUID().toString();
        var tx = new TransactionTemplate(app.getBean(PlatformTransactionManager.class));
        tx.executeWithoutResult(status -> {
            cube.unlock(owner.token(), unlockId, 1);
            assertEquals(50, number(crystalSql, role));
            assertEquals(1, number("SELECT COUNT(*) FROM game_magic_cube_request WHERE role_id=?", role));
            status.setRollbackOnly();
        });
        assertEquals(initial, cube.state(owner.token()));
        assertEquals(100, number(crystalSql, role));
        assertEquals(0, number("SELECT COUNT(*) FROM game_magic_cube WHERE role_id=?", role));
        assertEquals(0, number("SELECT COUNT(*) FROM game_magic_cube_request WHERE role_id=?", role));

        var unlock = cube.unlock(owner.token(), unlockId, 1);
        var placed = cube.place(owner.token(), placeId, 2, hero);
        assertEquals(2, placed.state().openSlots());
        assertEquals(hero, placed.state().slots().get(1).heroId());
        assertMysqlCheck("ck_magic_cube_open_slots", () -> jdbc.update(
                "UPDATE game_magic_cube SET open_slots=31 WHERE role_id=?", role));
        assertMysqlCheck("ck_magic_cube_slot_index", () -> jdbc.update(
                "INSERT INTO game_magic_cube_slot(role_id,slot_index) VALUES (?,31)", role));
        assertThrows(DuplicateKeyException.class, () -> jdbc.update(
                "INSERT INTO game_magic_cube_slot(role_id,slot_index,hero_id) VALUES (?,1,?)", role, hero));

        app.close();
        app = null;
        mysql.restart();
        boot();
        var resumed = app.getBean(MagicCubeService.class);
        assertEquals(unlock, resumed.unlock(owner.token(), unlockId, 1));
        assertEquals(placed, resumed.place(owner.token(), placeId, 2, hero));
        assertEquals(placed.state(), resumed.state(owner.token()));
        assertEquals(2, app.getBean(HeroRepository.class).find(role, hero).orElseThrow().level());
        assertEquals(1, number("SELECT hero_level FROM game_hero WHERE id=?", hero));
        assertEquals(50, number(crystalSql, role));
        assertEquals(0, number("SELECT diamonds FROM game_role WHERE id=?", role));
        assertEquals(2, number("SELECT COUNT(*) FROM game_magic_cube_request WHERE role_id=?", role));
        System.out.println("[MYSQL-IT] V135 magic cube: shop, rollback, CHECK, unique slot, projection and restart replay verified");
    }

    /** V134 验证两类皮肤商店、临时转正、属性强化、分解和重启后交易重放。 */
    @Test @Order(66)
    void heroFashionSurvivesRestart() throws Exception {
        var owner = player();
        String role = owner.id();
        String server = "local-1";
        String hero = palaceHero(owner, 10105008, 5);
        jdbc.update("UPDATE game_role SET role_level=24,diamonds=200 WHERE id=?", role);
        jdbc.update("INSERT INTO game_inventory(instance_id,role_id,item_id,quantity) VALUES (?,?,906201,28)",
                UUID.randomUUID().toString(), role);
        jdbc.update("INSERT INTO game_inventory(instance_id,role_id,item_id,quantity) VALUES (?,?,906202,2)",
                UUID.randomUUID().toString(), role);
        var market = app.getBean(BlackMarketService.class);
        market.buy(owner.token(), UUID.randomUUID().toString(), 100800, market.list(owner.token(), 100800).shelfVersion(), 19, 2);
        market.buy(owner.token(), UUID.randomUUID().toString(), 101500, market.list(owner.token(), 101500).shelfVersion(), 1, 1);
        var service = app.getBean(HeroFashionService.class);
        var trial = new HeroFashionService.Command(UUID.randomUUID().toString(), 906203, "", 0, 0, 0);
        var temporary = service.activate(owner.token(), trial);
        assertTrue(temporary.endTimeSeconds() > 0);
        service.equip(owner.token(), new HeroFashionService.Command(UUID.randomUUID().toString(), 0, hero, 30101001, 0, 0));
        service.activate(owner.token(), new HeroFashionService.Command(UUID.randomUUID().toString(), 906202, "", 0, 0, 0));
        var upgrade = new HeroFashionService.Command(UUID.randomUUID().toString(), 0, "", 30101001, 0, 0);
        var upgraded = service.upgrade(owner.token(), upgrade);
        assertEquals(1, upgraded.level());
        assertEquals(48, service.decompose(owner.token(),
                new HeroFashionService.Command(UUID.randomUUID().toString(), 906202, "", 0, 0, 1)).fragments());
        assertMysqlCheck("ck_hero_fashion_state", () -> jdbc.update(
                "UPDATE game_hero_fashion SET level=11 WHERE role_id=?", role));

        var orders = app.getBean(CommerceOrders.class);
        var clock = app.getBean(GameClock.class);
        Long original = jdbc.queryForObject("SELECT opened_at_seconds FROM game_server WHERE id=?", Long.class, server);
        try {
            jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", clock.epochSeconds() - 8 * 86400, server);
            assertTrue(service.state(owner.token()).shop().open());
            var order = orders.createOrder(server, role, "3303", orders.catalog(server, role, true).catalogVersion(),
                    UUID.randomUUID().toString(), true);
            assertEquals(CommerceOrders.OrderStatus.FULFILLED,
                    provePackPayment(orders, server, role, order, order.createdAt()).status());
        } finally {
            jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", original, server);
        }
        long version = app.getBean(RoleRepository.class).revision(role);
        app.close();
        app = null;
        mysql.restart();
        boot();
        var resumed = app.getBean(HeroFashionService.class);
        assertEquals(temporary, resumed.activate(owner.token(), trial));
        assertEquals(upgraded, resumed.upgrade(owner.token(), upgrade));
        var state = resumed.state(owner.token());
        assertEquals(version, state.assetRevision());
        assertTrue(state.shop().blockedFashionIds().contains(30201211));
        assertEquals(0, state.fashions().getFirst().endTimeSeconds());
        assertEquals(1, state.fashions().getFirst().level());
        assertEquals(30101001, number("SELECT fashion_id FROM game_hero WHERE id=?", hero));
        assertEquals(5, number("SELECT COUNT(*) FROM game_hero_fashion_request WHERE role_id=?", role));
        assertEquals(48, number("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=906201", role));
        assertEquals(1, number("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=906231", role));
        assertEquals(2880, number("SELECT diamonds FROM game_role WHERE id=?", role));
        assertEquals(1, number("SELECT COUNT(*) FROM game_hero_fashion_purchase WHERE role_id=? AND fulfilled_at IS NOT NULL", role));
        System.out.println("[MYSQL-IT] V134 fashion: both shops, activation, equip, upgrade, decompose, FK and restart replay verified");
    }

    /** V133 真实购表、置换再回退。重启后即使原模板与星级已失效，仍重放两份首单。 */
    @Test @Order(65)
    void timeTempleReplaysBothOperationsAcrossRestart() throws Exception {
        var owner = player();
        String role = owner.id();
        jdbc.update("UPDATE game_role SET role_level=32,diamonds=400 WHERE id=?", role);
        jdbc.update("INSERT INTO game_inventory(instance_id,role_id,item_id,quantity) VALUES (?,?,901807,18)",
                UUID.randomUUID().toString(), role);
        var market = app.getBean(BlackMarketService.class);
        var stall = market.list(owner.token(), 100800);
        market.buy(owner.token(), UUID.randomUUID().toString(), 100800, stall.shelfVersion(), 18, 2);
        var temple = app.getBean(TimeTempleService.class);
        String source = palaceHero(owner, 10105007, 10);
        var ids = new java.util.ArrayList<String>();
        for (int i = 0; i < 5; i++) {
            ids.add(palaceHero(owner, 10105008, 5));
        }
        assertTrue(temple.overview(owner.token()).materialIds().containsAll(ids));
        var swap = new TimeTempleService.Command(UUID.randomUUID().toString(), source, 10105007, 10, 0, 1,
                10105008, ids, 10);
        var switched = temple.switchHero(owner.token(), swap);
        assertEquals(10105008, switched.templateId());
        assertEquals(1, number("SELECT COUNT(*) FROM game_hero WHERE role_id=?", role));
        var preview = temple.preview(owner.token(), source);
        var back = new TimeTempleService.Command(UUID.randomUUID().toString(), source, 10105008, 10, 0, 1,
                0, List.of(), 10);
        var rolled = temple.rollback(owner.token(), back);
        assertEquals(preview.rewards(), rolled.rewards());
        assertEquals(switched.assetRevision() + 1, rolled.assetRevision());
        assertEquals(9, rolled.star());
        app.close();
        app = null;
        mysql.restart();
        boot();
        var resumed = app.getBean(TimeTempleService.class);
        assertEquals(switched, resumed.switchHero(owner.token(), swap));
        assertEquals(rolled, resumed.rollback(owner.token(), back));
        assertEquals(rolled.assetRevision(), app.getBean(RoleRepository.class).revision(role));
        assertEquals(9, number("SELECT star FROM game_hero WHERE id=? AND template_id=10105008", source));
        assertEquals(2, number("SELECT COUNT(*) FROM game_time_temple_request WHERE role_id=?", role));
        assertEquals(0, number("SELECT COALESCE(SUM(quantity),0) FROM game_inventory WHERE role_id=? AND item_id=901807", role));
        assertEquals(100, number("SELECT quantity FROM game_inventory WHERE role_id=? AND item_id=20105008", role));
        System.out.println("[MYSQL-IT] V133 watch, switch, rollback, FK and restart replay verified");
    }

    /** V132 日商、投料、补购、保底、穿戴及冻结重放经真实 InnoDB 事务验证。 */
    @Test @Order(64)
    void dragonTransactionsAndConstraints() throws Exception {
        var owner = player();
        jdbc.update("UPDATE game_role SET role_level=85,gold=30000000,diamonds=1000 WHERE id=?", owner.id());
        var service = app.getBean(DragonService.class);
        String request = UUID.randomUUID().toString();
        var order = service.write(owner.token(), request, new DragonCommand.Buy(12));
        assertEquals(12, order.state().shopPurchased());
        assertEquals(8_400_000, number("SELECT gold FROM game_role WHERE id=?", owner.id()));
        service.write(owner.token(), UUID.randomUUID().toString(), new DragonCommand.Start(1, 902021));
        service.write(owner.token(), UUID.randomUUID().toString(), new DragonCommand.Speed(1, 902013, 1, true, 200));
        jdbc.update("UPDATE game_dragon SET pity_1=129 WHERE role_id=?", owner.id());
        var result = service.write(owner.token(), UUID.randomUUID().toString(), new DragonCommand.Finish());
        int relic = result.state().collection().getFirst();
        assertEquals(0, result.state().pity().getFirst());
        service.write(owner.token(), UUID.randomUUID().toString(), new DragonCommand.Equip(1, relic));
        service.write(owner.token(), UUID.randomUUID().toString(), new DragonCommand.Start(1, 902021));
        for (String invalid : List.of("level_index=0", "level_index=218", "room_level=7", "pity_1=130",
                "pity_2=40", "pity_3=10", "shop_count=13", "relic_2=2011002", "relic_1=2011016",
                "level_index=63,relic_4=relic_1+1000")) {
            assertThrows(org.springframework.dao.DataAccessException.class, () -> jdbc.update(
                    "UPDATE game_dragon SET " + invalid + " WHERE role_id=?", owner.id()));
        }
        assertThrows(org.springframework.dao.DataAccessException.class, () -> jdbc.update(
                "INSERT INTO game_dragon(role_id) VALUES (?)", UUID.randomUUID().toString()));
        assertThrows(org.springframework.dao.DataAccessException.class, () -> jdbc.update(
                "UPDATE game_dragon_identify SET slot_no=3 WHERE role_id=?", owner.id()));
        assertThrows(org.springframework.dao.DataAccessException.class, () -> jdbc.update(
                "UPDATE game_dragon_collection SET relic_id=2011999 WHERE role_id=?", owner.id()));
        app.close();
        app = null;
        mysql.restart();
        boot();
        var resumed = app.getBean(DragonService.class);
        assertEquals(order, resumed.write(owner.token(), request, new DragonCommand.Buy(12)));
        assertEquals(relic, resumed.status(owner.token()).relicIds().getFirst());
        assertEquals(1, jdbc.update("DELETE FROM game_dragon WHERE role_id=?", owner.id()));
        assertEquals(0, number("SELECT COUNT(*) FROM game_dragon_collection WHERE role_id=?", owner.id()));
        assertEquals(0, number("SELECT COUNT(*) FROM game_dragon_identify WHERE role_id=?", owner.id()));
        assertEquals(6, number("SELECT COUNT(*) FROM game_dragon_request WHERE role_id=?", owner.id()));
        System.out.println("[MYSQL-IT] V132 dragon write, CHECK, FK, restart and replay verified");
    }

    /** V131 原生 CHECK、实例级联和冻结回执均跨真实 MySQL 重启复核。 */
    @Test @Order(63)
    void awakenPersistsAcrossRestartAndSurvivesHeroConsumption() throws Exception {
        var owner = player();
        String hero = palaceHero(owner, 10105008, 14);
        String request = UUID.randomUUID().toString();
        var receipt = app.getBean(HeroAwakenService.class)
                .select(owner.token(), request, hero, 0, List.of(9, 0), 0L);
        assertEquals(List.of(0, 9), receipt.awaken().specialIndices());
        for (String invalid : List.of("base_index=-1", "base_index=4", "special_index_1=-1", "special_index_2=10",
                "special_index_1=9", "special_index_2=0", "special_index_1=5, special_index_2=2")) {
            assertThrows(org.springframework.dao.DataAccessException.class, () -> jdbc.update(
                    "UPDATE game_hero_awaken SET " + invalid + " WHERE hero_id=?", hero));
        }
        app.close();
        app = null;
        mysql.restart();
        boot();
        var service = app.getBean(HeroAwakenService.class);
        var roster = app.getBean(com.funsgamex.mxzg.hero.HeroRepository.class);
        assertEquals(receipt.awaken(), roster.find(owner.id(), hero).orElseThrow().awaken());
        assertEquals(receipt, service.select(owner.token(), request, hero, 0, List.of(0, 9), 0L));
        assertEquals(1, jdbc.update("DELETE FROM game_hero WHERE id=?", hero));
        assertEquals(0, number("SELECT COUNT(*) FROM game_hero_awaken WHERE hero_id=?", hero));
        assertEquals(receipt, service.select(owner.token(), request, hero, 0, List.of(9, 0), 0L));
        System.out.println("[MYSQL-IT] V131 awaken CHECK, restart, cascade and replay verified");
    }

    /** 复用 V130 原表，真实 MySQL 验证后段的战斗、持久结算、六档领奖和封顶。 */
    @Test @Order(62)
    void mainChapterFullScopeOnMysql() throws Exception {
        var p = player();
        int level = app.getBean(HeroGrowthRules.class).limit(200, 6, 14);
        String hero = UUID.randomUUID().toString();
        jdbc.update("UPDATE game_role SET role_level=300 WHERE id=?", p.id());
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10105011,?,14,6)",
                hero, p.id(), level);
        var slots = MainChapterProgressionPreview.prepareLateChapterLineup(jdbc, p.id(), hero, 200, 14, level);
        app.getBean(MainFormationCommandService.class).save(p.token(), new MainFormationCommandService.Save(
                UUID.randomUUID().toString(), snapshots.snapshot(p.token()).mainFormation().version(), 1, slots));
        jdbc.update("INSERT INTO game_main_chapter(role_id,max_cleared) VALUES (?,550)", p.id());
        jdbc.update("INSERT INTO game_main_chapter_idle(role_id,started_at) VALUES (?,?)",
                p.id(), app.getBean(GameClock.class).epochSeconds() - 60);
        var chapters = app.getBean(MainChapterService.class);
        assertEquals(850, chapters.current(p.token()).challengeLimit());
        try (var team = MainChapterConfigurationTest.strengthenAttackers(
                app.getBean(HeroBattleInputService.class), p.token())) {
            for (int stage : List.of(551, 600, 850)) {
                jdbc.update("UPDATE game_main_chapter SET max_cleared=? WHERE role_id=?", stage - 1, p.id());
                String request = UUID.randomUUID().toString();
                var battle = chapters.challenge(p.token(), request);
                assertEquals(stage, battle.state().maxCleared());
                assertEquals(battle, chapters.challenge(p.token(), request));
                assertEquals("ATTACKER_WIN", chapters.replay(p.token(), battle.battleId()).replay().getOutcome());
                var settled = chapters.claim(p.token(), battle.battleId());
                assertEquals(settled, chapters.claim(p.token(), battle.battleId()));
                assertNull(settled.state().pendingBattleId());
            }
        }
        var first = app.getBean(MainChapterFirstRewardService.class);
        for (int milestone : List.of(560, 570, 575, 580, 590, 600)) {
            var receipt = first.claim(p.token(), milestone);
            assertEquals(receipt, first.claim(p.token(), milestone));
        }
        assertEquals(6, number("SELECT COUNT(*) FROM game_main_chapter_first_reward WHERE role_id=?", p.id()));
        assertEquals(850, snapshots.snapshot(p.token()).mainChapterIdle().rewardStage());
        assertEquals(850, app.getBean(RankService.class).list(p.id(), RankService.BoardKind.CHAPTER).own().score());
        assertThrows(IllegalArgumentException.class, () -> chapters.challenge(p.token(), UUID.randomUUID().toString()));
    }

    /** V129 在真实 MySQL 上确认评价池、个人额度与三种冻结回执跨重启可读。 */
    @Test @Order(61)
    void heroCommentRestartsWithReceipts() throws Exception {
        var author = player();
        var voter = player();
        jdbc.update("UPDATE game_role SET role_level=25 WHERE id IN (?,?)", author.id(), voter.id());
        var service = app.getBean(HeroCommentService.class);
        int template = 10405008;
        String likeId = UUID.randomUUID().toString();
        String postId = UUID.randomUUID().toString();
        String voteId = UUID.randomUUID().toString();
        String text = "同じ仲間と前へ！并肩作战";
        var like = service.likeHero(author.token(), likeId, template);
        var post = service.post(author.token(), postId, template, text);
        var vote = service.vote(voter.token(), voteId, template, post.commentId(), 1);
        var before = service.list(voter.token(), template);
        assertEquals(1, before.entries().getFirst().myVote());
        assertEquals(1, before.entries().getFirst().likes());
        assertEquals(1, before.heroLikeCount());
        assertFalse(before.heroLiked());
        app.close();
        app = null;
        mysql.restart();
        boot();
        var resumed = app.getBean(HeroCommentService.class);
        assertEquals(like, resumed.likeHero(author.token(), likeId, template));
        assertEquals(post, resumed.post(author.token(), postId, template, text));
        assertEquals(vote, resumed.vote(voter.token(), voteId, template, post.commentId(), 1));
        assertEquals(before, resumed.list(voter.token(), template));
        var owner = resumed.list(author.token(), template);
        assertTrue(owner.heroLiked());
        assertEquals(1, owner.myPostCount());
        assertEquals(0, owner.entries().getFirst().myVote());
        assertEquals(3, number("SELECT COUNT(*) FROM game_hero_comment_request WHERE role_id IN (?,?)", author.id(), voter.id()));
        System.out.println("[MYSQL-IT] V129 hero comments restart verified post, like, vote and three original receipts");
    }

    /** V128 从独立 MySQL 重启恢复全套回执，含第十关原始双波战报。 */
    @Test @Order(60)
    void godRelicRestartsWithReceipts() throws Exception {
        var p = player();
        jdbc.update("UPDATE game_role SET role_level=200,diamonds=1000 WHERE id=?", p.id());
        var slots = new ArrayList<Lineup.Slot>();
        int[] positions = {2, 3, 5, 6, 7, 8};
        int[] templates = {10405008, 10505005, 10105010, 10105011, 10305010, 10205011};
        for (int i = 0; i < positions.length; i++) {
            String hero = UUID.randomUUID().toString();
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,?,310,12,6)",
                    hero, p.id(), templates[i]);
            slots.add(new Lineup.Slot(positions[i], hero));
        }
        var formations = app.getBean(com.funsgamex.mxzg.lineup.MainFormationCommandService.class);
        formations.save(p.token(), new com.funsgamex.mxzg.lineup.MainFormationCommandService.Save(
                UUID.randomUUID().toString(), snapshots.snapshot(p.token()).mainFormation().version(), 1, slots));
        var service = app.getBean(GodRelicService.class);
        var initial = service.state(p.token());
        jdbc.update("UPDATE game_god_relic_role SET challenge_count=10 WHERE role_id=?", p.id());
        var commands = new ArrayList<GodRelicService.Command>();
        for (int i = 1; i <= 10; i++) {
            commands.add(new GodRelicService.Command(GodRelicService.Action.CHALLENGE, UUID.randomUUID().toString(), i));
        }
        commands.add(new GodRelicService.Command(GodRelicService.Action.BUY_COUNT, UUID.randomUUID().toString(), 0));
        commands.add(new GodRelicService.Command(GodRelicService.Action.SWEEP, UUID.randomUUID().toString(), 1));
        commands.add(new GodRelicService.Command(GodRelicService.Action.CLAIM_STAR_REWARD, UUID.randomUUID().toString(), 100100));
        var receipts = commands.stream().map(command -> service.execute(p.token(), command)).toList();
        assertEquals(2, receipts.get(9).battleReports().size());
        var before = service.state(p.token());
        assertEquals(30, before.sumStar());
        assertEquals(initial.assetRevision() + commands.size(), before.assetRevision());
        assertEquals(0, before.canChallengeCount());
        assertEquals(List.of(100100), before.claimedRewardIds());
        assertEquals(30, service.rank(p.token()).own().score());
        app.close();
        app = null;
        mysql.restart();
        boot();
        var resumed = app.getBean(GodRelicService.class);
        for (int i = 0; i < commands.size(); i++) {
            assertEquals(receipts.get(i), resumed.execute(p.token(), commands.get(i)));
        }
        assertEquals(before, resumed.state(p.token()));
        assertEquals(commands.size(), number("SELECT COUNT(*) FROM game_god_relic_request WHERE role_id=?", p.id()));
        System.out.println("[MYSQL-IT] V128 restart verified 10 stages, 11 battle reports, 13 receipts and asset revision");
    }

    /** V110 在真实外键和角色行锁下争用同批实例，重启后读取原回执。 */
    @Test @Order(40)
    void smithUpgradeSerializesAssetsAndReplaysAfterRestart() throws Exception {
        var player = player();
        var roles = app.getBean(RoleRepository.class);
        var inventory = app.getBean(InventoryService.class);
        var spirits = app.getBean(SpiritInventoryService.class);
        var godService = app.getBean(HeroGodEquipmentService.class);
        var equipment = app.getBean(GodEquipmentRepository.class);
        var upgrades = app.getBean(SmithUpgradeService.class);
        var tx = new TransactionTemplate(app.getBean(PlatformTransactionManager.class));
        jdbc.update("UPDATE game_role SET role_level=70,gold=50000 WHERE id=?", player.id());
        var spiritItems = tx.execute(status -> {
            roles.lock(player.id());
            inventory.credit(player.id(), 901813, 20);
            inventory.credit(player.id(), 901816, 100);
            godService.grant(player.id(), 1042101, 3);
            return spirits.grant(player.id(), 2000001, 6, new Random(12));
        });
        var godInputs = equipment.list(player.id());
        var godIds = godInputs.stream().map(GodEquipmentRepository.Item::instanceId).toList();
        var mods = List.of(new AffixRef(godIds.getFirst(), 2), new AffixRef(godIds.getFirst(), 1));
        var base = spiritItems.getFirst().instanceId();
        var materials = spiritItems.subList(1, 6).stream().map(SpiritInventoryService.Item::instanceId).toList();
        String spiritRequest = UUID.randomUUID().toString();
        String godRequest = UUID.randomUUID().toString();
        String competingRequest = UUID.randomUUID().toString();
        long revision = roles.revision(player.id());
        assertEquals(1, number("SELECT COUNT(*) FROM flyway_schema_history WHERE version='110' AND success=1"));
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                "DELETE FROM game_god_equipment WHERE id=?", godIds.getFirst()));
        var tierConstraint = assertThrows(DataAccessException.class, () -> jdbc.update(
                "UPDATE game_spirit SET item_id=2000007 WHERE instance_id=?", base));
        // Connector/J 将 CHECK 失败报告为 HY000/3819，Spring 不保证把它翻译成完整性异常子类。
        var tierSql = assertInstanceOf(SQLException.class, tierConstraint.getMostSpecificCause());
        assertEquals(3819, tierSql.getErrorCode());
        assertTrue(tierSql.getMessage().contains("ck_spirit_instance_item"));

        assertThrows(IllegalStateException.class, () -> tx.executeWithoutResult(status -> {
            upgrades.combineSpirit(player.token(), spiritRequest, base, materials, 2000001);
            upgrades.upgradeGodEquipment(player.token(), godRequest, godIds, mods);
            throw new IllegalStateException("模拟数据库事务提交前失败");
        }));
        assertEquals(revision, roles.revision(player.id()));
        assertEquals(6, tx.execute(status -> spirits.current(player.id()).items()).size());
        assertEquals(3, equipment.list(player.id()).size());

        SmithUpgradeService.SpiritReceipt spirit;
        SmithUpgradeService.GodEquipmentReceipt god;
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> upgrades.combineSpirit(player.token(), spiritRequest, base,
                    materials, 2000001));
            var retry = pool.submit(() -> upgrades.combineSpirit(player.token(), spiritRequest, base,
                    materials.reversed(), 2000001));
            spirit = first.get(15, TimeUnit.SECONDS);
            assertEquals(spirit, retry.get(15, TimeUnit.SECONDS));
            var upgrade = pool.submit(() -> attemptGodUpgrade(upgrades, player, godRequest, godIds, mods));
            var contend = pool.submit(() -> attemptGodUpgrade(upgrades, player, competingRequest, godIds, mods));
            var firstGod = upgrade.get(15, TimeUnit.SECONDS);
            var secondGod = contend.get(15, TimeUnit.SECONDS);
            assertTrue((firstGod == null) != (secondGod == null));
            god = firstGod == null ? secondGod : firstGod;
        }
        assertEquals(revision + 2, roles.revision(player.id()));
        assertEquals(base, spirit.result().instanceId());
        assertEquals(List.of(new SmithUpgradeService.ItemAmount(901401, 6)), spirit.refunded());
        var result = equipment.list(player.id()).getFirst();
        assertFalse(godIds.contains(result.instanceId()));
        assertEquals(godInputs.getFirst().modifiers().reversed(), result.modifiers());
        assertEquals(0, number("SELECT COUNT(*) FROM game_god_equipment_modifier WHERE equipment_id=?",
                godIds.getFirst()));
        assertEquals(1, number("""
                SELECT COALESCE(SUM(amount),0) FROM game_quest_counter WHERE role_id=? AND metric='COMBINE_RUNE'
                """, player.id()));
        app.close();
        app = null;
        mysql.restart();
        boot();
        String restored = "Bearer " + login.login(player.account(), "local-1").session().accessToken();
        var reopened = app.getBean(SmithUpgradeService.class);
        assertEquals(spirit, reopened.combineSpirit(restored, spiritRequest, base, materials, 2000001));
        assertEquals(god, reopened.upgradeGodEquipment(restored, god.requestId(), godIds, mods));
        assertEquals("SMITH_REQUEST_CONFLICT", assertThrows(SocketRejectedException.class,
                () -> reopened.upgradeGodEquipment(restored, god.requestId(), godIds, mods.reversed())).code());
        System.out.println("[MYSQL-IT] V110 smith: role race, rollback, modifier FK and frozen receipt verified");
    }

    /** 争抢同组材料的失败方必须得到明确的原料缺失码。 */
    private static SmithUpgradeService.GodEquipmentReceipt attemptGodUpgrade(SmithUpgradeService upgrades,
            Player player, String requestId, List<String> materials, List<AffixRef> affixes) {
        try {
            return upgrades.upgradeGodEquipment(player.token(), requestId, materials, affixes);
        } catch (ResponseStatusException error) {
            assertEquals("GOD_EQUIPMENT_UPGRADE_MATERIAL_NOT_FOUND", error.getReason());
            return null;
        }
    }

    /** V108 真实数据库验证手领与补信的唯一档位、迟到 PAID 的原轮续结及金额原子性。 */
    @Test @Order(39)
    void diaryConcurrentRewardSettlementAndLatePaid() throws Exception {
        String server = "local-1";
        String role = player().id();
        var diary = app.getBean(AdventureDiaryService.class);
        var orders = app.getBean(CommerceOrders.class);
        var clock = app.getBean(GameClock.class);
        long first = LocalDate.of(2033, 5, 1).atStartOfDay(clock.zone()).toEpochSecond();
        long end = first + TimeUnit.DAYS.toSeconds(7);
        Long previous = jdbc.queryForObject("SELECT opened_at_seconds FROM game_server WHERE id=?", Long.class, server);
        jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", first - TimeUnit.DAYS.toSeconds(7), server);
        jdbc.update("UPDATE game_role SET role_level=13 WHERE id=?", role);
        clock.setEpochSeconds(first + 3_600);
        try {
            String version = orders.catalog(server, role, false).catalogVersion();
            var early = orders.createOrder(server, role, "recharge_gem_2", version, UUID.randomUUID().toString(), false);
            var late = orders.createOrder(server, role, "recharge_gem_3", version, UUID.randomUUID().toString(), false);
            assertEquals(CommerceOrders.OrderStatus.FULFILLED,
                    provePackPayment(orders, server, role, early, early.createdAt()).status());
            jdbc.update("UPDATE game_commerce_diary_round SET xp=80 WHERE role_id=? AND round_id=1", role);
            Callable<String> claim = () -> {
                try {
                    return diary.claim(server, role, 1, AdventureDiaryService.Kind.RECHARGE, 1, null,
                            UUID.randomUUID().toString()).receiptId();
                } catch (ResponseStatusException failure) {
                    return failure.getReason();
                }
            };
            var claims = overlap("diary single recharge tier claim", List.of(claim, claim));
            assertEquals(1, claims.stream().filter("ADVENTURE_DIARY_REWARD_UNAVAILABLE"::equals).count());
            assertEquals(1, number("SELECT COUNT(*) FROM game_commerce_diary_claim WHERE role_id=? AND mail_id IS NULL", role));

            clock.setEpochSeconds(end);
            Callable<Boolean> expire = () -> diary.status(server, role).active();
            assertEquals(List.of(false, false), overlap("diary concurrent expiration settlement", List.of(expire, expire)));
            assertEquals(1, number("SELECT COUNT(*) FROM game_mail WHERE role_id=? AND title_lang_id=990000161", role));
            assertEquals(0, number("SELECT COUNT(*) FROM game_mail WHERE role_id=? AND title_lang_id=990000171", role));

            Callable<CommerceOrders.OrderData> paid = () -> provePackPayment(orders, server, role, late, late.createdAt());
            var fulfills = overlap("diary same late payment", List.of(paid, paid));
            assertEquals(CommerceOrders.OrderStatus.FULFILLED, fulfills.getFirst().status());
            assertEquals(fulfills.getFirst().receipt(), fulfills.getLast().receipt());
            assertEquals(4800, number("SELECT accrued_minor FROM game_commerce_diary_round WHERE role_id=? AND round_id=1", role));
            assertEquals(4800, number("SELECT total_recharge FROM game_role WHERE id=?", role));
            assertEquals(1, number("SELECT COUNT(*) FROM game_mail WHERE role_id=? AND title_lang_id=990000171", role));
            assertEquals(3, number("SELECT COUNT(*) FROM game_commerce_diary_claim WHERE role_id=? AND mail_id IS NOT NULL", role));
            System.out.println("[MYSQL-IT] V108 diary payout=1 expiration=1 late PAID=1, recorded original round 4800");
        } finally {
            clock.reset();
            jdbc.update("UPDATE game_server SET opened_at_seconds=? WHERE id=?", previous, server);
        }
    }

    /** 独立角色同时争用首层空槽，InnoDB 提交后个人与最低战力槽须指向真实胜者的同一份回放。 */
    @Test @Order(2)
    void concurrentTowerClearsKeepOnlyLowestPowerOnMysql() throws Exception {
        var tower = app.getBean(com.funsgamex.mxzg.tower.TowerService.class);
        var players = List.of(player(), player(), player());
        int level = 60;
        for (var player : players) {
            jdbc.update("UPDATE game_role SET role_level=16 WHERE id=?", player.id());
            var slots = new ArrayList<Lineup.Slot>();
            int[] templates = {10104004, 10505005, 10204005, 10204004, 10405005};
            int[] positions = {2, 3, 5, 6, 7};
            for (int i = 0; i < templates.length; i++) {
                String hero = UUID.randomUUID().toString();
                jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,?,?,?)",
                        hero, player.id(), templates[i], level, i == 1 || i == 4 ? 5 : 4);
                slots.add(new Lineup.Slot(positions[i], hero));
            }
            level += 10;
            tower.saveFormation(player.token(), tower.current(player.token()).formationVersion(), 1, slots);
        }
        var start = new CyclicBarrier(players.size());
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var attempts = players.stream().map(player -> pool.submit(() -> {
                start.await(10, TimeUnit.SECONDS);
                return tower.challenge(player.token(), UUID.randomUUID().toString(), 1).won();
            })).toList();
            for (var attempt : attempts) {
                assertTrue(attempt.get(30, TimeUnit.SECONDS));
            }
        }
        assertEquals(3, number("SELECT COUNT(DISTINCT combat_power) FROM game_tower_self_report WHERE floor=1"));
        assertEquals(1, number("""
                SELECT COUNT(*) FROM game_tower_lowest_report l JOIN game_tower_self_report s ON s.role_id=l.role_id
                WHERE l.server_id='local-1' AND l.floor=1 AND l.report_id=s.report_id AND l.replay_blob=s.replay_blob
                AND l.combat_power=(SELECT MIN(combat_power) FROM game_tower_self_report WHERE floor=1)
                """));

        // V130 只放宽两槽的楼层范围。在回滚事务内验证上下界，不改变首通快照。
        var transactions = new TransactionTemplate(app.getBean(PlatformTransactionManager.class));
        transactions.executeWithoutResult(status -> {
            for (String slot : List.of("self", "lowest")) {
                String table = "game_tower_" + slot + "_report";
                int expected = slot.equals("self") ? players.size() : 1;
                assertEquals(expected, jdbc.update("UPDATE " + table + " SET floor=1300 WHERE floor=1"));
                assertEquals(expected, number("SELECT COUNT(*) FROM " + table + " WHERE floor=1300"));
                for (String invalid : List.of("floor=0", "floor=1301", "combat_power=-1", "cleared_at_seconds=-1")) {
                    assertMysqlCheck("ck_tower_" + slot + "_report",
                            () -> jdbc.update("UPDATE " + table + " SET " + invalid + " WHERE floor=1300"));
                }
            }
            status.setRollbackOnly();
        });
    }

    /** V111 保留真实 V56 缺失时刻，MySQL 按层数、达层时刻和稳定键排序并尊重 50/100 上限。 */
    @Test @Order(41)
    void towerRankingMigratesAndOrdersLegacyRowsOnMysql() {
        assertEquals(1, number("""
                SELECT COUNT(*) FROM game_tower
                WHERE role_id=? AND highest_cleared=10 AND highest_cleared_at_seconds IS NULL
                """, LEGACY_TOWER_ROLE));
        assertMysqlCheck("ck_tower_highest_cleared_at", () -> jdbc.update(
                "UPDATE game_tower SET highest_cleared_at_seconds=-1 WHERE role_id=?", LEGACY_TOWER_ROLE));

        var rankings = app.getBean(RankService.class);
        var transactions = new TransactionTemplate(app.getBean(PlatformTransactionManager.class));
        transactions.executeWithoutResult(status -> {
            String higherFloor = seedTowerRankRole(1, 11, 400, 50);
            String sooner = seedTowerRankRole(2, 10, 200, 150);
            String laterCreated = seedTowerRankRole(3, 10, 300, 101);
            String secondTie = seedTowerRankRole(5, 10, 300, 100);
            String firstTie = seedTowerRankRole(4, 10, 300, 100);
            var expectedOrder = new ArrayList<>(List.of(higherFloor, LEGACY_TOWER_ROLE, sooner, firstTie,
                    secondTie, laterCreated));
            for (int index = 6; index <= 100; index++) {
                expectedOrder.add(seedTowerRankRole(index, 10, 400 + index, 0));
            }
            String unranked = seedTowerRankRole(101, 0, 0, 0);

            var top100 = rankings.list(expectedOrder.get(99), RankService.BoardKind.TOWER);
            assertEquals(expectedOrder.subList(0, 50), top100.entries().stream().map(RankService.Entry::id).toList());
            assertEquals(List.of(11L, 10L), top100.entries().subList(0, 2).stream().map(RankService.Entry::score).toList());
            assertEquals(100, top100.own().rank());
            assertEquals(10, top100.own().score());
            var outside = rankings.list(expectedOrder.get(100), RankService.BoardKind.TOWER);
            assertEquals(0, outside.own().rank());
            assertEquals(10, outside.own().score());
            var zero = rankings.list(unranked, RankService.BoardKind.TOWER);
            assertEquals(0, zero.own().rank());
            assertEquals(top100.entries(), zero.entries());
            status.setRollbackOnly();
        });
    }

    /** 仅为隔离库排行提供合成分值和时刻，接入真实排行榜服务读取。 */
    private String seedTowerRankRole(int index, int floor, long clearedAt, long createdAt) {
        String roleId = new UUID(0, 1000L + index).toString();
        String account = "it_tower_rank_" + index;
        jdbc.update("""
                INSERT INTO game_role(id,account_key,nickname,role_level,gold,diamonds,login_account,server_id,
                    created_at_seconds,last_login_at_seconds)
                VALUES (?,?,?,16,0,0,?,'local-1',?,?)
                """, roleId, account, account, account, createdAt, createdAt);
        jdbc.update("""
                INSERT INTO game_tower(role_id,highest_cleared,energy,energy_time_seconds,sweep_times,
                    sweep_reset_at_seconds,highest_cleared_at_seconds)
                VALUES (?,?,20,0,0,1,?)
                """, roleId, floor, clearedAt);
        return roleId;
    }

    /** 在独占 MySQL 验证同会真实捐献竞争、裁剪、新旧历史回滚和解散外键级联。 */
    @Test @Order(42)
    void guildHistorySerializesAndRollsBackOnMysql() throws Exception {
        var leader = player();
        var first = player();
        var second = player();
        jdbc.update("UPDATE game_role SET role_level=18,gold=2000000,diamonds=100 WHERE id IN (?,?,?)",
                leader.id(), first.id(), second.id());
        jdbc.update("UPDATE game_role SET nickname=CASE id WHEN ? THEN '历史成员甲' ELSE '历史成员乙' END WHERE id IN (?,?)",
                first.id(), first.id(), second.id());
        var guilds = app.getBean(GuildService.class);
        var history = app.getBean(GuildHistoryService.class);
        var donations = app.getBean(GuildDonationService.class);
        String guildId = guilds.change(leader.id(), new GuildService.Command(UUID.randomUUID().toString(),
                GuildService.Action.CREATE, null, null, "历史公会", "", 0)).guild().id();
        for (var member : List.of(first, second)) {
            guilds.change(member.id(), new GuildService.Command(UUID.randomUUID().toString(),
                    GuildService.Action.APPLY, guildId, null, null, null));
            guilds.change(leader.id(), new GuildService.Command(UUID.randomUUID().toString(),
                    GuildService.Action.APPROVE, guildId, member.id(), null, null));
        }

        long resetAt = donations.info(first.id()).resetAt();
        var firstDonation = new GuildDonationService.Command(UUID.randomUUID().toString(), guildId, resetAt, 1);
        var secondDonation = new GuildDonationService.Command(UUID.randomUUID().toString(), guildId, resetAt, 1);
        overlapGuildDonations(guildId, List.of(
                () -> donations.donate(first.id(), firstDonation),
                () -> donations.donate(second.id(), secondDonation)));
        var concurrent = history.list(leader.id()).entries();
        assertEquals(List.of(4L, 3L, 2L, 1L), concurrent.stream().map(GuildHistoryService.Entry::seq).toList());
        assertEquals(List.of("DONATE", "DONATE", "APPROVE_JOIN", "APPROVE_JOIN"),
                concurrent.stream().map(GuildHistoryService.Entry::eventKind).toList());
        var donationEntries = concurrent.subList(0, 2);
        assertEquals(Set.of("历史成员甲", "历史成员乙"),
                Set.copyOf(donationEntries.stream().map(GuildHistoryService.Entry::actorName).toList()));
        assertEquals(List.of(1, 1), donationEntries.stream().map(GuildHistoryService.Entry::referenceId).toList());
        assertEquals(List.of(0, 0), donationEntries.stream().map(GuildHistoryService.Entry::actorPosition).toList());
        donations.donate(first.id(), firstDonation);
        assertEquals(concurrent, history.list(first.id()).entries());

        for (int index = 0; index < 31; index++) {
            var action = index % 2 == 0 ? GuildService.Action.SET_DEPUTY : GuildService.Action.REMOVE_DEPUTY;
            guilds.change(leader.id(), new GuildService.Command(UUID.randomUUID().toString(),
                    action, guildId, null, null, null, null, first.id()));
        }
        var retained = history.list(leader.id()).entries();
        assertEquals(LongStream.iterate(35, seq -> seq - 1).limit(30).boxed().toList(),
                retained.stream().map(GuildHistoryService.Entry::seq).toList());
        assertEquals(30, number("SELECT COUNT(*) FROM game_guild_history WHERE guild_id=?", guildId));

        var demote = new GuildService.Command(UUID.randomUUID().toString(), GuildService.Action.REMOVE_DEPUTY,
                guildId, null, null, null, null, first.id());
        var transactions = new TransactionTemplate(app.getBean(PlatformTransactionManager.class));
        var afterHistoryFailure = new IllegalStateException("模拟历史写入与裁剪后的事务失败");
        var failure = assertThrows(IllegalStateException.class,
                () -> transactions.executeWithoutResult(status -> {
                    guilds.change(leader.id(), demote);
                    assertEquals(36, number("SELECT MAX(seq) FROM game_guild_history WHERE guild_id=?", guildId));
                    assertEquals(7, number("SELECT MIN(seq) FROM game_guild_history WHERE guild_id=?", guildId));
                    throw afterHistoryFailure;
                }));
        assertSame(afterHistoryFailure, failure);
        assertEquals(retained, history.list(leader.id()).entries());
        guilds.change(leader.id(), demote);
        assertEquals(36, history.list(leader.id()).entries().getFirst().seq());
        assertEquals(7, number("SELECT MIN(seq) FROM game_guild_history WHERE guild_id=?", guildId));
        assertGuildHistoryChecks(guildId);

        for (var member : List.of(first, second, leader)) {
            guilds.change(member.id(), new GuildService.Command(UUID.randomUUID().toString(),
                    GuildService.Action.LEAVE, guildId, null, null, null));
        }
        assertEquals(0, number("SELECT COUNT(*) FROM game_guild WHERE id=?", guildId));
        assertEquals(0, number("SELECT COUNT(*) FROM game_guild_history WHERE guild_id=?", guildId));
        assertEquals("GUILD_NOT_MEMBER", assertThrows(ResponseStatusException.class,
                () -> history.list(first.id())).getReason());
    }

    /** 先锁同一公会行，在放行前观察不同成员的两个真实 FOR UPDATE 已到达数据库。 */
    private void overlapGuildDonations(String guildId, List<Callable<GuildDonationService.State>> tasks) throws Exception {
        try (var blocker = mysql.connect(); var lock = blocker.prepareStatement("SELECT id FROM game_guild WHERE id=? FOR UPDATE");
             var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            blocker.setAutoCommit(false);
            lock.setString(1, guildId);
            try (var guild = lock.executeQuery()) {
                assertTrue(guild.next());
            }
            var jobs = tasks.stream().map(pool::submit).toList();
            try {
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(15);
                long waiting = 0;
                while (System.nanoTime() < deadline) {
                    waiting = number("""
                            SELECT COUNT(*) FROM information_schema.PROCESSLIST
                            WHERE USER=? AND DB=DATABASE() AND ID<>CONNECTION_ID()
                            AND LOWER(INFO) LIKE '%from game_guild where%' AND LOWER(INFO) LIKE '%for update%'
                            AND INFO LIKE ?
                            """, mysql.user, "%" + guildId + "%");
                    if (waiting >= tasks.size()) {
                        break;
                    }
                    Thread.sleep(20);
                }
                assertEquals(tasks.size(), waiting, "两个捐献请求未同时等待同一公会行锁");
                assertTrue(jobs.stream().noneMatch(Future::isDone));
                System.out.println("[MYSQL-IT] overlap guild history row waiting=" + waiting);
            } finally {
                blocker.rollback();
            }
            for (var job : jobs) {
                job.get(20, TimeUnit.SECONDS);
            }
        }
    }

    /** 用 MySQL 真实写入检查 V111 的数值约束及逐字事件码约束。 */
    private void assertGuildHistoryChecks(String guildId) {
        assertMysqlCheck("ck_guild_history_seq", () -> jdbc.update(
                "UPDATE game_guild_history SET seq=0 WHERE guild_id=? AND seq=36", guildId));
        for (var invalidKind : List.of("UNKNOWN", "donate", "DONATE ", "DONATE\n")) {
            assertMysqlCheck("ck_guild_history_kind", () -> jdbc.update(
                    "UPDATE game_guild_history SET event_kind=? WHERE guild_id=? AND seq=36", invalidKind, guildId));
        }
        assertMysqlCheck("ck_guild_history_time", () -> jdbc.update(
                "UPDATE game_guild_history SET occurred_at_seconds=-1 WHERE guild_id=? AND seq=36", guildId));
        assertMysqlCheck("ck_guild_history_actor_position", () -> jdbc.update(
                "UPDATE game_guild_history SET actor_position=3 WHERE guild_id=? AND seq=36", guildId));
        assertMysqlCheck("ck_guild_history_reference", () -> jdbc.update(
                "UPDATE game_guild_history SET reference_id=0 WHERE guild_id=? AND seq=36", guildId));
    }

    private static CommerceOrders.OrderData provePackPayment(CommerceOrders service, String server, String role,
                                                            CommerceOrders.OrderData order, long paidAt) {
        var proof = new CommerceProof("packs-it:" + order.orderId());
        return service.applyVerifiedPayment(server, role, order.orderId(), (quote, claim) ->
                new PaymentVerifier.VerifiedPayment(quote.orderId(), quote.channelScope(), quote.channelSku(),
                        quote.currency(), quote.priceMinor(), PaymentVerifier.PaymentOutcome.PAID,
                        ((CommerceProof) claim).reference(), paidAt), proof);
    }

    private record MonthFundD0(String productId, long priceMinor, long diamonds) {}

    private record CashReservationAttempt(CommerceOrders.OrderData order, String rejection) {}

    /** 检查 MySQL 真正拒绝写入的命名约束。 */
    private static void assertMysqlCheck(String constraint, Runnable operation) {
        var error = assertThrows(org.springframework.jdbc.UncategorizedSQLException.class, operation::run);
        assertEquals(3819, error.getSQLException().getErrorCode());
        assertTrue(error.getSQLException().getMessage().contains(constraint));
    }

    private record MonthCardClaimAttempt(MonthCardService.Receipt receipt, String rejection) {}

    /** 捕获争抢中的预期业务拒绝，数据库异常继续传播并使测试失败。 */
    private static MonthCardClaimAttempt attemptMonthCard(MonthCardService monthCard, String server,
            String role, String request) {
        try {
            return new MonthCardClaimAttempt(monthCard.claim(server, role, 1, request), null);
        } catch (ResponseStatusException error) {
            return new MonthCardClaimAttempt(null, error.getReason());
        }
    }

    /** 读取实际已执行版本顺序，重启前后对比迁移历史。 */
    private List<String> appliedMigrations() {
        return jdbc.queryForList("SELECT version FROM flyway_schema_history WHERE success=1 ORDER BY installed_rank", String.class);
    }

    private static FirstRechargeClaimAttempt attemptFirstRecharge(FirstRechargeService firstRecharge, String server, String role) {
        try {
            return new FirstRechargeClaimAttempt(firstRecharge.claim(server, role, 1, UUID.randomUUID().toString()), null);
        } catch (ResponseStatusException error) {
            return new FirstRechargeClaimAttempt(null, error.getReason());
        }
    }

    private record CommerceProof(String reference) implements PaymentVerifier.PaymentProof {}

    /** 仅拥有本次新建数据目录的 MySQL 进程；不能配置或重用任何外部数据库。 */
    private static final class OwnedMysql implements AutoCloseable {
        private final boolean fastFixtureMigrations = Boolean.getBoolean("mxzg.mysql.fastFixtureMigrations");
        private final String run = UUID.randomUUID().toString().replace("-", "");
        private final Instant created = Instant.now();
        private final String database = "mxzg_it_" + run;
        private final String user = "mxzg_it_" + run.substring(0, 16);
        private final String password = UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID().toString().replace("-", "");
        private Path home, executable, root, data, init;
        private int port;
        private String uuid, version;
        private Process process;
        private int launches;

        /** 显式检查二进制和 8.4 版本，原子创建唯一目录，先记录边界再执行任何数据库初始化写入。 */
        void initialize() throws Exception {
            String configured = System.getProperty("mxzg.mysql.home");
            if (configured == null || configured.isBlank()) throw new IllegalArgumentException("必须显式设置 mxzg.mysql.home；禁止连接默认业务库");
            home = Path.of(configured).toRealPath(); executable = home.resolve("bin/mysqld.exe");
            if (!Files.isRegularFile(executable)) throw new IllegalArgumentException("缺少 MySQL ZIP 二进制");
            var probe = new ProcessBuilder(executable.toString(), "--no-defaults", "--version").redirectErrorStream(true).start();
            version = new String(probe.getInputStream().readAllBytes()).strip();
            if (!probe.waitFor(10, TimeUnit.SECONDS) || probe.exitValue() != 0 || !version.contains("Ver 8.4.")) throw new IllegalArgumentException("要求实际 MySQL 8.4 二进制");
            Path parent = Path.of("target/mysql-it").toAbsolutePath().normalize(); Files.createDirectories(parent);
            root = Files.createDirectory(parent.resolve(run)); data = root.resolve("data"); init = root.resolve("bootstrap.sql");
            try (var socket = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) { port = socket.getLocalPort(); }
            if (port == 18080 || port == 3306) throw new IllegalStateException("拒绝保留端口");
            record("created");
            System.out.println("[MYSQL-IT] " + version + " target=127.0.0.1:" + port + "/" + database + " user=" + user + " run=" + run + " retain=stopped-owned-datadir");
            var initialize = new ProcessBuilder(executable.toString(), "--no-defaults", "--basedir=" + home,
                "--datadir=" + data, "--no-monitor", "--initialize-insecure").redirectErrorStream(true).redirectOutput(root.resolve("initialize.log").toFile()).start();
            // Windows 本地磁盘的系统表落盘有时超过一分钟，仍给专用进程设置有限的等待时间。
            if (!initialize.waitFor(150, TimeUnit.SECONDS)) {
                initialize.destroyForcibly();
                initialize.waitFor(10, TimeUnit.SECONDS);
                throw new IllegalStateException("独立实例初始化超时，查看本批 MySQL 错误日志");
            }
            if (initialize.exitValue() != 0) throw new IllegalStateException("独立实例初始化失败，查看本批 initialize.log");
            uuid = Files.readAllLines(data.resolve("auto.cnf")).stream().filter(s -> s.startsWith("server-uuid=")).findFirst().orElseThrow().substring(12);
            // 转义授权模式中的下划线，避免数据库级权限匹配同名前缀的其他库。
            Files.writeString(init, "CREATE DATABASE `" + database + "` CHARACTER SET utf8mb4;\n"
                + "CREATE USER '" + user + "'@'127.0.0.1' IDENTIFIED BY '" + password + "';\n"
                + "GRANT ALL PRIVILEGES ON `" + database.replace("_", "\\_") + "`.* TO '" + user + "'@'127.0.0.1';\n"
                + "ALTER USER 'root'@'localhost' ACCOUNT LOCK;\n");
            try { launch(true); guard(); }
            finally { Files.deleteIfExists(init); }
            record("running");
        }

        /** 固定回环地址和唯一端口，禁止默认配置文件、X 协议及系统服务注册。 */
        private void launch(boolean bootstrap) throws Exception {
            Path errorLog = root.resolve("mysql-error-" + (++launches) + ".log");
            var args = new ArrayList<>(List.of(executable.toString(), "--no-defaults", "--basedir=" + home,
                "--datadir=" + data, "--no-monitor", "--port=" + port, "--bind-address=127.0.0.1", "--mysqlx=OFF", "--skip-name-resolve",
                "--default-time-zone=+00:00", "--skip-log-bin", "--innodb-buffer-pool-size=64M", "--innodb-redo-log-capacity=64M",
                "--log-error=" + errorLog));
            if (bootstrap) {
                args.add("--init-file=" + init.toString().replace('\\', '/'));
                if (fastFixtureMigrations) {
                    args.add("--innodb-flush-log-at-trx-commit=2");
                    System.out.println("[MYSQL-IT] fast historical fixture migrations; V104 and business tests use default flushing");
                }
            }
            process = new ProcessBuilder(args).redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.appendTo(root.resolve("process.log").toFile())).start();
            // 并行验收时本机 InnoDB 恢复可能超过 40 秒，只延长自有进程的就绪等待。
            long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(120);
            while (System.nanoTime() < until && process.isAlive()) {
                // 先以本批新日志证明该进程已绑定自己的端口，避免端口竞争时误连其他实例。
                if (Files.exists(errorLog) && Files.readString(errorLog).contains("ready for connections")) {
                    try (var connection = connect()) { return; } catch (SQLException notReady) { /* 等待本批引导完成。 */ }
                }
                Thread.sleep(100);
            }
            throw new IllegalStateException("独立实例未就绪，保留本批日志；未连接其他服务");
        }

        /** 地址完全由本批创建记录生成，不读取 MXZG_DATABASE_* 或外部 JDBC 参数。 */
        String url() { return "jdbc:mysql://127.0.0.1:" + port + "/" + database + "?sslMode=DISABLED&allowPublicKeyRetrieval=true&connectionTimeZone=UTC&forceConnectionTimeZoneToSession=true&preserveInstants=true&connectTimeout=1000&socketTimeout=20000"; }

        /** 连接时仅使用本批受限用户，管理身份从不运行应用或测试。 */
        Connection connect() throws SQLException { return DriverManager.getConnection(url(), user, password); }

        /** 启动迁移之前拒绝服务器 UUID、版本、库、用户或授权范围的任何偏差。 */
        void guard() throws Exception {
            if (process == null || !process.isAlive() || !database.equals("mxzg_it_" + run) || !Files.isDirectory(data)) throw new IllegalStateException("归属检查失败");
            try (var connection = connect(); var statement = connection.createStatement()) {
                try (var row = statement.executeQuery("SELECT VERSION(), DATABASE(), CURRENT_USER(), @@server_uuid, @@port")) {
                    row.next(); assertTrue(row.getString(1).startsWith("8.4.")); assertEquals(database, row.getString(2));
                    assertEquals(user + "@127.0.0.1", row.getString(3)); assertEquals(uuid, row.getString(4)); assertEquals(port, row.getInt(5));
                }
                try (var rows = statement.executeQuery("SHOW GRANTS")) {
                    int schemaGrants = 0;
                    while (rows.next()) {
                        String grant = rows.getString(1);
                        if (grant.startsWith("GRANT USAGE ON *.* TO ")) continue;
                        assertTrue(grant.startsWith("GRANT ALL PRIVILEGES ON `" + database.replace("_", "\\_") + "`.* TO "), "拒绝超出专用库的权限");
                        assertFalse(grant.contains("WITH GRANT OPTION")); schemaGrants++;
                    }
                    assertEquals(1, schemaGrants);
                }
            }
        }

        /** 只终止由本对象持有句柄启动的独立实例，再用同一已验证目录重启。 */
        void restart() throws Exception {
            stop();
            awaitTablespaceRelease();
            launch(false);
            guard();
            record("restarted");
        }

        /** Windows 进程退出后可能短时占用表空间。只探测写句柄，不新建、截断或写入文件。 */
        private void awaitTablespaceRelease() throws Exception {
            Path tablespace = data.resolve("ibdata1");
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(15);
            while (true) {
                try (var channel = Files.newByteChannel(tablespace, StandardOpenOption.WRITE)) {
                    return;
                } catch (FileSystemException busy) {
                    if (busy instanceof NoSuchFileException || System.nanoTime() >= deadline) {
                        throw busy;
                    }
                    Thread.sleep(100);
                }
            }
        }

        /** 精确停止本对象的进程，不按端口、名称或系统服务猜测进程。 */
        private void stop() throws Exception {
            if (process != null && process.isAlive()) {
                process.destroy();
                if (!process.waitFor(15, TimeUnit.SECONDS)) { process.destroyForcibly(); process.waitFor(10, TimeUnit.SECONDS); }
                if (process.isAlive()) throw new IllegalStateException("本批 MySQL 进程未停止");
            }
        }

        /** 保留无凭据的归属记录，便于负责人核对停止状态与数据去向。 */
        private void record(String state) throws Exception {
            Files.writeString(root.resolve("ownership.properties"), "run=" + run + "\nstate=" + state + "\nhost=127.0.0.1\nport=" + port
                + "\ndatabase=" + database + "\nuser=" + user + "\nuuid=" + uuid + "\npid=" + (process == null ? "none" : process.pid())
                + "\nversion=" + version + "\ncreated=" + created + "\nupdated=" + Instant.now() + "\nretention=stopped; no automatic drop; bootstrap credentials removed\n");
        }

        /** 删除唯一的临时引导凭据文件，保留专用数据库和审计记录，不启用 clean。 */
        @Override public void close() throws Exception {
            stop();
            if (root != null) { if (init != null) Files.deleteIfExists(init); record("stopped"); System.out.println("[MYSQL-IT] retained stopped instance " + root); }
        }
    }
}
