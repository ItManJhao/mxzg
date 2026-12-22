/** 月神庇护所权威事务入口。角色锁保护本轮操作、个人历史、专属道具和跨轮重试。 */
package com.funsgamex.mxzg.shelter;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.shelter.ShelterProgress.*;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.rank.RankService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ShelterService {
    static final String INVALID = "SHELTER_REQUEST_INVALID";
    public enum Operation {
        LOCK_TEAM, CHALLENGE, FLIP_GRID, COLLECT_GRID, NEXT_FLOOR, USE_ITEM, CLAIM_KILL_REWARD, SHOP_BUY
    }

    /** 统一请求指纹。未使用的槽号、坐标及业务编号在协议入口归零。 */
    public record Command(String requestId, long expectedRoundId, int expectedFloor, Operation operation,
            List<String> heroIds, int heroSlot, int bossIndex, boolean skipReplay, int gridX, int gridY,
            int itemId, int kills, int shopIndex) {
        public Command {
            heroIds = List.copyOf(heroIds);
        }
    }

    public record Rank(String roleId, List<RankService.Entry> entries, RankService.Entry own) {}
    public record Receipt(String roleId, String requestId, String receiptId, String operation, long assetRevision,
            RewardGrantResult actual, @JsonIgnore BattleReplay battleReport, Reward specialItem,
            ShelterState.Buff buff, boolean skipReplay, ShelterState state) {
        Receipt withReport(BattleReplay report) {
            return new Receipt(roleId, requestId, receiptId, operation, assetRevision, actual, report,
                    specialItem, buff, skipReplay, state);
        }
    }

    private final SessionService sessions;
    private final RoleRepository roles;
    private final HeroRepository heroes;
    private final ShelterRepository repository;
    private final ShelterRules rules;
    private final ShelterGrid grid;
    private final ShelterCombat combat;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;
    private final ApplicationEventPublisher events;
    private final GameClock clock;

    ShelterService(SessionService sessions, RoleRepository roles, HeroRepository heroes, ShelterRepository repository,
                   ShelterRules rules, ShelterGrid grid, ShelterCombat combat, RewardGrantService grants,
                   RewardFeedbackService feedback, ApplicationEventPublisher events, GameClock clock) {
        this.sessions = sessions;
        this.roles = roles;
        this.heroes = heroes;
        this.repository = repository;
        this.rules = rules;
        this.grid = grid;
        this.combat = combat;
        this.grants = grants;
        this.feedback = feedback;
        this.events = events;
        this.clock = clock;
    }

    /** 登录事务已持有角色锁。仅为已参与且过期的角色换轮，未到期不反序列化战斗快照。 */
    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void onLogin(QuestProgressEvent event) {
        if (event.metric() != QuestMetric.LOGIN) {
            return;
        }
        long now = clock.epochSeconds();
        if (repository.expired(event.roleId(), now)) {
            var role = roles.findById(event.roleId()).orElseThrow();
            if (role.level() >= rules.config().requiredLevel()) {
                current(role, repository.currentRound(role.serverId(), now, rules.config().roundDays()));
            }
        }
    }

    /** 首次进入或跨轮读取在角色锁内一次建图，常规读取不重抽。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ShelterState state(String token) {
        var role = access(lock(token));
        var round = repository.currentRound(role.serverId(), clock.epochSeconds(), rules.config().roundDays());
        return ShelterState.from(current(role, round), round);
    }

    /** 只查同服最高已过层，独立榜单不改变主城五榜。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Rank rank(String token) {
        var role = access(sessions.requireRole(token));
        var rows = repository.rank(role.serverId(), role.id());
        return new Rank(role.id(), rows.stream().filter(e -> e.rank() > 0 && e.rank() <= 50).toList(),
                rows.stream().filter(e -> e.id().equals(role.id())).findFirst().orElseThrow());
    }

    /** 先复核会话，再查重。重放直接返回原回执，不产生任何通知或新轮副作用。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt execute(String token, Command command) {
        if (command == null || !RewardReceiptPayloads.validId(command.requestId()) || command.operation() == null) {
            throw rejected(INVALID);
        }
        String roleId = lock(token);
        var previous = repository.replay(roleId, command);
        if (previous != null) {
            return previous;
        }
        var role = access(roleId);
        long now = clock.epochSeconds();
        var round = repository.currentRound(role.serverId(), now, rules.config().roundDays());
        if (round.start() != command.expectedRoundId()) {
            throw rejected("SHELTER_ROUND_CHANGED");
        }
        var p = current(role, round);
        if (p.floor != command.expectedFloor()) {
            throw rejected("SHELTER_FLOOR_CHANGED");
        }
        var action = new Action(p, now);
        action.apply(command);
        p.revision = Math.incrementExact(p.revision);
        repository.save(p, false);
        var state = ShelterState.from(p, round);
        var receipt = new Receipt(p.role, command.requestId(), UUID.randomUUID().toString(), command.operation().name(),
                roles.revision(p.role), action.actual, action.report, action.special, action.buff, command.skipReplay(), state);
        repository.record(command, receipt, now);
        if (action.actual != null) {
            feedback.publish(receipt.receiptId(), p.role, receipt.assetRevision(), action.mode, action.actual, command.requestId());
        }
        events.publishEvent(state);
        return receipt;
    }

    private String lock(String token) {
        String role = sessions.requireRole(token);
        roles.lock(role);
        if (!role.equals(sessions.requireRole(token))) {
            throw rejected("UNAUTHENTICATED");
        }
        return role;
    }

    private RoleProfile access(String id) {
        var role = roles.findById(id).orElseThrow();
        if (role.level() < rules.config().requiredLevel()) {
            throw rejected("SHELTER_LOCKED");
        }
        return role;
    }

    private ShelterProgress current(RoleProfile role, ShelterRepository.Round round) {
        var previous = repository.load(role.id(), role.serverId(), round.start());
        if (previous.roundId == round.start()) {
            return previous;
        }
        var p = previous.restart(round.start(), rules.config().resetFloors());
        createFloor(p);
        repository.save(p, previous.roundId == 0);
        return p;
    }

    /** 换层只换守军和事件，保留己方残血、触发次数、轮内增益及已抽商品。 */
    private void createFloor(ShelterProgress p) {
        p.bosses.clear();
        for (int index = 1; index <= 5; index++) {
            p.bosses.add(combat.guard(rules.guard(p.floor, index)));
        }
        p.cells = grid.generate(p.floor, p.misses, ThreadLocalRandom.current());
    }

    /** 每个首执行命令独占一个结算对象。只向外层交付本次实际产生的回显。 */
    private final class Action {
        private final ShelterProgress p;
        private final long now;
        private RewardGrantResult actual;
        private RewardFeedbackService.Mode mode = RewardFeedbackService.Mode.POPUP;
        private BattleReplay report;
        private Reward special;
        private ShelterState.Buff buff;

        Action(ShelterProgress progress, long time) {
            p = progress;
            now = time;
        }

        void apply(Command c) {
            switch (c.operation()) {
                case LOCK_TEAM -> lockTeam(c.heroIds());
                case CHALLENGE -> fight(c.heroSlot(), c.bossIndex());
                case FLIP_GRID -> flip(p.cell(c.gridX(), c.gridY()));
                case COLLECT_GRID -> collect(p.cell(c.gridX(), c.gridY()));
                case NEXT_FLOOR -> nextFloor();
                case USE_ITEM -> use(c);
                case CLAIM_KILL_REWARD -> claim(c.kills());
                case SHOP_BUY -> buy(c.shopIndex());
            }
        }

        /** 使用同一名册投影，按用户顺序冻结，不共享日后养成或分解的结果。 */
        private void lockTeam(List<String> ids) {
            if (!p.team.isEmpty()) {
                throw rejected("SHELTER_TEAM_LOCKED");
            }
            if (ids.isEmpty() || ids.size() > 6) {
                throw rejected(INVALID);
            }
            var roster = heroes.list(p.role).stream().collect(Collectors.toMap(HeroProfile::id, Function.identity()));
            var templates = new HashSet<Integer>();
            for (String id : ids) {
                var hero = roster.get(id);
                if (hero == null || !templates.add(hero.templateId())) {
                    throw rejected("SHELTER_HERO_INVALID");
                }
                p.team.add(combat.freeze(hero));
            }
        }

        /** 无论胜负均回存双方。胜利事实只来自真实战斗，跳过标记只改变播放意图。 */
        private void fight(int slot, int index) {
            var result = combat.fight(p.floor, index, p.hero(slot), p.boss(index), p.buffs);
            p.team.set(slot - 1, result.hero());
            p.bosses.set(index - 1, result.boss());
            report = result.replay();
            if (result.won()) {
                p.wins++;
                events.publishEvent(new QuestProgressEvent(p.role, QuestMetric.SHELTER_KILL, 0, 1, now));
            }
            recordFinal(index);
        }

        /** 最后一层没有下一层按钮，中心阵亡时当场入榜。 */
        private void recordFinal(int index) {
            if (p.floor == LAST_FLOOR && index == 5 && !p.alive(index)) {
                p.clear(now);
            }
        }

        private void nextFloor() {
            if (p.floor >= LAST_FLOOR || p.bosses.stream().anyMatch(b -> b.hp() > 0)) {
                throw rejected("SHELTER_NEXT_FLOOR_INVALID");
            }
            p.clear(now);
            p.floor++;
            createFloor(p);
        }

        private void flip(int index) {
            var cell = p.cells.get(index);
            if (cell.flipped()) {
                throw rejected("SHELTER_GRID_OPEN");
            }
            if (cell.eventId() == 108) {
                for (int i = 0; i < 3; i++) {
                    addOffer();
                }
            }
            p.cells.set(index, cell.flip(cell.eventId() == 100 || cell.eventId() == 108));
        }

        /** 钥匙、药水和召商券走专属背包。宝箱与普通资源走统一发奖，格子仅结算一次。 */
        private void collect(int index) {
            var cell = p.cells.get(index);
            if (!cell.flipped() || cell.collected()) {
                throw rejected("SHELTER_GRID_UNAVAILABLE");
            }
            p.cells.set(index, cell.collect());
            if (cell.eventId() == 106) {
                buff = new ShelterState.Buff(cell.buffAttr(), cell.buffValue());
                p.buffs.merge(buff.attrId(), (long) buff.value(), Math::addExact);
                return;
            }
            if (cell.eventId() == 105) {
                p.consume(KEY, rules.config().medicineLimit());
            }
            var item = cell.reward();
            if (item.itemId() >= KEY && item.itemId() <= MERCHANT) {
                p.credit(item);
                special = item;
                p.earnings.merge(item.itemId(), item.quantity(), Math::addExact);
            } else {
                mode = RewardFeedbackService.Mode.TIPS;
                grant(List.of(item));
                for (var outcome : actual.items()) {
                    p.earnings.merge(outcome.itemId(), outcome.credited(), Math::addExact);
                }
            }
        }

        /** 药水只产生按道具区分的用药事实，驱散另计本轮击杀，召商不占用药次数。 */
        private void use(Command c) {
            int item = c.itemId();
            if (item == MERCHANT && c.heroSlot() == 0 && c.bossIndex() == 0) {
                p.consume(item, rules.config().medicineLimit());
                addOffer();
                return;
            }
            if (item == HEAL && c.bossIndex() == 0) {
                var hero = p.hero(c.heroSlot());
                if (hero.hp() >= hero.maxHp()) {
                    throw rejected("SHELTER_HP_FULL");
                }
                p.consume(item, rules.config().medicineLimit());
                long amount = Math.min(hero.maxHp() - hero.hp(),
                        Math.multiplyExact(hero.maxHp(), rules.config().healing()) / 10000);
                p.team.set(c.heroSlot() - 1, hero.withHp(hero.hp() + amount));
            } else if (item == DISPEL && c.heroSlot() == 0) {
                var boss = p.boss(c.bossIndex());
                p.consume(item, rules.config().medicineLimit());
                p.bosses.set(c.bossIndex() - 1, boss.withHp(0));
                p.wins++;
                recordFinal(c.bossIndex());
            } else {
                throw rejected(INVALID);
            }
            events.publishEvent(new QuestProgressEvent(p.role, QuestMetric.SHELTER_MEDICINE, item, 1, now));
        }

        private void addOffer() {
            var row = rules.drawOffer(ThreadLocalRandom.current());
            p.shop.add(new ShelterState.Offer(p.shop.size() + 1, row.configId(), row.reward(),
                    row.cost(), row.discount(), false));
        }

        private void buy(int index) {
            if (index < 1 || index > p.shop.size()) {
                throw rejected(INVALID);
            }
            var offer = p.shop.get(index - 1);
            if (offer.purchased()) {
                throw rejected("SHELTER_SOLD_OUT");
            }
            if (!roles.debitDiamonds(p.role, offer.cost())) {
                throw rejected("SHELTER_DIAMONDS_INSUFFICIENT");
            }
            p.shop.set(index - 1, new ShelterState.Offer(index, offer.configId(), offer.reward(),
                    offer.cost(), offer.discount(), true));
            grant(List.of(offer.reward()));
        }

        private void claim(int kills) {
            var tier = rules.killReward(kills);
            if (tier == null || kills > p.wins || p.claimed.contains(kills)) {
                throw rejected("SHELTER_KILL_REWARD_UNAVAILABLE");
            }
            p.claimed.add(kills);
            grant(tier.rewards());
        }

        private void grant(List<Reward> rewards) {
            actual = grants.grant(p.role, rewards, new RewardGrantService.Context(now, 0), ThreadLocalRandom.current());
        }
    }
}
