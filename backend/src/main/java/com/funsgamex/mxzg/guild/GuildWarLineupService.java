/**
 * 公会战三路布阵。备战成员保存和调整自己的队伍，调整时段由本会管理者安排已提交队伍。
 * 队伍信息、战斗快照、路线版本和请求回执由同一事务冻结，祭坛消费会清理可编辑的预设。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.hero.HeroBattleDragon;

import com.funsgamex.mxzg.guild.GuildRepository.Guild;
import com.funsgamex.mxzg.hero.HeroOccupancy;
import com.funsgamex.mxzg.guild.GuildWarRepository.RoundKey;
import com.funsgamex.mxzg.guild.GuildWarRules.Stage;
import com.funsgamex.mxzg.goddess.GoddessService;
import com.funsgamex.mxzg.goddess.GoddessService.BattleGoddess;
import com.funsgamex.mxzg.hero.HeroBattleAttributeUtils;
import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Unit;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.hero.HeroPowerRules;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.lineup.Lineup.Slot;
import com.funsgamex.mxzg.lineup.MainFormationRules;
import com.funsgamex.mxzg.lineup.MainFormationStateService;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.server.ServerCatalog;
import com.funsgamex.mxzg.time.GameClock;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@Service
public class GuildWarLineupService implements HeroOccupancy.PersistentLineup {
    /** 公会战阵容类型 6 在原 battleformation 中的上阵等级。 */
    private static final int MINIMUM_HERO_LEVEL = 80;
    /** 原阵型的第九格为永久解锁的本方助战位。 */
    private static final int LAST_POSITION = 9;
    /** 原规则左、中、右战路用序号一至三。 */
    private static final int LAST_ROAD = 3;
    /** 可交付给客户端的最大精确 JS 整数。 */
    private static final long MAX_REVISION = 9_007_199_254_740_991L;

    /** 仅当前公会可见的队伍摘要，代表英雄为起始站位最靠前的已提交英雄。 */
    public record RoadMember(String roleId, String nickname, int level, int avatarId, int frameId,
                             int road, int sort, long power, int templateId, int heroLevel, int star) {}

    /** 本方三路与个人编辑器输入，ownRoad 为零时表示本轮未保存队伍。 */
    public record Lineup(long revision, boolean canSave, boolean canAdjustOthers, int minHeroLevel,
                         int ownRoad, int formationId, List<Slot> slots, List<RoadMember> members,
                         List<Integer> openPositions, int goddessId) {
        /** 防止页面或其他查询在返回前改变同一版布阵数据。 */
        public Lineup {
            slots = List.copyOf(slots);
            members = List.copyOf(members);
            openPositions = List.copyOf(openPositions);
        }
    }

    /** 公共确认信息将请求绑定到本次打开的公会、活动日与路线版本。 */
    private record Scope(String guildId, long roundStartSeconds, long expectedRevision) {}

    /** 保存请求规范化为固定站位顺序，参与回执摘要。 */
    private record SaveCommand(Scope scope, int road, int formationId, List<Slot> slots) {}

    /** 带女神的命令按原有回执方式计算摘要，零值仍沿用旧命令形状。 */
    private record SaveWithGoddess(Scope scope, int road, int formationId, List<Slot> slots, int goddessId) {}

    /** 调整请求摘要含目标队伍与一基位置，不能重放成另一种操作。 */
    private record AdjustCommand(Scope scope, String targetRoleId, int road, int sort) {}

    /** 保存本轮英雄、女神和圣龙，旧版缺少的独立单位保持为空。 */
    private record FrozenBattle(int schemaVersion, String units, BattleGoddess goddess, HeroBattleDragon dragon) {}

    /** 玩家再次编辑使用的英雄站位和女神；旧版只保存站位数组。 */
    private record PresetFormation(List<Slot> slots, int goddessId) {}

    /** 已通过摘要校验的报名快照，续战不查询角色当前阵容。 */
    record BattleFormation(List<Unit> units, BattleGoddess goddess, HeroBattleDragon dragon) {}

    /** 获取角色、公会和对阵锁之后的有效变更范围。 */
    private record Access(RoleProfile actor, Guild guild, RoundKey key, long revision, Stage stage, long eligibleAt) {}

    /** 公会玩法开启要求，从认证角色取得区服。 */
    private final GuildService guildAccess;
    private final HeroOccupancy occupancy;
    /** 公会、会籍及副会长身份从同一事务内的权威数据读取。 */
    private final GuildRepository guilds;
    /** 对阵匹配已冻结的参与资格与各区服开服时间。 */
    private final GuildWarRepository wars;
    /** 三路及回执的持久化入口。 */
    private final GuildWarLineupRepository lineups;
    /** 活动按本服务数据库承载的区组划分。 */
    private final ServerCatalog servers;
    /** 写入前重新读取服务端时间，防止锁等待、计算跨过阶段边界。 */
    private final GameClock clock;
    /** 使用同一角色行锁与会籍、英雄和道具操作串行。 */
    private final RoleRepository roles;
    /** 从角色持久解锁状态取得独立玩法可用阵型及开启位置。 */
    private final MainFormationStateService formationState;
    /** 与现存布阵共用非法站位、重复模板和英雄所有权规则。 */
    private final MainFormationRules formations;
    /** 保存时以目前实际拥有的名册校验英雄来源和等级。 */
    private final HeroRepository heroes;
    /** 像其他玩法一样从权威角色和装备、天赋、神位与科技组装战斗属性。 */
    private final HeroBattleInputService battleInput;
    /** 复用已接入真人守军的阵营单位序列化，保留技能、布局和初始属性。 */
    private final HeroLineupBattleService battles;
    /** 只在报名角色锁内获取女神的被动属性和冻结参战数据。 */
    private final GoddessService goddesses;
    /** 复用同源原始属性评分，报名战力包含已生效的女神属性。 */
    private final HeroPowerRules powers;
    /** 复用带校验摘要的持久回执格式，写入前校验 JSON。 */
    private final RewardReceiptPayloads payloads;
    /** 个人编辑站位与战斗单位使用应用统一持久序列化。 */
    private final ObjectMapper mapper;
    /** 入库成功后通知本会角色重新读取。 */
    private final ApplicationEventPublisher events;

    /** 组装实际会籍、配置和战斗快照服务，不维护进程内的布阵副本。 */
    GuildWarLineupService(GuildService guildAccess, GuildRepository guilds, GuildWarRepository wars,
                          GuildWarLineupRepository lineups, ServerCatalog servers, GameClock clock,
                          RoleRepository roles, MainFormationStateService formationState, MainFormationRules formations,
                          HeroRepository heroes, HeroBattleInputService battleInput, HeroLineupBattleService battles,
                          GoddessService goddesses, HeroPowerRules powers, RewardReceiptPayloads payloads,
                          ObjectMapper mapper, ApplicationEventPublisher events, HeroOccupancy occupancy) {
        this.guildAccess = guildAccess;
        this.occupancy = occupancy;
        this.guilds = guilds;
        this.wars = wars;
        this.lineups = lineups;
        this.servers = servers;
        this.clock = clock;
        this.roles = roles;
        this.formationState = formationState;
        this.formations = formations;
        this.heroes = heroes;
        this.battleInput = battleInput;
        this.battles = battles;
        this.goddesses = goddesses;
        this.powers = powers;
        this.payloads = payloads;
        this.mapper = mapper;
        this.events = events;
    }

    /** 与对阵共用同一只读快照，仅匹配成功时由公会战状态调用。 */
    Lineup view(String roleId, Guild guild, RoundKey key, Stage stage, boolean eligibleMember) {
        long revision = lineups.entry(key, guild.id(), false).revision();
        var members = lineups.members(key, guild.id());
        var own = findMember(members, roleId);
        var preset = lineups.preset(roleId, key.startAt());
        int formationId = preset == null ? 1 : preset.formationId();
        var formation = preset == null ? new PresetFormation(List.of(), 0) : readPreset(preset.slotsJson());
        boolean canAdjustOthers = stage == Stage.ADJUST && manager(guild, roleId);
        var positions = formationState.current(roleId).options().stream()
                .filter(option -> option.formationId() == formationId).findFirst().orElseThrow().openPositions();
        return new Lineup(revision, stage == Stage.PREPARE && eligibleMember, canAdjustOthers, MINIMUM_HERO_LEVEL,
                own == null ? 0 : own.road(), formationId, formation.slots(), members, positions, formation.goddessId());
    }

    /** 与下一次编辑复用同一份最近预设，不追溯过往报名及冻结战斗输入。 */
    public boolean usesHero(String roleId, String heroId, long nowSeconds) {
        return usesAnyHero(roleId, Set.of(heroId), nowSeconds);
    }

    /** 批量消耗校验共用同一份有效进度，不按材料数量重复读取冻结战报。 */
    @Override
    public boolean usesAnyHero(String roleId, Set<String> heroIds, long nowSeconds) {
        var preset = lineups.preset(roleId, nowSeconds);
        return preset != null && readPreset(preset.slotsJson()).slots().stream()
                .anyMatch(slot -> heroIds.contains(slot.heroId()));
    }

    /** 祭坛持有角色锁，清理可编辑预设，保留已提交的战斗快照、报名与路线。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void removeAltarHeroes(String roleId, Set<String> heroIds) {
        for (var saved : lineups.savedPresets(roleId)) {
            var before = readPreset(saved.slotsJson());
            var remaining = before.slots().stream().filter(slot -> !heroIds.contains(slot.heroId())).toList();
            if (remaining.size() != before.slots().size()) {
                lineups.savePreset(roleId, saved, mapper.writeValueAsString(new PresetFormation(
                        remaining, before.goddessId())));
            }
        }
    }

    /** 同时兼容原站位数组及新版含女神的预设，读取时不修改上次报名。 */
    private PresetFormation readPreset(String json) {
        if (mapper.readTree(json).isArray()) {
            return new PresetFormation(List.of(mapper.readValue(json, Slot[].class)), 0);
        }
        return mapper.readValue(json, PresetFormation.class);
    }

    /** 验证原冻结快照，开战时复用当时的英雄、女神和培养结果。 */
    BattleFormation battleFormation(String json, String hash) {
        var frozen = payloads.read(json, hash, FrozenBattle.class);
        if (frozen.schemaVersion() != 1) {
            throw new IllegalStateException("公会战阵容存档版本无效");
        }
        return new BattleFormation(List.of(mapper.readValue(frozen.units(), Unit[].class)), frozen.goddess(), frozen.dragon());
    }

    /** 仅读取摘要首位英雄的调用沿用同一份签名快照。 */
    List<Unit> battleUnits(String json, String hash) {
        return battleFormation(json, hash).units();
    }

    /** 旧调用不选女神，继续使用原有请求编号与快照语义。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public long saveFormation(String roleId, String requestId, String guildId, long roundStartSeconds,
                              long expectedRevision, int road, int formationId, List<Slot> slots) {
        return saveFormation(roleId, requestId, guildId, roundStartSeconds, expectedRevision, road, formationId, slots, 0);
    }

    /** 备战阶段冻结英雄及实际已解锁的女神。原路重编保留路序，换路时追加。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public long saveFormation(String roleId, String requestId, String guildId, long roundStartSeconds,
                              long expectedRevision, int road, int formationId, List<Slot> slots, int goddessId) {
        var scope = scope(requestId, guildId, roundStartSeconds, expectedRevision);
        if (road < 1 || road > LAST_ROAD || formationId < 1 || slots == null || slots.isEmpty()
                || slots.size() > LAST_POSITION || slots.stream().anyMatch(GuildWarLineupService::invalidSlot)) {
            throw failure(HttpStatus.BAD_REQUEST, "GUILD_WAR_FORMATION_INVALID");
        }
        var ordered = slots.stream().sorted(Comparator.comparingInt(Slot::position)).toList();
        var command = goddessId == 0 ? new SaveCommand(scope, road, formationId, ordered)
                : new SaveWithGoddess(scope, road, formationId, ordered, goddessId);
        String commandHash = payloads.freeze(command).hash();
        roles.lock(roleId);
        var receipt = existingReceipt(roleId, requestId, commandHash);
        if (receipt != null) {
            return receipt;
        }
        var access = access(roleId, scope);
        if (access.stage() != Stage.PREPARE) {
            throw conflict("GUILD_WAR_PHASE");
        }
        requireEligible(access);
        occupancy.requireFormationAvailable(roleId, ordered);
        validateFormation(roleId, formationId, ordered);
        var selected = goddesses.battleEntry(roleId, goddessId);
        var input = withTeamAttributes(battleInput.forFormation(roleId, access.revision() + 1, formationId, ordered),
                selected.attributes());
        var snapshot = payloads.freeze(new FrozenBattle(1,
                mapper.writeValueAsString(battles.freezeGuildWarFormation(input)), selected.goddess(), input.dragon()));
        var members = lineups.members(access.key(), guildId);
        var existing = findMember(members, roleId);
        int sort = existing != null && existing.road() == road ? existing.sort()
                : (int) members.stream().filter(member -> member.road() == road).count() + 1;
        var actor = access.actor();
        var first = input.units().getFirst().hero();
        long power = powers.dragonPower(input.dragon()) + input.units().stream().mapToLong(unit -> selected.attributes().isEmpty()
                ? unit.hero().panelStats().power()
                : powers.score(withAttributes(unit.hero().panelStats().rawAttributes(), selected.attributes()))).sum();
        var member = new RoadMember(roleId, actor.nickname(), actor.level(), actor.basics().headId(),
                actor.basics().borderId(), road, sort, power, first.templateId(), first.level(), first.star());
        requireSameStage(access);
        if (existing != null && existing.road() != road) {
            placeRoad(access, existing.road(), othersOnRoad(members, existing.road(), roleId));
        }
        var preset = goddessId == 0 ? ordered : new PresetFormation(ordered, goddessId);
        lineups.save(access.key(), guildId, member, formationId, mapper.writeValueAsString(preset), snapshot);
        return finish(access, requestId, commandHash);
    }

    /** 在报名角色锁内替换默认女神被动，重新计算真实入场生命和攻击。 */
    private static HeroBattleInputService.Input withTeamAttributes(HeroBattleInputService.Input input,
                                                                    Map<Integer, Long> attributes) {
        if (attributes.isEmpty()) {
            return input;
        }
        var units = input.units().stream().map(unit -> {
            var combined = withAttributes(unit.attributes(), attributes);
            return new HeroBattleInputService.Unit(unit.position(), unit.hero(), combined, unit.skills(),
                    HeroBattleAttributeUtils.opening(combined), unit.skillSchedule(), unit.element());
        }).toList();
        return new HeroBattleInputService.Input(input.assetRevision(), input.lineupVersion(), input.formationId(),
                units, input.pending(), input.dragon(), input.goddess());
    }

    /** 面板评分和战斗共用被动差额，恰好抵消时移除该项，扣减超过已有值时拒绝冻结。 */
    private static Map<Integer, Long> withAttributes(Map<Integer, Long> source, Map<Integer, Long> delta) {
        var combined = new HashMap<>(source);
        delta.forEach((id, value) -> {
            long amount = Math.addExact(combined.getOrDefault(id, 0L), value);
            if (amount < 0) {
                throw new IllegalStateException("公会战女神被动替换后属性为负：" + id);
            }
            if (amount == 0) {
                combined.remove(id);
            } else {
                combined.put(id, amount);
            }
        });
        return combined;
    }

    /** 备战阶段可移动自己，调整阶段会长或副会长可移动任何本会已提交队伍。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public long adjust(String roleId, String requestId, String guildId, long roundStartSeconds,
                       long expectedRevision, String targetRoleId, int road, int sort) {
        var scope = scope(requestId, guildId, roundStartSeconds, expectedRevision);
        if (!RewardReceiptPayloads.validId(targetRoleId) || road < 1 || road > LAST_ROAD || sort < 1) {
            throw failure(HttpStatus.BAD_REQUEST, "GUILD_WAR_ORDER_INVALID");
        }
        String commandHash = payloads.freeze(new AdjustCommand(scope, targetRoleId, road, sort)).hash();
        roles.lock(roleId);
        var receipt = existingReceipt(roleId, requestId, commandHash);
        if (receipt != null) {
            return receipt;
        }
        var access = access(roleId, scope);
        requireAdjustment(access, targetRoleId);
        var members = lineups.members(access.key(), guildId);
        var target = findMember(members, targetRoleId);
        if (target == null) {
            throw conflict("GUILD_WAR_TEAM_NOT_FOUND");
        }
        var destination = new ArrayList<>(othersOnRoad(members, road, targetRoleId));
        int index = Math.min(sort - 1, destination.size());
        if (target.road() == road && target.sort() == index + 1) {
            throw conflict("GUILD_WAR_ORDER_UNCHANGED");
        }
        destination.add(index, target);
        requireSameStage(access);
        if (target.road() != road) {
            placeRoad(access, target.road(), othersOnRoad(members, target.road(), targetRoleId));
        }
        placeRoad(access, road, destination);
        return finish(access, requestId, commandHash);
    }

    /** 验证公共确认信息，以精确的当前活动日和版本范围参与回执。 */
    private static Scope scope(String requestId, String guildId, long roundStartSeconds, long expectedRevision) {
        if (!RewardReceiptPayloads.validId(requestId) || !RewardReceiptPayloads.validId(guildId)
                || roundStartSeconds <= 0 || roundStartSeconds > MAX_REVISION
                || expectedRevision < 0 || expectedRevision >= MAX_REVISION) {
            throw failure(HttpStatus.BAD_REQUEST, "GUILD_WAR_REQUEST_INVALID");
        }
        return new Scope(guildId, roundStartSeconds, expectedRevision);
    }

    /** 在读取历史回执前确认格式；旧成功版本可以在阶段切换后安全重返。 */
    private Long existingReceipt(String roleId, String requestId, String commandHash) {
        var previous = lineups.receipt(roleId, requestId);
        if (previous == null) {
            return null;
        }
        if (!previous.commandHash().equals(commandHash)) {
            throw conflict("GUILD_WAR_REQUEST_CONFLICT");
        }
        return previous.revision();
    }

    /** 锁当前公会和本方对阵后检查阶段与版本，避免竞争者基于同一队列保存。 */
    private Access access(String roleId, Scope scope) {
        var actor = guildAccess.requireAccess(roleId);
        var currentGuild = guilds.memberGuild(roleId);
        if (currentGuild == null || !currentGuild.id().equals(scope.guildId())) {
            throw conflict("GUILD_WAR_ROUND_CHANGED");
        }
        var guild = guilds.lockGuild(actor.serverId(), currentGuild.id());
        if (guild == null) {
            throw conflict("GUILD_WAR_ROUND_CHANGED");
        }
        var server = servers.list().stream().filter(candidate -> candidate.enabled()
                && candidate.id().equals(actor.serverId())).findFirst().orElse(null);
        if (server == null) {
            throw conflict("GUILD_WAR_ROUND_CHANGED");
        }
        long eligibleAt = GuildWarRules.eligibleAt(wars.openedAt(server.id()), clock.zone());
        var key = new RoundKey(server.regionId(), scope.roundStartSeconds());
        var entry = lineups.entry(key, guild.id(), true);
        var window = GuildWarRules.window(clock.epochSeconds(), eligibleAt, clock.zone());
        if (window.roundStart() != key.startAt() || entry == null || !"MATCHED".equals(entry.status())) {
            throw conflict("GUILD_WAR_ROUND_CHANGED");
        }
        if (entry.revision() != scope.expectedRevision()) {
            throw conflict("GUILD_WAR_LINEUP_CHANGED");
        }
        return new Access(actor, guild, key, entry.revision(), window.stage(), eligibleAt);
    }

    /** 当前会籍之外，备战出战须属于本轮匹配冻结时的参赛名单。 */
    private void requireEligible(Access access) {
        if (!wars.memberEligible(access.key(), access.guild().id(), access.actor().id())) {
            throw failure(HttpStatus.FORBIDDEN, "GUILD_WAR_NOT_ELIGIBLE");
        }
    }

    /** 根据实际阶段和管理权限拒绝跨角色及过期调整。 */
    private void requireAdjustment(Access access, String targetRoleId) {
        if (access.stage() == Stage.PREPARE) {
            requireEligible(access);
            if (!access.actor().id().equals(targetRoleId)) {
                throw failure(HttpStatus.FORBIDDEN, "GUILD_WAR_ADJUST_FORBIDDEN");
            }
        } else if (access.stage() == Stage.ADJUST) {
            if (!manager(access.guild(), access.actor().id())) {
                throw failure(HttpStatus.FORBIDDEN, "GUILD_WAR_ADJUST_FORBIDDEN");
            }
        } else {
            throw conflict("GUILD_WAR_PHASE");
        }
    }

    /** 读取当前会长或副会长，数据以会籍事务为准。 */
    private boolean manager(Guild guild, String roleId) {
        return guild.leaderId().equals(roleId) || guilds.isDeputy(guild.id(), roleId);
    }

    /** 拒绝验证或冻结战斗输入过程中已超越原写入阶段的请求。 */
    private void requireSameStage(Access access) {
        var window = GuildWarRules.window(clock.epochSeconds(), access.eligibleAt(), clock.zone());
        if (window.roundStart() != access.key().startAt() || window.stage() != access.stage()) {
            throw conflict("GUILD_WAR_PHASE");
        }
    }

    /** 验证本人拥有的英雄、等级、阵型和永久助战解锁。 */
    private void validateFormation(String roleId, int formationId, List<Slot> slots) {
        var current = formationState.current(roleId);
        var unlocks = new MainFormationRules.Unlocks(Set.copyOf(current.unlockedIds()), current.assistanceUnlocked());
        var owned = heroes.list(roleId).stream().map(hero -> new MainFormationRules.Hero(hero.id(), hero.templateId(),
                hero.level(), hero.star())).toList();
        List<Slot> accepted;
        try {
            accepted = formations.normalize(formationId, unlocks, owned, slots);
        } catch (IllegalArgumentException failure) {
            throw failure(HttpStatus.BAD_REQUEST, "GUILD_WAR_FORMATION_INVALID");
        }
        if (!accepted.equals(slots)) {
            throw failure(HttpStatus.BAD_REQUEST, "GUILD_WAR_FORMATION_INVALID");
        }
        var selected = accepted.stream().map(Slot::heroId).collect(Collectors.toSet());
        if (owned.stream().anyMatch(hero -> selected.contains(hero.id()) && hero.level() < MINIMUM_HERO_LEVEL)) {
            throw conflict("GUILD_WAR_HERO_LEVEL");
        }
    }

    /** 检查客户端站位和身份输入；第九格资格稍后从角色存档核对。 */
    private static boolean invalidSlot(Slot slot) {
        return slot == null || slot.position() == null || slot.position() < 1 || slot.position() > LAST_POSITION
                || !RewardReceiptPayloads.validId(slot.heroId());
    }

    /** 查询同会已提交队伍，未找到返回 null。 */
    private static RoadMember findMember(List<RoadMember> members, String roleId) {
        return members.stream().filter(member -> member.roleId().equals(roleId)).findFirst().orElse(null);
    }

    /** 保留本路原顺序并排除待移动队伍，为压缩或插入提供队列。 */
    private static List<RoadMember> othersOnRoad(List<RoadMember> members, int road, String roleId) {
        return members.stream().filter(member -> member.road() == road && !member.roleId().equals(roleId)).toList();
    }

    /** 队列调整仅写位置有变化的队伍，从一连续编号。 */
    private void placeRoad(Access access, int road, List<RoadMember> members) {
        for (int index = 0; index < members.size(); index++) {
            var member = members.get(index);
            int sort = index + 1;
            if (member.road() != road || member.sort() != sort) {
                lineups.place(access.key(), access.guild().id(), member.roleId(), road, sort);
            }
        }
    }

    /** 在同一提交中记录版本和请求回执，登记本会状态变化通知。 */
    private long finish(Access access, String requestId, String commandHash) {
        long revision = access.revision() + 1;
        String guildId = access.guild().id();
        lineups.advance(access.key(), guildId, access.revision(), revision);
        lineups.storeReceipt(access.actor().id(), requestId, commandHash, revision);
        events.publishEvent(new GuildChanged(Set.copyOf(guilds.memberIds(guildId))));
        return revision;
    }

    /** 将已改变的公会战状态转换成统一冲突响应。 */
    private static ResponseStatusException conflict(String reason) {
        return failure(HttpStatus.CONFLICT, reason);
    }

    /** 保留已有信封错误处理使用的业务原因。 */
    private static ResponseStatusException failure(HttpStatus status, String reason) {
        return new ResponseStatusException(status, reason);
    }
}
