/**
 * 长连接鉴权接管与恢复快照：同一角色锁内读取钱包、库存实例、冒险点、主线已领及普通召唤冷却。
 * 登录首包和提交后 state.changed 共用本入口，角色、公会身份、当前战力与英雄图鉴进度均来自同次快照。
 */
package com.funsgamex.mxzg.network;

import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRules.Kind;
import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.guild.GuildService;
import com.funsgamex.mxzg.hero.*;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.inventory.TimedInventoryService;
import com.funsgamex.mxzg.role.*;
import com.funsgamex.mxzg.spirit.SpiritInventoryService;
import com.funsgamex.mxzg.tavern.TavernPointService;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.vip.VipService;
import java.util.List;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class SessionSnapshotService implements GameSocketPresence {
    /** 图鉴按模板同步历史最高星级，列表为空时表示当前角色尚无图鉴记录。 */
    public record HeroIllustrationState(List<HeroRepository.Illustration> entries) {}

    /** 角色、库存与持久版本的一致读结果；英雄名册与库存处于同一角色锁事务。 */
    public record Snapshot(RoleProfile role, List<HeroProfile> heroes, List<InventoryService.Item> inventory,
                           long revision, TimedInventoryService.State timedInventory, HeroCapacityService.State heroRoster,
                           com.funsgamex.mxzg.lineup.MainFormationStateService.State mainFormation,
                           com.funsgamex.mxzg.campaign.MainChapterService.State mainChapter,
                           com.funsgamex.mxzg.campaign.MainChapterIdleService.State mainChapterIdle,
                           SpiritInventoryService.State spiritInventory, TavernPointService.State tavernPoints,
                           HeroSummonService.State heroSummon, HeroGodEquipmentService.State godEquipment,
                           HeroArtifactService.State artifacts, VipService.State vip,
                           HeroIllustrationState heroIllustration) {}
    /** 持久会话鉴权，在角色锁内再次确认凭证。 */
    private final SessionService sessions;
    /** 唯一钱包与版本读取入口，同时提供角色行锁。 */
    private final RoleRepository roles;
    /** 唯一库存读取入口，不保存额外缓存。 */
    private final InventoryService inventory;

    /** 逐件期限库存，在同一角色事务内回收过期记录。 */
    private final TimedInventoryService timed;
    /** 独立精灵实例的唯一持久读取入口；同配置不合并、不从普通库存推断。 */
    private final SpiritInventoryService spirits;
    /** 按角色读取持久英雄实例，不在客户端生成或跨角色查询。 */
    private final HeroRepository heroes;
    /** 根据同次名册补齐角色的主队战力投影。 */
    private final HeroMainPowerService powers;

    /** 同一角色锁内读取总容量和扩容次数。 */
    private final HeroCapacityService capacity;

    /** 与新英雄和积分同版本交付的普通召唤免费时间。 */
    private final HeroSummonService heroSummons;

    /** 同一角色锁内读取神装实例、区服门槛和探宝状态。 */
    private final HeroGodEquipmentService godEquipment;
    /** 同一角色事务中的圣器独立库存和已激活格位。 */
    private final HeroArtifactService artifacts;

    /** 与名册同事务的阵型永久解锁和站位投影。 */
    private final com.funsgamex.mxzg.lineup.MainFormationStateService formations;

    /** 与角色资产同事务恢复通关与待领奖，不携带整场战报。 */
    private final com.funsgamex.mxzg.campaign.MainChapterService chapters;

    /** 新主线挂机时钟与收益配置，随同一快照恢复。 */
    private final com.funsgamex.mxzg.campaign.MainChapterIdleService idle;

    /** 独立持久冒险点，与同次已通关关卡上限组成完整只读投影。 */
    private final TavernPointService tavernPoints;

    /** 可信主线关卡规则只在快照装配处提供上限，不反向注入角色持久入口。 */
    private final com.funsgamex.mxzg.campaign.MainChapterRules chapterRules;

    /** 期限库存与主线挂机共用一次读取到的游戏时间。 */
    private final GameClock clock;
    /** 快照装配时将实际到期的佩戴框恢复为默认框。 */
    private final RoleProfileService roleProfiles;
    /** 恢复当前角色的正式公会身份，查询与成员写入共用持久数据。 */
    private final GuildService guilds;
    /** 当前 VIP 档位、真实任务进度及领取记录的唯一读取入口。 */
    private final VipService vip;
    private final ApplicationEventPublisher events;

    /** 注入各领域入口和游戏时钟，名册与角色派生战力同事务交付。 */
    public SessionSnapshotService(SessionService sessions, RoleRepository roles, InventoryService inventory,
            TimedInventoryService timed, HeroRepository heroes, HeroCapacityService capacity,
            com.funsgamex.mxzg.lineup.MainFormationStateService formations,
            com.funsgamex.mxzg.campaign.MainChapterService chapters,
            com.funsgamex.mxzg.campaign.MainChapterIdleService idle, SpiritInventoryService spirits,
            TavernPointService tavernPoints, com.funsgamex.mxzg.campaign.MainChapterRules chapterRules,
            HeroSummonService heroSummons, HeroGodEquipmentService godEquipment, HeroArtifactService artifacts, GameClock clock,
            RoleProfileService roleProfiles, GuildService guilds, VipService vip, HeroMainPowerService powers,
            ApplicationEventPublisher events) {
        this.idle = idle;
        this.chapters = chapters;
        this.sessions = sessions;
        this.roles = roles;
        this.inventory = inventory;
        this.timed = timed;
        this.spirits = spirits;
        this.heroes = heroes;
        this.powers = powers;
        this.capacity = capacity;
        this.formations = formations;
        this.tavernPoints = tavernPoints;
        this.chapterRules = chapterRules;
        this.heroSummons = heroSummons;
        this.godEquipment = godEquipment;
        this.artifacts = artifacts;
        this.clock = clock;
        this.roleProfiles = roleProfiles;
        this.guilds = guilds;
        this.vip = vip;
        this.events = events;
    }

    /** 锁内再次校验，撤销同角色其他令牌；并发接管中已失效的令牌不能复活。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    @Override
    public String claim(String token) {
        String role = sessions.requireRole(token);
        roles.lock(role);
        sessions.revokeOthers(role, token);
        return role;
    }

    /** 鉴权接管和首包事务都已结束，此时可以安排独立的角色恢复工作。 */
    @Override
    public void authenticated(String roleId, String serverId) {
        events.publishEvent(new GameSocketPresence.Authenticated(roleId, serverId));
    }

    @Override
    public void recordSession(GameSocketPresence.Session event) {
        events.publishEvent(event);
    }

    /** 同一角色锁内组装角色、名册及图鉴进度，用实际主队补齐公开战力，到期回收与名册共用同一秒和事务版本。 */
    @Transactional(isolation = Isolation.READ_COMMITTED, propagation = Propagation.REQUIRES_NEW)
    public Snapshot snapshot(String token) {
        String role = sessions.requireRole(token);
        roles.lock(role);
        sessions.requireRole(token);
        var formation = formations.refresh(role);
        long now = clock.epochSeconds();
        roleProfiles.expireDecorations(role, now);
        var timedState = timed.current(role, now);
        var spiritState = spirits.current(role);
        var chapter = chapters.current(token);
        var pointState = tavernPoints.current(role, chapterRules.tavernLimit(chapter.maxCleared()));
        // 冒险点首次懒建可能推进同一事务版本；对齐时保留里程碑集合和可信新挑战范围。
        chapter = new com.funsgamex.mxzg.campaign.MainChapterService.State(
                chapter.maxCleared(), chapter.pendingBattleId(), roles.revision(role), chapter.milestoneProgress(),
                chapter.challengeLimit(), chapter.firstRewardProgress());
        var idleState = idle.snapshot(role, chapter.maxCleared(), now);
        idleState = idle.withLineup(role, idleState, formation);
        var roster = heroes.list(role, now);
        powers.projectCurrentFromRoster(role, roster);
        var profile = roles.findById(role).orElseThrow().withGuildName(guilds.nameForRole(role));
        return new Snapshot(profile, roster, inventory.list(role),
                roles.revision(role), timedState, capacity.current(role), formation, chapter, idleState, spiritState,
                pointState, heroSummons.current(role), godEquipment.state(role), artifacts.state(role), vip.current(role),
                new HeroIllustrationState(List.copyOf(heroes.illustrations(role))));
    }

    /** 将项目快照作为不透明载荷交给连接层，区服标识单独用于推送范围。 */
    @Transactional(isolation = Isolation.READ_COMMITTED, propagation = Propagation.REQUIRES_NEW)
    @Override
    public GameSocketPresence.Snapshot readSocketSnapshot(String token) {
        Snapshot state = snapshot(token);
        return new GameSocketPresence.Snapshot(state.role().serverId(), state);
    }

    /** 将在线活动交给角色仓储持久化，并在跨区服日的第一次可信采样中记登录任务。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    @Override
    public void recordActivity(String roleId, long nowSeconds) {
        long dayStart = java.time.Instant.ofEpochSecond(nowSeconds).atZone(clock.zone())
                .toLocalDate().atStartOfDay(clock.zone()).toEpochSecond();
        if (roles.recordFirstActivityOnDay(roleId, nowSeconds, dayStart)) {
            events.publishEvent(new HeroPassFact(roleId, Kind.LOGIN, 0, 1, nowSeconds));
        } else {
            roles.recordActivity(roleId, nowSeconds);
        }
    }

}
