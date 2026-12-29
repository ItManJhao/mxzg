/**
 * 录像馆、分享与归档回收的双库合同。默认用独立 H2，MySqlIT 在自建实例上复用同一批场景。
 * 每个场景独立建服，真实登录、布阵和挑战，只为成长、会籍及活动前置条件准备夹具。
 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.altar.AltarService;
import com.funsgamex.mxzg.arena.ArenaService;
import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.chat.ChatChannel;
import com.funsgamex.mxzg.chat.ChatService;
import com.funsgamex.mxzg.guild.GuildService;
import com.funsgamex.mxzg.hero.GodEquipmentRepository;
import com.funsgamex.mxzg.hero.GodEquipmentRules;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.video.VideoService;
import com.funsgamex.mxzg.video.VideoSummary;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:video_contract;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=", "mxzg.gm.enabled=false"
})
@ActiveProfiles("local")
class VideoServiceTest {
    @Autowired private ApplicationContext app;

    /** 公共和个人的尾部同时移动，聊天或收藏仍能保活。 */
    @Test
    void retentionAndLastReference() {
        new Scenario(app).retention();
    }

    /** 读取和写入的角色、区服与等级检查，共用回执的冲突及事务回滚。 */
    @Test
    void authorizationAndRollback() {
        new Scenario(app).permissions();
    }

    /** 两种分享独立冷却，换装和遣散不改变历史，公会退出立即撤权。 */
    @Test
    void shareFreezesHeroAndFollowsCurrentGuild() {
        new Scenario(app).sharing();
    }

    /** 两个英雄频道和录像馆即使当前等级相同，也必须逐一独立判断。 */
    @Test
    void heroSharingFollowsTheChannelInsteadOfTheHall() {
        new Scenario(app).heroShareGates();
    }

    /** 角色 ID 仅供核对数据，玩家入口仍使用登录令牌。 */
    record Player(String id, String token, String hero) {}

    /** 由两种数据库的测试入口按需构造，所有业务均经 Spring 代理调用。 */
    static final class Scenario {
        private final ApplicationContext app;
        private final JdbcTemplate jdbc;
        private final ArenaService arena;
        private final ChatService chat;
        private final GameClock clock;
        private final TransactionTemplate tx;
        final VideoService video;
        final String server;
        final Player a;
        final Player b;

        Scenario(ApplicationContext app) {
            this.app = app;
            jdbc = app.getBean(JdbcTemplate.class);
            arena = app.getBean(ArenaService.class);
            chat = app.getBean(ChatService.class);
            clock = app.getBean(GameClock.class);
            tx = new TransactionTemplate(app.getBean(PlatformTransactionManager.class));
            video = app.getBean(VideoService.class);
            server = createServer();
            a = player(server, 18);
            b = player(server, 18);
            prepareArena(a);
        }

        private String createServer() {
            String world = "video-" + id().substring(0, 12);
            jdbc.update("INSERT INTO game_server(id,region_id,region_name,server_name,enabled) VALUES (?,?,?,?,TRUE)",
                    world, "local", "隔离测试", "录像馆");
            return world;
        }

        Player player(String world, int level) {
            var result = app.getBean(DevelopmentLoginService.class).login("video_" + id().substring(0, 12), world);
            String role = result.role().id();
            String token = "Bearer " + result.session().accessToken();
            String hero = id();
            jdbc.update("UPDATE game_role SET role_level=?,diamonds=5000 WHERE id=?", level, role);
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,10104004,100,4,0)",
                    hero, role);
            long version = jdbc.queryForObject("SELECT lineup_version FROM game_role WHERE id=?", Long.class, role);
            app.getBean(MainFormationCommandService.class).save(token, new MainFormationCommandService.Save(
                    id(), version, 1, List.of(new Lineup.Slot(2, hero))));
            return new Player(role, token, hero);
        }

        private void prepareArena(Player attacker) {
            arena.current(attacker.token());
            jdbc.update("UPDATE game_arena_progress SET robot_wins=5,settled_challenges=5,opponents='' WHERE role_id=?",
                    attacker.id());
            arena.refresh(attacker.token());
        }

        /** 新战报必须与原有竞技回放逐字段一致，返回新的公共列表入口。 */
        VideoSummary fight(Player target) {
            var result = arena.challenge(a.token(), id(), 0, target.id());
            var first = video.hall(a.token(), 1).entries().getFirst();
            assertEquals(result.replay(), video.replay(b.token(), first.entryId(), null).battleReport());
            return first;
        }

        /** 验证去重只看榜首两场，三类上限互不干扰，聊天按第 100/101 条精确回收。 */
        void retention() {
            var c = player(server, 18);
            var d = player(server, 18);
            arena.refresh(a.token());
            prepareArena(b);
            arena.buyTickets(a.token(), id(), 35);
            var first = fight(b);
            var mine = video.personal(a.token(), 1).entries().getFirst();
            var kept = video.keep(a.token(), id(), first.entryId());
            assertEquals(kept.entryId(), video.keep(a.token(), id(), mine.entryId()).entryId());
            assertEquals(1, video.personal(a.token(), 2).entries().size());

            var second = fight(c);
            var reversed = arena.challenge(b.token(), id(), 0, a.id());
            assertEquals(List.of(second, first), video.hall(a.token(), 1).entries());
            var reverseEntry = video.personal(b.token(), 1).entries().getFirst();
            assertEquals(reversed.replay(), video.replay(b.token(), reverseEntry.entryId(), null).battleReport());
            var third = fight(d);
            var fourth = fight(b);
            assertNotEquals(first.replayId(), fourth.replayId());
            assertEquals(List.of(fourth, third, second, first), video.hall(b.token(), 1).entries());

            var otherKeep = video.keep(b.token(), id(), second.entryId());
            var shared = video.shareVideo(b.token(), id(), otherKeep.entryId(), 2);
            var recent = new ArrayList<String>();
            var targets = List.of(c, d, b);
            for (int index = 0; index < 30; index++) {
                recent.addFirst(fight(targets.get(index % 3)).replayId());
            }
            var hall = video.hall(a.token(), 1).entries();
            assertEquals(recent, hall.stream().map(VideoSummary::replayId).toList());
            assertEquals(recent, video.personal(a.token(), 1).entries().stream().map(VideoSummary::replayId).toList());
            assertStored(first, true);
            assertStored(second, true);
            assertStored(third, false);
            assertStored(fourth, false);
            assertEquals(first.replayId(), video.replay(a.token(), kept.entryId(), null).summary().replayId());
            rejects("VIDEO_ENTRY_NOT_FOUND", () -> video.replay(a.token(), first.entryId(), null));
            for (var row : hall.reversed()) {
                video.keep(a.token(), id(), row.entryId());
            }
            assertEquals(recent, video.personal(a.token(), 2).entries().stream().map(VideoSummary::replayId).toList());
            assertStored(first, false);
            assertEquals(kept, video.keep(a.token(), kept.requestId(), first.entryId()));
            video.unkeep(b.token(), id(), otherKeep.entryId());
            assertStored(second, true);
            long now = clock.epochSeconds();
            try {
                for (int index = 1; index < 100; index++) {
                    clock.setEpochSeconds(now + 6L * index);
                    chat.send(c.id(), id(), "hello");
                }
                assertEquals(second.replayId(), video.replay(c.token(), null, shared.shareId()).summary().replayId());
                clock.setEpochSeconds(now + 600);
                chat.send(c.id(), id(), "end");
                rejects("SHARE_NOT_VISIBLE", () -> video.replay(c.token(), null, shared.shareId()));
                assertStored(second, false);
                long expired = Long.parseLong(shared.chatMessageId());
                var delayed = chat.read(d.id(), expired);
                assertEquals(0, delayed.readThroughId());
                assertEquals(100, delayed.unreadCount());
                var outside = player(createServer(), 18);
                rejects("CHAT_INVALID", () -> chat.read(outside.id(), expired));
                assertEquals(shared, video.shareVideo(b.token(), shared.requestId(), otherKeep.entryId(), 2));
                assertEquals(0L, jdbc.queryForObject("SELECT COUNT(*) FROM game_chat_share WHERE server_id=?",
                        Long.class, server));
            } finally {
                clock.reset();
            }
            assertEquals(reversed.replay(), video.replay(b.token(), reverseEntry.entryId(), null).battleReport());
        }

        private void assertStored(VideoSummary item, boolean expected) {
            assertEquals(expected ? 1L : 0L, jdbc.queryForObject(
                    "SELECT COUNT(*) FROM game_video_replay WHERE replay_id=?", Long.class, item.replayId()));
        }

        /** 已知入口号不能绕过角色、区服及等级检查。写操作回滚时不保留消息、引用或回执。 */
        void permissions() {
            var row = fight(b);
            String source = row.entryId();
            var own = video.personal(a.token(), 1).entries().getFirst();
            var remote = player(createServer(), 18);
            var low = player(server, 17);
            for (int type : List.of(0, 3, 4, 5, 6)) {
                rejects("VIDEO_TYPE_UNAVAILABLE", () -> video.hall(a.token(), type));
            }
            rejects("VIDEO_KIND_INVALID", () -> video.personal(a.token(), 3));
            rejects("VIDEO_ENTRY_NOT_FOUND", () -> video.replay(a.token(), row.replayId(), null));
            rejects("VIDEO_ENTRY_NOT_FOUND", () -> video.keep(remote.token(), id(), source));
            rejects("VIDEO_ENTRY_NOT_FOUND", () -> video.shareVideo(b.token(), id(), own.entryId(), 2));
            rejects("HERO_NOT_FOUND", () -> video.shareHero(b.token(), id(), a.hero(), 2));
            for (int channel : List.of(1, 5, 6, 7)) {
                rejects("SHARE_CHANNEL_INVALID", () -> video.shareVideo(a.token(), id(), source, channel));
                rejects("SHARE_CHANNEL_INVALID", () -> video.shareHero(a.token(), id(), a.hero(), channel));
            }
            rejects("SHARE_CHANNEL_UNAVAILABLE", () -> video.shareVideo(a.token(), id(), source, 3));
            rejects("SHARE_CHANNEL_UNAVAILABLE", () -> video.shareHero(a.token(), id(), a.hero(), 3));
            tx.executeWithoutResult(status -> {
                video.keep(a.token(), id(), source);
                video.shareVideo(a.token(), id(), source, 2);
                video.shareHero(a.token(), id(), a.hero(), 2);
                status.setRollbackOnly();
            });
            assertTrue(video.personal(a.token(), 2).entries().isEmpty());
            assertTrue(chat.history(b.id(), 0, 0).messages().isEmpty());
            assertEquals(0L, jdbc.queryForObject("SELECT COUNT(*) FROM game_chat_share WHERE server_id=?", Long.class, server));
            assertEquals(0L, jdbc.queryForObject("SELECT COUNT(*) FROM game_video_share_receipt WHERE role_id=?",
                    Long.class, a.id()));
            var shared = video.shareVideo(a.token(), id(), source, 2);
            var hero = video.shareHero(a.token(), id(), a.hero(), 2);
            rejects("VIDEO_SOURCE_INVALID", () -> video.replay(b.token(), source, shared.shareId()));
            rejects("VIDEO_SOURCE_INVALID", () -> video.replay(b.token(), null, null));
            rejects("SHARE_NOT_VISIBLE", () -> video.heroDetail(remote.token(), hero.shareId()));
            rejects("SHARE_NOT_VISIBLE", () -> video.replay(remote.token(), null, shared.shareId()));
            rejects("SHARE_NOT_VISIBLE", () -> video.heroDetail(b.token(), shared.shareId()));
            rejects("SHARE_NOT_VISIBLE", () -> video.replay(b.token(), null, hero.shareId()));
            rejects("IDEMPOTENCY_CONFLICT", () -> video.shareHero(a.token(), shared.requestId(), a.hero(), 2));
            rejects("IDEMPOTENCY_CONFLICT", () -> video.shareVideo(a.token(), shared.requestId(), source, 3));
            rejects("IDEMPOTENCY_CONFLICT", () -> video.shareHero(a.token(), hero.requestId(), a.hero(), 3));

            rejects("VIDEO_LOCKED", () -> video.hall(low.token(), 1));
            rejects("VIDEO_LOCKED", () -> video.personal(low.token(), 1));
            rejects("VIDEO_LOCKED", () -> video.replay(low.token(), source, null));
            rejects("VIDEO_LOCKED", () -> video.heroDetail(low.token(), hero.shareId()));
            rejects("VIDEO_LOCKED", () -> video.keep(low.token(), id(), source));
            rejects("VIDEO_LOCKED", () -> video.unkeep(low.token(), id(), id()));
            rejects("VIDEO_LOCKED", () -> video.shareVideo(low.token(), id(), source, 2));
            rejects("VIDEO_LOCKED", () -> video.shareHero(low.token(), id(), low.hero(), 2));
            var fallback = chat.history(low.id(), 0, 0).messages();
            assertEquals(2, fallback.size());
            assertTrue(fallback.stream().allMatch(item -> item.share() == null && !item.text().isBlank()));
            jdbc.update("INSERT INTO game_friend_block(role_id,target_id,created_at_seconds) VALUES (?,?,?)",
                    b.id(), a.id(), clock.epochSeconds());
            assertTrue(chat.history(b.id(), 0, 0).messages().isEmpty());
            rejects("SHARE_NOT_VISIBLE", () -> video.replay(b.token(), null, shared.shareId()));
            rejects("SHARE_NOT_VISIBLE", () -> video.heroDetail(b.token(), hero.shareId()));
            jdbc.update("DELETE FROM game_friend_block WHERE role_id=? AND target_id=?", b.id(), a.id());
            assertEquals(a.id(), video.heroDetail(b.token(), hero.shareId()).path("senderRoleId").asString());

            var kept = video.keep(a.token(), id(), source);
            rejects("VIDEO_ENTRY_NOT_FOUND", () -> video.keep(b.token(), id(), kept.entryId()));
            video.unkeep(b.token(), id(), kept.entryId());
            assertEquals(1, video.personal(a.token(), 2).entries().size());
            var removed = video.unkeep(a.token(), id(), kept.entryId());
            assertEquals(removed, video.unkeep(a.token(), removed.requestId(), kept.entryId()));
            video.unkeep(a.token(), id(), kept.entryId());
            assertTrue(video.personal(a.token(), 2).entries().isEmpty());
            jdbc.update("UPDATE game_video_replay SET replay_hash=? WHERE replay_id=?", "0".repeat(64), row.replayId());
            rejects("VIDEO_REPORT_CORRUPT", () -> video.replay(b.token(), source, null));
        }

        /** 两库共用，临时抬高单项门槛，覆盖写入、指定分享读取以及聊天补读。 */
        void heroShareGates() {
            var rules = app.getBean(ChatService.ShareAccess.class);
            var source = fight(b).entryId();
            joinGuild();
            var world = video.shareHero(a.token(), id(), a.hero(), 2);
            var guild = video.shareHero(b.token(), id(), b.hero(), 3);
            var battle = video.shareVideo(a.token(), id(), source, 2);
            var low = player(server, 17);
            rejects("VIDEO_LOCKED", () -> video.shareHero(low.token(), id(), low.hero(), 3));
            rejects("VIDEO_LOCKED", () -> video.heroDetail(low.token(), guild.shareId()));
            for (var key : List.of("worldShareLevel", "clanShareLevel", "level")) {
                assertEquals(18, ReflectionTestUtils.getField(rules, key));
            }
            try {
                clock.setEpochSeconds(Math.max(sentAt(world), sentAt(guild)) + 5);
                ReflectionTestUtils.setField(rules, "worldShareLevel", 19);
                rejects("VIDEO_LOCKED", () -> video.shareHero(a.token(), id(), a.hero(), 2));
                rejects("VIDEO_LOCKED", () -> video.heroDetail(b.token(), world.shareId()));
                assertCardVisibility(ChatChannel.WORLD, world, false);
                assertCardVisibility(ChatChannel.WORLD, battle, true);
                assertCardVisibility(ChatChannel.GUILD, guild, true);
                assertEquals(b.id(), video.heroDetail(a.token(), guild.shareId()).path("senderRoleId").asString());
                var allowedGuild = video.shareHero(a.token(), id(), a.hero(), 3);

                ReflectionTestUtils.setField(rules, "worldShareLevel", 18);
                ReflectionTestUtils.setField(rules, "clanShareLevel", 20);
                rejects("VIDEO_LOCKED", () -> video.shareHero(b.token(), id(), b.hero(), 3));
                rejects("VIDEO_LOCKED", () -> video.heroDetail(a.token(), guild.shareId()));
                assertCardVisibility(ChatChannel.WORLD, world, true);
                assertCardVisibility(ChatChannel.GUILD, guild, false);
                assertEquals(a.id(), video.heroDetail(b.token(), world.shareId()).path("senderRoleId").asString());
                video.shareHero(b.token(), id(), b.hero(), 2);

                ReflectionTestUtils.setField(rules, "clanShareLevel", 18);
                ReflectionTestUtils.setField(rules, "level", 21);
                rejects("VIDEO_LOCKED", () -> video.hall(a.token(), 1));
                assertCardVisibility(ChatChannel.WORLD, battle, false);
                assertCardVisibility(ChatChannel.WORLD, world, true);
                assertCardVisibility(ChatChannel.GUILD, guild, true);
                assertEquals(a.id(), video.heroDetail(b.token(), allowedGuild.shareId()).path("senderRoleId").asString());
                clock.setEpochSeconds(sentAt(allowedGuild) + 5);
                video.shareHero(a.token(), id(), a.hero(), 2);
            } finally {
                ReflectionTestUtils.setField(rules, "worldShareLevel", 18);
                ReflectionTestUtils.setField(rules, "clanShareLevel", 18);
                ReflectionTestUtils.setField(rules, "level", 18);
                clock.reset();
            }
        }

        /** 无权时保留原消息的文字，不能投影可点摘要。 */
        private void assertCardVisibility(ChatChannel channel, VideoService.Receipt receipt, boolean expected) {
            var message = chat.history(b.id(), channel, null, 0, 0).messages().stream()
                    .filter(item -> Long.toString(item.id()).equals(receipt.chatMessageId())).findFirst().orElseThrow();
            assertFalse(message.text().isBlank());
            assertEquals(expected, message.share() != null);
        }

        /** 真实单服聊天分别保留两张卡；同类分享跨频道也按角色共用冷却。 */
        void sharing() {
            var source = fight(b).entryId();
            var outsider = player(server, 18);
            String target = equippedHero();
            String guild = joinGuild();
            long now = clock.epochSeconds();
            try {
                clock.setEpochSeconds(now);
                var worldHero = video.shareHero(a.token(), id(), target, 2);
                var worldVideo = video.shareVideo(a.token(), id(), source, 2);
                assertEquals(worldVideo, video.shareVideo(a.token(), worldVideo.requestId(), source, 2));
                assertEquals(worldHero, video.shareHero(a.token(), worldHero.requestId(), target, 2));
                // MySQL 实际落库可能跨秒，应从各自的成功回执起算，不能从两次发送之前算。
                long heroAt = sentAt(worldHero);
                long videoAt = sentAt(worldVideo);
                clock.setEpochSeconds(heroAt + 4);
                rejects("SHARE_COOLDOWN", () -> video.shareHero(a.token(), id(), target, 3));
                clock.setEpochSeconds(heroAt + 5);
                var guildHero = video.shareHero(a.token(), id(), target, 3);
                clock.setEpochSeconds(videoAt + 9);
                rejects("SHARE_COOLDOWN", () -> video.shareVideo(a.token(), id(), source, 3));
                clock.setEpochSeconds(videoAt + 10);
                var guildVideo = video.shareVideo(a.token(), id(), source, 3);
                assertCards(ChatChannel.WORLD, worldHero, worldVideo);
                assertCards(ChatChannel.GUILD, guildHero, guildVideo);
                var replay = video.replay(b.token(), null, guildVideo.shareId());
                assertNull(replay.summary().entryId());
                assertEquals(video.replay(b.token(), source, null).battleReport(), replay.battleReport());
                assertGuildHidden(outsider, guildHero, guildVideo);
                var frozen = video.heroDetail(b.token(), guildHero.shareId());
                assertMirror(frozen, target);

                // 提升星级并脱下装备后执行真实祭坛遣散，历史不再依赖名册、穿戴或英雄行。
                jdbc.update("UPDATE game_hero SET star=7,hero_level=110 WHERE id=?", target);
                jdbc.update("UPDATE game_equipment SET equipped=FALSE WHERE hero_id=?", target);
                assertEquals(frozen, video.heroDetail(b.token(), guildHero.shareId()));
                app.getBean(AltarService.class).sacrifice(a.token(), id(), List.of(target));
                assertEquals(0L, jdbc.queryForObject("SELECT COUNT(*) FROM game_hero WHERE id=?", Long.class, target));
                assertEquals(frozen, video.heroDetail(b.token(), guildHero.shareId()));
                assertEquals(guildHero, video.shareHero(a.token(), guildHero.requestId(), target, 3));
                clock.setEpochSeconds(videoAt + 21);
                jdbc.update("UPDATE game_role SET role_level=85 WHERE id=?", b.id());
                leaveGuild(b, guild);
                assertGuildHidden(b, guildHero, guildVideo);
                rejects("SHARE_CHANNEL_UNAVAILABLE", () -> video.shareHero(b.token(), id(), b.hero(), 3));
                rejects("SHARE_CHANNEL_UNAVAILABLE", () -> video.shareVideo(b.token(), id(), source, 3));
                assertEquals(2L, chatShares(3));
                leaveGuild(a, guild);
                assertGuildHidden(a, guildHero, guildVideo);
                assertEquals(0L, chatShares(3));
                assertEquals(2L, chatShares(2));
                assertEquals(frozen.path("hero"), video.heroDetail(b.token(), worldHero.shareId()).path("hero"));
                assertEquals(replay.battleReport(), video.replay(b.token(), null, worldVideo.shareId()).battleReport());
            } finally {
                clock.reset();
            }
        }

        private long sentAt(VideoService.Receipt receipt) {
            return jdbc.queryForObject("""
                    SELECT created_at_seconds FROM game_video_share_receipt WHERE role_id=? AND request_id=?
                    """, Long.class, receipt.roleId(), receipt.requestId());
        }

        private void assertGuildHidden(Player viewer, VideoService.Receipt hero, VideoService.Receipt battle) {
            rejects("SHARE_NOT_VISIBLE", () -> video.heroDetail(viewer.token(), hero.shareId()));
            rejects("SHARE_NOT_VISIBLE", () -> video.replay(viewer.token(), null, battle.shareId()));
        }

        private void assertCards(ChatChannel channel, VideoService.Receipt first, VideoService.Receipt second) {
            var messages = chat.history(b.id(), channel, null, 0, 0).messages();
            assertEquals(2, messages.size());
            assertEquals(first.chatMessageId(), Long.toString(messages.getFirst().id()));
            assertEquals(second.chatMessageId(), Long.toString(messages.getLast().id()));
            var hero = messages.getFirst().share();
            var battle = messages.getLast().share();
            assertEquals(first.shareId(), hero.path("shareId").asString());
            assertEquals(second.shareId(), battle.path("shareId").asString());
            assertEquals("HERO", hero.path("shareType").asString());
            assertEquals("VIDEO", battle.path("shareType").asString());
            assertEquals(10105008, hero.path("templateId").asInt());
            assertEquals(6, hero.path("star").asInt());
            assertTrue(hero.path("power").asLong() > 0);
            assertEquals(a.id(), battle.path("attacker").path("roleId").asString());
            assertEquals(b.id(), battle.path("defender").path("roleId").asString());
        }

        private void assertMirror(JsonNode detail, String heroId) {
            assertEquals(a.id(), detail.path("senderRoleId").asString());
            assertEquals(b.id(), detail.path("roleId").asString());
            var hero = detail.path("hero");
            assertEquals(heroId, hero.path("id").asString());
            assertEquals(10105008, hero.path("templateId").asInt());
            assertEquals(100, hero.path("level").asInt());
            assertEquals(6, hero.path("star").asInt());
            assertEquals(3, hero.path("stage").asInt());
            assertEquals(1, hero.path("evolution").path("type").asInt());
            assertEquals(2, hero.path("evolution").path("level").asInt());
            assertTrue(hero.path("panelStats").path("power").asLong() > 0);
            for (String stat : List.of("hp", "atk", "def", "spd")) {
                assertTrue(hero.path("panelStats").path("values").path(stat).asLong() > 0, stat);
            }
            assertEquals(1001001, hero.path("equipment").path("items").path(0).path("templateId").asInt());
            assertEquals(1011001, hero.path("gems").path("items").path(0).path("templateId").asInt());
            assertEquals(150010001, hero.path("talents").path("slots").path(0).path("skillType").asInt());
            assertEquals(1040101, detail.path("godEquipment").path(0).path("templateId").asInt());
            assertEquals(908101, detail.path("artifacts").path(0).path("templateId").asInt());
            assertEquals(1, detail.path("artifactSlots").path(0).path("slot").asInt());
            assertFalse(detail.path("attributes").isEmpty());
            assertTrue(detail.path("skills").valueStream().anyMatch(skill -> skill.path("level").asInt() > 0));
        }

        /** 目标不是参战英雄，确保遣散时没有阵容占用。装备、神装、圣器分别来自现仓独立数据源。 */
        private String equippedHero() {
            String hero = id();
            jdbc.update("UPDATE game_role SET role_level=85 WHERE id=?", a.id());
            jdbc.update("""
                    INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage,evolve_type,evolve_level)
                    VALUES (?,?,10105008,100,6,3,1,2)
                    """, hero, a.id());
            jdbc.update("INSERT INTO game_equipment(id,role_id,hero_id,template_id,slot) VALUES (?,?,?,1001001,1)",
                    id(), a.id(), hero);
            jdbc.update("INSERT INTO game_hero_jewel(id,role_id,hero_id,template_id,slot) VALUES (?,?,?,1011001,1)",
                    id(), a.id(), hero);
            jdbc.update("INSERT INTO game_hero_talent(role_id,hero_id,slot,skill_type,level) VALUES (?,?,1,150010001,1)",
                    a.id(), hero);
            jdbc.update("INSERT INTO game_hero_artifact_slot(role_id,hero_id,slot) VALUES (?,?,1)", a.id(), hero);
            jdbc.update("INSERT INTO game_hero_artifact(id,role_id,hero_id,template_id,slot) VALUES (?,?,?,908101,1)",
                    id(), a.id(), hero);
            var gear = app.getBean(GodEquipmentRepository.class);
            var rules = app.getBean(GodEquipmentRules.class);
            tx.executeWithoutResult(status -> {
                var definition = rules.require(1040101);
                String instance = gear.create(a.id(), definition, rules.rollModifiers(definition, new Random(1)));
                gear.wear(a.id(), instance, hero);
            });
            return hero;
        }

        private long chatShares(int channel) {
            return jdbc.queryForObject("SELECT COUNT(*) FROM game_chat_share WHERE server_id=? AND channel=?",
                    Long.class, server, channel);
        }

        private void leaveGuild(Player member, String guild) {
            var leave = new GuildService.Command(id(), GuildService.Action.LEAVE, guild, null, null, null);
            assertNull(app.getBean(GuildService.class).change(member.id(), leave).guild());
        }

        private String joinGuild() {
            String guild = id();
            long now = clock.epochSeconds();
            jdbc.update("""
                    INSERT INTO game_guild(id,server_id,name,name_key,description,leader_role_id,created_at_seconds)
                    VALUES (?,?,'录像公会','录像公会','',?,?)
                    """, guild, server, a.id(), now);
            for (var player : List.of(a, b)) {
                jdbc.update("INSERT INTO game_guild_member(role_id,guild_id,joined_at_seconds) VALUES (?,?,?)",
                        player.id(), guild, now);
            }
            return guild;
        }
    }

    private static void rejects(String reason, Runnable call) {
        assertEquals(reason, assertThrows(ResponseStatusException.class, call::run).getReason());
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
