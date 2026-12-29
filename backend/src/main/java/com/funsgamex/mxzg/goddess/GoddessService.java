/**
 * 羁绊女神的权威状态与养成入口。现有女神 VIP 决定实际持有，全女神共享
 * 进度。只在角色资产锁内消费和保存，公会战布阵读取同一份冻结输入。
 */
package com.funsgamex.mxzg.goddess;

import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRules.Kind;
import com.funsgamex.mxzg.goddess.GoddessRepository.Progress;
import com.funsgamex.mxzg.goddess.GoddessRepository.Stored;
import com.funsgamex.mxzg.goddess.GoddessRules.Definition;
import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.reward.RewardFeedbackService;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class GoddessService {
    private enum Action { LEVEL, SKILL, BREAK, REFINE, SOUL, WASH, RESET }

    private static final List<Action> TRAINING = List.of(Action.LEVEL, Action.SKILL, Action.BREAK,
            Action.REFINE, Action.SOUL, Action.WASH);

    /** 女神持有及养成档位的唯一规则。 */
    private final GoddessRules rules;

    /** 角色专属共享进度和已提交的培养请求回执。 */
    private final GoddessRepository repository;

    /** 获取角色资产写入锁及金币余额。 */
    private final RoleRepository roles;

    /** 培养所需的实际普通背包物品。 */
    private final InventoryService inventory;

    /** 钱包和背包变更提交后按统一协议刷新。 */
    private final AssetSyncService assets;

    private final ApplicationEventPublisher events;
    private final GoddessAttributes attributes;
    private final GoddessBattleAppearance appearance;
    private final HeroMainPowerService power;
    private final RewardGrantService rewards;
    private final RewardFeedbackService feedback;
    private final GameClock clock;

    /** 列表中的女神外观、技能及真实持有状态。 */
    public record Goddess(int type, int requiredVip, boolean unlocked, int skillId, int skin) {}

    /** 单件扣费的原表物品编号与数量，金币也使用原表编号。 */
    public record Cost(int itemId, long quantity) {}

    /** 铸魂按单魂报价，进度为已铸数量；基础培养展示单次经验增量。 */
    public record Training(String operation, List<Cost> costs, int requiredLevel, int points,
                           int targetPoints, String blocked) {}

    public record Attribute(int attrId, long value) {}

    public record ResetQuote(String blocked, List<Cost> costs, List<Cost> refunds) {}

    /** 可交付角色当前女神状态，生命、攻击为共享基础与突破已生效的绝对值。 */
    public record State(long version, int vipLevel, int requiredTrainingVip, int level, int experience,
                        int skillLevel, int breakLevel, int refineLevel, List<Goddess> goddesses,
                        List<Training> training, long maxHp, long attack, int soulCount, int soulLimit,
                        long soulHpPerPoint, long soulAttackPerPoint, int washLevel, int washMaxLevel,
                        int resetCount, List<Attribute> washAttributes, List<Attribute> nextWashAddAttributes,
                        ResetQuote reset, Integer equippedFashionId) {}

    /** 资产版本使用原成功请求版本，state 使用当前已经提交的女神进度。 */
    public record Receipt(String requestId, String roleId, long assetRevision, State state, RewardGrantResult actual) {}

    /** 已选女神经合法性检查后的冻结出战数据，attack 是主动技能而非英雄面板攻击。 */
    public record BattleGoddess(int type, int level, int skillId, int skillLevel, int breakLevel, int skin,
                                long attack, Integer fashionId) {
        /** 未穿戴与历史无幻化输入都保留原突破皮肤。 */
        public BattleGoddess(int type, int level, int skillId, int skillLevel, int breakLevel, int skin, long attack) {
            this(type, level, skillId, skillLevel, breakLevel, skin, attack, null);
        }
    }

    /** 普通英雄面板已包含共享属性与默认被动，这里只交付被动净差额和主动女神。 */
    public record BattleEntry(BattleGoddess goddess, Map<Integer, Long> attributes) {}

    /** 装配当前角色事务、材料、同源规则和持久状态。 */
    GoddessService(GoddessRules rules, GoddessRepository repository, RoleRepository roles,
                   InventoryService inventory, AssetSyncService assets, ApplicationEventPublisher events,
                   GoddessAttributes attributes, HeroMainPowerService power, RewardGrantService rewards,
                   RewardFeedbackService feedback, GameClock clock, GoddessBattleAppearance appearance) {
        this.rules = rules;
        this.repository = repository;
        this.roles = roles;
        this.inventory = inventory;
        this.assets = assets;
        this.events = events;
        this.attributes = attributes;
        this.appearance = appearance;
        this.power = power;
        this.rewards = rewards;
        this.feedback = feedback;
        this.clock = clock;
    }

    /** 英雄推荐只采共享等级，未解锁时不计入初始等级。沿用采样事务的一次进度查询。 */
    public int unlockedLevel(String roleId) {
        var progress = repository.progress(roleId);
        return rules.definitions().stream().anyMatch(definition -> progress.vip() >= definition.requiredVip())
                ? progress.level() : 0;
    }

    /** 单次读取当前角色 VIP、真实持有和原表训练报价，不需要先执行同步写入。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public State current(String roleId) {
        return state(roleId, repository.progress(roleId));
    }

    /** 未指定数量的旧版培养每次执行一次。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt train(String roleId, String requestId, long expectedVersion, int type, String operation) {
        return train(roleId, requestId, expectedVersion, type, operation, 1);
    }

    /** 持角色锁先查成功回执，再校验版本。重放只读取当次发奖，不重复通知。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt train(String roleId, String requestId, long expectedVersion, int type, String operation, int quantity) {
        var action = action(operation);
        if (!RewardReceiptPayloads.validId(requestId) || expectedVersion < 0 || rules.definition(type) == null
                || quantity < 1 || (action != Action.SOUL && quantity != 1)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "GODDESS_REQUEST_INVALID");
        }
        roles.lock(roleId);
        var progress = repository.progress(roleId);
        var previous = repository.receipt(roleId, requestId);
        if (previous != null) {
            if (previous.type() != type || !previous.operation().equals(operation)
                    || previous.previousVersion() != expectedVersion || previous.quantity() != quantity) {
                throw reject("GODDESS_REQUEST_CONFLICT");
            }
            return new Receipt(requestId, roleId, previous.assetRevision(), state(roleId, progress), previous.actual());
        }
        if (progress.version() != expectedVersion) {
            throw reject("GODDESS_VERSION_CHANGED");
        }
        requireOwned(rules.definition(type), progress);
        ResetQuote reset = null;
        Progress updated;
        if (action == Action.RESET) {
            reset = resetQuote(progress);
            pay(roleId, reset.blocked(), reset.costs(), 1);
            updated = new Progress(progress.vip(), Math.incrementExact(progress.version()), 1, 0, 1, 0, 0,
                    0, progress.washLevel(), Math.incrementExact(progress.resetCount()));
        } else {
            var training = quote(progress, action);
            if (action == Action.SOUL && training.blocked().isEmpty()
                    && quantity > training.targetPoints() - training.points()) {
                throw reject("GODDESS_TRAINING_MAX");
            }
            pay(roleId, training.blocked(), training.costs(), quantity);
            updated = advance(progress, action, training, quantity);
        }
        repository.saveProgress(roleId, updated);
        var actual = reset == null ? null : refund(roleId, reset.refunds());
        power.observeTraining(roleId);
        assets.changed(roleId);
        long assetRevision = roles.revision(roleId);
        repository.saveReceipt(roleId, requestId, new Stored(type, operation, expectedVersion, assetRevision, quantity, actual));
        if (actual != null) {
            feedback.publish(requestId, roleId, assetRevision,
                    RewardFeedbackService.Mode.POPUP, actual, requestId);
        }
        if (action == Action.LEVEL) {
            events.publishEvent(new HeroPassFact(roleId, Kind.GODDESS_LEVEL_UP, 1));
        }
        return new Receipt(requestId, roleId, assetRevision, state(roleId, updated), actual);
    }

    /** 所有材料按同一报价在外层角色事务内扣除，任一不足则整体回滚。 */
    private void pay(String roleId, String blocked, List<Cost> costs, int quantity) {
        if (!blocked.isEmpty()) {
            throw reject("GODDESS_TRAINING_" + blocked);
        }
        for (Cost cost : costs) {
            long amount = Math.multiplyExact(cost.quantity(), quantity);
            boolean paid = switch (cost.itemId()) {
                case 900001 -> roles.debitGold(roleId, amount);
                case 900002 -> roles.debitDiamonds(roleId, amount);
                default -> inventory.debit(roleId, cost.itemId(), amount);
            };
            if (!paid) {
                throw reject("GODDESS_COST_INSUFFICIENT");
            }
        }
    }

    /** 按重置前的同一份合并清单发放，回执冻结钱包与背包的实际变动。 */
    private RewardGrantResult refund(String roleId, List<Cost> refunds) {
        var items = refunds.stream().map(cost -> new RewardGrantService.Reward(cost.itemId(), cost.quantity())).toList();
        return rewards.grant(roleId, items, new RewardGrantService.Context(clock.epochSeconds(), 0),
                ThreadLocalRandom.current());
    }

    /** 阵容保存时冻结当前女神和队伍属性；0 仅应用默认被动，未持有任何女神时无属性。 */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public BattleEntry battleEntry(String roleId, int type) {
        var progress = repository.progress(roleId);
        Definition definition = rules.definition(type == 0 ? GoddessRules.DEFAULT_GODDESS : type);
        if (type == 0 && progress.vip() < definition.requiredVip()) {
            return new BattleEntry(null, Map.of());
        }
        requireOwned(definition, progress);
        BattleGoddess goddess = type == 0 ? null : appearance.selected(roleId, definition, progress);
        return new BattleEntry(goddess, attributes.passiveDelta(progress, type));
    }

    /** 拒绝不存在的资源类型及尚未从女神 VIP 获得的有效类型。 */
    private void requireOwned(Definition definition, Progress progress) {
        if (definition == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "GODDESS_REQUEST_INVALID");
        }
        if (progress.vip() < definition.requiredVip()) {
            throw reject("GODDESS_NOT_UNLOCKED");
        }
    }

    /** 持有标志随权威 VIP 当前值生成，个人培养只读一个角色版本。 */
    private State state(String roleId, Progress progress) {
        int skin = rules.breakthrough(progress).skin();
        var goddesses = rules.definitions().stream().map(definition -> new Goddess(definition.type(),
                definition.requiredVip(), progress.vip() >= definition.requiredVip(), definition.skillId(), skin)).toList();
        var bonus = progress.vip() >= rules.definition(GoddessRules.DEFAULT_GODDESS).requiredVip()
                ? rules.bonus(progress) : new GoddessRules.Bonus(0, 0);
        var training = TRAINING.stream().map(action -> quote(progress, action)).toList();
        var soul = rules.soul(progress.level());
        var wash = rules.wash(progress.washLevel());
        var nextWash = progress.washLevel() == rules.washMaxLevel() ? List.<Attribute>of()
                : ordered(rules.wash(progress.washLevel() + 1).addAttributes());
        return new State(progress.version(), progress.vip(), rules.requiredTrainingVip(), progress.level(),
                progress.experience(), progress.skillLevel(), progress.breakLevel(), progress.refineLevel(),
                goddesses, training, bonus.maxHp(), bonus.attack(), progress.soulCount(), soul.limit(),
                soul.attributes().get(223), soul.attributes().get(220), progress.washLevel(), rules.washMaxLevel(),
                progress.resetCount(), ordered(wash.attributes()), nextWash, resetQuote(progress), appearance.equippedId(roleId));
    }

    private List<Attribute> ordered(Map<Integer, Long> values) {
        return values.entrySet().stream().filter(entry -> entry.getValue() != 0).sorted(Map.Entry.comparingByKey())
                .map(entry -> new Attribute(entry.getKey(), entry.getValue())).toList();
    }

    /** 洗炼不参与初态判定，也不返还其消耗。 */
    private ResetQuote resetQuote(Progress progress) {
        boolean initial = progress.level() == 1 && progress.experience() == 0 && progress.skillLevel() == 1
                && progress.breakLevel() == 0 && progress.refineLevel() == 0 && progress.soulCount() == 0;
        String blocked = progress.vip() < rules.requiredTrainingVip() ? "VIP" : initial ? "INITIAL" : "";
        return new ResetQuote(blocked, rules.resetCosts(Math.incrementExact(progress.resetCount())), rules.refunds(progress));
    }

    /** 旧版各类型按当前档报价，空消耗表示最高档，培养仍受满女神 VIP 约束。 */
    private Training quote(Progress progress, Action action) {
        var level = rules.level(progress);
        var skill = rules.skill(progress);
        var soul = rules.soul(progress.level());
        var wash = rules.wash(progress.washLevel());
        var costs = switch (action) {
            case LEVEL -> level.costs();
            case SKILL -> skill.costs();
            case BREAK -> rules.breakthrough(progress).costs();
            case REFINE -> rules.refine(progress).costs();
            case SOUL -> soul.costs();
            case WASH -> wash.costs();
            case RESET -> throw new IllegalArgumentException("重置使用独立返还报价");
        };
        int requirement = switch (action) {
            case SKILL -> skill.requiredLevel();
            case WASH -> wash.requiredLevel();
            default -> 0;
        };
        boolean full = action == Action.SOUL ? progress.soulCount() >= soul.limit() : costs.isEmpty();
        String blocked = progress.vip() < rules.requiredTrainingVip() ? "VIP"
                : full ? "MAX" : progress.level() < requirement ? "LEVEL" : "";
        int points = action == Action.SOUL ? progress.soulCount() : action == Action.LEVEL ? level.points() : 0;
        int target = action == Action.SOUL ? soul.limit() : action == Action.LEVEL ? level.targetPoints() : 0;
        return new Training(action.name(), costs, requirement, points, target, blocked);
    }

    /** 按原规则升级一档，基础经验达到本档阈值时扣除阈值并保留溢出部分。 */
    private Progress advance(Progress progress, Action action, Training training, int quantity) {
        int level = progress.level();
        int experience = progress.experience();
        int skill = progress.skillLevel();
        int breakthrough = progress.breakLevel();
        int refine = progress.refineLevel();
        int soul = progress.soulCount();
        int wash = progress.washLevel();
        switch (action) {
            case LEVEL -> {
                experience += training.points();
                if (experience >= training.targetPoints()) {
                    level++;
                    experience -= training.targetPoints();
                }
            }
            case SKILL -> skill++;
            case BREAK -> breakthrough++;
            case REFINE -> refine++;
            case SOUL -> soul = Math.addExact(soul, quantity);
            case WASH -> wash++;
            case RESET -> throw new IllegalArgumentException("重置不执行培养升级");
        }
        return new Progress(progress.vip(), Math.incrementExact(progress.version()), level, experience,
                skill, breakthrough, refine, soul, wash, progress.resetCount());
    }

    /** 从白名单读取原操作名，其他请求内容不能映射成有效培养。 */
    private Action action(String operation) {
        if (operation != null) {
            for (Action action : Action.values()) {
                if (action.name().equals(operation)) {
                    return action;
                }
            }
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "GODDESS_REQUEST_INVALID");
    }

    /** 返回稳定的角色状态冲突，调用侧通过已存在的响应信封展示。 */
    private ResponseStatusException reject(String reason) {
        return new ResponseStatusException(HttpStatus.CONFLICT, reason);
    }
}
