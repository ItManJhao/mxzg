/** 录像馆与本服分享的权威入口。读请求在一致快照内核验权限，写请求在角色锁内重放或原子提交。 */
package com.funsgamex.mxzg.video;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.chat.ChatService;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class VideoService {
    public record Hall(String roleId, int videoType, List<Integer> enabledTypes, List<VideoSummary> entries) {}
    public record Personal(String roleId, int kind, List<VideoSummary> entries) {}
    public record Replay(String roleId, VideoSummary summary, BattleReplay battleReport) {}
    public record Receipt(String roleId, String requestId, String action, String entryId, String shareId,
                          String chatMessageId) {}
    record Command(String requestId, String action, String source, int channel) {}

    private final SessionService sessions;
    private final RoleRepository roles;
    private final VideoRules rules;
    private final VideoRepository videos;
    private final VideoShareRepository shares;
    private final HeroShareSnapshot heroes;
    private final ChatService chat;
    private final GameClock clock;
    private final ObjectMapper mapper;

    VideoService(SessionService sessions, RoleRepository roles, VideoRules rules, VideoRepository videos,
                 VideoShareRepository shares, HeroShareSnapshot heroes, ChatService chat, GameClock clock,
                 ObjectMapper mapper) {
        this.sessions = sessions;
        this.roles = roles;
        this.rules = rules;
        this.videos = videos;
        this.shares = shares;
        this.heroes = heroes;
        this.chat = chat;
        this.clock = clock;
        this.mapper = mapper;
    }

    /** 返回已启用的真实来源与本服榜单。 */
    public Hall hall(String token, int videoType) {
        var role = access(sessions.requireRole(token));
        if (!VideoRules.ENABLED.contains(videoType)) {
            throw rejected("VIDEO_TYPE_UNAVAILABLE");
        }
        return new Hall(role.id(), videoType, VideoRules.ENABLED, videos.hall(role.serverId(), videoType));
    }

    /** 只允许读取本人的出战记录和收藏。 */
    public Personal personal(String token, int kind) {
        var role = access(sessions.requireRole(token));
        if (kind != VideoRules.HISTORY && kind != VideoRules.FAVORITES) {
            throw rejected("VIDEO_KIND_INVALID");
        }
        return new Personal(role.id(), kind, videos.personal(role, kind));
    }

    /** 分享凭据不能用来访问发送人的私人列表。 */
    public Replay replay(String token, String entryId, String shareId) {
        var role = access(sessions.requireRole(token));
        if ((entryId == null) == (shareId == null)) {
            throw rejected("VIDEO_SOURCE_INVALID");
        }
        var summary = entryId != null ? videos.entry(role, entryId)
                : videos.shared(role.serverId(), visible(role, shareId, "VIDEO").replayId());
        return new Replay(role.id(), summary, videos.report(summary));
    }

    /** 固定读取发送时的镜像，查看者身份仅用于授权和回包归属。 */
    public ObjectNode heroDetail(String token, String shareId) {
        var role = roles.findById(sessions.requireRole(token)).orElseThrow();
        var share = visible(role, shareId, "HERO");
        var detail = (ObjectNode) mapper.readTree(share.snapshot());
        return detail.put("roleId", role.id()).put("shareId", shareId).put("senderRoleId", share.sender());
    }

    private VideoShareRepository.Share visible(RoleProfile viewer, String shareId, String type) {
        var share = shares.find(viewer.serverId(), shareId, type);
        if ("HERO".equals(type)) {
            requireHeroShare(viewer, share.channel());
        }
        if (!chat.canViewShare(viewer, share.channel(), share.scope(), share.messageId())) {
            throw rejected("SHARE_NOT_VISIBLE");
        }
        return share;
    }

    /** 同一录像从公共和本人记录收藏时共用唯一条目。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt keep(String token, String requestId, String entryId) {
        return execute(token, new Command(requestId, "video.keep", entryId, 0));
    }

    /** 重复取消已移除条目视为成功。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt unkeep(String token, String requestId, String entryId) {
        return execute(token, new Command(requestId, "video.unkeep", entryId, 0));
    }

    /** 发布可见的录像条目，创建独立于列表生命周期的引用。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt shareVideo(String token, String requestId, String entryId, int channel) {
        return execute(token, new Command(requestId, "video.share", entryId, channel));
    }

    /** 发布当前持有的英雄实例镜像。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt shareHero(String token, String requestId, String heroId, int channel) {
        return execute(token, new Command(requestId, "hero.share", heroId, channel));
    }

    /** 先锁角色并复查会话。重试无需原条目、原会籍或原英雄仍存在，也不再发消息。 */
    private Receipt execute(String token, Command command) {
        if (!RewardReceiptPayloads.validId(command.requestId())) {
            throw rejected("VIDEO_REQUEST_INVALID");
        }
        String id = sessions.requireRole(token);
        if (command.action().equals("video.share") || command.action().equals("hero.share")) {
            shares.reserveChatServer(id);
        }
        roles.lock(id);
        if (!id.equals(sessions.requireRole(token))) {
            throw rejected("UNAUTHENTICATED");
        }
        var previous = shares.previous(id, command);
        if (previous != null) {
            return previous;
        }
        var role = command.action().equals("hero.share") ? roles.findById(id).orElseThrow() : access(id);
        long now = clock.epochSeconds();
        var receipt = switch (command.action()) {
            case "video.keep", "video.unkeep" -> favorite(role, command, now);
            case "video.share", "hero.share" -> publish(role, command, now);
            default -> throw rejected("VIDEO_REQUEST_INVALID");
        };
        shares.save(command, receipt, clock.epochSeconds());
        return receipt;
    }

    private Receipt favorite(RoleProfile role, Command command, long now) {
        videos.lock(role.serverId());
        String entry = command.source();
        if (command.action().equals("video.keep")) {
            var summary = videos.entry(role, entry);
            entry = videos.addEntry(role.id(), VideoRules.FAVORITES, summary.replayId(), now);
        } else {
            videos.removeEntry(role.id(), VideoRules.FAVORITES, entry);
        }
        return new Receipt(role.id(), command.requestId(), command.action(), entry, null, null);
    }

    /** 同一角色按分享类别跨频道限频。先锁聊天房间，再在录像锁下核验入口，失败时整笔回滚。 */
    private Receipt publish(RoleProfile role, Command command, long now) {
        int channel = command.channel();
        boolean video = command.action().equals("video.share");
        if (video) {
            ChatService.shareChannel(channel);
        } else {
            requireHeroShare(role, channel);
        }
        shares.checkCooldown(role.id(), command.action(), now, video ? 10 : 5);
        String shareId = UUID.randomUUID().toString();
        var sent = chat.publishShare(role, channel, video ? "[战报分享]" : "[英雄分享]");
        if (video) {
            videos.lock(role.serverId());
            var summary = videos.entry(role, command.source());
            shares.bind(role, channel, sent, Map.of("shareId", shareId, "shareType", "VIDEO",
                    "videoType", summary.videoType(), "attacker", summary.attacker(), "defender", summary.defender()),
                    summary.replayId(), null, sent.sentAtSeconds());
        } else {
            var frozen = heroes.freeze(role.id(), command.source());
            var hero = frozen.hero();
            shares.bind(role, channel, sent, Map.of("shareId", shareId, "shareType", "HERO",
                    "templateId", hero.templateId(), "level", hero.level(), "star", hero.star(),
                    "power", hero.panelStats().power()), null, frozen, sent.sentAtSeconds());
        }
        return new Receipt(role.id(), command.requestId(), command.action(), null, shareId, Long.toString(sent.messageId()));
    }

    /** 发送取请求频道，详情只认服务端留存的频道；会籍仍由聊天复查。 */
    private void requireHeroShare(RoleProfile role, int channel) {
        if (!rules.heroAllowed(role, ChatService.shareChannel(channel))) {
            throw rejected("VIDEO_LOCKED");
        }
    }

    private RoleProfile access(String id) {
        var role = roles.findById(id).orElseThrow();
        if (!rules.videoAllowed(role)) {
            throw rejected("VIDEO_LOCKED");
        }
        return role;
    }
}
