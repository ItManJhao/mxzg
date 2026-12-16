/**
 * 羁绊女神的权威状态与养成入口。现有女神 VIP 决定实际持有，全女神共享
 * 进度。只在角色资产锁内消费和保存，公会战布阵读取同一份冻结输入。
 */
package com.funsgamex.mxzg.goddess;

import com.funsgamex.mxzg.hero.HeroAdviceService;
import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRules.Kind;
import com.funsgamex.mxzg.goddess.GoddessRepository.Progress;
import com.funsgamex.mxzg.goddess.GoddessRepository.Stored;
import com.funsgamex.mxzg.goddess.GoddessRules.Definition;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class GoddessService {
    /** 本次接入的原版确定性培养操作。 */
    private enum Action { LEVEL, SKILL, BREAK, REFINE }

    /** 旧物品表的金币编号，钱包通过角色仓库扣除。 */
    private static final int GOLD_ITEM = 900001;

    /** 旧属性编号，提供给已有的英雄基础属性折算入口。 */
    private static final int MAX_HP_ATTRIBUTE = 223;

    /** 女神基础与突破折算后的攻击按绝对值加入英雄属性。 */
    private static final int ATTACK_ATTRIBUTE = 220;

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

    /** 列表中的女神外观、技能及真实持有状态。 */
    public record Goddess(int type, int requiredVip, boolean unlocked, int skillId, int skin) {}

    /** 单件扣费的原表物品编号与数量，金币也使用原表编号。 */
    public record Cost(int itemId, long quantity) {}

    /** 当前一次报价。仅基础培养有经验增量，blocked 为空表示可以按报价请求。 */
    public record Training(String operation, List<Cost> costs, int requiredLevel, int points,
                           int targetPoints, String blocked) {}

    /** 可交付角色当前女神状态，生命、攻击为共享基础与突破已生效的绝对值。 */
    public record State(long version, int vipLevel, int requiredTrainingVip, int level, int experience,
                        int skillLevel, int breakLevel, int refineLevel, List<Goddess> goddesses,
                        List<Training> training, long maxHp, long attack) {}

    /** 资产版本使用原成功请求版本，state 使用当前已经提交的女神进度。 */
    public record Receipt(String requestId, String roleId, long assetRevision, State state) {}

    /** 已选女神经合法性检查后的冻结出战数据，attack 是主动技能而非英雄面板攻击。 */
    public record BattleGoddess(int type, int level, int skillId, int skillLevel, int breakLevel, int skin, long attack) {}

    /** 从同一持久进度生成的战队被动及可选主动女神，未选择时 goddess 为空。 */
    public record BattleEntry(BattleGoddess goddess, Map<Integer, Long> attributes) {}

    /** 装配当前角色事务、材料、同源规则和持久状态。 */
    GoddessService(GoddessRules rules, GoddessRepository repository, RoleRepository roles,
                   InventoryService inventory, AssetSyncService assets, ApplicationEventPublisher events) {
        this.rules = rules;
        this.repository = repository;
        this.roles = roles;
        this.inventory = inventory;
        this.assets = assets;
        this.events = events;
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
        return state(repository.progress(roleId));
    }

    /** 同一角色锁先验证版本及持有，再扣费保存。成功请求重试返回原资产版本。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt train(String roleId, String requestId, long expectedVersion, int type, String operation) {
        var action = action(operation);
        if (!RewardReceiptPayloads.validId(requestId) || expectedVersion < 0 || rules.definition(type) == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "GODDESS_REQUEST_INVALID");
        }
        roles.lock(roleId);
        var progress = repository.progress(roleId);
        var previous = repository.receipt(roleId, requestId);
        if (previous != null) {
            if (previous.type() != type || !previous.operation().equals(operation)
                    || previous.previousVersion() != expectedVersion) {
                throw reject("GODDESS_REQUEST_CONFLICT");
            }
            return new Receipt(requestId, roleId, previous.assetRevision(), state(progress));
        }
        if (progress.version() != expectedVersion) {
            throw reject("GODDESS_VERSION_CHANGED");
        }
        requireOwned(rules.definition(type), progress);
        var training = quote(progress, action);
        if (!training.blocked().isEmpty()) {
            throw reject("GODDESS_TRAINING_" + training.blocked());
        }
        for (Cost cost : training.costs()) {
            boolean paid = cost.itemId() == GOLD_ITEM ? roles.debitGold(roleId, cost.quantity())
                    : inventory.debit(roleId, cost.itemId(), cost.quantity());
            if (!paid) {
                throw reject("GODDESS_COST_INSUFFICIENT");
            }
        }
        var updated = advance(progress, action, training);
        repository.saveProgress(roleId, updated);
        assets.changed(roleId);
        long assetRevision = roles.revision(roleId);
        repository.saveReceipt(roleId, requestId, new Stored(type, operation, expectedVersion, assetRevision));
        if (action == Action.LEVEL) {
            events.publishEvent(new HeroAdviceService.Changed(roleId));
            events.publishEvent(new HeroPassFact(roleId, Kind.GODDESS_LEVEL_UP, 1));
        }
        return new Receipt(requestId, roleId, assetRevision, state(updated));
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
        var bonus = rules.bonus(progress);
        var attrs = new HashMap<>(rules.active(definition, progress).passives());
        attrs.merge(MAX_HP_ATTRIBUTE, bonus.maxHp(), Math::addExact);
        attrs.merge(ATTACK_ATTRIBUTE, bonus.attack(), Math::addExact);
        BattleGoddess goddess = type == 0 ? null : new BattleGoddess(type, progress.level(), definition.skillId(),
                progress.skillLevel(), progress.breakLevel(), rules.breakthrough(progress).skin(),
                rules.attack(definition, progress));
        return new BattleEntry(goddess, Map.copyOf(attrs));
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
    private State state(Progress progress) {
        int skin = rules.breakthrough(progress).skin();
        var goddesses = rules.definitions().stream().map(definition -> new Goddess(definition.type(),
                definition.requiredVip(), progress.vip() >= definition.requiredVip(), definition.skillId(), skin)).toList();
        var bonus = progress.vip() >= rules.definition(GoddessRules.DEFAULT_GODDESS).requiredVip()
                ? rules.bonus(progress) : new GoddessRules.Bonus(0, 0);
        var training = List.of(Action.values()).stream().map(action -> quote(progress, action)).toList();
        return new State(progress.version(), progress.vip(), rules.requiredTrainingVip(), progress.level(),
                progress.experience(), progress.skillLevel(), progress.breakLevel(), progress.refineLevel(),
                goddesses, training, bonus.maxHp(), bonus.attack());
    }

    /** 旧版各类型按当前档报价，空消耗表示最高档，培养仍受满女神 VIP 约束。 */
    private Training quote(Progress progress, Action action) {
        var level = rules.level(progress);
        var skill = rules.skill(progress);
        var costs = switch (action) {
            case LEVEL -> level.costs();
            case SKILL -> skill.costs();
            case BREAK -> rules.breakthrough(progress).costs();
            case REFINE -> rules.refine(progress).costs();
        };
        int requirement = action == Action.SKILL ? skill.requiredLevel() : 0;
        String blocked = progress.vip() < rules.requiredTrainingVip() ? "VIP"
                : costs.isEmpty() ? "MAX" : progress.level() < requirement ? "LEVEL" : "";
        return new Training(action.name(), List.copyOf(costs), requirement, action == Action.LEVEL ? level.points() : 0,
                action == Action.LEVEL ? level.targetPoints() : 0, blocked);
    }

    /** 按原规则升级一档，基础经验达到本档阈值时扣除阈值并保留溢出部分。 */
    private Progress advance(Progress progress, Action action, Training training) {
        int level = progress.level();
        int experience = progress.experience();
        int skill = progress.skillLevel();
        int breakthrough = progress.breakLevel();
        int refine = progress.refineLevel();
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
        }
        return new Progress(progress.vip(), Math.incrementExact(progress.version()), level, experience,
                skill, breakthrough, refine);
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
