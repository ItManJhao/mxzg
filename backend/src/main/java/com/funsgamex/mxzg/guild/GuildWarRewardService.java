/**
 * 公会战胜负奖励。比赛提交事务冻结全会邮件及参战宝箱，后台单封投递邮件。
 * 宝箱按本会当轮编号共享，由认证角色领取，实发资产、幂等回执与公告按事务提交。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.chat.ChatChannel;
import com.funsgamex.mxzg.chat.ChatService;
import com.funsgamex.mxzg.guild.GuildWarRepository.RoundKey;
import com.funsgamex.mxzg.guild.GuildWarRewardRepository.MailKey;
import com.funsgamex.mxzg.guild.GuildWarRewardRepository.Prior;
import com.funsgamex.mxzg.guild.GuildWarRewardRepository.Receipt;
import com.funsgamex.mxzg.guild.GuildWarRewardRepository.Side;
import com.funsgamex.mxzg.guild.GuildWarRewardRepository.SideKey;
import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardFeedbackService.Notice;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class GuildWarRewardService {
    /** 原自然日零点使用项目约定的上海时区。 */
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");

    /** 战斗侧只在真实赛果确定时发出，名单为所有已正式提交阵容的角色。 */
    record SettledSide(RoundKey key, String guildId, String opponentGuildId, boolean won,
                       long settledAtSeconds, List<String> participantIds) {
        /** 固化比赛结束时传来的名单，防止后续阵容或成员变更影响收件人。 */
        SettledSide {
            participantIds = List.copyOf(participantIds);
        }
    }

    /** 已选宝箱的公开明细，位置从 1 开始，角色名为开箱当时的资料。 */
    public record ChestClaim(int position, String roleId, String nickname, int itemId, long quantity) {}

    /** 当前查看者的宝箱资格和全会已领箱位；未结算或过期时轮次、时间和结果都为 0。 */
    public record ChestState(String guildId, long roundStartSeconds, long expiresAtSeconds, int outcome,
                             int boxCount, boolean eligible, boolean claimed, List<ChestClaim> claims) {
        /** 固化本次权威列表，回执与其他成员读同一已提交记录。 */
        public ChestState {
            claims = List.copyOf(claims);
        }
    }

    /** 本次选中的实际物品与当前视图，重复提交仅恢复原开奖记录和发奖明细。 */
    public record ChestReceipt(String requestId, String roleId, ChestClaim claim, ChestState state, Notice notice) {}

    /** 使用已鉴权角色核对旧公会开放条件。 */
    private final GuildService guildAccess;
    /** 权威会籍和当前成员列表，结算事件读取一次后冻结。 */
    private final GuildRepository guilds;
    /** 用配对记录核对真实双方及区服，轮空不会生成胜负奖励。 */
    private final GuildWarRepository wars;
    /** 奖励窗口、收件记录、宝箱及幂等回执。 */
    private final GuildWarRewardRepository rewards;
    /** 项目游戏时钟，判断实际截止而不是采信请求时间。 */
    private final GameClock clock;
    /** 实际奖励规则、原邮件与获胜公告文案。 */
    private final GuildWarRewardRules rules;
    /** 角色修改与资产领取共用的持久操作锁。 */
    private final RoleRepository roles;
    /** 遵循全项目既有物品发放和资产同步。 */
    private final RewardGrantService grants;
    /** 通过通用反馈登记真实到账，箱位揭晓由公会战弹窗处理。 */
    private final RewardFeedbackService feedback;
    /** 保留冻结附件和实际回执的序列化及校验。 */
    private final RewardReceiptPayloads payloads;
    /** 使用真实信箱投递，邮箱满可单独重试。 */
    private final MailService mail;
    /** 获胜通知由公会频道与原公告编号共同确定范围。 */
    private final ChatService chat;
    /** 提交后通知当前会内角色刷新公会战状态。 */
    private final ApplicationEventPublisher events;

    /** 装配实际公会、账号、发奖、信箱与聊天服务，玩家入口只走统一认证协议。 */
    GuildWarRewardService(GuildService guildAccess, GuildRepository guilds, GuildWarRepository wars,
                          GuildWarRewardRepository rewards, GameClock clock, GuildWarRewardRules rules,
                          RoleRepository roles, RewardGrantService grants, RewardFeedbackService feedback,
                          RewardReceiptPayloads payloads, MailService mail, ChatService chat,
                          ApplicationEventPublisher events) {
        this.guildAccess = guildAccess;
        this.guilds = guilds;
        this.wars = wars;
        this.rewards = rewards;
        this.clock = clock;
        this.rules = rules;
        this.roles = roles;
        this.grants = grants;
        this.feedback = feedback;
        this.payloads = payloads;
        this.mail = mail;
        this.chat = chat;
        this.events = events;
    }

    /** 在比赛事务内一次性冻结收件人与开奖结果，重试不重复追加邮件或公告。 */
    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void capture(SettledSide result) {
        var key = new SideKey(result.key(), result.guildId());
        var entry = wars.entry(result.key(), result.guildId());
        if (entry == null || !"MATCHED".equals(entry.status()) || !result.opponentGuildId().equals(entry.opponentId())) {
            throw new IllegalStateException("公会战仅为有效配对结算奖励");
        }
        int outcome = result.won() ? GuildWarRewardRules.WIN : GuildWarRewardRules.LOSE;
        var old = rewards.side(key);
        if (old != null) {
            if (old.outcome() != outcome || old.boxCount() != result.participantIds().size()) {
                throw new IllegalStateException("公会战同轮已冻结结果与后续事件不一致");
            }
            return;
        }
        var members = Set.copyOf(guilds.memberIds(result.guildId()));
        var enrolled = Set.copyOf(result.participantIds());
        if (enrolled.size() != result.participantIds().size()) {
            throw new IllegalStateException("公会战正式参战名单出现重复角色");
        }
        var tier = rules.outcome(outcome);
        var items = payloads.freeze(tier.rewards());
        long expiresAt = Instant.ofEpochSecond(result.settledAtSeconds()).atZone(ZONE)
                .toLocalDate().plusDays(1).atStartOfDay(ZONE).toEpochSecond();
        rewards.insertSide(new Side(key, outcome, result.settledAtSeconds(), expiresAt, enrolled.size(),
            tier.title(), tier.content(), items.json(), items.hash()), members, enrolled);
        if (!members.isEmpty()) {
            if (result.won()) {
                chat.publishNotice(entry.guild().serverId(), ChatChannel.GUILD, result.guildId(), rules.winNotice, rules.noticeId);
            }
            events.publishEvent(new GuildChanged(members));
        }
    }

    /** 只读读取当前公会的共享宝箱。guildId 为空时使用鉴权角色自己的会籍。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public ChestState chests(String roleId, String guildId) {
        guildAccess.requireAccess(roleId);
        var membership = requireGuild(roleId, guildId);
        return state(roleId, membership.id());
    }

    /** 串行确认成员资格、箱位、剩余时间与幂等键，中奖及资产提交失败会共同回滚。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ChestReceipt claim(String roleId, String requestId, String guildId, long roundStartSeconds, int position) {
        if (!RewardReceiptPayloads.validId(requestId) || !RewardReceiptPayloads.validId(guildId)
                || roundStartSeconds <= 0 || position < 1) {
            throw GuildService.invalid("GUILD_WAR_CHEST_REQUEST_INVALID");
        }
        roles.lock(roleId);
        var actor = guildAccess.requireAccess(roleId);
        var previous = rewards.previous(roleId, requestId);
        if (previous != null) {
            return replay(roleId, requestId, guildId, roundStartSeconds, position, previous);
        }
        requireGuild(roleId, guildId);
        var current = rewards.current(guildId, clock.epochSeconds());
        if (current == null || current.key().round().startAt() != roundStartSeconds) {
            throw reject("GUILD_WAR_CHEST_EXPIRED");
        }
        var side = rewards.lock(current.key());
        long now = clock.epochSeconds();
        if (side == null || now >= side.expiresAt()) {
            throw reject("GUILD_WAR_CHEST_EXPIRED");
        }
        var state = state(roleId, guildId, side);
        if (position > state.boxCount()) {
            throw reject("GUILD_WAR_CHEST_POSITION_INVALID");
        }
        if (!state.eligible()) {
            throw reject("GUILD_WAR_CHEST_NOT_ELIGIBLE");
        }
        if (state.claimed()) {
            throw reject("GUILD_WAR_CHEST_ALREADY_CLAIMED");
        }
        if (state.claims().stream().anyMatch(claim -> claim.position() == position)) {
            throw reject("GUILD_WAR_CHEST_OCCUPIED");
        }
        var random = ThreadLocalRandom.current();
        var selected = rules.outcome(state.outcome()).roll(random);
        var actual = grants.grant(roleId, List.of(selected), new RewardGrantService.Context(now, 0), random);
        var claim = new ChestClaim(position, roleId, actor.nickname(), selected.itemId(), selected.quantity());
        var notice = feedback.publish(UUID.randomUUID().toString(), roleId, roles.revision(roleId),
            RewardFeedbackService.Mode.SILENT, actual, requestId);
        var frozen = payloads.freeze(notice);
        rewards.insertClaim(side.key(), requestId, new Receipt(claim, frozen.json(), frozen.hash()));
        events.publishEvent(new GuildChanged(Set.copyOf(guilds.memberIds(guildId))));
        return new ChestReceipt(requestId, roleId, claim, state(roleId, guildId, side), notice);
    }

    /** 同角色同编号只恢复历史发奖。退会或窗口过期时不暴露其他人的历史箱位。 */
    private ChestReceipt replay(String roleId, String requestId, String guildId, long roundStart, int position,
                                Prior previous) {
        var receipt = previous.receipt();
        if (!previous.guildId().equals(guildId) || previous.roundStart() != roundStart || receipt.claim().position() != position) {
            throw reject("GUILD_WAR_CHEST_REQUEST_CONFLICT");
        }
        var notice = payloads.read(receipt.noticeJson(), receipt.noticeHash(), Notice.class);
        if (!roleId.equals(notice.roleId()) || !requestId.equals(notice.requestId())) {
            throw new IllegalStateException("公会战宝箱实际回执归属不一致");
        }
        var member = guilds.memberGuild(roleId);
        var current = member != null && guildId.equals(member.id()) ? state(roleId, guildId) : state(roleId, guildId, null);
        return new ChestReceipt(requestId, roleId, receipt.claim(), current, notice);
    }

    /** 无会籍或申请的会籍与当前角色不一致时阻止读取名单和领奖。 */
    private GuildRepository.Guild requireGuild(String roleId, String guildId) {
        var member = guilds.memberGuild(roleId);
        if (member == null || guildId != null && !guildId.equals(member.id())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "GUILD_NOT_MEMBER");
        }
        return member;
    }

    /** 只显示未到期比赛结果，客户端可用空窗区分休赛、轮空或尚未结算。 */
    private ChestState state(String roleId, String guildId) {
        return state(roleId, guildId, rewards.current(guildId, clock.epochSeconds()));
    }

    /** 以结果快照读取当前资格和已选位置。已领玩家仍属于原参战名单。 */
    private ChestState state(String roleId, String guildId, Side side) {
        if (side == null) {
            return new ChestState(guildId, 0, 0, 0, 0, false, false, List.of());
        }
        var claims = rewards.claims(side.key());
        return new ChestState(guildId, side.key().round().startAt(), side.expiresAt(), side.outcome(), side.boxCount(),
            rewards.eligible(side.key(), roleId), claims.stream().anyMatch(claim -> roleId.equals(claim.roleId())), claims);
    }

    /** 调度先持久筛选到时的邮件，再逐名角色进入单独事务。 */
    List<MailKey> pending(long now, int limit) {
        return rewards.pending(now, limit);
    }

    /** 先锁角色，再锁收件记录。真实投递与标记同事务提交，使用原冻结附件。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    void deliver(MailKey key, long now) {
        roles.lock(key.roleId());
        if (!rewards.lockPending(key, now)) {
            return;
        }
        var side = rewards.side(key.side());
        var items = List.of(payloads.read(side.itemsJson(), side.itemsHash(), Reward[].class));
        String mailId = mail.deliver(key.roleId(), side.title(), side.content(), items);
        rewards.markDelivered(key, mailId);
    }

    /** 已发邮件不重新排队，单个满信箱不会阻塞其它公会成员的奖励。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    void delay(MailKey key, long retryAt) {
        rewards.delay(key, retryAt);
    }

    /** 箱位、轮次、领取状态的有效业务冲突，不修改数据。 */
    private static ResponseStatusException reject(String code) {
        return new ResponseStatusException(HttpStatus.CONFLICT, code);
    }
}
