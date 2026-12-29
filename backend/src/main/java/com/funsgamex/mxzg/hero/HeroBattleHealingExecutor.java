/**
 * 每场战斗独立的治疗/契约及普通与105伤害子集执行器：配置→目标→事件→生命/Buff变化。
 * 支持通用治疗、固定属性、承伤阈值、攻击偷取、职业条件、控制及格挡盾、庇护和火灵守护。
 * 控制改选和临时目标数仍未接入。
 * 不写资产、不生成奖励，配置预检以外的效果仍拒绝，不代表完整技能引擎。
 */
package com.funsgamex.mxzg.hero;

import java.util.*;
import com.funsgamex.mxzg.hero.HeroBattleEventProcessor.*;

public final class HeroBattleHealingExecutor implements Executor {
    /** 清心所需随机决策；默认整数概率按用户授权推算并标为待审，测试可注入固定决策。 */
    public interface RandomDecision {
        /** 按旧整数概率参数返回命中结果；参数不在此擅自归一化。 */
        boolean hit(int configuredRate);
        /** 返回[0,bound)下标，沿旧RandomUtil.randomList无放回取样。 */
        int index(int bound);
    }

    /** 可控随机入口；默认使用标记待审的推算算法，测试可注入确定性结果。 */
    private final RandomDecision random;

    /** 复用现有同源配置索引，不另建缓存。 */
    private final HeroSkillPanelRules rules;
    /** 本场单位按传入顺序存放；血量变化仅保存在本执行器。 */
    private final Map<Integer, State> units = new LinkedHashMap<>();
    /** 女神单位按战报身份编号登记，仅用作施法来源，不参与选目标与胜负。 */
    private final Map<Integer, GoddessCaster> goddessCasters = new LinkedHashMap<>();
    /** 圣龙只作为施法来源，既不加入在场名册也不作为受击目标。 */
    private final Map<Integer, DragonCaster> dragons = new LinkedHashMap<>();

    private record DragonCaster(State source, HeroBattleDragon entry) {}

    /** 女神当前能量，键为 19 / 20，每回合更新并随根动作回滚。 */
    private final Map<Integer, Integer> goddessEnergy = new HashMap<>();

    /** 女神的冻结资料、已核验技能与供实际效果读取的虚拟攻击者。 */
    private record GoddessCaster(State source, HeroBattleChapterScenario.GoddessCombatant entry,
                                 List<HeroSkillPanelRules.DamageArt> arts) {}
    /** 已成功执行的治疗记录，与实际血量增量分别保存。 */
    private final List<Recovery> recoveries = new ArrayList<>();
    /** 记录敌方标记收到的回合伤害，按旧规则在持续伤害阶段后由携带者一次消费。 */
    private final HeroBattlePeriodicRecovery periodicRecovery = new HeroBattlePeriodicRecovery();
    /** 速度较慢分支累积下次显式选择器额外目标，只在对应单位实际选目标时清掉。 */
    private final Map<Integer, Integer> extraTargets = new HashMap<>();

    /** 每个单位自己的Buff实例集合，与Actor监听通过实例编号关联。 */
    private final Map<Integer, HeroBattleBuffState> buffs = new LinkedHashMap<>();
    /** 小熊的目标缓存和死亡回合归召唤者，所有受护者共享。 */
    private final Map<Integer, BattleBearShelter> shelters = new HashMap<>();
    /** 沿旧lastControlBuff保留最近成功控制实例，供后续控制触发条件读取；移除不重写历史。 */
    private final Map<Integer, HeroBattleBuffState.Entry> lastControls = new HashMap<>();
    /** 目标到最近移除实例；沿旧lastExpiredBuff所有移除均更新，仅到期检查发送209，根失败恢复。 */
    private final Map<Integer, HeroBattleBuffState.Entry> lastExpired = new HashMap<>();
    /** 战场单位的真实模板身份与独立属性状态；动作失败时属性消费一起恢复。 */
    private final Map<Integer, CombatData> combat = new LinkedHashMap<>();
    /** 模板决定元素/职业，属性来自该单位战斗输入；生命周期与当前执行器一致。 */
    private record CombatData(HeroSkillPanelRules.BattleIdentity identity, HeroBattleAttributeState attributes,
                              long initialHealthRate) {}

    /** 旧 HP_PERCENT 的万分比和 EXTRA_HP_PERCENT 的跨场抵扣额度。 */
    private static final int HEALTH_RATE = 102;
    /** 队伍已经应用过的生命增幅额度，开场从上场结算读取，每次调整抵扣。 */
    private static final int INHERITED_HEALTH_RATE = 104;
    /** 公会战使用旧镜像的固定当前生命规则，正向 163 只修改最大生命。 */
    private final boolean fixedHealth;
    /** 普通伤害计算结果记录，包含未命中；事务失败时撤回，不作为网络战报。 */
    private final List<HeroBattleDamageAction.Result> ordinaryResults = new ArrayList<>();

    /** 真实投射表现的配置/来源/目标记录；后续战报消费，本批不生成动画。 */
    public record Presentation(int buffId, int sourceId, int targetId) {}
    /** 按动作顺序保留投射表现，根事务失败撤回。 */
    private final List<Presentation> presentations = new ArrayList<>();

    /** 返回当前投射表现记录，不等于前端已播放。 */
    public List<Presentation> presentations() { return List.copyOf(presentations); }

    /** 已支持场景的顺序记录；速度用于服务端复验，最大生命仅由上限事件携带。 */
    public record Trace(String kind, int round, int sourceId, int targetId, int configId,
                        HeroBattleSkillUtils.Skill skill, Damage damage,
                        HeroBattleBuffState.Entry buff, String reason, Recovery recovery,
                        int speedAttribute, long speedDelta, Long maxHp, Integer goddessEnergy,
                        Integer dragonNextRound) {
        /** 历史事件不带圣龙的下次触发回合。 */
        public Trace(String kind, int round, int sourceId, int targetId, int configId,
                     HeroBattleSkillUtils.Skill skill, Damage damage, HeroBattleBuffState.Entry buff, String reason,
                     Recovery recovery, int speedAttribute, long speedDelta, Long maxHp, Integer goddessEnergy) {
            this(kind, round, sourceId, targetId, configId, skill, damage, buff, reason, recovery, speedAttribute,
                    speedDelta, maxHp, goddessEnergy, null);
        }

        /** 非治疗事件不携带治疗记录，保留既有事件构建入口。 */
        public Trace(String kind, int round, int sourceId, int targetId, int configId,
                     HeroBattleSkillUtils.Skill skill, Damage damage, HeroBattleBuffState.Entry buff, String reason) {
            this(kind, round, sourceId, targetId, configId, skill, damage, buff, reason, null);
        }

        /** 其他事件默认无速度属性增量；速度变化由实际 Buff 安装和移除产生。 */
        public Trace(String kind, int round, int sourceId, int targetId, int configId,
                     HeroBattleSkillUtils.Skill skill, Damage damage, HeroBattleBuffState.Entry buff, String reason,
                     Recovery recovery) {
            this(kind, round, sourceId, targetId, configId, skill, damage, buff, reason, recovery, 0, 0, null, null);
        }

        /** 固定属性效果只带速度变更，当前与最大生命保持原状态。 */
        public Trace(String kind, int round, int sourceId, int targetId, int configId,
                     HeroBattleSkillUtils.Skill skill, Damage damage, HeroBattleBuffState.Entry buff, String reason,
                     Recovery recovery, int speedAttribute, long speedDelta) {
            this(kind, round, sourceId, targetId, configId, skill, damage, buff, reason, recovery,
                speedAttribute, speedDelta, null, null);
        }
    }
    /** 本场顺序记录，与根事务一起回滚；不把不同类型的独立列表事后拼接。 */
    private final List<Trace> trace = new ArrayList<>();

    /** 返回不可变执行记录；覆盖技能起止、表现、伤害、治疗和Buff安装/移除。 */
    public List<Trace> trace() {
        return List.copyOf(trace);
    }

    /** 本次完整普攻动作上下文；反击共用配置及随机入口，结束或失败后恢复外层。 */
    private AttackContext attackContext;
    /** 反击和指定技能共用旧 FIFO；变身技能保留 FormationBuffHandler 写入的强制能量。 */
    private record CounterAction(int source, int target, HeroBattleSkillUtils.Skill skill, long energy,
                                 boolean continuous, int effectPercent) {
        CounterAction(int source, int target, HeroBattleSkillUtils.Skill skill, long energy) {
            this(source, target, skill, energy, false, 0);
        }

        CounterAction(int source, int target, HeroBattleSkillUtils.Skill skill) {
            this(source, target, skill, 0);
        }
    }
    /** 一次根动作及其反击队列，不跨场保存。 */
    private static final class AttackContext {
        /** 普通伤害共享的同源元素配置。 */
        final HeroBattleElementRules elements;
        /** 调用者明确提供的普通伤害判定源。 */
        final java.util.function.DoublePredicate decision;
        /** 待执行反击按产生顺序存放。 */
        final Deque<CounterAction> queue = new ArrayDeque<>();
        /** 当前出手单位编号，每次出手或排队反击开始时替换；其他单位的即时伤害不写入此结果。 */
        int damageSourceId;
        /** 当前单位最近一次普通伤害判定，包含未命中及扣血前的原值；每次出手或反击开始时清空。 */
        HeroBattleDamageAction.Result lastDamage;
        /** 对应最近一次普攻或主动伤害的原配置，供复制末段伤害的怒气斩击沿用演出。 */
        int lastDamageBuffId;
        /** 当前单位本次出手已判定的带符号总伤害，供旧伤害换盾使用，不受扣盾或剩余生命影响。 */
        long totalDamage;
        /** 当前技能第一批非空目标，供后续101排除这些单位，下次出手前清空。 */
        Set<Integer> skillGoals = Set.of();
        /** 当前技能目标上下文与是否为普攻反击。 */
        int target;
        boolean queued;
        /** 保存动作上下文，不设置默认随机。 */
        AttackContext(HeroBattleElementRules elements, java.util.function.DoublePredicate decision) {
            this.elements = elements;
            this.decision = decision;
        }
    }

    /** 当前回合，从入场0开始，由战场在到期检查时点显式推进。 */
    private int round;
    /** 本场Buff编号单调递增，实例移除后也不复用，失败时回滚编号。 */
    private long nextBuffInstance = 1;
    /** 已完成的移除记录，区分到期、驱散和替换；失败时回滚。 */
    private final List<Removal> removals = new ArrayList<>();

    /** 移除前完整实例与原因；不等同于完整战报协议。 */
    public record Removal(int unitId, HeroBattleBuffState.Entry entry, String reason) {}

    /** 当前伤害帧仅在187/188/189和伤害处理期间有效，额外伤害不重入189。 */
    private DamageFrame damageFrame;
    /** 177触发期间使用当前命中的战报伤害；嵌套扣血结束后恢复外层记录。 */
    private Damage healthThresholdDamage;
    /** 180 派发期间该目标仍可接受在死亡清理前查状态的条件节点。 */
    private int deathTriggerId;
    /** 成功的伤害记录；根动作失败时与血量及Buff一起回滚。 */
    private final List<Damage> damages = new ArrayList<>();
    /** 配置计算伤害、护盾消耗、旧战报扣血与实际血量变化分别保留。 */
    public record Damage(int buffId, int sourceId, int targetId, long incoming,
                         long absorbed, long reported, long actual, boolean dead) {}
    /** 本次可被契约修改的扣血前伤害绝对量。 */
    private static final class DamageFrame {
        /** 原始伤害配置，额外伤害沿用。 */
        final int buffId;
        /** 扣减前原始伤害；爱德华受击按原始比例计算层数。 */
        final long incoming;
        /** 当前剩余伤害，被199监听减少。 */
        long remaining;
        /** true表示105固定伤害，不消耗旧234格挡盾。 */
        final boolean fixedAttack;
        /** 234将本次HitType改为BLOCK；不改普通计算器独立的原始格挡布尔值。 */
        boolean blockShield;
        /** 火灵印记读取实际扣盾后的带符号伤害，不能用上一次攻击或整组总量。 */
        long reported;
        DamageFrame(int buffId, HeroBattleDamageAction.Result hit, boolean fixedAttack) {
            this(buffId, Math.negateExact(hit.initialDamage()), Math.negateExact(hit.damage()), fixedAttack);
        }

        /** 监听取初始值，分摊和扣盾基于附伤后的当前值。 */
        DamageFrame(int buffId, long initial, long remaining, boolean fixedAttack) {
            this.buffId = buffId;
            this.incoming = initial;
            this.remaining = remaining;
            this.fixedAttack = fixedAttack;
        }
    }

    /** 本场事件调度器，与本场Actor使用同一实例。 */
    private final HeroBattleEventProcessor events = new HeroBattleEventProcessor();
    /** 成功发生的事件顺序，失败事务会一起撤回。 */
    private final List<Signal> signals = new ArrayList<>();
    /** 单位编号与被动技能编号组成安装键；每场只安装一次，不以重复打开页面叠层。 */
    private final Set<String> installed = new HashSet<>();
    /** 当前嵌套调用深度，0表示没有正在执行的事务。 */
    private int depth;
    /** 单次根调用累计发出的事件数，用于拒绝横向大量派发的失控配置。 */
    private int steps;
    /** 首次动作或事件开始后不可追加入场被动。 */
    private boolean started;

    /** 事件时点的双方血量与携带者最近治疗量，便于核对先事件后回血。 */
    public record Signal(int event, int carrierId, int targetId, long carrierHp,
                         long targetHp, long lastTreatment) {}

    /** 即时治疗配置，比例为万分比。 */
    public record Effect(int buffId, int attackRate) {}
    /** 已验证的完整动作，避免混有未知效果时执行一半。 */
    public record Plan(HeroBattleTargetUtils.Plan targets, List<Effect> effects) {
        /** 防止调用方修改预检后的效果顺序。 */
        public Plan {
            effects = List.copyOf(effects);
        }
    }
    /** 本场生命与站位状态；独立治疗入口的攻击、施疗和受疗基值可在绑定战斗属性池前提供。 */
    public record State(Actor actor, int faction, int position, long hp, long maxHp,
                        long attack, long treatment, long treatmentRate, long receivedRate) {
        /** 当前子集仅接受生命上限有效的英雄单位。 */
        public State {
            Objects.requireNonNull(actor);
            if (position <= 0 || maxHp <= 0 || hp < 0 || hp > maxHp) {
                throw new IllegalArgumentException("治疗单位状态无效");
            }
        }

        /** 保持单位与属性不变，仅产生新的本场生命快照。 */
        private State withHp(long value) {
            return new State(actor, faction, position, value, maxHp, attack,
                treatment, treatmentRate, receivedRate);
        }

        /** 固定血量镜像的上限可以上升，当前生命及其他单位状态不随之变化。 */
        private State withMaxHp(long maximum) {
            return new State(actor, faction, position, hp, maximum, attack, treatment, treatmentRate, receivedRate);
        }

        /** 助战换位保留单位身份、生命和全部属性；站位用于后续行动和选人。 */
        private State withPosition(int value) {
            return new State(actor, faction, value, hp, maxHp, attack, treatment, treatmentRate, receivedRate);
        }
    }

    /** 只有当前已上场的普通位可当成技能目标；替补和换下的阵亡英雄从该集合移除。 */
    private java.util.stream.Stream<State> fieldUnits() {
        return units.values().stream().filter(unit -> unit.position() != HeroBattleChapterScenario.RESERVE_POSITION);
    }
    /** 供按速度、攻击或状态选择的目标延后读取本场属性，女神虚拟来源没有英雄职业。 */
    private HeroBattleTargetUtils.Unit target(State unit) {
        int unitId = unit.actor().id();
        var data = combat.get(unitId);
        java.util.function.LongSupplier speed = data == null ? null : () -> data.attributes().get(101);
        java.util.function.LongSupplier attack = data == null ? null : () -> data.attributes().get(220);
        return new HeroBattleTargetUtils.Unit(unitId, unit.faction(), unit.position(),
            unit.attack(), unit.hp(), unit.maxHp(), speed, attack, type -> hasStatus(unitId, type),
            data == null || !units.containsKey(unitId) ? null : data.identity().job(),
            data == null || !units.containsKey(unitId) ? null : data.identity().element());
    }

    /** 基础治疗、战报治疗值、实际生命变化；满血时后者可为0。 */
    public record Recovery(int buffId, int sourceId, int targetId, long base,
                           long reported, long actual) {}

    /** 创建独立战场；重复单位编号拒绝，避免状态互相覆盖。 */
    public HeroBattleHealingExecutor(HeroSkillPanelRules rules, List<State> initial) {
        this(rules, initial, inferredRandom(new Random()));
    }

    /**
     * 待审：旧RandomUtils.isHit(int)缺失，经用户授权参考现有RandomUtil.isHit(double)推算。
     * 暂按整数/10000D且nextDouble<=概率；上线前须对照正式服审查，不宣称已证实等价。
     */
    public static RandomDecision inferredRandom(Random generator) {
        Objects.requireNonNull(generator);
        return new RandomDecision() {
            /** 非正概率不抽样；其余沿现有RandomUtil的<=边界，整数换算部分待审。 */
            public boolean hit(int configuredRate) {
                return configuredRate > 0 && generator.nextDouble() <= configuredRate / 10000D;
            }
            /** 沿已核对的旧RandomUtil.randomList使用[0,bound)下标。 */
            public int index(int bound) {
                return generator.nextInt(bound);
            }
        };
    }

    /** 注入已核对的随机决策，测试可固定命中及选人；不在执行器内隐藏概率规则。 */
    public HeroBattleHealingExecutor(HeroSkillPanelRules rules, List<State> initial, RandomDecision random) {
        this(rules, initial, random, false);
    }

    /** 公会战冻结队伍启用固定当前生命规则，普通调用保持已覆盖的生命策略。 */
    HeroBattleHealingExecutor(HeroSkillPanelRules rules, List<State> initial, RandomDecision random,
                              boolean fixedHealth) {
        this.rules = Objects.requireNonNull(rules);
        this.random = random;
        this.fixedHealth = fixedHealth;
        for (var unit : initial) {
            buffs.put(unit.actor().id(), new HeroBattleBuffState());
            if (units.put(unit.actor().id(), unit) != null) {
                throw new IllegalArgumentException("治疗战场单位编号重复");
            }
        }
    }

    @Override
    public boolean physicalSkill(Actor actor) {
        return requireCombat(actor.id()).identity().damageType() == 1;
    }

    /** 执行已预检的技能、先手驱散和怒气后续。先手技能沿原规则无视控制选取自身。 */
    @Override
    public void skill(Actor actor, HeroBattleSkillUtils.Skill skill) {
        if (attackContext == null) throw new UnsupportedOperationException("普通攻击缺少根动作上下文");
        var source = require(actor.id());
        trace.add(new Trace("skill.begin", round, actor.id(), attackContext.target,
            skill.skillId(), skill, null, null, ""));
        var plan = rules.effectPlan(skill.skillId(), skill.level());
        if (plan != null) {
            // 日服 ActionInfo 只为指定反击提供根目标。普通出手的空选择器不能沿用上一根或外部靶子。
            var context = attackContext.queued ? List.of(target(require(attackContext.target)))
                : List.<HeroBattleTargetUtils.Unit>of();
            executeEffects(plan.arts(), source, context, skill);
        } else {
            executeSkillArts(actor, skill, source);
        }
        trace.add(new Trace("skill.end", round, actor.id(), attackContext.target,
            skill.skillId(), skill, null, null, ""));
    }

    /** 旧技能沿用各自已验证的专用动作。 */
    private void executeSkillArts(Actor actor, HeroBattleSkillUtils.Skill skill, State source) {
        for (var art : rules.damageSkillArts(skill)) {
            var living = fieldUnits().filter(u -> u.hp() > 0 && !u.actor().isDead()).map(this::target).toList();
            var fallen = art.targets().selectors().contains(5) ? fieldUnits()
                .filter(this::canRevive).map(this::target).toList() : List.<HeroBattleTargetUtils.Unit>of();
            var context = List.of(target(require(attackContext.target)));
            var plan = withExtraTargets(art.targets(), actor.id());
            var targets = skill.first()
                    ? HeroBattleTargetUtils.select(plan, target(source), living, fallen, context,
                        false, random::index, null)
                    : selectActionTargets(plan, source, living, fallen, context, attackContext.queued, null);
            if (attackContext.skillGoals.isEmpty() && !targets.isEmpty()) {
                attackContext.skillGoals = targets.stream().map(HeroBattleTargetUtils.Unit::id)
                    .collect(java.util.stream.Collectors.toUnmodifiableSet());
            }
            for (int buffId : art.buffs()) {
                if (rules.battleDirectHealing(buffId)) {
                    applyHealingEffects(rules.battleHealing(buffId - 100).effects(), source, targets);
                    continue;
                }
                var attackHealing = rules.attackHealing(buffId);
                if (attackHealing != null) {
                    applyAttackHealing(buffId, attackHealing, source, targets);
                    continue;
                }
                var resurrection = rules.battleResurrection(buffId);
                if (resurrection != null) {
                    for (var target : targets) {
                        resurrect(buffId, resurrection, source, require(target.id()));
                    }
                    continue;
                }
                int healingRate = rules.battleDamageHealingRate(buffId);
                if (healingRate > 0) {
                    applyDamageHealing(buffId, healingRate, source, targets);
                    continue;
                }
                if (rules.battleProjectile(buffId)) {
                    recordPresentation(buffId, actor.id(), targets);
                    continue;
                }
                var branch = rules.battleRandomArt(buffId);
                if (branch != null) {
                    for (var target : targets) {
                        if (!actor.interrupted(target.id()) && require(target.id()).hp() > 0) {
                            var selected = actionDecision().test(branch.chance() / 10000D) ? branch.hit() : branch.miss();
                            applyImmediateArts(List.of(selected), actor.id(), List.of(target));
                        }
                    }
                    continue;
                }
                var selection = rules.battleArtSelection(buffId);
                if (selection != null) {
                    applySelectedArts(selection, source, targets);
                    continue;
                }
                if (rules.battleRoundListener(buffId) || rules.towerFixedRoundListener(buffId)
                        || rules.battleSoulMarkDeathListener(buffId)
                        || rules.battleReactiveProtection(buffId) != null || rules.battleFlameShieldRate(buffId) > 0) {
                    for (var target : targets) {
                        installBuffListener(buffId, actor.id(), target.id());
                    }
                    continue;
                }
                if (rules.battleFrozen(buffId)) {
                    for (var target : targets) {
                        applyFrozen(buffId, actor.id(), target.id(), attackContext.decision);
                    }
                    continue;
                }
                if (rules.battleDizzy(buffId)) {
                    for (var target : targets) {
                        applyDizzy(buffId, actor.id(), target.id(), attackContext.decision);
                    }
                    continue;
                }
                if (rules.battleSimpleControl(buffId)) {
                    for (var target : targets) {
                        applySimpleControl(buffId, actor.id(), target.id(), attackContext.decision);
                    }
                    continue;
                }
                if (rules.battleJobCondition(buffId)) {
                    applyJobCondition(buffId, actor.id(), targets);
                    actor.restore();
                    continue;
                }
                if (rules.battleLowerSpeedCondition(buffId)) {
                    applyLowerSpeedCondition(buffId, actor.id(), targets);
                    actor.restore();
                    continue;
                }
                var overflow = rules.battleOverflowHealing(buffId);
                if (overflow != null) {
                    applyOverflowHealing(buffId, overflow, source, targets);
                    continue;
                }
                if (rules.dailyDungeonCondition(buffId)) {
                    applyDailyCondition(buffId, actor.id(), targets);
                    actor.restore();
                    continue;
                }
                if (rules.battleStatusCondition(buffId)) {
                    applyStatusCondition(buffId, actor.id(), targets);
                    actor.restore();
                    continue;
                }
                if (rules.battleBlockShield(buffId)) {
                    for (var target : targets) {
                        applyBlockShield(buffId, actor.id(), target.id());
                    }
                    continue;
                }
                if (rules.dailySoulWard(buffId) != 0) {
                    for (var target : targets) {
                        installBuffListener(buffId, actor.id(), target.id());
                    }
                    continue;
                }
                var detonation = rules.dailyDetonate(buffId);
                if (detonation != null) {
                    for (var target : targets) {
                        detonate(buffId, detonation, actor.id(), target.id());
                    }
                    continue;
                }
                if (rules.battleDirectAttribute(buffId)) {
                    applyDirectAttributes(buffId, actor.id(), targets);
                    continue;
                }
                var soulMark = rules.battleSoulMark(buffId);
                if (!soulMark.isEmpty()) {
                    applySoulMark(buffId, soulMark, actor, targets);
                    continue;
                }
                var dispelDamage = rules.battleDispelDamage(buffId);
                if (dispelDamage != null) {
                    applyDispelDamage(buffId, dispelDamage, actor, targets);
                    continue;
                }
                if (rules.battleAttackStealRate(buffId) > 0) {
                    for (var target : targets) {
                        if (require(target.id()).hp() > 0 && !actor.interrupted(target.id())) {
                            installBuff(actor.id(), target.id(), rules.battleBuff(buffId), 0);
                        }
                    }
                    continue;
                }
                if (rules.battleOnceAttribute(buffId)) {
                    applyOnceAttribute(buffId, source, targets);
                    continue;
                }
                if (rules.battleControlDispel(buffId)) {
                    for (var target : targets) {
                        removed(target.id(), buffs.get(target.id()).removeControls(), "dispel");
                    }
                    continue;
                }
                if (rules.battleStatusImmunity(buffId)) {
                    for (var target : targets) {
                        installBuff(actor.id(), target.id(), rules.battleBuff(buffId), 0);
                    }
                    continue;
                }
                var angerStrike = rules.battleAngerStrike(buffId);
                if (angerStrike != null) {
                    for (var target : targets) {
                        applyAngerStrike(angerStrike, source, target);
                    }
                    continue;
                }
                int removeCount = rules.battleDebuffRemovalCount(buffId);
                if (removeCount >= 0) {
                    for (var target : targets) {
                        if (require(target.id()).hp() > 0 && !require(target.id()).actor().isDead()
                                && !actor.interrupted(target.id())) {
                            removed(target.id(), buffs.get(target.id()).removeDebuffs(removeCount), "dispel");
                        }
                    }
                    continue;
                }
                double gainRemovalChance = rules.battleGainRemovalChance(buffId);
                if (gainRemovalChance > 0D) {
                    removeEnemyGain(actor, targets, gainRemovalChance);
                    continue;
                }
                int stealLimit = rules.jannaGainStealLimit(buffId);
                if (stealLimit > 0) {
                    for (var target : targets) {
                        if (require(target.id()).hp() > 0 && !actor.interrupted(target.id())) {
                            stealJannaGains(source, stealLimit);
                        }
                    }
                    continue;
                }
                if (rules.attackDamageOverTime(buffId) != null) {
                    for (var target : targets) {
                        applyAttackDamageOverTime(buffId, actor.id(), target.id(), attackContext.decision);
                    }
                    continue;
                }
                if (rules.battleDebuffDamageMarker(buffId)) {
                    for (var target : targets) {
                        if (require(target.id()).hp() > 0 && !actor.interrupted(target.id())) {
                            installBuff(actor.id(), target.id(), rules.battleBuff(buffId), 0);
                        }
                    }
                    continue;
                }
                var processed = ordinaryDamage(buffId, actor.id(), targets.stream().map(HeroBattleTargetUtils.Unit::id).toList(),
                    requireCombat(actor.id()).identity().damageType(), skill.activeType() == 1, actor.skillEnergy(),
                    attackContext.elements, attackContext.decision);
                if (rules.nanakoDamageChain(buffId)) {
                    nanakoFollowup(buffId - 2233200, actor.id(), targets.stream().map(HeroBattleTargetUtils.Unit::id).toList());
                } else {
                    applyDamageFollowup(buffId, actor.id(), targets, processed);
                }
                actor.restore();
            }
        }
    }

    /** 按预检的动作树逐组施放。每个效果扫完整组后才向下传递成功目标。 */
    private void executeEffects(List<BattleEffectPlan.Art> arts, State source,
                                List<HeroBattleTargetUtils.Unit> context, HeroBattleSkillUtils.Skill skill) {
        int sourceId = source.actor().id();
        for (var art : arts) {
            var living = fieldUnits().filter(unit -> unit.hp() > 0 && !unit.actor().isDead())
                .map(this::target).toList();
            var selection = skill == null ? art.targets() : withExtraTargets(art.targets(), sourceId);
            var targets = selectActionTargets(selection, source, living, fallenTargets(selection), context,
                // ActionInfo 只让原普攻反击强制继承目标。指定技能仍按各段显式选择器重选。
                skill != null && attackContext.queued && skill == source.actor().generalAttack(), null);
            // 圣龙「自身」仅作随机分支和表现的执行锚点。两条子动作均重新选人，不能将龙写成受击者。
            if (dragons.containsKey(sourceId) && selection.selectors().equals(List.of(1))) {
                targets = living.stream().filter(unit -> unit.faction() != source.faction()).limit(1).toList();
            }
            if (skill != null && attackContext.skillGoals.isEmpty()) {
                attackContext.skillGoals = targets.stream().map(HeroBattleTargetUtils.Unit::id)
                    .collect(java.util.stream.Collectors.toUnmodifiableSet());
            }
            for (var effect : art.effects()) {
                executeEffect(effect, source, targets, skill);
                source.actor().restore();
            }
        }
    }

    /** 表现和整组伤害同样可以带子动作。监听及定时效果只在其事件时点展开。 */
    private void executeEffect(BattleEffectPlan.Effect effect, State source,
                               List<HeroBattleTargetUtils.Unit> targets, HeroBattleSkillUtils.Skill skill) {
        int sourceId = source.actor().id();
        var affected = new ArrayList<HeroBattleTargetUtils.Unit>();
        switch (effect.type()) {
            case 2, 3, 5, 8, 10, 11, 13 -> {
                recordPresentation(effect.buffId(), sourceId, targets);
                affected.addAll(targets);
            }
            case 109 -> {
                for (var primary : targets) {
                    randomDamage(effect, source, primary);
                }
            }
            case 100, 104, 108, 111, 112, 113 -> {
                var ids = targets.stream().map(HeroBattleTargetUtils.Unit::id).toList();
                var hit = ordinaryDamage(effect.buffId(), effect, sourceId, ids, requireCombat(sourceId).identity().damageType(),
                    skill != null && skill.activeType() == 1, source.actor().skillEnergy(), attackContext.elements, actionDecision());
                targets.stream().filter(unit -> hit.contains(unit.id())).forEach(affected::add);
            }
            default -> {
                for (var unit : targets) {
                    var defender = require(unit.id());
                    // 复活、封魂和死亡检查都可处理尸体。215、219 仅在死亡回调窗口内读取阵亡者印记。
                    boolean acceptsDeath = switch (effect.type()) {
                        case 150, 154, 222, 328 -> true;
                        case 210 -> unit.id() == deathTriggerId && dragons.containsKey(sourceId);
                        case 215, 219 -> unit.id() == deathTriggerId;
                        default -> false;
                    };
                    if ((defender.actor().isDead() && !acceptsDeath) || source.actor().interrupted(unit.id())) {
                        continue;
                    }
                    if (applyEffect(effect, source, defender)) {
                        affected.add(unit);
                    }
                }
            }
        }
        if (!affected.isEmpty() && !effect.children().isEmpty()) {
            executeEffects(effect.children(), source, affected, skill);
        }
    }

    /** 109 从累计权重选总人数，先随机抽取其余目标，再追加原目标。每段独立取倍率和控制率。 */
    private void randomDamage(BattleEffectPlan.Effect effect, State source, HeroBattleTargetUtils.Unit primary) {
        int roll = randomIndex(10_000);
        int index = 0;
        while (roll >= effect.value(index)) {
            index += 5;
        }
        var enemies = new ArrayList<>(fieldUnits().filter(unit -> unit.faction() != source.faction() && unit.hp() > 0)
                .map(this::target).toList());
        int count = Math.min(effect.value(index + 1), enemies.size());
        var selected = new ArrayList<HeroBattleTargetUtils.Unit>();
        for (int i = 1; i < count; i++) {
            selected.add(enemies.remove(randomIndex(enemies.size())));
        }
        selected.add(primary);
        for (int i = 0; i < selected.size(); i++) {
            var target = selected.get(i);
            var segment = new BattleEffectPlan.Effect(effect.spec(), List.of(effect.value(i * 5 + 2)),
                    effect.percent(), effect.copyTarget(), effect.life(), List.of());
            int id = source.actor().id();
            ordinaryDamage(effect.buffId(), segment, id, List.of(target.id()), requireCombat(id).identity().damageType(),
                    true, 0, attackContext.elements, actionDecision());
            if (effectHit(effect.value(i * 5 + 3) / 10000D)) {
                executeEffects(effect.children(), source, List.of(target), null);
            }
        }
    }

    /** 旧 getDeBuffs 只统计普通负面，控制效果独立分类。 */
    private int debuffCount(int target) {
        return (int) buffs.get(target).snapshot().stream().filter(entry -> entry.spec().effect() == 2).count();
    }

    /** 返回本目标能否立即进入子链。默认类控制与诅咒保留外层附着和专有命中两次判定。 */
    private boolean applyEffect(BattleEffectPlan.Effect effect, State source, State defender) {
        int from = source.actor().id();
        int to = defender.actor().id();
        int id = effect.buffId();
        double chance = effect.chance();
        // CBuff.isResistanceBuff 只跳过控制类和有专属抗性的减益。中性封魂、感电、无抗性的诅咒仍先抽一次。
        if (!BattleStatusEffects.resistanceOnly(effect) && !effectHit(chance)) {
            return false;
        }
        if (effect.type() == 1201 || effect.type() == 1203 || effect.type() == 1205 || effect.type() == 1206) {
            applyAttackDamageOverTime(id, from, to, this::effectHit);
            return false;
        }
        switch (effect.type()) {
            case 120 -> { return true; }
            case 163 -> {
                installBuff(from, to, effect.spec(), 0);
                updateMaximumHealth(from, to, id, effect.value(0));
            }
            case 1301 -> {
                // AttackActionBuffHandler 忽略 value 中的数值，按原普攻并使用触发者作为目标。
                queueGeneralAttack(source.actor(), to);
            }
            case 134 -> {
                if (!hasStatus(to, 1009)) {
                    long amount = Math.addExact(percent(source.maxHp(), effect.value(0)),
                            percent(defender.maxHp(), effect.value(1)));
                    replenish(id, source, defender, amount);
                }
            }
            case 150 -> {
                if (canRevive(defender)) {
                    revive(id, source, defender, percent(defender.maxHp(), effect.value(0)));
                }
            }
            case 130, 131 -> {
                if (!hasStatus(to, 1009)) {
                    long basis = effect.type() == 130 ? requireCombat(from).attributes().get(220) : source.maxHp();
                    replenish(id, source, defender, percent(basis, effect.value(0)));
                }
            }
            case 132 -> {
                if (effect.value(1) != 0 && requireCombat(from).identity().damageType() != effect.value(1)) return false;
                // 暴击监听读取现场初始伤害；直接后继在伤害帧退出后取同一施法者最近一击。
                if (!hasStatus(to, 1009)) {
                    if (damageFrame != null) {
                        replenish(id, source, defender, percent(damageFrame.incoming, effect.value(0)));
                    } else if (attackContext != null && attackContext.damageSourceId == from) {
                        var hit = attackContext.lastDamage;
                        if (hit != null && !hit.missed()) {
                            replenish(id, source, defender, Math.absExact(percent(hit.initialDamage(), effect.value(0))));
                        }
                    }
                }
            }
            // 151 共享同源同类型的叠层上限；日服攻击前回调为空，不消费怒气。
            case 140, 141, 151, 160 -> {
                installBuff(from, to, effect.spec(), 0);
                if (effect.value(0) != 0) {
                    requireCombat(to).attributes().addBase(effect.value(0), effect.value(1));
                }
            }
            case 142 -> applySoulMark(id, rules.battleSoulMark(id), source.actor(), List.of(target(defender)));
            case 143, 146, 196, 205, 231, 350, 352, 601, 652,
                 156, 157, 306, 307, 308, 309, 310, 311, 312, 313, 314, 315, 316, 319, 320, 321, 322, 325, 327 -> {
                int limit = switch (effect.type()) {
                    case 156, 157 -> effect.value(2);
                    case 307 -> 1;
                    default -> 0;
                };
                var definition = new Definition(id, effect.type(), 0, List.of(), 0, false, limit);
                installListener(from, defender.actor(), effect.spec(), definition);
                return false;
            }
            case 145 -> {
                // 林之印先叠在目标，再给来源加攻；达层不消印，门槛效果按冲突组替换。
                installBuff(from, to, effect.spec(), 0);
                executeEffects(List.of(effect.children().getFirst()), source, List.of(target(source)), null);
                if (forestLayers(from, to) >= effect.value(1)) {
                    // 日服 executeBuffArt 的第二参是目标，第三参是施法者；三层易伤实际落在原攻击者身上。
                    executeEffects(List.of(effect.children().getLast()), defender, List.of(target(source)), null);
                }
                return false;
            }
            case 159 -> {
                // 同一击反伤可以先行结算阵亡，不能在清理完成后重新挂上偷速。
                if (!source.actor().isDead()) {
                    installBuff(from, to, effect.spec(), effect.value(0));
                }
            }
            case 161, 168 -> {
                int type = effect.value(0);
                long value = percent(requireCombat(from).attributes().get(type), effect.value(1));
                if (effect.type() == 168) {
                    value = Math.addExact(value, percent(requireCombat(to).attributes().get(type), effect.value(2)));
                }
                installBuff(from, to, effect.spec(), value);
                requireCombat(to).attributes().addBase(type, value);
            }
            case 165 -> {
                // 原表按施放时全队同系人数取快照（含阵亡），到期撤销同一增量。
                long count = fieldUnits().filter(unit -> unit.faction() == source.faction()
                    && requireCombat(unit.actor().id()).identity().element() == effect.value(2)).count();
                long bonus = Math.addExact(effect.value(0), Math.multiplyExact(count, effect.value(3)));
                installBuff(from, to, effect.spec(), bonus);
                requireCombat(to).attributes().addBase(effect.value(1), bonus);
            }
            // 351 与 1401 只保存状态，后续属性仍由原动作树执行。
            case 153, 323, 324, 329, 330, 332, 351, 1401 -> installBuff(from, to, effect.spec(), 0);
            case 154 -> {
                resurrect(id, effect.value(0), source, defender, () ->
                        executeEffects(effect.children(), source, List.of(target(defender)), null));
                return false;
            }
            case 199 -> {
                // 专用监听覆盖通用触发逻辑，配置的属性子动作不会在建约或转伤时执行。
                if (fieldUnits().anyMatch(unit -> unit.faction() != source.faction() && unit.hp() > 0)) {
                    establishContract(id, from, to);
                }
                return false;
            }
            case 215 -> {
                if (!hasStatus(to, effect.value(0))) {
                    source.actor().interrupt(from);
                }
                return !source.actor().interrupted(to);
            }
            case 650 -> fillFrontPositions(effect, source);
            case 651 -> {
                var shelter = shelters.getOrDefault(from, BattleBearShelter.EMPTY);
                if (shelter.canSummon(round, effect.value(1))) {
                    installBuff(from, from, effect.spec(), percent(source.maxHp(), effect.value(0)));
                }
            }
            // 日服 AngerAddBuffHandler.handle 为空，配置的负值不产生怒气事件。
            case 164 -> { return false; }
            case 167 -> {
                installBuff(from, to, effect.spec(), 0);
                requireCombat(to).attributes().addOnce(effect.value(0), effect.value(1));
            }
            case 1303 -> queueLinkedSkill(effect, source.actor(), to);
            case 1451 -> {
                installBuff(from, from, effect.spec(), 0);
                queueLinkedSkill(effect, source.actor(), from);
            }
            case 1452 -> {
                installBuff(from, to, effect.spec(), 0);
                source.actor().switchSkill(effect.value(0), effect.value(1), rules);
            }
            case 203 -> {
                if (!blocksDebuff(to, effect.spec())) {
                    installBuff(from, to, effect.spec(), 0);
                }
                return false;
            }
            case 201, 331 -> {
                installBuff(from, to, effect.spec(), 0);
                return false;
            }
            case 170, 171, 172, 173, 174, 175, 177, 180, 181, 182, 187, 188, 190, 191, 192, 194, 236, 510 -> {
                int limit = effect.type() == 175 || effect.type() == 177 ? effect.value(1) : 0;
                int event = effect.type() == 510 ? 195 : effect.type();
                var arts = effect.children().stream().map(art -> new Art(art.targets().artId(),
                    art.sourceType(), !art.targets().selectors().isEmpty())).toList();
                // Becritical 只响应施加者打出的暴击。其余监听沿原事件上下文分派。
                var definition = new Definition(id, event, 0, arts, event == 174 ? effect.value(0) : 0,
                    event == 175 && effect.value(0) == 1, limit);
                installListener(from, defender.actor(), effect.spec(), definition);
                return false;
            }
            // UseLimit 以施法者和效果编号在本场计次，仅成功消费后进入子动作。
            case 210 -> {
                return source.actor().useLimitedEffect(id, effect.value(0));
            }
            case 212 -> {
                return effect.values().contains(requireCombat(to).identity().job());
            }
            case 216 -> {
                return buffs.get(to).snapshot().stream().filter(entry -> entry.spec().type() == effect.value(0))
                        .count() >= effect.value(1);
            }
            case 217 -> {
                return debuffCount(to) == effect.value(0);
            }
            case 221 -> {
                var branch = effect.children().get(effectHit(effect.value(0) / 10_000D) ? 0 : 1);
                executeEffects(List.of(branch), source, List.of(target(defender)), null);
                return false;
            }
            case 218 -> {
                return healthCondition(effect, source, defender);
            }
            case 219 -> {
                return effect.values().stream().anyMatch(type -> type != 0 && hasStatus(to, type));
            }
            case 222 -> { return defender.actor().isDead(); }
            case 1102, 1103 -> {
                return removeForFollowup(effect, to);
            }
            case 244 -> {
                applySpeedBranch(id, source, List.of(target(defender)));
                return false;
            }
            case 241 -> {
                var candidates = effect.children();
                var child = candidates.get(randomIndex(candidates.size()));
                executeEffects(List.of(child), source, List.of(target(defender)), null);
                return false;
            }
            case 302 -> transferDebuffs(source, to, effect.value(1));
            case 501 -> {
                // 已拍板 2B：只保留受击方魔法易伤实例，不增加其施法属性 272。
                installBuff(from, to, effect.spec(), 0);
            }
            case 328, 1001, 1004, 1005, 1006, 1009, 1010, 1013, 1015 -> {
                int hits = effect.type() == 1004 ? (effect.value(0) == 0 ? 999 : effect.value(0)) : 0;
                return installControl(id, from, to, this::effectHit, effect.type(), chance,
                    BattleStatusEffects.resistance(effect.type()), hits);
            }
            case 1007, 1202, 1204, 1207 -> {
                return installDebuff(effect, from, defender.actor());
            }
            case 1008 -> installBuff(from, to, effect.spec(),
                effect.value(2) != 0 ? percent(source.maxHp(), effect.value(2))
                    : Math.absExact(percent(requireCombat(from).attributes().get(220), effect.value(3))));
            default -> throw new IllegalArgumentException("动作效果尚未支持：" + id);
        }
        return true;
    }

    /** 处理器内独立判抗性。封印只阻断被动，感电等候受击，诅咒的子动作留到到期回合。 */
    private boolean installDebuff(BattleEffectPlan.Effect effect, int from, Actor target) {
        int to = target.id();
        if (hasStatus(to, 152)) {
            return false;
        }
        int key = BattleStatusEffects.resistance(effect.type());
        double resistance = key == 0 ? 0 : requireCombat(to).attributes().rate(key);
        if (!effectHit(effect.chance() * (1D - resistance))) {
            return false;
        }
        var entry = installBuff(from, to, effect.spec(), 0);
        if (effect.type() == 1007) {
            target.control(1007, true);
        } else if (effect.type() == 1204) {
            target.listen(new Listener(entry.instanceId(), from, new Definition(effect.buffId(), 1204, 0, List.of())));
        }
        return effect.type() == 1202;
    }

    /** 血线检查 0 读目标、1 读施法者、2 读本方在场存活者的总生命比例，等号归高血线。 */
    private boolean healthCondition(BattleEffectPlan.Effect effect, State source, State defender) {
        double rate;
        if (effect.value(2) == 2) {
            long hp = 0;
            long maximum = 0;
            for (var unit : fieldUnits().filter(u -> u.faction() == source.faction()
                    && u.hp() > 0 && !u.actor().isDead()).toList()) {
                hp = Math.addExact(hp, unit.hp());
                maximum = Math.addExact(maximum, unit.maxHp());
            }
            rate = hp / (double) maximum;
        } else {
            var unit = effect.value(2) == 1 ? source : defender;
            rate = unit.hp() / (double) unit.maxHp();
        }
        double threshold = effect.value(0) / 10000D;
        return effect.value(1) == 0 ? rate < threshold : rate >= threshold;
    }

    /** AbstractRemoveBuffHandler 按安装顺序移除。只有本目标实际移除成功才满足条件 1。 */
    private boolean removeForFollowup(BattleEffectPlan.Effect effect, int targetId) {
        var state = buffs.get(targetId);
        int count = 0;
        for (var entry : state.snapshot()) {
            int kind = entry.spec().effect();
            boolean matches = effect.type() == 1103 ? kind == 1 : kind == 2 || kind == 3;
            if (matches && entry.expiresAt() < 999 && entry.spec().dispelled()) {
                var cleared = state.removeInstance(entry.instanceId());
                removed(targetId, cleared, "dispel");
                count += cleared.size();
                if (effect.value(0) > 0 && count >= effect.value(0)) {
                    break;
                }
            }
        }
        return count > 0 || effect.value(1) == 0;
    }

    /** 被动反击与普通反击走同一条行动队列，禁止反击再触发反击。 */
    private void queueGeneralAttack(Actor source, int targetId) {
        if (attackContext == null) {
            throw new IllegalStateException("反击动作没有技能根事务");
        }
        var attack = source.generalAttack();
        rules.damageSkillArts(attack);
        attackContext.queue.addLast(new CounterAction(source.id(), targetId, attack));
    }

    /** 日服 1303 与 1451 均从 value 精确取档，前者保留受击来源，后者即使受控也强制播放。 */
    private void queueLinkedSkill(BattleEffectPlan.Effect effect, Actor source, int targetId) {
        if (attackContext == null) {
            throw new IllegalStateException("指定行动缺少战斗根事务");
        }
        var skill = linkedSkill(effect);
        long energy = effect.type() == 1451 ? 9999 : 0;
        attackContext.queue.addLast(new CounterAction(source.id(), targetId, skill, energy));
    }

    private HeroBattleSkillUtils.Skill linkedSkill(BattleEffectPlan.Effect effect) {
        var reference = new HeroEvolutionRules.Skill(effect.value(0), effect.value(1));
        return rules.battleSchedule(List.of(reference)).getFirst();
    }

    private boolean effectHit(double chance) {
        if (chance <= 0 || chance >= 1) {
            return chance >= 1;
        }
        return attackContext == null ? random.hit((int) Math.round(chance * 10000D)) : actionDecision().test(chance);
    }

    /** 每个敌人独立重选己方活人，从每人仍持有的限时可驱散减益中移走一层。 */
    private void transferDebuffs(State source, int recipient, int count) {
        var allies = fieldUnits().filter(unit -> unit.faction() == source.faction()
            && unit.hp() > 0 && !unit.actor().isDead()).collect(java.util.stream.Collectors.toCollection(ArrayList::new));
        boolean all = allies.size() <= count;
        for (int i = 0; i < count && !allies.isEmpty(); i++) {
            int donor = allies.remove(all ? 0 : randomIndex(allies.size())).actor().id();
            var candidates = buffs.get(donor).dispellable(2);
            if (candidates.isEmpty() || donor == recipient) {
                continue;
            }
            var entry = candidates.get(candidates.size() == 1 ? 0 : randomIndex(candidates.size()));
            removed(donor, buffs.get(donor).removeInstance(entry.instanceId()), "dispel");
            // 保留原到期轮和来源，不重掷命中。统一安装入口处理冲突、速度与战报。
            var spec = entry.spec();
            var moved = installBuff(entry.sourceId(), recipient, spec, entry.value(), entry.expiresAt());
            var actor = require(recipient).actor();
            switch (spec.type()) {
                case 160 -> {
                    var delta = rules.controlAttribute(spec.id());
                    requireCombat(recipient).attributes().addBase(delta.attribute(), delta.amount());
                }
                case 1001, 1007, 1009, 1011, 1013, 1015 -> actor.control(spec.type(), true);
                case 1204 -> actor.listen(new Listener(moved.instanceId(), moved.sourceId(),
                    new Definition(spec.id(), 1204, 0, List.of())));
            }
        }
    }

    /** 达到原怒气层数才执行后续斩击，向其他随机敌人复制末次判定的伤害，再清掉演算前的怒气。 */
    private void applyAngerStrike(HeroSkillPanelRules.AngerStrike strike, State source,
                                 HeroBattleTargetUtils.Unit target) {
        int sourceId = source.actor().id();
        if (require(target.id()).hp() <= 0 || source.actor().interrupted(target.id())) {
            return;
        }
        var anger = buffs.get(sourceId).snapshot().stream().filter(entry -> entry.spec().type() == 151).toList();
        int hits = Math.min(anger.size() / strike.layers(), strike.followups().size());
        if (hits == 0) {
            return;
        }
        for (int index = 0; index < hits && require(target.id()).hp() > 0; index++) {
            applyImmediateArts(List.of(strike.followups().get(index)), sourceId, List.of(target));
        }
        var last = attackContext.lastDamage;
        int hitBuffId = attackContext.lastDamageBuffId;
        if (last != null && !last.missed() && last.damage() < 0) {
            long damage = percent(Math.negateExact(last.damage()), strike.splashRate());
            var others = new ArrayList<>(fieldUnits().filter(unit -> unit.hp() > 0
                    && unit.faction() != source.faction() && unit.actor().id() != target.id()).toList());
            for (int index = 0; index < strike.splashTargets() && !others.isEmpty(); index++) {
                var victim = others.remove(others.size() == 1 ? 0 : random.index(others.size()));
                if (require(victim.actor().id()).hp() > 0) {
                    // 旧 addDamageBuff 直接采用末段伤害，不再执行普通攻击的前置监听和反击。
                    deductDamage(hitBuffId, sourceId, victim.actor().id(), damage);
                }
            }
        }
        // 执行这次斩击期间产生的新怒气属于下一次技能，保留原处理器的旧层快照语义。
        for (var entry : anger) {
            removed(sourceId, buffs.get(sourceId).removeInstance(entry.instanceId()), "anger-consumed");
        }
    }

    /** 混乱优先于倒戈，只有显式选择器逐次触发重选，继承的普攻反击目标继续沿用。 */
    private List<HeroBattleTargetUtils.Unit> selectActionTargets(HeroBattleTargetUtils.Plan plan, State source,
            List<HeroBattleTargetUtils.Unit> living, List<HeroBattleTargetUtils.Unit> fallen,
            List<HeroBattleTargetUtils.Unit> context, boolean inheritsCounterattackTarget, Set<Integer> skillGoals) {
        boolean confused = source.actor().hasControl(1011);
        boolean betrayed = source.actor().hasControl(1013);
        if (!confused && !betrayed && source.actor().hasControl(1015) && !plan.selectors().isEmpty()
                && !(inheritsCounterattackTarget && !context.isEmpty())) {
            int provocateur = buffs.get(source.actor().id()).snapshot().stream().filter(e -> e.spec().type() == 1015)
                .findFirst().orElseThrow(() -> new UnsupportedOperationException("挑衅缺少施加者实例")).sourceId();
            return living.stream().filter(unit -> unit.id() == provocateur).toList();
        }
        if ((!confused && !betrayed) || plan.selectors().isEmpty()
                || (inheritsCounterattackTarget && !context.isEmpty())) {
            return HeroBattleTargetUtils.select(plan, target(source), living, fallen,
                context, inheritsCounterattackTarget, random::index, skillGoals).stream()
                .filter(unit -> units.containsKey(unit.id())).toList();
        }
        // 混乱会在双方所有存活单位中选一个，包含出手英雄自己；倒戈排除自己。
        var candidates = confused ? living : living.stream().filter(unit -> unit.faction() == source.faction()
            && unit.id() != source.actor().id()).toList();
        if (candidates.isEmpty()) {
            return List.of();
        }
        // 旧随机选择在候选不足时保留原顺序，每个显式选择器都单独重选并覆盖前一次目标。
        if (candidates.size() == 1) {
            return candidates;
        }
        int index = 0;
        for (int ignored : plan.selectors()) {
            index = random.index(candidates.size());
        }
        return List.of(candidates.get(index));
    }

    /** 只向子动作传入本段成功产生结果的目标；旧命中判定未中仍有结果，附加失败则没有。 */
    private void applyDamageFollowup(int buffId, int sourceId, List<HeroBattleTargetUtils.Unit> targets,
            List<Integer> processed) {
        if (!processed.isEmpty() && rules.battleDamageFollowup(buffId)) {
            applyImmediateArts(buffId, sourceId, targets.stream().filter(target -> processed.contains(target.id())).toList());
        }
    }

    /** 旧临时数量只在使用显式选择器的有效出手时清除，由最终选择器使用。 */
    private HeroBattleTargetUtils.Plan withExtraTargets(HeroBattleTargetUtils.Plan plan, int sourceId) {
        if (plan.selectors().isEmpty() || (attackContext != null && attackContext.queued)) {
            return plan;
        }
        var extra = extraTargets.remove(sourceId);
        if (extra == null) {
            return plan;
        }
        int base = plan.count() == 0 ? 99 : plan.count();
        return new HeroBattleTargetUtils.Plan(plan.artId(), plan.selectors(), Math.addExact(base, extra), plan.values());
    }

    /** 生命及三档死亡条件只影响各自的子动作，沿旧命中与中断规则保留继承目标。 */
    private void applyDailyCondition(int buffId, int sourceId, List<HeroBattleTargetUtils.Unit> targets) {
        var source = require(sourceId);
        var selected = new ArrayList<HeroBattleTargetUtils.Unit>();
        for (var candidate : targets) {
            var defender = require(candidate.id());
            if (source.actor().interrupted(candidate.id())) {
                continue;
            }
            boolean deathCondition = (buffId >= 1083501 && buffId <= 1083503)
                    || (buffId >= 5053701 && buffId <= 5053703);
            boolean matched = deathCondition ? defender.actor().isDead()
                : defender.hp() > 0 && HeroBattleConditionUtils.apply(rules.battleHpCondition(buffId), source.actor(),
                    new HeroBattleConditionUtils.Health(sourceId, source.hp(), source.maxHp()),
                    new HeroBattleConditionUtils.Health(candidate.id(), defender.hp(), defender.maxHp()), List.of());
            if (matched) {
                selected.add(candidate);
            }
        }
        if (!selected.isEmpty()) {
            applyImmediateArts(buffId, sourceId, selected);
        }
    }

    /** 引爆消费同类到期伤害，沿旧有符号上限比较和固定伤害时点处理。 */
    private void detonate(int buffId, HeroSkillPanelRules.Detonation config, int sourceId, int targetId) {
        var source = require(sourceId);
        if (source.actor().interrupted(targetId) || require(targetId).actor().isDead()) {
            return;
        }
        long rawDamage = 0;
        for (var entry : buffs.get(targetId).snapshot()) {
            if (entry.spec().type() != config.type()) {
                continue;
            }
            // 主动引爆只消费原倍率，不执行自然到期的子动作。
            int id = entry.spec().id();
            var effect = rules.effect(id);
            int rate = effect != null && effect.type() == 1207 ? effect.value(0)
                : Objects.requireNonNull(rules.attackDamageOverTime(id)).rate();
            long attack = requireCombat(entry.sourceId()).attributes().get(220);
            long signed = Math.negateExact(percent(attack, rate));
            rawDamage = Math.addExact(rawDamage, signed);
            removed(targetId, buffs.get(targetId).removeInstance(entry.instanceId()), "detonate");
        }
        long damage = (long) (rawDamage * (config.rate() / 10000D));
        long limit = (long) (requireCombat(sourceId).attributes().get(220) * (config.attackLimit() / 10000D));
        if (damage != 0) {
            deductDamage(buffId, sourceId, targetId, Math.absExact(Math.min(damage, limit)));
        }
    }

    /** 逐目标应用固定属性，只有原动作至少命中一名目标时才执行已核对的属性子动作。 */
    private void applyDirectAttributes(int buffId, int sourceId, List<HeroBattleTargetUtils.Unit> targets) {
        var affected = new ArrayList<HeroBattleTargetUtils.Unit>();
        for (var target : targets) {
            if (applyDirectAttribute(buffId, sourceId, target.id())) {
                affected.add(target);
            }
        }
        if (!affected.isEmpty() && rules.battleDirectAttributeFollowup(buffId)) {
            applyImmediateArts(buffId, sourceId, affected);
        }
    }

    /** 按旧概率安装固定属性，负面免疫时跳过；成功安装的增量到期由移除回调减回。 */
    private boolean applyDirectAttribute(int buffId, int sourceId, int targetId) {
        var effect = rules.controlAttribute(buffId);
        var source = require(sourceId);
        var target = require(targetId);
        if (target.hp() <= 0 || target.actor().isDead() || source.actor().interrupted(targetId)) {
            return false;
        }
        var spec = rules.battleBuff(buffId);
        if (blocksDebuff(targetId, spec)) {
            return false;
        }
        double chance = rules.directAttributeChance(buffId);
        if (chance <= 0D || (chance < 1D && !actionDecision().test(chance))) {
            return false;
        }
        installBuff(sourceId, targetId, spec, 0);
        if (spec.type() != 501) {
            requireCombat(targetId).attributes().addBase(effect.attribute(), effect.amount());
        }
        return true;
    }

    /** 对可接受状态的目标安装灵魂印记并应用增量；到期或移除时统一归还。 */
    private void applySoulMark(int buffId, List<HeroSkillPanelRules.ControlAttributeDefinition> effects,
                               Actor source, List<HeroBattleTargetUtils.Unit> targets) {
        var spec = rules.battleBuff(buffId);
        for (var target : targets) {
            if (require(target.id()).hp() <= 0 || source.interrupted(target.id()) || blocksDebuff(target.id(), spec)) {
                continue;
            }
            installBuff(source.id(), target.id(), spec, 0);
            var attributes = requireCombat(target.id()).attributes();
            for (var effect : effects) {
                attributes.addBase(effect.attribute(), effect.amount());
            }
        }
    }

    /** 1104按目标独立抽样，只移除旧规则允许驱散的增益，并按实际移除数量写出追加真实伤害。 */
    private void applyDispelDamage(int buffId, HeroSkillPanelRules.DispelDamage config,
                                   Actor source, List<HeroBattleTargetUtils.Unit> targets) {
        for (var target : targets) {
            if (require(target.id()).hp() <= 0 || source.interrupted(target.id())
                    || !actionDecision().test(config.chance() / 10000D)) {
                continue;
            }
            var cleared = buffs.get(target.id()).dispel(1);
            removed(target.id(), cleared, "dispel");
            if (cleared.isEmpty()) {
                continue;
            }
            long damage = percent(require(source.id()).hp(), (long) config.hpRate() * cleared.size());
            long limit = percent(requireCombat(source.id()).attributes().get(220), config.attackLimit());
            deductDamage(buffId, source.id(), target.id(), Math.min(damage, limit));
        }
    }

    /** 单项增益驱散逐个检查存活的原目标，在通过旧附加率后移除首个合格实例。 */
    private void removeEnemyGain(Actor source, List<HeroBattleTargetUtils.Unit> targets, double chance) {
        for (var target : targets) {
            var state = require(target.id());
            if (state.hp() > 0 && !state.actor().isDead() && !source.interrupted(target.id())
                    && actionDecision().test(chance)) {
                removed(target.id(), buffs.get(target.id()).removeFirstGain(), "dispel");
            }
        }
    }

    /** 迦娜按敌方存活队列遍历，每个有可驱散增益的单位等概率交出一个，直到原上限。 */
    private void stealJannaGains(State caster, int limit) {
        int stolen = 0;
        for (var donor : fieldUnits().toList()) {
            if (donor.faction() == caster.faction() || donor.hp() <= 0 || donor.actor().isDead()) {
                continue;
            }
            int donorId = donor.actor().id();
            var gains = buffs.get(donorId).dispellable(1);
            if (gains.isEmpty()) {
                continue;
            }
            var gain = gains.size() == 1 ? gains.getFirst() : gains.get(random.index(gains.size()));
            copyStolenGain(caster.actor(), donorId, gain);
            if (++stolen == limit) {
                break;
            }
        }
    }

    /** 旧偷取只挂新实例，原移除回调照常触发，复制时不再执行增益自身的施加逻辑。 */
    private void copyStolenGain(Actor caster, int donorId, HeroBattleBuffState.Entry gain) {
        int casterId = caster.id();
        var copied = buffs.get(casterId).addStolenGain(nextBuffInstance(caster), gain);
        removed(casterId, copied.removed(), "replace");
        removed(donorId, buffs.get(donorId).removeInstance(gain.instanceId()), "dispel");
        var entry = copied.current();
        int type = entry.spec().type();
        int configId = entry.spec().id();
        if (type == 201 || type == 234) {
            caster.listen(new Listener(entry.instanceId(), entry.sourceId(), rules.battleTrigger(configId)));
        } else if (type == 236) {
            caster.listen(new Listener(entry.instanceId(), entry.sourceId(), new Definition(configId, 236, 0, List.of())));
        }
        int speedAttribute = 0;
        long originalSpeed = 0;
        if (type == 160) {
            var effect = rules.controlAttribute(configId);
            if ((effect.attribute() == 101 || effect.attribute() == 204) && effect.amount() != 0) {
                speedAttribute = effect.attribute();
                originalSpeed = effect.amount();
            }
        }
        trace.add(new Trace("buff.upsert", round, entry.sourceId(), casterId, configId,
                null, null, entry, "", null, speedAttribute, originalSpeed));
    }

    /** 金妮按当下速度筛选继承目标；同一个合格目标集合仅触发一次自身增伤。 */
    private void applyLowerSpeedCondition(int buffId, int sourceId, List<HeroBattleTargetUtils.Unit> targets) {
        var actor = require(sourceId).actor();
        var selected = new ArrayList<HeroBattleTargetUtils.Unit>();
        for (var target : targets) {
            if (require(target.id()).hp() > 0 && !actor.interrupted(target.id())
                    && currentSpeed(target.id()) < currentSpeed(sourceId)) {
                selected.add(target);
            }
        }
        if (!selected.isEmpty()) {
            applyImmediateArts(buffId, sourceId, selected);
        }
    }

    /** 旧职业条件只筛选继承目标，根动作在子动作完成后仍保留自身原目标集合。 */
    private void applyJobCondition(int buffId, int sourceId, List<HeroBattleTargetUtils.Unit> targets) {
        var jobs = rules.jobConditionValues(buffId);
        var actor = require(sourceId).actor();
        var selected = new ArrayList<HeroBattleTargetUtils.Unit>();
        for (var target : targets) {
            if (require(target.id()).hp() <= 0 || actor.interrupted(target.id())) {
                continue;
            }
            if (jobs.contains(requireCombat(target.id()).identity().job())) {
                selected.add(target);
            } else {
                actor.interrupt(target.id());
            }
        }
        if (!selected.isEmpty()) {
            applyImmediateArts(buffId, sourceId, selected);
        }
    }

    /** 219只传入携带任一指定状态的存活目标，外层原始目标不随此条件改变。 */
    private void applyStatusCondition(int buffId, int sourceId, List<HeroBattleTargetUtils.Unit> targets) {
        var statuses = rules.statusConditionValues(buffId);
        var source = require(sourceId).actor();
        var selected = targets.stream().filter(target -> require(target.id()).hp() > 0
            && !source.interrupted(target.id()) && statuses.stream().anyMatch(type -> hasStatus(target.id(), type)))
            .toList();
        if (!selected.isEmpty()) {
            applyImmediateArts(buffId, sourceId, selected);
        }
    }

    /** 登记有效状态监听的携带者及原施加者，固定回合只由回合推进处理。 */
    private void installBuffListener(int buffId, int sourceId, int targetId) {
        var target = require(targetId);
        if (target.hp() <= 0 || target.actor().isDead() || require(sourceId).actor().interrupted(targetId)) {
            return;
        }
        var spec = rules.battleBuff(buffId);
        if (blocksDebuff(targetId, spec)) {
            return;
        }
        var entry = installBuff(sourceId, targetId, spec, 0);
        if (entry.spec().type() != 203) {
            target.actor().listen(new Listener(entry.instanceId(), sourceId, rules.battleTrigger(buffId)));
        }
    }

    /** 执行已预检的即时子动作，持续伤害安装到条件筛选后的实际存活目标。 */
    private void applyImmediateArts(int buffId, int sourceId, List<HeroBattleTargetUtils.Unit> context) {
        applyImmediateArts(rules.immediateArts(buffId), sourceId, context);
    }

    /** 按旧 ArtSelector 对每个实际目标独立抽取不重复动作，再逐个执行。 */
    private void applySelectedArts(HeroSkillPanelRules.ArtSelection selection, State source,
                                   List<HeroBattleTargetUtils.Unit> targets) {
        for (var target : targets) {
            if (require(target.id()).hp() <= 0 || source.actor().interrupted(target.id())) {
                continue;
            }
            var candidates = new ArrayList<>(selection.candidates());
            var selected = new ArrayList<HeroSkillPanelRules.DamageArt>();
            if (selection.count() == candidates.size()) {
                selected.addAll(candidates);
            } else {
                for (int i = 0; i < selection.count(); i++) {
                    selected.add(candidates.remove(random.index(candidates.size())));
                }
            }
            applyImmediateArts(selected, source.actor().id(), List.of(target));
        }
    }

    /** 顺序结算即时子动作，追加控制与普通动作共用相同的概率、抗性和目标筛选。 */
    private void applyImmediateArts(List<HeroSkillPanelRules.DamageArt> arts, int sourceId,
                                    List<HeroBattleTargetUtils.Unit> context) {
        var source = require(sourceId);
        for (var art : arts) {
            var living = fieldUnits().filter(unit -> unit.hp() > 0 && !unit.actor().isDead())
                .map(this::target).toList();
            var targets = selectActionTargets(art.targets(), source, living, List.of(), context,
                attackContext != null && attackContext.queued, null);
            for (int childId : art.buffs()) {
                if (rules.inertBattleEffect(childId) || rules.zeroChanceBalancedNote(childId)) {
                    source.actor().restore();
                    continue;
                }
                var healing = rules.attackHealing(childId);
                var selection = rules.battleArtSelection(childId);
                var assigned = rules.dailyAssignedSkill(childId);
                int damageShieldRate = rules.battleDamageShieldRate(childId);
                int damageHealingRate = rules.battleDamageHealingRate(childId);
                int goddessRepeatChance = rules.goddessRoundFollowupChance(childId);
                if (rules.battleProjectile(childId)) {
                    recordPresentation(childId, sourceId, targets);
                } else if (selection != null) {
                    applySelectedArts(selection, source, targets);
                } else if (assigned != null) {
                    for (var target : targets) {
                        if (require(target.id()).hp() > 0 && !source.actor().interrupted(target.id())
                                && actionDecision().test(rules.assignedSkillChance(childId))) {
                            attackContext.queue.addLast(new CounterAction(sourceId, target.id(), assigned));
                        }
                    }
                } else if (healing != null) {
                    applyAttackHealing(childId, healing, source, targets);
                } else if (damageShieldRate > 0) {
                    applyDamageShield(childId, damageShieldRate, source, targets);
                } else if (damageHealingRate > 0) {
                    applyDamageHealing(childId, damageHealingRate, source, targets);
                } else if (rules.battleSimpleControl(childId)) {
                    for (var target : targets) {
                        applySimpleControl(childId, sourceId, target.id(), attackContext.decision);
                    }
                } else if (rules.battleDizzy(childId)) {
                    for (var target : targets) {
                        applyDizzy(childId, sourceId, target.id(), attackContext.decision);
                    }
                } else if (rules.battleFrozen(childId)) {
                    for (var target : targets) {
                        applyFrozen(childId, sourceId, target.id(), attackContext.decision);
                    }
                } else if (rules.attackDamageOverTime(childId) != null) {
                    for (var target : targets) {
                        applyAttackDamageOverTime(childId, sourceId, target.id(), attackContext.decision);
                    }
                } else if (rules.untickedPlague(childId)) {
                    for (var target : targets) {
                        if (require(target.id()).hp() > 0 && !source.actor().interrupted(target.id())
                                && !hasStatus(target.id(), 152)) {
                            installBuff(sourceId, target.id(), rules.battleBuff(childId), 0);
                        }
                    }
                } else if (goddessRepeatChance > 0) {
                    for (var target : targets) {
                        if (require(target.id()).hp() > 0 && !source.actor().interrupted(target.id())
                                && actionDecision().test(goddessRepeatChance / 10000D)) {
                            installBuff(sourceId, target.id(), rules.battleBuff(childId), 0);
                        }
                    }
                } else if (rules.battleRoundListener(childId) || rules.battleReactiveProtection(childId) != null) {
                    for (var target : targets) {
                        installBuffListener(childId, sourceId, target.id());
                    }
                } else if (rules.battleJobCondition(childId)) {
                    applyJobCondition(childId, sourceId, targets);
                } else if (rules.battleStatusCondition(childId)) {
                    applyStatusCondition(childId, sourceId, targets);
                } else if (rules.dailyDungeonCondition(childId)) {
                    applyDailyCondition(childId, sourceId, targets);
                } else if (rules.battleSpeedBranches(childId) != null) {
                    applySpeedBranch(childId, source, targets);
                } else if (rules.battleDirectAttribute(childId)) {
                    applyDirectAttributes(childId, sourceId, targets);
                } else if (rules.battleOnceAttribute(childId)) {
                    applyOnceAttribute(childId, source, targets);
                } else {
                    var targetIds = targets.stream().map(HeroBattleTargetUtils.Unit::id).toList();
                    var processed = ordinaryDamage(childId, sourceId, targetIds, requireCombat(sourceId).identity().damageType(),
                        source.actor().activeSkill(), source.actor().skillEnergy(),
                        attackContext.elements, attackContext.decision);
                    if (rules.nanakoDamageChain(childId)) {
                        nanakoFollowup(childId - 2233200, sourceId, targetIds);
                    } else {
                        applyDamageFollowup(childId, sourceId, targets, processed);
                    }
                }
                source.actor().restore();
            }
        }
    }

    /** 给合格目标登记一次性属性，数值在下一次实际读取时消费。 */
    private void applyOnceAttribute(int buffId, State source, List<HeroBattleTargetUtils.Unit> targets) {
        var effect = rules.onceDamageAttribute(buffId);
        for (var target : targets) {
            if (require(target.id()).hp() > 0 && !source.actor().interrupted(target.id())) {
                installBuff(source.actor().id(), target.id(), rules.battleBuff(buffId), 0);
                requireCombat(target.id()).attributes().addOnce(effect.attribute(), effect.amount());
            }
        }
    }

    /** 保存非逻辑效果的真实目标和动作编号，供客户端回放。 */
    private void recordPresentation(int buffId, int sourceId, List<HeroBattleTargetUtils.Unit> targets) {
        for (var target : targets) {
            presentations.add(new Presentation(buffId, sourceId, target.id()));
            trace.add(new Trace("presentation", round, sourceId, target.id(), buffId, null, null, null, ""));
        }
    }

    /** 244 使用原指定阵营的存活最高实时速度，并保留原携带者的动作身份。 */
    private void applySpeedBranch(int buffId, State source, List<HeroBattleTargetUtils.Unit> targets) {
        var plan = rules.effect(buffId);
        var choices = plan == null ? rules.battleSpeedBranches(buffId)
            : new HeroSkillPanelRules.SpeedBranches(plan.value(0), plan.value(1), plan.value(2) == 1);
        for (var target : targets) {
            var caster = require(target.id());
            var fastest = fieldUnits()
                .filter(unit -> (unit.faction() != caster.faction()) == choices.compareEnemies()
                        && !unit.actor().isDead() && unit.hp() > 0)
                .mapToLong(unit -> currentSpeed(unit.actor().id())).max();
            if (fastest.isEmpty()) {
                continue;
            }
            int art = currentSpeed(caster.actor().id()) >= fastest.getAsLong()
                    ? choices.leadingArt() : choices.trailingArt();
            executeArt(new Invocation(buffId, art, caster.actor().id(), source.actor().id()));
        }
    }

    /** 安装按真实命中次数消耗的格挡盾；来源与监听都绑定本次实例，替换/到期统一清理。 */
    public void applyBlockShield(int buffId, int sourceId, int targetId) {
        rules.blockShieldCount(buffId);
        transaction(() -> {
            var source = require(sourceId);
            var target = require(targetId);
            if (source.hp() <= 0 || target.hp() <= 0 || source.actor().interrupted(targetId)) {
                return;
            }
            var entry = installBuff(sourceId, targetId, rules.battleBuff(buffId), 0);
            target.actor().listen(new Listener(entry.instanceId(), sourceId,
                new Definition(buffId, 234, 0, List.of())));
        });
    }

    /** 执行单位真实普攻并依序排空1301反击；各次伤害按对应出手者模板区分物理和魔法。 */
    public void attack(int sourceId, int targetId, HeroBattleElementRules elements,
                       java.util.function.DoublePredicate decision) {
        act(sourceId, targetId, 0, elements, decision);
    }

    /** 使用真实技能排期执行当前出手；能量必须由战场提供，尚不负责整回合能量收支。 */
    public void act(int sourceId, int targetId, long energy, HeroBattleElementRules elements,
                    java.util.function.DoublePredicate decision) {
        if (attackContext != null) throw new IllegalStateException("技能根动作不能嵌套，反击必须入队");
        var actor = require(sourceId).actor();
        require(targetId);
        rules.damageSkillArts(actor.generalAttack());
        var context = new AttackContext(elements, decision);
        context.target = targetId;
        attackContext = context;
        try {
            transaction(() -> {
                started = true;
                var transformation = actor.takeTransformation();
                if (transformation != null) {
                    context.target = sourceId;
                }
                executeActorAction(context, actor, transformation, transformation == null ? energy : 9999);
                drainActions(context);
            });
        } finally {
            attackContext = null;
        }
    }

    /** 受击时入队，按旧顺序在根动作或双方女神行动完成后出队。 */
    private void drainActions(AttackContext context) {
        int count = 0;
        while (!context.queue.isEmpty()) {
            if (++count > 128) {
                throw new IllegalStateException("反击队列超过执行上限");
            }
            var action = context.queue.removeFirst();
            if (require(action.target()).actor().isDead()) {
                continue;
            }
            context.target = action.target();
            context.queued = !action.continuous();
            var attributes = requireCombat(action.source()).attributes();
            attributes.addBase(10, action.effectPercent());
            try {
                executeActorAction(context, require(action.source()).actor(), action.skill(), action.energy());
            } finally {
                attributes.addBase(10, -action.effectPercent());
            }
        }
    }

    /** 出手或反击前清空上次伤害及累计值；行动前和技能内的伤害都归当前施法者。 */
    private void executeActorAction(AttackContext context, Actor actor, HeroBattleSkillUtils.Skill skill, long energy) {
        context.damageSourceId = actor.id();
        context.lastDamage = null;
        context.lastDamageBuffId = 0;
        context.totalDamage = 0;
        context.skillGoals = Set.of();
        events.act(actor, round, skill, energy, this);
    }

    /** 入场安装已预检的被动链，公会战额外安装固定血量镜像支持的最大生命技能。 */
    public void initializePassive(int unitId, int skillId, int level) {
        if (started) {
            throw new IllegalStateException("战斗动作已开始，不能重新安装入场被动");
        }
        if (rules.requiresOpening(skillId, level)) {
            initializeOpeningPassive(unitId, skillId, level);
            return;
        }
        var definitions = rules.battleHealingPassive(skillId, level);
        Actor actor = require(unitId).actor();
        String key = unitId + ":" + skillId;
        if (installed.contains(key)) {
            throw new IllegalArgumentException("被动技能已安装：" + key);
        }
        transaction(() -> {
            for (var definition : definitions) {
                installListener(unitId, actor, rules.battleBuff(definition.buffId()), definition);
            }
            installed.add(key);
        });
    }

    /** 初始化已预检的入场条件、属性和监听；触发条件本身不产生持久Buff。 */
    private void initializeOpeningPassive(int unitId, int skillId, int level) {
        var effects = rules.effectPlan(skillId, level);
        String key = unitId + ":" + skillId;
        if (installed.contains(key)) throw new IllegalArgumentException("被动技能已安装：" + key);
        transaction(() -> {
            var source = require(unitId);
            if (effects != null) {
                var first = effects.arts().getFirst().first();
                if (rules.countedPassive(skillId, level)) {
                    // 混合天赋的固定属性已在冻结快照内，入场只安装监听和条件标记。
                    for (var effect : effects.arts().getFirst().effects()) {
                        if (effect.type() != 160 && effect.type() != 163) applyEffect(effect, source, source);
                    }
                } else if (first.type() == 162) {
                    // CommonChange 独占入场动作，替换档位继承被动等级。超出万分比的配置直接命中。
                    if (effectHit(first.chance())) {
                        var replacement = new HeroEvolutionRules.Skill(first.value(0), level);
                        source.actor().replaceOrdinaryAttack(rules.battleSchedule(List.of(replacement)).getFirst());
                    }
                } else {
                    // 入场没有前一段目标。各根独立选人，空选择器不继承施法者。
                    executeEffects(effects.arts(), source, List.of(), null);
                }
                installed.add(key);
                return;
            }
            var living = fieldUnits().filter(u -> u.hp() > 0 && !u.actor().isDead()).map(this::target).toList();
            for (var plan : rules.openingPassiveArts(skillId, level)) {
                var targets = HeroBattleTargetUtils.select(plan.targets(), target(source), living,
                    List.of(target(source)), false, random::index);
                for (int buffId : plan.buffs()) {
                    for (var target : targets) {
                        installOpeningPassiveBuff(unitId, target, buffId, level);
                    }
                }
            }
            installed.add(key);
        });
    }

    /** 安装站位效果、固定属性和监听；163 沿镜像规则计算上限，霜寒按免疫和专属抗性判定。 */
    private void installOpeningPassiveBuff(int sourceId, HeroBattleTargetUtils.Unit target, int buffId, int level) {
        var replacement = rules.battleOrdinaryReplacement(buffId, level);
        if (replacement != null) {
            require(target.id()).actor().replaceOrdinaryAttack(replacement);
            return;
        }
        var position = rules.openingPositionPassive(buffId);
        if (position != null) {
            if (position.positions().contains(target.position())) {
                for (int child : position.buffs()) {
                    installOpeningPassiveBuff(sourceId, target, child, level);
                }
            }
            return;
        }
        var spec = rules.battleBuff(buffId);
        if (spec.type() == 1202) {
            double chance = 1D - requireCombat(target.id()).attributes().rate(322);
            if (!hasStatus(target.id(), 152)
                    && (chance >= 1D || (chance > 0D && random.hit((int) Math.round(chance * 10000D))))) {
                installBuff(sourceId, target.id(), spec, 0);
            }
            return;
        }
        double chance = rules.openingBuffChance(buffId);
        if (chance < 1D && !random.hit((int) Math.round(chance * 10000D))) {
            return;
        }
        if (spec.type() != 160 && spec.type() != 163 && rules.battlePeriodicRecovery(buffId) == null) {
            installListener(sourceId, require(target.id()).actor(), spec, rules.battleTrigger(buffId));
            return;
        }
        installBuff(sourceId, target.id(), spec, 0);
        if (spec.type() == 160) {
            var effect = rules.controlAttribute(buffId);
            requireCombat(target.id()).attributes().addBase(effect.attribute(), effect.amount());
        } else if (spec.type() == 163) {
            updateMaximumHealth(sourceId, target.id(), buffId, rules.battleMaximumHealthRate(buffId));
        }
    }

    /** 只恢复限次监听的累计次数。普通战斗、无限次监听和未触发的技能按原规则从零开始。 */
    private void installListener(int sourceId, Actor actor, HeroBattleBuffState.Spec spec, Definition definition) {
        int limit = definition.event() == 176 ? rules.battleDamageThreshold(spec.id()).triggerLimit()
                : definition.triggerLimit();
        int used = limit > 0 ? actor.passiveUses(spec.id()) : 0;
        if (limit > 0 && used >= limit) {
            return;
        }
        var entry = installBuff(sourceId, actor.id(), spec, used);
        actor.listen(new Listener(entry.instanceId(), sourceId, definition, used));
    }

    /** 按旧 AttributeInfo 的抵扣额度与取整顺序结算 163，并记录实际上限变更。 */
    private void updateMaximumHealth(int sourceId, int targetId, int buffId, long amount) {
        var attrs = requireCombat(targetId).attributes();
        attrs.addBase(HEALTH_RATE, amount);
        long inherited = attrs.baseValue(INHERITED_HEALTH_RATE);
        long applied = amount;
        if (inherited > 0) {
            attrs.addBase(INHERITED_HEALTH_RATE, Math.negateExact(Math.min(inherited, amount)));
            applied = Math.max(0L, Math.subtractExact(amount, inherited));
        }
        if (applied <= 0) {
            return;
        }
        var target = require(targetId);
        long rate = attrs.baseValue(HEALTH_RATE);
        long maximum = HeroBattleAttributeUtils.increasedMaximumHealth(target.maxHp(),
            Math.subtractExact(rate, applied), rate);
        if (maximum > target.maxHp()) {
            var updated = target.withMaxHp(maximum);
            if (!fixedHealth) {
                // 普通战在战报冻结前同时增加当前与上限。公会战镜像保留当前血量并单记上限事件。
                units.put(targetId, updated.withHp(Math.addExact(target.hp(), maximum - target.maxHp())));
                return;
            }
            units.put(targetId, updated);
            trace.add(new Trace("max-hp", round, sourceId, targetId, buffId, null, null, null, "", null,
                0, 0, maximum, null));
        }
    }

    /** 监听次数耗尽沿统一移除口清理实例与监听，根事务保存完整回滚点。 */
    @Override
    public void triggerExpired(Actor carrier, Listener listener) {
        var removedEntries = buffs.get(carrier.id()).removeInstance(listener.instanceId());
        if (removedEntries.isEmpty()) carrier.remove(listener.instanceId());
        else removed(carrier.id(), removedEntries, "trigger-limit");
    }

    /** 战场提交真实事件；171由伤害流程提供，本入口不伪造受击或扣血。 */
    public void signal(int event, int carrierId, int targetId) {
        transaction(() -> {
            started = true;
            emit(event, require(carrierId).actor(), require(targetId).actor());
        });
    }

    /** 执行普通触发动作，嵌套事件共享事务；未知效果或循环失败时全部撤回。 */
    @Override
    public void art(Invocation invocation) {
        transaction(() -> {
            started = true;
            executeArt(invocation);
        });
    }

    /** 分发已核对的战斗动作，包括清除灵魂印记前触发的原施加者治疗增量。 */
    private void executeArt(Invocation invocation) {
        var effectArt = rules.effectArt(invocation.artId());
        if (effectArt != null) {
            // 旧触发子动作在胜负已定后停止。存活替补也算在所属阵营内。
            if (!hasSurvivor(1) || !hasSurvivor(2)) {
                return;
            }
            // Beattack 每次受击都查当前携带者状态，变身解除后不再执行限定反击。
            var trigger = rules.effect(invocation.buffId());
            if (trigger != null && trigger.type() == 171 && trigger.value(0) != 0
                    && !hasStatus(invocation.sourceId(), trigger.value(0))) {
                return;
            }
            executeEffects(List.of(effectArt), require(invocation.sourceId()),
                List.of(target(require(invocation.targetContext()))), null);
            return;
        }
        if (rules.isInertAngerArt(invocation.artId())) {
            return;
        }
        var deathHealing = rules.soulBinderDeathHealing(invocation.artId());
        if (!deathHealing.isEmpty()) {
            int sourceId = invocation.sourceId();
            var source = require(sourceId).actor();
            // 旧 215 未找到印记时只中断施法者本人，其他队友仍在后续治疗的选择范围。
            if (!hasStatus(invocation.targetContext(), 140)) {
                source.interrupt(sourceId);
            }
            applyImmediateArts(deathHealing, sourceId, List.of(target(require(invocation.targetContext()))));
            source.restore();
            return;
        }
        int soulMarkEffect = rules.soulMarkDeathEffect(invocation.artId());
        if (soulMarkEffect != 0) {
            // 死亡监听在清除携带者印记前触发，检查继承目标后仅增益原施加者。
            if (!rules.inertBattleEffect(soulMarkEffect) && hasStatus(invocation.targetContext(), 142)
                    && !require(invocation.sourceId()).actor().interrupted(invocation.targetContext())) {
                applyDirectAttribute(soulMarkEffect, invocation.sourceId(), invocation.sourceId());
            }
            return;
        }
        var passiveEffects = rules.passiveTriggerEffects(invocation.artId());
        if (!passiveEffects.isEmpty()) {
            executePassiveTriggerEffects(invocation, passiveEffects);
            return;
        }
        if (invocation.artId() >= 1113201 && invocation.artId() <= 1113203) {
            // 旧heroHurt先checkOver；最后一名敌人死亡时通用死亡监听不再执行属性动作。
            var source = require(invocation.sourceId());
            if (units.values().stream().anyMatch(unit -> unit.faction() != source.faction() && unit.hp() > 0)) {
                applyDirectAttribute(invocation.artId(), source.actor().id(), source.actor().id());
            }
            return;
        }
        if (invocation.artId() >= 1111401 && invocation.artId() <= 1111403) {
            // 已核对target=[1]，动作来源自身；独立规则测试不冒充完整技能已接通。
            rules.battleDirectAttribute(invocation.artId());
            applyDirectAttribute(invocation.artId(), invocation.sourceId(), invocation.sourceId());
            return;
        }
        if (rules.isExpiryFrozenArt(invocation.artId())) {
            if (attackContext == null) throw new IllegalStateException("到期冰冻缺少回合随机上下文");
            applyFrozen(invocation.artId(), invocation.sourceId(), invocation.targetContext(), attackContext.decision);
            return;
        }
        if (rules.isControlAttributeArt(invocation.artId())) {
            for (var effect : rules.controllingAttributes(invocation.artId() - 100)) {
                int targetId = invocation.sourceId(); // 真实动作target=[1]，为动作来源自身。
                if (require(targetId).actor().isDead() || require(targetId).hp() <= 0) continue;
                installBuff(invocation.sourceId(), targetId, rules.battleBuff(effect.buffId()), 0);
                requireCombat(targetId).attributes().addBase(effect.attribute(), effect.amount());
            }
            return;
        }
        if (rules.isDamageArt(invocation.artId())) {
            if (attackContext == null) throw new IllegalStateException("触发伤害缺少动作环境");
            var source = require(invocation.sourceId());
            var living = fieldUnits().filter(u -> u.hp() > 0 && !u.actor().isDead()).map(this::target).toList();
            var targets = selectActionTargets(rules.battleTargets(invocation.artId()), source, living,
                List.of(), List.of(target(require(invocation.targetContext()))), false, attackContext.skillGoals);
            for (int buffId : rules.damageArtBuffs(invocation.artId())) {
                var targetIds = targets.stream().map(HeroBattleTargetUtils.Unit::id).toList();
                var processed = ordinaryDamage(buffId, invocation.sourceId(), targetIds,
                    requireCombat(invocation.sourceId()).identity().damageType(),
                    source.actor().activeSkill(), source.actor().skillEnergy(), attackContext.elements, attackContext.decision);
                if (rules.nanakoDamageChain(buffId)) {
                    nanakoFollowup(buffId - 2233200, invocation.sourceId(), targetIds);
                } else {
                    applyDamageFollowup(buffId, invocation.sourceId(), targets, processed);
                }
            }
            return;
        }
        if (rules.isGeneralCounterattackArt(invocation.artId())) {
            var source = require(invocation.sourceId());
            var living = fieldUnits().filter(u -> u.hp() > 0 && !u.actor().isDead()).map(this::target).toList();
            var selected = selectActionTargets(rules.battleTargets(invocation.artId()), source, living, List.of(),
                List.of(target(require(invocation.targetContext()))), false, null);
            for (var target : selected) {
                queueGeneralAttack(source.actor(), target.id());
            }
            return;
        }
        State source = require(invocation.sourceId());
        if (invocation.artId() >= 3094201 && invocation.artId() <= 3094203
                && units.values().stream().noneMatch(unit -> unit.faction() != source.faction() && unit.hp() > 0)) {
            // 旧heroHurt在死亡监听前checkOver；最后一个敌人倒下时，伊芙的死亡治疗不再执行。
            return;
        }
        Plan plan = rules.battleHealing(invocation.artId());
        State context = require(invocation.targetContext());
        var living = fieldUnits()
            .filter(unit -> unit.hp() > 0 && !unit.actor().isDead()).map(this::target).toList();
        var targets = selectActionTargets(plan.targets(), source, living, List.of(),
            List.of(target(context)), false, null);
        applyHealingEffects(plan.effects(), source, targets);
    }

    /** 监听沿原来源和选择器执行效果，死亡窗口内允许各档限次群疗使用已死亡的携带者。 */
    private void executePassiveTriggerEffects(Invocation invocation, List<Integer> buffs) {
        var source = require(invocation.sourceId());
        var inheritedTarget = require(invocation.targetContext());
        var living = fieldUnits().filter(unit -> unit.hp() > 0 && !unit.actor().isDead())
            .map(this::target).toList();
        var targets = selectActionTargets(rules.battleTargets(invocation.artId()), source, living, List.of(),
            List.of(target(inheritedTarget)), false, null);
        for (int buffId : buffs) {
            var healing = rules.attackHealing(buffId);
            if (healing != null) {
                applyAttackHealing(buffId, healing, source, targets);
                continue;
            }
            int damageHealing = rules.battleDamageHealingRate(buffId);
            if (damageHealing > 0) {
                applyDamageHealing(buffId, damageHealing, source, targets);
                continue;
            }
            int rebirthRate = rules.battleSelfRebirthRate(buffId);
            if (rebirthRate > 0) {
                for (var target : targets) {
                    var defender = require(target.id());
                    if (canRevive(defender)) {
                        revive(buffId, source, defender, percent(defender.maxHp(), rebirthRate));
                    }
                }
                continue;
            }
            int useLimit = rules.battleUseLimit(buffId);
            if (useLimit > 0) {
                boolean triggersAfterDeath = (buffId >= 4054201 && buffId <= 4054203)
                        || HeroSkillPanelRules.isDreamlandRebirthLimit(buffId);
                for (var target : targets) {
                    if ((triggersAfterDeath || require(target.id()).hp() > 0) && !source.actor().interrupted(target.id())
                            && source.actor().useLimitedEffect(buffId, useLimit)) {
                        for (int child : rules.battleUseLimitFollowup(buffId)) {
                            executeArt(new Invocation(buffId, child, invocation.sourceId(), target.id()));
                        }
                    }
                }
                source.actor().restore();
                continue;
            }
            var assigned = rules.dailyAssignedSkill(buffId);
            if (assigned != null) {
                for (var target : targets) {
                    if (require(target.id()).hp() > 0 && actionDecision().test(rules.assignedSkillChance(buffId))) {
                        attackContext.queue.addLast(new CounterAction(source.actor().id(), target.id(), assigned));
                    }
                }
                continue;
            }
            int extra = rules.dailyExtraTargets(buffId);
            if (extra > 0) {
                if (!targets.isEmpty() && actionDecision().test(rules.dailyExtraTargetChance(buffId))) {
                    extraTargets.merge(source.actor().id(), extra, Math::addExact);
                }
                continue;
            }
            if (rules.battleStatusCondition(buffId)) {
                applyStatusCondition(buffId, source.actor().id(), targets);
                source.actor().restore();
                continue;
            }
            if (rules.dailyDungeonCondition(buffId)) {
                applyDailyCondition(buffId, source.actor().id(), targets);
                source.actor().restore();
                continue;
            }
            if (rules.battleJobCondition(buffId)) {
                applyJobCondition(buffId, source.actor().id(), targets);
                source.actor().restore();
                continue;
            }
            var mark = rules.forestMark(buffId);
            if (mark != null) {
                applyForestMark(buffId, mark, source, targets);
                source.actor().restore();
                continue;
            }
            for (var target : targets) {
                if (rules.attackDamageOverTime(buffId) != null) {
                    applyAttackDamageOverTime(buffId, source.actor().id(), target.id(), actionDecision());
                } else if (rules.battleFrozen(buffId)) {
                    applyFrozen(buffId, source.actor().id(), target.id(), actionDecision());
                } else if (rules.battleDizzy(buffId)) {
                    applyDizzy(buffId, source.actor().id(), target.id(), actionDecision());
                } else if (rules.battleSimpleControl(buffId)) {
                    applySimpleControl(buffId, source.actor().id(), target.id(), actionDecision());
                } else if (rules.battleDirectAttribute(buffId)) {
                    applyDirectAttribute(buffId, source.actor().id(), target.id());
                } else if (rules.dailySeal(buffId)) {
                    applySeal(buffId, source.actor().id(), target);
                } else if (rules.battleOnceAttribute(buffId)) {
                    if (require(target.id()).hp() > 0 && !source.actor().interrupted(target.id())) {
                        var effect = rules.onceDamageAttribute(buffId);
                        installBuff(source.actor().id(), target.id(), rules.battleBuff(buffId), 0);
                        requireCombat(target.id()).attributes().addOnce(effect.attribute(), effect.amount());
                    }
                } else {
                    installBuffListener(buffId, source.actor().id(), target.id());
                }
            }
            source.actor().restore();
        }
    }

    /** 每次命中附加独立印记后强化施加者；同一施加者达到门槛才对该目标触发追加。 */
    private void applyForestMark(int buffId, HeroSkillPanelRules.ForestMark mark, State source,
                                 List<HeroBattleTargetUtils.Unit> targets) {
        int sourceId = source.actor().id();
        for (var target : targets) {
            int targetId = target.id();
            if (require(targetId).hp() <= 0 || source.actor().interrupted(targetId)
                    || !actionDecision().test(mark.chance())) {
                continue;
            }
            installBuff(sourceId, targetId, rules.battleBuff(buffId), 0);
            applyImmediateArts(List.of(mark.onApply()), sourceId, List.of(target(source)));
            if (forestLayers(sourceId, targetId) >= mark.layers()) {
                applyImmediateArts(List.of(mark.onThreshold()), sourceId, List.of(target));
            }
        }
    }

    private long forestLayers(int sourceId, int targetId) {
        return buffs.get(targetId).snapshot().stream()
            .filter(entry -> entry.spec().type() == 145 && entry.sourceId() == sourceId).count();
    }

    /** 原封印由负面状态处理器判定；成功后禁止被动并执行降暴击子动作。 */
    private void applySeal(int buffId, int sourceId, HeroBattleTargetUtils.Unit target) {
        var defender = require(target.id());
        if (defender.actor().isDead() || hasStatus(target.id(), 152) || require(sourceId).actor().interrupted(target.id())
                || !actionDecision().test(rules.openingBuffChance(buffId))) {
            return;
        }
        installBuff(sourceId, target.id(), rules.battleBuff(buffId), 0);
        defender.actor().control(1007, true);
        applyImmediateArts(buffId, sourceId, List.of(target));
    }

    /** 需要抽样的效果沿用根出手或回合的判定；固定属性及限次本身可随固定伤害触发。 */
    private java.util.function.DoublePredicate actionDecision() {
        if (attackContext == null) {
            throw new IllegalStateException("概率效果缺少战斗判定上下文");
        }
        return attackContext.decision;
    }

    /** 按原动作已选目标和实时攻击执行治疗；未绑定属性池的独立入口沿用状态攻击。 */
    private void applyHealingEffects(List<Effect> effects, State source, List<HeroBattleTargetUtils.Unit> targets) {
        for (var effect : effects) {
            for (var target : targets) {
                State defender = require(target.id());
                if (defender.hp() <= 0 || defender.actor().isDead()
                    || source.actor().interrupted(target.id())) {
                    continue;
                }
                var spec = rules.battleBuff(effect.buffId());
                if (spec.type() == 1008) {
                    // 护盾不受禁疗限制；此分支在下方治疗禁疗判断之前执行。
                    long value = percent(source.actor().lastTreatment(), effect.attackRate());
                    if (value == Long.MIN_VALUE) {
                        throw new IllegalArgumentException("护盾数值绝对值溢出");
                    }
                    installBuff(source.actor().id(), target.id(), spec, Math.abs(value));
                    continue;
                }
                if (hasStatus(target.id(), 1009)) {
                    continue;
                }
                var sourceCombat = combat.get(source.actor().id());
                long attack = sourceCombat == null ? source.attack() : sourceCombat.attributes().get(220);
                replenish(effect.buffId(), source, defender, percent(attack, effect.attackRate()));
            }
            source.actor().restore();
        }
    }

    /** 130按实时攻击，131按施加者最大生命治疗；圣光精灵治疗后另选最低生命比例队友。 */
    private void applyAttackHealing(int buffId, HeroSkillPanelRules.AttackHealing effect,
                                    State source, List<HeroBattleTargetUtils.Unit> targets) {
        int sourceId = source.actor().id();
        var followupTargets = new ArrayList<HeroBattleTargetUtils.Unit>();
        for (var target : targets) {
            if (effect.chance() < 1D && !actionDecision().test(effect.chance())) {
                continue;
            }
            var defender = require(target.id());
            if (defender.hp() <= 0 || defender.actor().isDead() || source.actor().interrupted(target.id())) {
                continue;
            }
            if (effect.followup()) {
                // 旧禁止治疗只阻止回血，目标仍有资格触发该独立子动作。
                followupTargets.add(target);
            }
            if (hasStatus(target.id(), 1009)) {
                continue;
            }
            long basis = effect.maximumHp() ? source.maxHp() : requireCombat(sourceId).attributes().get(220);
            replenish(buffId, source, defender, percent(basis, effect.rate()));
        }
        followupTargets.removeIf(target -> source.actor().interrupted(target.id()));
        if (!followupTargets.isEmpty()) {
            applyImmediateArts(buffId, sourceId, followupTargets);
        }
        source.actor().restore();
    }

    /** 以本次出手最新判定的初始伤害计算132号治疗；最后一次判定未命中时没有治疗。 */
    private void applyDamageHealing(int buffId, int rate, State source, List<HeroBattleTargetUtils.Unit> targets) {
        for (var target : targets) {
            var damage = attackContext.lastDamage;
            if (damage == null || damage.missed()) {
                break;
            }
            var defender = require(target.id());
            if (defender.hp() <= 0 || defender.actor().isDead() || source.actor().interrupted(target.id())
                    || hasStatus(target.id(), 1009)) {
                continue;
            }
            // 普通伤害在旧数值链中为负数；治疗使用同一次扣减前结果的绝对值。
            replenish(buffId, source, defender, Math.absExact(percent(damage.initialDamage(), rate)));
        }
        source.actor().restore();
    }

    /** 按施法者本次累计计算伤害设置护盾；最后一击未中时按旧规则生成零值护盾。 */
    private void applyDamageShield(int buffId, int rate, State source, List<HeroBattleTargetUtils.Unit> targets) {
        int sourceId = source.actor().id();
        long base = attackContext.lastDamage == null || attackContext.lastDamage.missed() ? 0 : attackContext.totalDamage;
        long value = Math.absExact(percent(base, rate));
        var spec = rules.battleBuff(buffId);
        for (var target : targets) {
            var defender = require(target.id());
            if (defender.hp() > 0 && !defender.actor().isDead() && !source.actor().interrupted(target.id())) {
                installBuff(sourceId, target.id(), spec, value);
            }
        }
    }

    /** 乃音按施疗修正前的攻击比例分配治疗和护盾，禁疗时两项均不执行。 */
    private void applyOverflowHealing(int buffId, HeroSkillPanelRules.OverflowHealing effect, State source,
                                      List<HeroBattleTargetUtils.Unit> targets) {
        int sourceId = source.actor().id();
        long amount = percent(requireCombat(sourceId).attributes().get(220), effect.attackRate());
        var shieldSpec = rules.battleBuff(effect.shieldId());
        for (var target : targets) {
            var defender = require(target.id());
            if (defender.hp() <= 0 || source.actor().interrupted(target.id()) || hasStatus(target.id(), 1009)) {
                continue;
            }
            long health = Math.min(amount, defender.maxHp() - defender.hp());
            long shield = amount - health;
            if (shield > 0) {
                installBuff(sourceId, target.id(), shieldSpec, shield);
            }
            replenish(buffId, source, defender, health);
        }
        source.actor().restore();
    }

    /** 正基础治疗共用施疗、受疗和清心事件，按可恢复血量封顶并记录战报。 */
    private void replenish(int buffId, State source, State defender, long base) {
        if (base <= 0) {
            return;
        }
        source.actor().treatment(base);
        emit(186, source.actor(), defender.actor());
        emit(206, defender.actor(), source.actor());
        // 嵌套事件可能治疗同一目标或覆盖施法者最近治疗值，必须重新读取。
        int targetId = defender.actor().id();
        defender = require(targetId);
        long amount = healingAmount(source, defender, source.actor().lastTreatment());
        long actual = Math.min(amount, defender.maxHp() - defender.hp());
        long nextHp = Math.addExact(defender.hp(), actual);
        if (nextHp <= 0) {
            throw new UnsupportedOperationException("负治疗跨越死亡边界尚未支持");
        }
        units.put(targetId, defender.withHp(nextHp));
        recordRecovery(new Recovery(buffId, source.actor().id(), targetId, base, amount, actual));
        emit(311, source.actor(), defender.actor());
    }

    /**
     * 依旧补血顺序叠加固定治疗、实时施疗百分比和实时受疗百分比。
     * 正式战场的状态基值为零，属性由独立战斗池提供；状态字段保留无战斗池入口的基值。
     */
    private long healingAmount(State source, State defender, long base) {
        var sourceCombat = combat.get(source.actor().id());
        long liveTreatment = sourceCombat == null ? 0 : sourceCombat.attributes().get(100);
        long liveTreatmentRate = sourceCombat == null ? 0 : sourceCombat.attributes().get(205);
        long amount = Math.addExact(base, Math.addExact(source.treatment(), liveTreatment));
        amount = Math.addExact(amount, percent(amount, Math.addExact(source.treatmentRate(), liveTreatmentRate)));
        var defenderCombat = combat.get(defender.actor().id());
        long liveReceived = defenderCombat == null ? 0 : defenderCombat.attributes().get(206);
        return Math.addExact(amount, percent(amount, Math.addExact(defender.receivedRate(), liveReceived)));
    }

    /**
     * 安装已命中的清心、反向契约或必中禁疗；反向契约关联由199安装链提供。
     * 关联目标由建约动作选定，禁疗或清心不能带入契约身份。
     */
    public void installTreatmentStatus(int buffId, int sourceId, int carrierId, int contractId) {
        var spec = rules.battleTreatmentStatus(buffId);
        require(sourceId);
        require(carrierId);
        if (spec.type() == 200) {
            require(contractId);
        } else if (contractId != 0) {
            throw new IllegalArgumentException("非契约Buff不应携带关联单位");
        }
        transaction(() -> {
            var entry = installBuff(sourceId, carrierId, spec, contractId);
            if (spec.type() == 200 || spec.type() == 311) {
                require(carrierId).actor().listen(new Listener(entry.instanceId(), sourceId,
                    rules.battleTrigger(buffId), contractId));
            }
        });
    }

    /** 查询手工测试状态及实际Buff实例，移除最后一层禁疗后自然恢复，不误清其他来源。 */
    private boolean hasStatus(int unitId, int type) {
        return require(unitId).actor().hasControl(type)
            || buffs.get(unitId).snapshot().stream().anyMatch(entry -> entry.spec().type() == type);
    }

    /** 209读取到期目标的最近移除配置；原施加者是否有匹配监听由事件处理器决定。 */
    @Override
    public boolean expiryMatches(Listener listener, Actor carrier, int targetId) {
        var entry = lastExpired.get(targetId);
        return entry != null && rules.matchesExpiredTrigger(listener.definition().buffId(), entry.spec().id());
    }

    /** 被控185读取携带者，施控207读取目标；历史实例被驱散后仍保留旧lastControl语义。 */
    @Override
    public boolean controlMatches(Listener listener, Actor carrier, int targetId) {
        int unitId = listener.definition().event() == 185 ? carrier.id() : targetId;
        var entry = lastControl(unitId);
        return entry != null && rules.matchesControlTrigger(listener.definition().buffId(), entry.spec().type());
    }

    /** 执行专用监听，保留当前伤害、单位关系和共享根事务。 */
    @Override
    public void special(Listener listener, Actor carrier, int targetId) {
        transaction(() -> {
            int type = listener.definition().event();
            if (BattleTalentTriggers.event(type) != 0) {
                talentTrigger(listener, carrier, targetId);
                return;
            }
            if ((type == 350 || type == 652) && damageFrame == null) {
                throw new IllegalStateException("失血减伤或熊护缺少扣血前伤害");
            }
            switch (type) {
                case 196 -> {
                    cleanseOnControl(listener, carrier);
                    return;
                }
                case 350, 352, 601 -> {
                    applyDamageModifier(rules.effect(listener.definition().buffId()), require(carrier.id()), targetId);
                    return;
                }
                case 652 -> {
                    applyBearShelter(listener, carrier, targetId);
                    return;
                }
            }
            if (listener.definition().event() == 236) {
                applyBalancedReflection(listener, carrier, targetId);
                return;
            }
            if (listener.definition().event() == 195) {
                addCurseDamage(listener);
                return;
            }
            if (listener.definition().event() == 1004) {
                if (buffs.get(carrier.id()).decrement(listener.instanceId()) <= 0) {
                    removed(carrier.id(), buffs.get(carrier.id()).removeInstance(listener.instanceId()), "break-ice");
                    emit(208, require(targetId).actor(), carrier);
                }
                return;
            }
            if (listener.definition().event() == 205) {
                triggerSacrifice(listener, carrier);
                return;
            }
            if (listener.definition().event() == 199) {
                transferDamage(listener, targetId);
                return;
            }
            if (listener.definition().event() == 1014) {
                wakeDeepSleep(listener, carrier);
                return;
            }
            if (listener.definition().event() == 234) {
                consumeBlockShield(listener, carrier);
                return;
            }
            if (listener.definition().event() == 240) {
                limitIncomingDamage(listener.definition().buffId(), carrier);
                return;
            }
            if (listener.definition().event() == 231) {
                applyShelter(listener, targetId);
                return;
            }
            if (listener.definition().event() == 232) {
                applyFlameShield(listener, carrier, targetId);
                return;
            }
            if (listener.definition().event() == 235) {
                applyFireSpirit(listener, carrier, targetId);
                return;
            }
            if (listener.definition().event() == 1204) {
                applyElectricity(listener, carrier);
                return;
            }
            if (listener.definition().event() == 146) {
                consumeFireMark(listener, carrier, targetId);
                return;
            }
            if (listener.definition().event() == 143) {
                splitSoulWard(carrier, targetId);
                return;
            }
            if (listener.definition().event() == 176) {
                applyDamageThreshold(listener, carrier);
                return;
            }
            var config = rules.battleTreatmentSpecial(listener.definition().buffId());
            if (config.type() == 311) {
                pureHeart(carrier, config);
            } else {
                reverseContract(listener, targetId, config.rate());
            }
        });
    }

    /** 先清可驱散控制、监听本身和减益。没有可清理控制时保留监听，不执行后续增益。 */
    private void cleanseOnControl(Listener listener, Actor carrier) {
        int id = carrier.id();
        var state = buffs.get(id);
        var controls = state.dispel(3);
        if (controls.isEmpty()) {
            return;
        }
        removed(id, controls, "dispel");
        removed(id, state.removeInstance(listener.instanceId()), "consume");
        removed(id, state.dispel(2), "dispel");
        var source = require(id);
        executeEffects(rules.effect(listener.definition().buffId()).children(), source, List.of(target(source)), null);
    }

    /** 同步执行只读的天赋参数。额外攻击只入队，死亡时的复活由原位置占用检查裁决。 */
    private void talentTrigger(Listener listener, Actor carrier, int targetId) {
        int id = carrier.id();
        var source = require(id);
        var effect = rules.effect(listener.definition().buffId());
        int type = effect.type();
        switch (type) {
            case 156, 157 -> {
                if (!canRevive(source) || !random.hit(effect.value(0))) return;
                reviveTalent(source, effect);
                long count = buffs.get(id).increment(listener.instanceId());
                carrier.rememberPassiveUses(effect.buffId(), count);
                if (count >= effect.value(2)) {
                    removed(id, buffs.get(id).removeInstance(listener.instanceId()), "trigger-limit");
                }
            }
            case 307 -> {
                if (hasStatus(targetId, 308)) {
                    removed(id, buffs.get(id).removeInstance(listener.instanceId()), "dispel");
                } else {
                    buffs.get(id).setValue(listener.instanceId(), round);
                }
            }
            case 314, 316, 319, 320 -> queueTalentAttack(effect, carrier);
            case 312 -> {
                if (damageFrame != null && damageFrame.remaining > 0 && require(targetId).hp() > 0
                        && random.hit(effect.value(0))) {
                    deductDamage(damageFrame.buffId, id, targetId, percent(damageFrame.remaining, effect.value(1)));
                }
            }
            case 325 -> {
                var target = require(targetId);
                if (damageFrame != null && !target.actor().isDead()
                        && damageFrame.remaining > percent(target.maxHp(), effect.value(0))
                        && random.hit(effect.value(1))) {
                    executeEffects(effect.children(), source, List.of(target(target)), null);
                }
            }
            default -> {
                if (damageFrame == null) return;
                int damageType = requireCombat(id).identity().damageType();
                damageFrame.remaining = BattleTalentTriggers.modified(effect, damageFrame.remaining,
                    source.hp(), source.maxHp(), damageType, buff -> hasStatus(targetId, buff), random::hit, this::randomIndex);
                if (type == 327 && random.hit(effect.value(1))) {
                    executeEffects(effect.children(), source, List.of(target(require(targetId))), null);
                }
            }
        }
    }

    /** 物连和法连复放当前技能。追击和暴追只接普攻，同一技能已经在待执行队列中时不再抽取。 */
    private void queueTalentAttack(BattleEffectPlan.Effect effect, Actor carrier) {
        int id = carrier.id();
        if (attackContext == null || attackContext.damageSourceId != id || attackContext.lastDamage == null
                || requireCombat(id).identity().damageType() != (effect.type() == 320 ? 2 : 1)) return;
        var skill = effect.type() == 319 || effect.type() == 320 ? carrier.currentSkill() : carrier.generalAttack();
        if (attackContext.queue.stream().noneMatch(row -> row.source() == id && row.skill().equals(skill))
                && random.hit(effect.value(0))) {
            attackContext.queue.addLast(new CounterAction(id, id, skill, 0, true, effect.value(1)));
        }
    }

    /** 圣灵按实际死亡回合计数。日服已被替补占用的阵位不可复活。 */
    private void holySpirit(State fallen) {
        if (!canRevive(fallen)) return;
        int id = fallen.actor().id();
        for (var entry : buffs.get(id).snapshot()) {
            if (entry.spec().type() != 307) continue;
            var effect = rules.effect(entry.spec().id());
            int elapsed = Math.toIntExact(round - entry.value());
            if (elapsed > 0 && (elapsed == effect.value(2)
                    || random.hit(effect.value(0) + (elapsed - 1) * effect.value(1)))) {
                reviveTalent(fallen, effect);
                fallen.actor().rememberPassiveUses(effect.buffId(), 1);
                removed(id, buffs.get(id).removeInstance(entry.instanceId()), "trigger-limit");
            }
        }
    }

    private void reviveTalent(State fallen, BattleEffectPlan.Effect effect) {
        var restore = effect.children().getFirst().first();
        revive(restore.buffId(), fallen, fallen, percent(fallen.maxHp(), restore.value(0)));
    }

    /** 601 只统计在场存活同系。352 用攻击者失血给受击者加一次性属性，350 在扣血前按当前伤害减免。 */
    private void applyDamageModifier(BattleEffectPlan.Effect effect, State carrier, int targetId) {
        if (effect.type() == 601) {
            long count = fieldUnits().filter(unit -> unit.faction() == carrier.faction() && unit.hp() > 0
                    && !unit.actor().isDead() && requireCombat(unit.actor().id()).identity().element() == effect.value(0))
                    .count();
            if (count > 0) {
                requireCombat(carrier.actor().id()).attributes().addOnce(effect.value(2), count * effect.value(1));
            }
            return;
        }
        double loss = 1D - (double) carrier.hp() / carrier.maxHp();
        int count = (int) (loss / (effect.value(0) / 10000D));
        if (effect.type() == 352) {
            requireCombat(targetId).attributes().addOnce(effect.value(2), (long) count * effect.value(1));
        } else {
            double reduction = count * (effect.value(1) / 10000D);
            damageFrame.remaining -= (long) (damageFrame.remaining * reduction);
        }
    }

    /** 652 只读取转移比例。宠物恰好归零仍保留，溢出部分沿固定伤害入口扣召唤者的盾与生命。 */
    private void applyBearShelter(Listener listener, Actor carrier, int attackerId) {
        int ownerId = listener.sourceId();
        var owner = require(ownerId);
        if (owner.actor().isDead()) {
            return;
        }
        var state = buffs.get(ownerId);
        var bear = state.snapshot().stream().filter(entry -> entry.spec().type() == 651).findFirst();
        if (bear.isEmpty()) {
            return;
        }
        var shelter = shelters.getOrDefault(ownerId, BattleBearShelter.EMPTY)
                .select(damageFrame.buffId, owner.faction(), fieldUnits());
        shelters.put(ownerId, shelter);
        if (shelter.protectedId() != carrier.id()) {
            return;
        }
        long shared = percent(damageFrame.remaining, rules.effect(listener.definition().buffId()).value(0));
        damageFrame.remaining -= shared;
        var pet = bear.orElseThrow();
        long remaining = pet.value() - shared;
        if (remaining >= 0) {
            state.setValue(pet.instanceId(), remaining);
            return;
        }
        removed(ownerId, state.removeInstance(pet.instanceId()), "depleted");
        shelters.put(ownerId, shelter.defeated(round));
        deductDamage(damageFrame.buffId, attackerId, ownerId, -remaining);
    }

    /** 旧240用未改写的初始伤害封顶；105的初始伤害字段为 0。 */
    private void limitIncomingDamage(int buffId, Actor carrier) {
        if (damageFrame == null) {
            throw new IllegalStateException("伤害上限缺少扣血前上下文");
        }
        int rate = rules.towerDamageLimitRate(buffId);
        long maximum = percent(require(carrier.id()).maxHp(), rate);
        damageFrame.remaining = damageFrame.fixedAttack ? 0 : Math.min(damageFrame.incoming, maximum);
    }

    /** 日服 FireMak 直接按印记来源的施疗属性回复本次攻击者，绕过普通治疗监听并消耗这一枚。 */
    private void consumeFireMark(Listener listener, Actor carrier, int attackerId) {
        int id = listener.definition().buffId();
        var attacker = require(attackerId);
        if (damageFrame == null) {
            throw new IllegalStateException("火灵印记缺少本次攻击伤害");
        }
        if (attacker.hp() > 0) {
            var source = require(listener.sourceId());
            long base = Math.absExact(percent(rules.effect(id).value(0), damageFrame.reported));
            long amount = healingAmount(source, attacker, base);
            long actual = Math.min(amount, attacker.maxHp() - attacker.hp());
            units.put(attackerId, attacker.withHp(Math.addExact(attacker.hp(), actual)));
            recordRecovery(new Recovery(id, listener.sourceId(), attackerId, base, amount, actual));
        }
        removed(carrier.id(), buffs.get(carrier.id()).removeInstance(listener.instanceId()), "trigger-limit");
    }

    /** 灵魂结界按存活持有者分摊当前伤害；独立固定伤害沿旧共享伤害结果逐次消耗护盾。 */
    private void splitSoulWard(Actor carrier, int attackerId) {
        if (damageFrame == null || damageFrame.remaining <= 0) {
            return;
        }
        var defender = require(carrier.id());
        var sharing = fieldUnits().filter(unit -> unit.faction() == defender.faction()
                && unit.hp() > 0 && hasStatus(unit.actor().id(), 143)).toList();
        if (sharing.size() <= 1) {
            return;
        }
        long shared = damageFrame.remaining / sharing.size();
        damageFrame.remaining = shared;
        for (var unit : sharing) {
            if (unit.actor().id() != carrier.id() && shared > 0) {
                var extra = deductDamage(damageFrame.buffId, attackerId, unit.actor().id(), shared, true);
                if (!require(unit.actor().id()).actor().isDead()) {
                    emitHealthThreshold(extra);
                }
                shared -= extra.absorbed();
            }
        }
    }

    /** 爱德华按原始命中的生命比例逐档叠加属性，次数在本场监听实例上累计，到上限时移除。 */
    private void applyDamageThreshold(Listener listener, Actor carrier) {
        if (damageFrame == null || damageFrame.fixedAttack || carrier.isDead()) {
            return;
        }
        int buffId = listener.definition().buffId();
        var config = rules.battleDamageThreshold(buffId);
        var receiver = require(carrier.id());
        int count = HeroBattleDamageThreshold.occurrences(damageFrame.incoming, receiver.maxHp(), config.hpRate());
        boolean battleContinues = units.values().stream().anyMatch(unit -> unit.faction() != receiver.faction() && unit.hp() > 0);
        var currentBuffs = buffs.get(carrier.id());
        for (int index = 0; index < count; index++) {
            long used = currentBuffs.increment(listener.instanceId());
            carrier.rememberPassiveUses(buffId, used);
            if (used >= config.triggerLimit()) {
                removed(carrier.id(), currentBuffs.removeInstance(listener.instanceId()), "trigger-limit");
                break;
            }
            if (battleContinues) {
                executeArt(new Invocation(buffId, config.artId(), listener.sourceId(), carrier.id()));
            }
        }
    }

    /** 感电在非固定受击后造成附加固定伤害，浮字沿用当前攻击的效果编号。 */
    private void applyElectricity(Listener listener, Actor carrier) {
        if (damageFrame == null || damageFrame.fixedAttack || carrier.isDead()) {
            return;
        }
        int id = listener.definition().buffId();
        var effect = rules.effect(id);
        int rate = effect == null ? Objects.requireNonNull(rules.attackDamageOverTime(id)).rate() : effect.value(0);
        long amount = percent(requireCombat(listener.sourceId()).attributes().get(220), rate);
        if (amount > 0) {
            deductDamage(damageFrame.buffId, listener.sourceId(), carrier.id(), amount);
        }
    }

    /** 扣血前把原伤害的一部分转为打在活庇护者身上的固定伤害，来源保留原攻击者。 */
    private void applyShelter(Listener listener, int attackerId) {
        if (damageFrame == null) {
            throw new IllegalStateException("庇护未收到扣血前的伤害");
        }
        var protector = require(listener.sourceId());
        if (protector.hp() <= 0 || protector.actor().isDead() || damageFrame.remaining == 0) {
            return;
        }
        int buffId = listener.definition().buffId();
        var effect = rules.effect(buffId);
        int rate = effect != null ? effect.value(0) : rules.battleReactiveProtection(buffId).rate();
        long shared = percent(damageFrame.remaining, rate);
        if (shared > 0) {
            damageFrame.remaining -= shared;
            deductDamage(damageFrame.buffId, attackerId, protector.actor().id(), shared);
        }
    }

    /** 236 各层先按剩余伤害减免，再按减免后的量反弹，两步分别向零截断。固定反伤走扣盾入口，不重入 189。 */
    private void applyBalancedReflection(Listener listener, Actor carrier, int attackerId) {
        if (damageFrame == null || damageFrame.fixedAttack || damageFrame.remaining <= 0) {
            return;
        }
        int buffId = listener.definition().buffId();
        var effect = rules.effect(buffId);
        damageFrame.remaining -= percent(damageFrame.remaining, effect.value(0));
        long reflected = percent(damageFrame.remaining, effect.value(1));
        if (reflected > 0 && require(attackerId).hp() > 0) {
            deductDamage(buffId, carrier.id(), attackerId, reflected);
        }
    }

    /** 按尚未分摊或扣盾的原始伤害反弹给攻击者，固定伤害不重新触发反弹。 */
    private void applyFlameShield(Listener listener, Actor carrier, int attackerId) {
        if (damageFrame == null) {
            throw new IllegalStateException("烈焰护盾缺少原始伤害上下文");
        }
        long reflected = percent(damageFrame.incoming, rules.battleFlameShieldRate(listener.definition().buffId()));
        if (reflected > 0 && require(attackerId).hp() > 0) {
            deductDamage(damageFrame.buffId, carrier.id(), attackerId, reflected);
        }
    }

    /** 受有效攻击时按原概率，以守护携带者为烈火施加者；烈火到下回合才扣血。 */
    private void applyFireSpirit(Listener listener, Actor carrier, int attackerId) {
        var protection = rules.battleReactiveProtection(listener.definition().buffId());
        var decision = actionDecision();
        if (decision.test(protection.rate() / 10000D)) {
            applyAttackDamageOverTime(protection.retaliationId(), carrier.id(), attackerId, decision);
        }
    }

    /** 旧深睡在171按已受击次数读万分比整数；成功先移除再递增离场对象，不发送破冰208。 */
    private void wakeDeepSleep(Listener listener, Actor carrier) {
        var entry = buffs.get(carrier.id()).snapshot().stream()
            .filter(value -> value.instanceId() == listener.instanceId()).findFirst().orElseThrow();
        var rates = rules.simpleControl(entry.spec().id()).wakeRates();
        int count = Math.toIntExact(entry.value());
        if (count >= rates.size()) {
            throw new IllegalStateException("深睡受击次数超出已预检配置");
        }
        if (randomIndex(10000) <= rates.get(count)) {
            removed(carrier.id(), buffs.get(carrier.id()).removeInstance(entry.instanceId()), "wake");
        } else {
            buffs.get(carrier.id()).increment(entry.instanceId());
        }
    }

    /** 旧234在189只拦非固定伤害，先计数再移除；多个盾都收到同次事件，不因剩余0跳过。 */
    private void consumeBlockShield(Listener listener, Actor carrier) {
        if (damageFrame == null) {
            throw new IllegalStateException("格挡盾缺少当前扣血上下文");
        }
        if (damageFrame.fixedAttack) {
            return;
        }
        long count = buffs.get(carrier.id()).increment(listener.instanceId());
        damageFrame.remaining = 0;
        damageFrame.blockShield = true;
        if (count >= rules.blockShieldCount(listener.definition().buffId())) {
            removed(carrier.id(), buffs.get(carrier.id()).removeInstance(listener.instanceId()), "trigger-limit");
        }
    }

    /** 旧清心先判概率，再从己方含可驱散负面Buff的全部单位中无放回随机选择。 */
    private void pureHeart(Actor carrier, HeroSkillPanelRules.TreatmentSpecial config) {
        if (random == null) {
            throw new IllegalStateException("清心随机入口缺失");
        }
        if (!random.hit(config.rate())) {
            return;
        }
        int faction = require(carrier.id()).faction();
        var candidates = new ArrayList<>(fieldUnits().filter(unit -> unit.faction() == faction
            && !buffs.get(unit.actor().id()).dispellable(2).isEmpty()).map(unit -> unit.actor().id()).toList());
        int count = config.count();
        if (count <= 0 || candidates.isEmpty()) {
            return;
        }
        var selected = new ArrayList<Integer>();
        if (count == 1) {
            selected.add(candidates.get(randomIndex(candidates.size())));
        } else if (count >= candidates.size()) {
            selected.addAll(candidates);
        } else {
            for (int i = 0; i < count; i++) {
                selected.add(candidates.remove(randomIndex(candidates.size())));
            }
        }
        for (int id : selected) {
            removed(id, buffs.get(id).dispel(2), "pure-heart");
        }
    }

    /** 校验清心/深睡等整数随机入口范围，缺失或越界回滚，不用取模掩盖不兼容算法。 */
    private int randomIndex(int bound) {
        if (random == null) {
            throw new IllegalStateException("战斗整数随机入口缺失");
        }
        int index = random.index(bound);
        if (index < 0 || index >= bound) {
            throw new IllegalArgumentException("战斗随机下标越界");
        }
        return index;
    }

    /** 旧反向契约先扣原治疗量；关联者死亡也不退还，转移回血不再分发治疗/清心事件。 */
    private void reverseContract(Listener listener, int healerId, int rate) {
        State healer = require(healerId);
        State contractor = require(Math.toIntExact(listener.value()));
        State source = require(listener.sourceId());
        long transfer = percent(healer.actor().lastTreatment(), rate);
        healer.actor().treatment(Math.subtractExact(healer.actor().lastTreatment(), transfer));
        if (contractor.actor().isDead() || contractor.hp() <= 0) {
            return;
        }
        long amount = healingAmount(source, contractor, transfer);
        long actual = Math.min(amount, contractor.maxHp() - contractor.hp());
        long nextHp = Math.addExact(contractor.hp(), actual);
        if (nextHp <= 0) {
            throw new UnsupportedOperationException("契约负治疗死亡边界尚未支持");
        }
        units.put(contractor.actor().id(), contractor.withHp(nextHp));
        recordRecovery(new Recovery(listener.definition().buffId(), source.actor().id(),
            contractor.actor().id(), transfer, amount, actual));
    }

    /** 治疗成功时同时记录统计与顺序事件；不能在结算后由独立列表猜测治疗时点。 */
    private void recordRecovery(Recovery recovery) {
        recoveries.add(recovery);
        trace.add(new Trace("recovery", round, recovery.sourceId(), recovery.targetId(), recovery.buffId(),
            null, null, null, "", recovery));
    }

    /** 154按施法者攻击复活，存活时复用旧最低血量治疗分支；二者都触发原清心。 */
    private void resurrect(int buffId, HeroSkillPanelRules.Resurrection config, State source, State defender) {
        resurrect(buffId, config.attackRate(), source, defender, () -> {
            var living = fieldUnits().filter(u -> u.hp() > 0 && !u.actor().isDead()).map(this::target).toList();
            var targets = HeroBattleTargetUtils.select(config.onLiving().targets(), target(source), living,
                List.of(target(defender)), false, random::index);
            int healingBuff = config.onLiving().buffs().getFirst();
            applyAttackHealing(healingBuff, rules.attackHealing(healingBuff), source, targets);
        });
    }

    /** 154 选中阵亡者后才检查占位。占位时不改选，也不误入存活治疗分支。 */
    private void resurrect(int buffId, int attackRate, State source, State defender, Runnable livingArt) {
        if (!defender.actor().isDead()) {
            livingArt.run();
        } else if (canRevive(defender)) {
            long base = percent(requireCombat(source.actor().id()).attributes().get(220), attackRate);
            revive(buffId, source, defender, base);
        }
        emit(311, source.actor(), defender.actor());
    }

    /** 封魂过滤在 5 号选择器内部执行。有阵亡者但全部封魂时，日服不会退回存活列表。 */
    private List<HeroBattleTargetUtils.Unit> fallenTargets(HeroBattleTargetUtils.Plan plan) {
        return plan.selectors().contains(5) ? fieldUnits()
                .filter(unit -> unit.actor().isDead()).map(this::target).toList() : List.of();
    }

    /** 日服 650 按敌方存活名单顺序补满前排。临时位置只影响选人，战报结算沿用初始名册和单位编号。 */
    private void fillFrontPositions(BattleEffectPlan.Effect effect, State source) {
        var vacant = new LinkedHashSet<>(List.of(1, 2, 3, 4));
        var rear = new ArrayDeque<State>();
        for (var enemy : fieldUnits().filter(unit -> unit.faction() != source.faction() && unit.hp() > 0).toList()) {
            if (!vacant.remove(enemy.position())) {
                rear.addLast(enemy);
            }
        }
        for (int position : vacant) {
            if (rear.isEmpty()) {
                break;
            }
            var unit = rear.removeFirst();
            int id = unit.actor().id();
            installBuff(source.actor().id(), id, effect.spec(), unit.position());
            units.put(id, unit.withPosition(position));
        }
    }

    /** 205 每个实例独立累计扣血前伤害。严格超过上限或阵亡均触发，不清累计值，也不消耗实例。 */
    private void triggerSacrifice(Listener listener, Actor carrier) {
        var effect = rules.effect(listener.definition().buffId());
        if (!carrier.isDead()) {
            if (damageFrame == null) {
                throw new IllegalStateException("献祭事件缺少扣血前伤害");
            }
            var state = buffs.get(carrier.id());
            var entry = state.snapshot().stream().filter(row -> row.instanceId() == listener.instanceId())
                    .findFirst().orElseThrow();
            long total = Math.addExact(entry.value(), damageFrame.remaining);
            state.setValue(entry.instanceId(), total);
            if (total <= percent(require(carrier.id()).maxHp(), effect.value(0))) {
                return;
            }
        }
        var caster = require(listener.sourceId());
        int faction = require(carrier.id()).faction();
        boolean hasFallen = fieldUnits().anyMatch(unit -> unit.faction() != faction && unit.actor().isDead());
        var art = hasFallen ? effect.children().getFirst() : effect.children().getLast();
        executeEffects(List.of(art), caster, List.of(target(caster)), null);
    }

    /** 150 自体重生和 154 对友复活共用占位保护。 */
    private boolean canRevive(State fallen) {
        return fallen.actor().isDead() && !hasStatus(fallen.actor().id(), 328)
            && fallen.position() != HeroBattleChapterScenario.RESERVE_POSITION
            && fieldUnits().noneMatch(unit -> unit.faction() == fallen.faction()
                && unit.position() == fallen.position() && unit.hp() > 0);
    }

    /** 通过占位检查后验证复活生命，移回存活队列末尾并按顺序记录复活和重生事件。 */
    private void revive(int buffId, State source, State defender, long base) {
        int attacker = source.actor().id();
        int targetId = defender.actor().id();
        long reported = healingAmount(source, defender, base);
        long actual = Math.min(reported, defender.maxHp());
        if (actual <= 0) {
            throw new IllegalStateException("复活实际回复量必须大于零");
        }
        defender.actor().setDead(false);
        // 旧 BattlerDo 让复活的单位重新在存活列表末尾参与选择。
        units.remove(targetId);
        units.put(targetId, defender.withHp(actual));
        var recovery = new Recovery(buffId, attacker, targetId, base, reported, actual);
        recoveries.add(recovery);
        trace.add(new Trace("revival", round, attacker, targetId, buffId, null, null, null, "", recovery));
        emit(191, defender.actor(), source.actor());
    }

    /** 已成功安装的契约对，仅用于核对动作选择，不代替Buff实例本身。 */
    public record ContractPair(int buffId, int carrierId, int enemyId) {}

    /**
     * 执行真实199动作的选目标与建约，5181303为友方存活→后排优先→最低血量比例。
     * 旧199属于监听，notTrigger=false；不擅自执行配置中的5181403属性动作。
     */
    public List<ContractPair> contractArt(int artId, int sourceId, int contextId) {
        var plan = rules.battleContractAction(artId);
        State source = require(sourceId);
        State context = require(contextId);
        if (source.actor().hasControl(1011) || source.actor().hasControl(1013)) {
            throw new UnsupportedOperationException("契约动作尚未支持控制改选");
        }
        var result = new ArrayList<ContractPair>();
        transaction(() -> {
            started = true;
            var living = fieldUnits().filter(unit -> unit.hp() > 0 && !unit.actor().isDead())
                .map(this::target).toList();
            var targets = selectActionTargets(plan.targets(), source, living, List.of(),
                List.of(target(context)), false, null);
            for (int buffId : plan.buffs()) {
                for (var target : targets) {
                    if (!source.actor().interrupted(target.id())) {
                        result.add(new ContractPair(buffId, target.id(), establishContract(buffId, sourceId, target.id())));
                    }
                }
                source.actor().restore();
            }
        });
        return List.copyOf(result);
    }

    /**
     * 执行旧199号建约处理器：随机存活敌人→两份199实例→可选反向200实例。
     * 199 的 art_list 不自动执行，转伤比例沿实例配置读取。
     */
    public int establishContract(int buffId, int sourceId, int defenderId) {
        var config = rules.battleContract(buffId);
        State source = require(sourceId);
        require(defenderId);
        var enemies = fieldUnits().filter(unit -> unit.faction() != source.faction()
            && unit.hp() > 0 && !unit.actor().isDead()).map(unit -> unit.actor().id()).toList();
        if (enemies.isEmpty()) {
            throw new IllegalStateException("没有可建立契约的存活敌人");
        }
        int[] selected = new int[1];
        transaction(() -> {
            started = true;
            selected[0] = enemies.get(randomIndex(enemies.size()));
            var spec = rules.battleBuff(buffId);
            var self = installBuff(sourceId, defenderId, spec, selected[0]);
            require(defenderId).actor().listen(new Listener(self.instanceId(), sourceId,
                rules.battleTrigger(buffId), selected[0]));
            var enemy = installBuff(sourceId, selected[0], spec, 0);
            require(selected[0]).actor().listen(new Listener(enemy.instanceId(), sourceId,
                rules.battleTrigger(buffId), 0));
            if (config.reverseBuff() != 0) {
                installTreatmentStatus(config.reverseBuff(), sourceId, selected[0], defenderId);
            }
        });
        return selected[0];
    }

    /** 绑定真实模板和原始属性，并记住未施加战中效果的初始生命比例。 */
    public void bindCombatData(int unitId, int templateId, Map<Integer, Long> attributes) {
        require(unitId);
        if (started || combat.containsKey(unitId)) {
            throw new IllegalStateException("战斗已开始或单位属性重复绑定");
        }
        combat.put(unitId, new CombatData(rules.battleIdentity(templateId), new HeroBattleAttributeState(attributes),
            attributes.getOrDefault(HEALTH_RATE, 0L)));
    }

    /**
     * 诸神遗迹下一波恢复攻击者的原对象和属性池，完整保留技能状态、触发次数和未到期实例。
     * 新战报在首回合补记仍存在的实例，保证独立回放可以核对之后的移除与速度变化。
     */
    void inheritRuinsAttackers(HeroBattleHealingExecutor previous) {
        nextBuffInstance = previous.nextBuffInstance;
        var periodic = previous.periodicRecovery.checkpoint();
        var applied = new HashMap<Long, Trace>();
        for (var event : previous.trace) {
            if (event.kind().equals("buff.upsert")) {
                applied.put(event.buff().instanceId(), event);
            }
        }
        for (var row : previous.units.entrySet()) {
            int id = row.getKey();
            var unit = row.getValue();
            if (unit.faction() != 1) {
                continue;
            }
            if (require(id).hp() != unit.hp() || require(id).maxHp() != unit.maxHp()) {
                throw new IllegalStateException("遗迹跨波生命不连续");
            }
            unit.actor().restore();
            units.put(id, unit);
            combat.put(id, previous.requireCombat(id));
            buffs.put(id, previous.buffs.get(id));
            if (previous.lastControls.containsKey(id)) {
                lastControls.put(id, previous.lastControls.get(id));
            }
            if (previous.lastExpired.containsKey(id)) {
                lastExpired.put(id, previous.lastExpired.get(id));
            }
            if (periodic.containsKey(id)) {
                periodicRecovery.record(id, periodic.get(id));
            }
            if (previous.extraTargets.containsKey(id)) {
                extraTargets.put(id, previous.extraTargets.get(id));
            }
            if (previous.shelters.containsKey(id)) {
                shelters.put(id, previous.shelters.get(id));
            }
            for (var entry : buffs.get(id).snapshot()) {
                var event = applied.get(entry.instanceId());
                if (event != null) {
                    trace.add(new Trace("buff.upsert", 1, entry.sourceId(), id, entry.spec().id(), null, null,
                            entry, "", null, event.speedAttribute(), event.speedDelta()));
                }
            }
        }
    }

    /** 从已校验的持久阵容输入装配，复用模板/原始属性，不追加资产查询。 */
    public void bindCombatData(int unitId, HeroBattleInputService.Unit input) {
        bindCombatData(unitId, input.hero().templateId(), input.attributes());
    }

    /** 公会战女神使用旧伪装单位的攻击与固定一点最大生命，仅供技能公式读取。 */
    void bindGuildWarGoddess(int faction, HeroBattleChapterScenario.GoddessCombatant entry) {
        if (entry == null) {
            return;
        }
        int id = 18 + faction;
        if (!fixedHealth || started || goddessCasters.containsKey(id)) {
            throw new IllegalStateException("公会战女神只能在开战前登记一次");
        }
        var goddess = entry.goddess();
        var arts = rules.guildWarGoddessArts(goddess.skillId(), goddess.skillLevel());
        var actor = new Actor(id, List.of());
        var source = new State(actor, faction, 10, 1, 1, goddess.attack(), 0, 0, 0);
        goddessCasters.put(id, new GoddessCaster(source, entry, arts));
        goddessEnergy.put(id, entry.energy());
        combat.put(id, new CombatData(new HeroSkillPanelRules.BattleIdentity(0, 0, 1),
                new HeroBattleAttributeState(Map.of(220, goddess.attack())), 0));
        buffs.put(id, new HeroBattleBuffState());
    }

    /** 冻结独立施法者及自身属性，未启用时完全沿用旧战斗路径。 */
    void bindDragon(int faction, HeroBattleDragon entry) {
        if (entry == null) {
            return;
        }
        int id = 20 + faction;
        if (faction < 1 || faction > 2 || started || dragons.containsKey(id)) {
            throw new IllegalStateException("圣龙只能在开战前登记一次");
        }
        var attrs = new HeroBattleAttributeState(entry.attributes());
        long maxHp = Math.max(1, attrs.get(223));
        // 旧伪装者没有站位，位置选择器从最左列起算；以等价的首列作锚点，不占场上名册。
        var source = new State(new Actor(id, List.of()), faction, 1, maxHp, maxHp, attrs.get(220), 0, 0, 0);
        dragons.put(id, new DragonCaster(source, entry));
        combat.put(id, new CombatData(new HeroSkillPanelRules.BattleIdentity(0, 0, 1), attrs, 0));
        buffs.put(id, new HeroBattleBuffState());
    }

    /** 战报独立记录两侧圣龙，不写入英雄生命表。 */
    List<HeroBattleChapterScenario.DragonParticipation> dragonResults() {
        return dragons.entrySet().stream().map(row -> new HeroBattleChapterScenario.DragonParticipation(
                row.getKey(), row.getValue().source().faction(), row.getValue().entry())).toList();
    }

    /** 输出双方路战已冻结的女神资料及本场起止能量。 */
    List<HeroBattleChapterScenario.GoddessParticipation> goddessResults() {
        return goddessCasters.entrySet().stream().map(row -> {
            var caster = row.getValue();
            return new HeroBattleChapterScenario.GoddessParticipation(row.getKey(), caster.source().faction(),
                    caster.entry().goddess(), caster.entry().energy(), goddessEnergy.get(row.getKey()));
        }).toList();
    }

    /** 每回合开始前累加战场攻击倍率，只给该时点仍存活的单位。 */
    void addRoundAttackRate(long points) {
        for (var entry : combat.entrySet()) {
            if (!dragons.containsKey(entry.getKey()) && require(entry.getKey()).hp() > 0) {
                entry.getValue().attributes().addBase(201, points);
            }
        }
    }

    /** 本场效果设置下一次读取覆盖值；值只保存在战斗状态，根事务会撤回。 */
    public void setOnceAttribute(int unitId, int type, long value) {
        requireCombat(unitId).attributes().setOnce(type, value);
    }

    /** 返回一次性状态只读快照，供动作及回归核对消费边界。 */
    public Map<Integer, Long> onceAttributes(int unitId) {
        return requireCombat(unitId).attributes().snapshot();
    }

    /**
     * 沿旧控制处理器判定并安装眩晕：153免控先返回，再依次读取212、219、217。
     * 成功安装后发出被控185与施控207事件；未命中不伪造Buff。全流程参与根动作回滚。
     * 185读取被控携带者、207读取目标的最近控制类型，再执行配置动作。
     */
    public void applyDizzy(int buffId, int sourceId, int targetId,
                           java.util.function.DoublePredicate decision) {
        double rate = rules.battleDizzyRate(buffId);
        if (rules.immediateArts(buffId).isEmpty()) {
            applyControl(buffId, sourceId, targetId, decision, 1005, rate, 217, 0);
            return;
        }
        if (attackContext == null) {
            throw new IllegalStateException("眩晕追击缺少根动作上下文");
        }
        transaction(() -> {
            if (installControl(buffId, sourceId, targetId, decision, 1005, rate, 217, 0)) {
                applyImmediateArts(buffId, sourceId, List.of(target(require(targetId))));
            }
        });
    }

    /** 原流血入口要求1205，其抗性和回合效果沿用公共攻击比例伤害。 */
    public void applyBleed(int buffId, int sourceId, int targetId,
                           java.util.function.DoublePredicate decision) {
        if (!rules.battleBleed(buffId)) {
            throw new IllegalArgumentException("不是流血配置：" + buffId);
        }
        applyAttackDamageOverTime(buffId, sourceId, targetId, decision);
    }

    /** 按旧负面免疫和配置抗性判定安装中毒、流血或诅咒，安装时不扣血。 */
    private void applyAttackDamageOverTime(int buffId, int sourceId, int targetId,
                                          java.util.function.DoublePredicate decision) {
        var effect = Objects.requireNonNull(rules.attackDamageOverTime(buffId));
        transaction(() -> {
            started = true;
            var source = require(sourceId);
            var target = require(targetId);
            if (target.hp() <= 0 || source.actor().interrupted(targetId) || hasStatus(targetId, 152)) {
                return;
            }
            double resistance = effect.resistance() == 0 ? 0D : requireCombat(targetId).attributes().rate(effect.resistance());
            if (decision.test(effect.chance() * (1D - resistance))) {
                if (effect.chance() == 0D) {
                    throw new IllegalStateException("零概率回合伤害判定不可命中");
                }
                var entry = installBuff(sourceId, targetId, rules.battleBuff(buffId), 0);
                if (effect.type() == 1204) {
                    target.actor().listen(new Listener(entry.instanceId(), sourceId,
                        new Definition(buffId, 1204, 0, List.of())));
                }
            }
        });
    }

    /** 本次 195 派发独享来源集合，动作中断或异常时也不能泄漏给下次诅咒。 */
    private static final class CurseHit {
        final Set<Integer> sources = new HashSet<>();
        long bonus;
    }

    private CurseHit curseHit;

    /** 已拍板 3B：旧服按每个队友重复加伤。改成每个存活且未封印的光环来源仅加一次。 */
    private void addCurseDamage(Listener listener) {
        int id = listener.sourceId();
        var owner = require(id);
        if (curseHit == null || owner.hp() <= 0 || owner.actor().isDead() || owner.actor().isHangUpSealed()
                || hasStatus(id, 1007) || !curseHit.sources.add(id)) {
            return;
        }
        var effect = rules.effect(listener.definition().buffId());
        long increment = percent(requireCombat(id).attributes().get(220), effect.value(1));
        curseHit.bonus = Math.addExact(curseHit.bonus, increment);
    }

    /** 195 先遍历存活携带者，统一回写至原持续伤害扣血入口。 */
    private long curseDamage(State source, long amount) {
        var previous = curseHit;
        curseHit = new CurseHit();
        try {
            for (var ally : fieldUnits().toList()) {
                if (ally.faction() == source.faction() && ally.hp() > 0 && !ally.actor().isDead()) {
                    emit(195, ally.actor(), source.actor());
                }
            }
            return Math.addExact(amount, curseHit.bonus);
        } finally {
            curseHit = previous;
        }
    }

    /** 持续伤害使用实时攻击或烈火施加者最大生命，扣盾与死亡清理一致，诅咒另发原队友事件。 */
    private void tickAttackDamageOverTime(int targetId, HeroBattleBuffState.Entry entry) {
        int sourceId = entry.sourceId();
        int buffId = entry.spec().id();
        var source = require(sourceId);
        var planned = rules.effect(buffId);
        long amount;
        if (planned != null && planned.type() == 1207) {
            if (!planned.children().isEmpty()) {
                // 携带回合动作时只执行子链，不再额外触发固定伤害。
                executeEffects(planned.children(), source, List.of(target(require(targetId))), null);
                return;
            }
            amount = percent(requireCombat(sourceId).attributes().get(220), planned.value(0));
        } else {
            var effect = Objects.requireNonNull(rules.attackDamageOverTime(buffId));
            long basis = effect.type() == 1206 ? source.maxHp() : requireCombat(sourceId).attributes().get(220);
            amount = percent(basis, effect.rate());
        }
        for (var marker : buffs.get(targetId).snapshot()) {
            if (marker.spec().type() == 304 && hasStatus(marker.sourceId(), 303)) {
                periodicRecovery.record(marker.sourceId(), Math.negateExact(amount));
            }
        }
        emit(183, require(targetId).actor(), source.actor());
        if (!require(targetId).actor().isHangUpSealed() && !hasStatus(targetId, 1007)) {
            for (var marker : buffs.get(targetId).snapshot()) {
                if (marker.spec().type() == 329) {
                    amount -= percent(amount, rules.effect(marker.spec().id()).value(0));
                }
            }
        }
        if (entry.spec().type() == 1207) {
            amount = curseDamage(source, amount);
        }
        deductDamage(buffId, sourceId, targetId, amount);
    }

    /** 冰冻沿216抗性判定，安装受击计数监听；失败回滚控制及其被动增益。 */
    public void applyFrozen(int buffId, int sourceId, int targetId,
                            java.util.function.DoublePredicate decision) {
        var config = rules.battleFrozenDefinition(buffId);
        applyControl(buffId, sourceId, targetId, decision, 1004, config.rate(), 216, config.hitCount());
    }

    /** 解析已支持的直接控制，禁疗也经过旧免控判定并触发控制事件。 */
    public void applySimpleControl(int buffId, int sourceId, int targetId,
                                   java.util.function.DoublePredicate decision) {
        var config = rules.simpleControl(buffId);
        applyControl(buffId, sourceId, targetId, decision, config.type(), config.rate(), config.resistance(), 0);
    }

    /** 共用旧控制安装顺序；冰冻倒数受击次数，深睡递增受击次数，其余控制无专用受击监听。 */
    private void applyControl(int buffId, int sourceId, int targetId,
                              java.util.function.DoublePredicate decision, int controlType,
                              double base, int resistanceType, long value) {
        transaction(() -> installControl(buffId, sourceId, targetId, decision, controlType, base, resistanceType, value));
    }

    /** 新树沿原控制处理器只查免控 153，旧技能仍保留原先的 152 负面免疫判断。 */
    private boolean installControl(int buffId, int sourceId, int targetId,
                                   java.util.function.DoublePredicate decision, int controlType,
                                   double base, int resistanceType, long value) {
        var source = require(sourceId);
        var target = require(targetId);
        started = true;
        if (source.hp() <= 0 || source.actor().isDead()
                || (controlType != 328 && (target.actor().isDead() || target.hp() <= 0))
                || source.actor().interrupted(targetId) || hasStatus(targetId, 153)
                || (rules.effect(buffId) == null && blocksDebuff(targetId, rules.battleBuff(buffId)))) {
            return false;
        }
        double freeControl = requireCombat(targetId).attributes().rate(212);
        double control = requireCombat(sourceId).attributes().rate(219);
        double resistance = resistanceType == 0 ? 0D : requireCombat(targetId).attributes().rate(resistanceType);
        if (!decision.test(base * (1D - resistance) * (1D + control) * (1D - freeControl))) {
            return false;
        }
        var entry = installBuff(sourceId, targetId, rules.battleBuff(buffId), value);
        if (controlType == 1004 || controlType == 1014) {
            target.actor().listen(new Listener(entry.instanceId(), sourceId,
                new Definition(buffId, controlType, 0, List.of())));
        }
        lastControls.put(targetId, entry);
        target.actor().control(controlType, true);
        emit(185, target.actor(), source.actor());
        emit(207, source.actor(), target.actor());
        return true;
    }

    /** 旧 152 只阻止负面和控制类别，保留中性效果及友方增益。 */
    private boolean blocksDebuff(int targetId, HeroBattleBuffState.Spec spec) {
        return (spec.effect() == 2 || spec.effect() == 3) && hasStatus(targetId, 152);
    }

    /** 返回最近成功安装的控制实例；null表示从未受控，不等于当前仍处于控制状态。 */
    public HeroBattleBuffState.Entry lastControl(int unitId) {
        require(unitId);
        return lastControls.get(unitId);
    }

    /** 安装已命中的真实1251抗暴实例；由伤害计算移除首层，不伪触发通用到期回调。 */
    public void installCounterCrit(int buffId, int sourceId, int targetId) {
        var spec = rules.battleCounterCrit(buffId);
        require(sourceId);
        require(targetId);
        transaction(() -> installBuff(sourceId, targetId, spec, 0));
    }

    /** 一段伤害的公共输入，属性和目标状态仍在逐人判定时读取。 */
    private record DamageCalculation(int sourceId, int damageType, boolean activeSkill, long energy,
                                     HeroBattleDamageAction calculator) {}

    /**
     * 执行已选定目标的普通伤害、均摊伤害、最大生命追加伤害和旧斩杀。
     * 独立入口拒绝反击配置；技能根入口接后置事件/反击，整组共享事务。
     * 返回本段产生伤害结果的目标编号，供后续动作区分附加失败与已判定的未命中。
     */
    public List<Integer> ordinaryDamage(int buffId, int sourceId, List<Integer> targetIds, int damageType,
                               boolean activeSkill, long energy, HeroBattleElementRules elements,
                               java.util.function.DoublePredicate decision) {
        return ordinaryDamage(buffId, null, sourceId, targetIds, damageType, activeSkill, energy, elements, decision);
    }

    /** 仅完整动作树能执行 112/113 和自带子链的 100，旧入口不能借用其他技能的结构化预检结果。 */
    private List<Integer> ordinaryDamage(int buffId, BattleEffectPlan.Effect planned, int sourceId,
            List<Integer> targetIds, int damageType, boolean activeSkill, long energy,
            HeroBattleElementRules elements, java.util.function.DoublePredicate decision) {
        var maximumHp = rules.maximumHpDamage(buffId);
        var execution = rules.battleExecutionDamage(buffId);
        int goddessRate = rules.goddessRealDamageRate(buffId);
        boolean goddessSource = goddessCasters.containsKey(sourceId);
        if (goddessRate != 0 && !goddessSource) {
            throw new IllegalArgumentException("女神固定伤害缺少战斗来源：" + buffId);
        }
        int averageRate = rules.battleAverageDamageRate(buffId);
        if (averageRate > 0 && targetIds.size() > 1 && rules.effect(buffId).value(3) == 0) {
            throw new IllegalArgumentException("均摊伤害只允许一个主目标：" + buffId);
        }
        int ordinaryRate;
        if (maximumHp != null || execution != null || goddessRate != 0 || averageRate > 0) {
            ordinaryRate = 0;
        } else {
            ordinaryRate = planned != null ? planned.value(0) : rules.battleOrdinaryDamageRate(buffId, attackContext != null);
        }
        double chance = rules.ordinaryDamageChance(buffId);
        var targets = List.copyOf(targetIds);
        var processed = new ArrayList<Integer>();
        requireCombat(sourceId);
        targets.forEach(this::requireCombat);
        var calculation = new DamageCalculation(sourceId, damageType, activeSkill, energy,
            new HeroBattleDamageAction(elements, decision));
        transaction(() -> {
            started = true;
            for (int targetId : targets) {
                var source = require(sourceId);
                var target = require(targetId);
                if (chance < 1D && !decision.test(chance)) {
                    continue;
                }
                if (source.hp() <= 0 || source.actor().isDead() || target.hp() <= 0
                    || target.actor().isDead() || source.actor().interrupted(targetId)) continue;
                emit(187, source.actor(), target.actor());
                var a = requireCombat(sourceId);
                double remainingHp = (double) target.hp() / target.maxHp();
                boolean fixedExecution = execution != null && execution.minimumHpRate() / 10000D <= remainingHp
                        && target.hp() < percent(a.attributes().get(220), execution.attackLimit());
                int damageRate = execution == null ? ordinaryRate
                        : 2 * execution.attackRate() + (int) ((1D - remainingHp) * execution.missingHpRate());
                HeroBattleDamageAction.Result result;
                if (goddessRate > 0) {
                    result = new HeroBattleDamageAction.Result(-percent(a.attributes().get(220), goddessRate),
                            false, false, false, false);
                } else if (fixedExecution) {
                    result = new HeroBattleDamageAction.Result(-target.hp(), false, false, false, false);
                } else if (maximumHp != null) {
                    result = maximumHpResult(maximumHp, a, source, target);
                } else if (averageRate > 0) {
                    result = averageDamageResult(calculation, buffId, averageRate, target.actor());
                } else {
                    // 无视防御只覆盖下一次防御读取，命中、暴击和格挡仍走普通流程。
                    if (planned != null && planned.type() == 104) {
                        requireCombat(targetId).attributes().setOnce(224, 0);
                    }
                    result = ordinaryDamageResult(calculation, targetId, damageRate, planned != null && planned.type() == 109);
                    result = supplementalDamage(result, planned, a.attributes(), target.maxHp());
                    if (planned != null && planned.type() == 108 && !result.missed()) {
                        long base = Math.absExact(result.damage());
                        long added = percent(base, Math.multiplyExact(planned.value(2), debuffCount(targetId)));
                        long cap = percent(a.attributes().get(220), planned.value(3));
                        result = new HeroBattleDamageAction.Result(-Math.min(Math.addExact(base, added), cap),
                                false, result.rolledCritical(), result.critical(), result.blocked());
                    }
                }
                int resultIndex = recordDamageResult(sourceId, buffId, result);
                processed.add(targetId);
                if (result.missed()) {
                    emit(204, target.actor(), source.actor());
                    continue;
                }
                if (result.damage() == 0) {
                    continue;
                }
                var previous = damageFrame;
                boolean fixedAttack = fixedExecution || goddessRate > 0 || planned != null && planned.type() == 109;
                damageFrame = new DamageFrame(buffId, result, fixedAttack);
                try {
                    emit(188, source.actor(), target.actor());
                    emit(189, target.actor(), source.actor());
                    if (damageFrame.blockShield) {
                        // 旧HitType被盾改为BLOCK会取消isCrit；独立isBlock仍保留原格挡抽样。
                        result = new HeroBattleDamageAction.Result(0, false, result.rolledCritical(), false, result.blocked());
                        ordinaryResults.set(resultIndex, result);
                    }
                    var damage = deductDamage(buffId, sourceId, targetId, damageFrame.remaining, false);
                    damageFrame.reported = damage.reported();
                    boolean allows = !goddessSource && !dragons.containsKey(sourceId) && rules.damageAllowsCounterattack(buffId);
                    triggerAttacker(source.actor(), target.actor(), result, activeSkill, allows);
                    triggerDefender(damage, result, activeSkill, allows);
                    source.actor().finishDamage(allows, targetId);
                    // 旧224读取本次伤害结果；原目标死亡则子链不执行，1301再按自身选择器选目标。
                    if (buffId == 2231303 && result.critical() && source.hp() > 0 && target.hp() > 0
                        && !source.actor().interrupted(targetId)) {
                        if (attackContext == null) {
                            throw new IllegalStateException("奈奈子暴击追加缺少技能事务");
                        }
                        executeArt(new HeroBattleEventProcessor.Invocation(2231403, 2231503, sourceId, targetId));
                    }
                } finally {
                    damageFrame = previous;
                }
            }
        });
        return List.copyOf(processed);
    }

    /** 日服 112 用施法者实时速度与配置常数，113 只给额外生命伤害封顶。保留原命中与暴击结果。 */
    private static HeroBattleDamageAction.Result supplementalDamage(HeroBattleDamageAction.Result hit,
            BattleEffectPlan.Effect effect, HeroBattleAttributeState attacker, long targetMaxHp) {
        if (effect == null || effect.type() != 112 && effect.type() != 113) {
            return hit;
        }
        long extra;
        if (effect.type() == 112) {
            long speed = attacker.get(101);
            double rate = (double) speed / Math.addExact(speed, effect.value(2));
            double damage = hit.damage() * rate;
            if (!Double.isFinite(damage) || damage >= 0x1p63 || damage < -0x1p63) {
                throw new IllegalArgumentException("速度附伤超出范围");
            }
            extra = (long) damage;
        } else {
            extra = -Math.min(percent(targetMaxHp, effect.value(2)), percent(attacker.get(220), effect.value(3)));
        }
        return new HeroBattleDamageAction.Result(Math.addExact(hit.damage(), extra), hit.missed(), hit.rolledCritical(),
            hit.critical(), hit.blocked(), hit.initialDamage());
    }

    /** 普通和均摊伤害共用逐人判定，167 的 270、202 与主动技能 200 在命中判定前由计算器读取消费。 */
    private HeroBattleDamageAction.Result ordinaryDamageResult(DamageCalculation calculation, int targetId, int rate,
                                                                    boolean fixed) {
        int sourceId = calculation.sourceId();
        var a = requireCombat(sourceId);
        var d = requireCombat(targetId);
        var activeBonuses = new HashSet<Integer>();
        for (int n = 0; n < 6; n++) {
            if (hasStatus(targetId, 1001 + n)) {
                activeBonuses.add(260 + n);
            }
            if (hasStatus(targetId, 1201 + n)) {
                activeBonuses.add(301 + n);
            }
        }
        var request = new HeroBattleDamageAction.Request(a.attributes(), d.attributes(),
            a.identity().element(), d.identity().element(), calculation.damageType(), rate,
            calculation.activeSkill(), calculation.energy(), fixed, hasStatus(sourceId, 1007),
            hasStatus(sourceId, 1251), d.identity().jobBonus(), activeBonuses);
        // 易伤只从受击方当前的实例取值，移除、到期或迁移后无需另行清理攻击属性。
        long vulnerability = 0;
        if (calculation.damageType() == 2) {
            for (var entry : buffs.get(targetId).snapshot()) {
                if (entry.spec().type() == 501) {
                    vulnerability = Math.addExact(vulnerability, rules.effect(entry.spec().id()).value(1));
                }
            }
        }
        return calculation.calculator().calculate(request, vulnerability, () -> {
            var entries = buffs.get(sourceId).removeFirst(1251);
            if (entries.isEmpty()) {
                throw new IllegalStateException("抗暴标记没有对应实例");
            }
            removed(sourceId, entries, "counter-crit");
        }, dragons.containsKey(sourceId));
    }

    /**
     * AverageDamage 对每个主目标重新收集在场敌人，按前排或全体整除倍率。
     * 五参分支在副目标结算后、主目标扣血前对整组施加附带控制。保留旧四参分支的 4 倍上限修正。
     */
    private HeroBattleDamageAction.Result averageDamageResult(DamageCalculation calculation, int buffId,
                                                             int rate, Actor primary) {
        var source = require(calculation.sourceId());
        var effect = rules.effect(buffId);
        var enemies = fieldUnits().filter(unit -> unit.faction() != source.faction()
            && unit.hp() > 0 && !unit.actor().isDead()).map(State::actor).toList();
        if (effect.value(3) == 1) {
            var front = enemies.stream().filter(actor -> require(actor.id()).position() <= 4).toList();
            if (!front.isEmpty()) {
                enemies = front;
            }
        }
        if (!enemies.contains(primary)) {
            throw new IllegalArgumentException("均摊伤害主目标必须是存活的在场敌人");
        }
        long attack = Math.max(0, requireCombat(calculation.sourceId()).attributes().get(220));
        boolean followup = effect.values().size() == 5 && effect.value(4) != 0;
        long cap = effect.value(2) > 0 ? percent(attack, effect.value(2))
            : followup ? Long.MAX_VALUE : Math.multiplyExact(attack, 4L);
        int share = rate / enemies.size();
        boolean allows = rules.damageAllowsCounterattack(buffId);
        long totalDamage = 0;
        HeroBattleDamageAction.Result mainResult = null;
        for (var enemy : enemies) {
            var result = ordinaryDamageResult(calculation, enemy.id(), share, false).capped(cap);
            if (enemy == primary) {
                totalDamage = Math.addExact(totalDamage, result.damage());
                mainResult = result;
                continue;
            }
            recordDamageResult(calculation.sourceId(), buffId, result);
            // 1A：111 副目标直接进入旧 addDamageBuff，闪避标记 -1 仍按 1 点结算。主目标照常判空。
            if (result.damage() == 0) {
                continue;
            }
            // 旧副目标由 addDamageBuff 处理：攻方事件沿用主目标，随后扣副目标的盾与血，不重入 188/189。
            var previous = damageFrame;
            damageFrame = new DamageFrame(buffId, result, false);
            try {
                triggerAttacker(source.actor(), primary, result, calculation.activeSkill(), allows);
                var damage = deductDamage(buffId, source.actor().id(), enemy.id(), damageFrame.remaining, false);
                damageFrame.reported = damage.reported();
                triggerDefender(damage, result, calculation.activeSkill(), allows);
                // 日服先结算副目标再汇总，盾吸收的值不进入主目标的 initialDamage。
                totalDamage = Math.addExact(totalDamage, damage.reported());
            } finally {
                damageFrame = previous;
            }
        }
        if (followup) {
            var targets = enemies.stream().map(enemy -> target(require(enemy.id()))).toList();
            executeEffect(rules.effect(effect.value(4)), source, targets, null);
        }
        return Objects.requireNonNull(mainResult).withInitialDamage(totalDamage);
    }

    /** 每个真实目标的判定只累计一次；均摊伤害的主目标仍是后继动作读取的末段。 */
    private int recordDamageResult(int sourceId, int buffId, HeroBattleDamageAction.Result result) {
        if (attackContext != null && attackContext.damageSourceId == sourceId) {
            attackContext.lastDamage = result;
            attackContext.lastDamageBuffId = buffId;
            if (!result.missed()) {
                attackContext.totalDamage = Math.addExact(attackContext.totalDamage, result.damage());
            }
        }
        ordinaryResults.add(result);
        return ordinaryResults.size() - 1;
    }

    /** 旧攻方事件顺序为暴击、技能类别、造成伤害、击杀；反击和已关闭目标不重复触发。 */
    private void triggerAttacker(Actor source, Actor target, HeroBattleDamageAction.Result result,
                                 boolean activeSkill, boolean allows) {
        if (!source.canTriggerDamage(damageFrame.fixedAttack, allows, target.id())) {
            return;
        }
        if (result.critical()) {
            emit(174, source, target);
        }
        emit(activeSkill ? 182 : 181, source, target);
        emit(194, source, target);
        if (target.isDead()) {
            emit(190, source, target);
        }
    }

    /** 受击后先处理死亡或血量阈值，再按本次攻击的反击资格派发受击事件。 */
    private void triggerDefender(Damage damage, HeroBattleDamageAction.Result result,
                                 boolean activeSkill, boolean allows) {
        var target = require(damage.targetId()).actor();
        var source = require(damage.sourceId()).actor();
        if (target.isDead()) {
            finishDeath(source.id(), target.id());
            return;
        }
        emitHealthThreshold(damage);
        if (!source.canTriggerDamage(damageFrame.fixedAttack, allows, target.id())) {
            return;
        }
        if (result.critical()) {
            emit(175, target, source);
        }
        if (result.blocked()) {
            emit(184, target, source);
            emit(204, target, source);
        }
        emit(176, target, source);
        emit(activeSkill ? 179 : 178, target, source);
        emit(171, target, source);
    }

    /** 反噬取施加者最大生命，其他最大生命伤害取目标生命并按施加者实时攻击封顶。 */
    private HeroBattleDamageAction.Result maximumHpResult(HeroSkillPanelRules.MaximumHpDamage config,
                                                          CombatData attacker, State source, State defender) {
        long damage = percent(config.sourceHp() ? source.maxHp() : defender.maxHp(), config.hpRate());
        if (!config.sourceHp()) {
            damage = Math.min(damage, percent(attacker.attributes().get(220), config.attackLimit()));
        }
        return new HeroBattleDamageAction.Result(-damage, false, false, false, false);
    }

    /** 奈奈子主伤害后对存活目标独立判降攻；成功目标再按职业1执行额外伤害。 */
    private void nanakoFollowup(int level, int sourceId, List<Integer> targets) {
        if (attackContext == null) throw new IllegalStateException("奈奈子子动作缺少根上下文");
        var source = require(sourceId).actor();
        var selected = new ArrayList<Integer>();
        int debuffId = 2233300 + level;
        var effect = rules.controlAttribute(debuffId);
        for (int targetId : targets) {
            var target = require(targetId);
            if (source.isDead() || target.hp() <= 0 || target.actor().isDead() || source.interrupted(targetId)) continue;
            if (!attackContext.decision.test(rules.nanakoDebuffRate(level))) continue;
            installBuff(sourceId, targetId, rules.battleBuff(debuffId), 0);
            requireCombat(targetId).attributes().addBase(effect.attribute(), effect.amount());
            if (requireCombat(targetId).identity().jobBonus() == 281) selected.add(targetId);
            else source.interrupt(targetId);
        }
        ordinaryDamage(2233500 + level, sourceId, selected, requireCombat(sourceId).identity().damageType(),
            source.activeSkill(), source.skillEnergy(), attackContext.elements, attackContext.decision);
        source.restore();
    }

    /** 不可变的普通伤害判定记录，未命中不转成1点伤害。 */
    public List<HeroBattleDamageAction.Result> ordinaryResults() {
        return List.copyOf(ordinaryResults);
    }

    /** 缺少入场属性时拒绝，不借用治疗简化属性构造普通伤害。 */
    private CombatData requireCombat(int id) {
        var data = combat.get(id);
        if (data == null) throw new IllegalStateException("战斗单位尚未绑定普通伤害数据：" + id);
        return data;
    }

    /** 使用真实105配置执行最小必中伤害链；不替代普通攻击命中、暴击、反击算法。 */
    public void realDamage(int buffId, int sourceId, int targetId) {
        int rate = rules.battleRealDamageRate(buffId);
        require(sourceId);
        require(targetId);
        transaction(() -> {
            started = true;
            State source = require(sourceId);
            State target = require(targetId);
            if (source.actor().isDead() || source.hp() <= 0 || target.actor().isDead() || target.hp() <= 0
                || source.actor().interrupted(targetId)) {
                return;
            }
            emit(187, source.actor(), target.actor());
            long amount = percent(source.attack(), rate);
            if (amount <= 0) {
                return;
            }
            DamageFrame previous = damageFrame;
            damageFrame = new DamageFrame(buffId, amount, amount, true);
            try {
                emit(188, source.actor(), target.actor());
                emit(189, target.actor(), source.actor());
                deductDamage(buffId, sourceId, targetId, damageFrame.remaining);
            } finally {
                damageFrame = previous;
            }
        });
    }

    /** 旧199只在关联值非0且关联者存活时转移；额外伤害不再触发189，避免重复分摊。 */
    private void transferDamage(Listener listener, int attackerId) {
        if (listener.value() == 0) {
            return;
        }
        if (damageFrame == null) {
            throw new IllegalStateException("契约伤害事件缺少当前伤害上下文");
        }
        State contractor = require(Math.toIntExact(listener.value()));
        if (contractor.hp() <= 0 || contractor.actor().isDead()) {
            return;
        }
        int rate = rules.battleContract(listener.definition().buffId()).damageRate();
        long transfer = percent(damageFrame.remaining, rate);
        if (transfer < 0 || transfer > damageFrame.remaining) {
            throw new UnsupportedOperationException("契约异常伤害比例尚未支持");
        }
        damageFrame.remaining -= transfer;
        deductDamage(damageFrame.buffId, listener.sourceId(), contractor.actor().id(), transfer);
    }

    /**
     * 按旧consumeShield→heroHurt→triggerDefender执行；致死命中即使触发重生也不发177。
     * 源码疑点：heroHurt再次减去shieldValue，因此实际扣血仍含抵消量；先忠实保留，待正式服复核。
     */
    private void deductDamage(int buffId, int sourceId, int targetId, long amount) {
        // 固定反伤与转伤不允许将独立圣龙写回英雄生命表。
        if (dragons.containsKey(targetId)) {
            return;
        }
        var damage = deductDamage(buffId, sourceId, targetId, amount, true);
        if (!damage.dead()) {
            emitHealthThreshold(damage);
        }
    }

    /** 普通伤害延后死亡事件直到攻方后置事件之后；105与契约额外伤害保持原时点。 */
    private Damage deductDamage(int buffId, int sourceId, int targetId, long amount, boolean finishDeath) {
        State target = require(targetId);
        var absorption = buffs.get(targetId).absorb(amount);
        removed(targetId, absorption.removed(), "shield-depleted");
        long reported = -(amount - absorption.absorbed());
        long actual = -Math.min(target.hp(), amount);
        long nextHp = target.hp() + actual;
        boolean dead = nextHp <= 0;
        units.put(targetId, target.withHp(nextHp));
        target.actor().setDead(dead);
        var damage = new Damage(buffId, sourceId, targetId, amount, absorption.absorbed(), reported, actual, dead);
        damages.add(damage);
        trace.add(new Trace("damage", round, sourceId, targetId, buffId, null, damage, null, ""));
        if (dead && finishDeath) {
            finishDeath(sourceId, targetId);
        }
        return damage;
    }

    /** 旧177在守方处理阶段读取本次扣盾后的战报量；嵌套伤害不串用同一命中。 */
    private void emitHealthThreshold(Damage damage) {
        var previous = healthThresholdDamage;
        healthThresholdDamage = damage;
        try {
            emit(177, require(damage.targetId()).actor(), require(damage.sourceId()).actor());
        } finally {
            healthThresholdDamage = previous;
        }
    }

    /** 非致死命中从门槛上方跨到严格下方才触发，按旧怪物状态和扣盾后伤害量计算。 */
    @Override
    public boolean crossedHealthThreshold(int buffId, Actor carrier) {
        var damage = healthThresholdDamage;
        var target = require(carrier.id());
        if (damage == null || damage.targetId() != carrier.id() || target.hp() <= 0) {
            return false;
        }
        double threshold = rules.battleHpThreshold(buffId) / 10000D;
        double current = target.hp() * 1D / target.maxHp();
        double before = Math.subtractExact(target.hp(), damage.reported()) * 1D / target.maxHp();
        return before >= threshold && current < threshold;
    }

    /** 死亡事件后清理实例，按原光环来源撤回队友效果，再中断本次攻击的后续动作。 */
    private void finishDeath(int sourceId, int targetId) {
        var fallen = units.remove(targetId);
        units.put(targetId, fallen);
        int previous = deathTriggerId;
        deathTriggerId = targetId;
        try {
            emit(180, require(targetId).actor(), require(sourceId).actor());
        } finally {
            deathTriggerId = previous;
        }
        removed(targetId, buffs.get(targetId).clearOnDeath(id -> rules.effect(id) != null), "death");
        // 159 仅在受术方保存实例。施法者先死亡时也要从各受术方归还一次。
        buffs.forEach((id, state) -> removed(id, state.removeSpeedStealsFrom(targetId), "death"));
        if (fallen.actor().hasHaloSkill()) {
            for (var ally : fieldUnits().toList()) {
                if (ally.faction() == fallen.faction() && ally.hp() > 0) {
                    int allyId = ally.actor().id();
                    removed(allyId, buffs.get(allyId).removeFromSource(targetId), "death");
                }
            }
        }
        require(sourceId).actor().interrupt(targetId);
    }

    /** 返回不可变的伤害记录，明确区分旧战报量与真实血量变化。 */
    public List<Damage> damages() {
        return List.copyOf(damages);
    }

    /** 先移除冲突实例再应用效果；攻击偷取从退还旧效果后的属性取值，并记录速度基础属性变更。 */
    private HeroBattleBuffState.Entry installBuff(int sourceId, int targetId,
                                                  HeroBattleBuffState.Spec spec, long value) {
        return installBuff(sourceId, targetId, spec, value, Math.addExact(round, spec.duration()));
    }

    private HeroBattleBuffState.Entry installBuff(int sourceId, int targetId,
                                                  HeroBattleBuffState.Spec spec, long value, int expiresAt) {
        Actor actor = require(targetId).actor();
        var state = buffs.get(targetId);
        var change = state.addUntil(nextBuffInstance(actor), sourceId, expiresAt, spec, value);
        removed(targetId, change.removed(), "replace");
        var current = change.current();
        if (spec.type() == 166) {
            int rate = rules.battleAttackStealRate(spec.id());
            var targetAttributes = requireCombat(targetId).attributes();
            long stolen = percent(targetAttributes.get(220), rate);
            targetAttributes.addBase(201, -rate);
            requireCombat(sourceId).attributes().addBase(220, stolen);
            current = state.setValue(current.instanceId(), stolen);
        }
        int speedAttribute = 0;
        long speed = 0;
        if (spec.type() == 160) {
            var attribute = rules.controlAttribute(spec.id());
            if ((attribute.attribute() == 101 || attribute.attribute() == 204) && attribute.amount() != 0) {
                speedAttribute = attribute.attribute();
                speed = attribute.amount();
            }
        } else if (spec.type() == 161 && rules.effect(spec.id()).value(0) == 204 && current.value() != 0) {
            speedAttribute = 204;
            speed = current.value();
        } else if (spec.type() == 159) {
            // 偷速两端共用目标身上的唯一实例，战报记录目标方向，复验时同步对来源取反。
            speedAttribute = 204;
            speed = -current.value();
            requireCombat(sourceId).attributes().addBase(204, -speed);
            requireCombat(targetId).attributes().addBase(204, speed);
        } else if (spec.type() == 1202) {
            speedAttribute = 204;
            speed = -rules.frostSlowAmount(spec.id());
            requireCombat(targetId).attributes().addBase(speedAttribute, speed);
        }
        trace.add(new Trace("buff.upsert", round, sourceId, targetId, current.spec().id(),
            null, null, current, "", null, speedAttribute, speed));
        return current;
    }

    /** 分配战场唯一实例号，兼顾角色监听使用过的编号。 */
    private long nextBuffInstance(Actor actor) {
        long next = Math.max(actor.nextListenerId(), nextBuffInstance);
        nextBuffInstance = Math.addExact(next, 1);
        return next;
    }

    /**
     * 按出手顺序执行回合监听和持续伤害，再执行固定回合效果并移除到期状态。强蓄力先加后减。
     * 本入口供无助战换位的普通玩法使用；必须覆盖全部单位且不重复。
     */
    public void beginRound(int currentRound, List<Integer> order, HeroBattleElementRules elements,
                           java.util.function.DoublePredicate decision) {
        beginRound(currentRound, order, elements, decision, Map.of());
    }

    /** 轮首先处理替补、回合状态和女神，再由圣龙施法，场景最后推进英雄行动。 */
    void beginRound(int currentRound, List<Integer> order, HeroBattleElementRules elements,
                    java.util.function.DoublePredicate decision, Map<Integer, HeroBattleChapterScenario.Unit> reserves) {
        if (currentRound <= round || attackContext != null
            || order.size() != units.size() || !new HashSet<>(order).equals(units.keySet())) {
            throw new IllegalArgumentException("回合或单位顺序无效");
        }
        var context = new AttackContext(elements, decision);
        attackContext = context;
        try {
            transaction(() -> {
                started = true;
                round = currentRound;
                events.round(round);
                for (var reserve : reserves.values()) {
                    deployHelper(reserve);
                }
                var activeOrder = reserves.isEmpty() ? order : order.stream()
                        .filter(id -> require(id).position() != HeroBattleChapterScenario.RESERVE_POSITION)
                        .sorted(Comparator.comparingLong((Integer id) -> currentSpeed(id)).reversed()).toList();
                for (int id : activeOrder) {
                    var actor = require(id).actor();
                    if (actor.isHangUpSealed()) continue;
                    for (var entry : buffs.get(id).snapshot()) {
                        if (actor.isDead()) break;
                        if (Set.of(1201, 1203, 1205, 1206).contains(entry.spec().type())) {
                            tickAttackDamageOverTime(id, entry);
                            if (buffs.get(id).snapshot().contains(entry) && entry.expiresAt() <= round) {
                                expireEntry(id, entry);
                            }
                            continue;
                        }
                        if (entry.spec().type() != 201 && entry.spec().type() != 331) continue;
                        // 旧 executeRoundArt 固定使用原施加者和当前携带者。
                        var contextTargets = List.of(target(require(id)));
                        var planned = rules.effect(entry.spec().id());
                        if (planned != null) {
                            executeEffects(planned.children(), require(entry.sourceId()), contextTargets, null);
                        } else {
                            applyImmediateArts(entry.spec().id(), entry.sourceId(), contextTargets);
                        }
                        if (entry.expiresAt() <= round) expireEntry(id, entry);
                    }
                }
                // 旧固定回合效果仅在绝对到期当轮执行，包括诅咒和203的配置动作。
                for (int id : activeOrder) {
                    var actor = require(id).actor();
                    if (actor.isHangUpSealed()) {
                        continue;
                    }
                    for (var entry : buffs.get(id).snapshot()) {
                        if (actor.isDead()) {
                            break;
                        }
                        if (entry.expiresAt() != round || !buffs.get(id).snapshot().contains(entry)) {
                            continue;
                        }
                        if (entry.spec().type() == 1207) {
                            tickAttackDamageOverTime(id, entry);
                        } else if (entry.spec().type() == 203) {
                            var effect = rules.effect(entry.spec().id());
                            if (effect == null) {
                                applyImmediateArts(entry.spec().id(), entry.sourceId(), List.of(target(require(id))));
                            } else {
                                executeEffects(effect.children(), require(entry.sourceId()), List.of(target(require(id))), null);
                            }
                        } else {
                            continue;
                        }
                        if (buffs.get(id).snapshot().contains(entry)) {
                            expireEntry(id, entry);
                        }
                    }
                }
                for (int id : activeOrder) {
                    applyPeriodicRecovery(id);
                }
                // 日服 executeDeadRound 在周期治疗之后，复活者当回合不再补跑开场效果。
                for (int id : activeOrder) {
                    if (require(id).actor().isDead()) holySpirit(require(id));
                }
                // 日服 executeRoundBuff 已取走额外行动位，变身留到下次选技。女神造成的变身先于常规出手。
                while (!context.queue.isEmpty()) {
                    var action = context.queue.removeFirst();
                    if (action.energy() != 9999 || action.target() != action.source()) {
                        throw new UnsupportedOperationException("回合开始仅支持强制变身动作");
                    }
                    require(action.source()).actor().deferTransformation(action.skill());
                }
                expireAt(round);
                actGoddesses();
                actDragons();
                drainActions(context);
            });
        } finally {
            attackContext = null;
        }
    }

    /** 按当前在场最快英雄所属阵营决定女神先后；第一位结束战斗时不再给另一方充能。 */
    private void actGoddesses() {
        if (goddessCasters.isEmpty() || !guildWarTeamsAlive()) {
            return;
        }
        var fastest = fieldUnits().filter(unit -> unit.hp() > 0)
                .max(Comparator.comparingLong(unit -> currentSpeed(unit.actor().id()))).orElse(null);
        if (fastest == null) {
            return;
        }
        int first = fastest.faction();
        actGoddess(goddessCasters.get(18 + first));
        if (guildWarTeamsAlive()) {
            actGoddess(goddessCasters.get(21 - first));
        }
    }

    /** 女神完成后再按当前存活英雄的速度决定先手。先手击杀结束时不补发后手。 */
    private void actDragons() {
        if (dragons.isEmpty() || !guildWarTeamsAlive()) {
            return;
        }
        var fastest = fieldUnits().filter(unit -> unit.hp() > 0)
                .max(Comparator.comparingLong(unit -> currentSpeed(unit.actor().id()))).orElse(null);
        if (fastest == null) {
            return;
        }
        int first = fastest.faction();
        actDragon(dragons.get(20 + first));
        if (guildWarTeamsAlive()) {
            actDragon(dragons.get(23 - first));
        }
    }

    /** 空槽不施法。技能起止用相同的场上英雄作镜头锚点，实际目标由每段动作选取。 */
    private void actDragon(DragonCaster caster) {
        if (caster == null) {
            return;
        }
        var skill = caster.entry().skillAt(round);
        if (skill == null) {
            return;
        }
        int sourceId = caster.source().actor().id();
        // 仅剩后备位时仍以对方存活者作镜头锚点，实际动作选择器不会打到后备位。
        int target = units.values().stream().filter(unit -> unit.hp() > 0 && unit.faction() != caster.source().faction())
                .min(Comparator.comparing(unit -> unit.position() == HeroBattleChapterScenario.RESERVE_POSITION))
                .orElseThrow().actor().id();
        trace.add(new Trace("skill.begin", round, sourceId, target, skill.skillId(), skill, null, null, "",
                null, 0, 0, null, null, round + skill.coolRound()));
        attackContext.skillGoals = Set.of();
        executeEffects(rules.dragonArts(skill), caster.source(), List.of(), skill);
        trace.add(new Trace("skill.end", round, sourceId, target, skill.skillId(), skill, null, null, ""));
    }

    /** 双方至少仍有一名英雄，等待援助的第九位也属于队伍存活条件。 */
    private boolean guildWarTeamsAlive() {
        return units.values().stream().filter(unit -> unit.hp() > 0).map(State::faction).distinct().count() == 2;
    }

    /** 每回合恢复一点能量，达到三点立即清零并执行原技能动作。 */
    private void actGoddess(GoddessCaster caster) {
        if (caster == null) {
            return;
        }
        int sourceId = caster.source().actor().id();
        var goddess = caster.entry().goddess();
        int energy = (goddessEnergy.get(sourceId) + 1) % 3;
        goddessEnergy.put(sourceId, energy);
        trace.add(new Trace("goddess-energy", round, sourceId, sourceId, goddess.skillId(),
                null, null, null, "", null, 0, 0, null, energy));
        if (energy != 0) {
            return;
        }
        int faction = caster.source().faction();
        int target = fieldUnits().filter(unit -> unit.hp() > 0)
                .min(Comparator.comparing(unit -> unit.faction() == faction)).orElseThrow().actor().id();
        var skill = new HeroBattleSkillUtils.Skill(goddess.skillId(), goddess.skillLevel(), 1, 0, 0, false, false);
        trace.add(new Trace("skill.begin", round, sourceId, target, skill.skillId(), skill, null, null, ""));
        applyImmediateArts(caster.arts(), sourceId, List.of());
        trace.add(new Trace("skill.end", round, sourceId, target, skill.skillId(), skill, null, null, ""));
    }

    /** 替补交换最低死亡站位，初始化包括最大生命在内的被动，再按星级给场上英雄加攻。 */
    private void deployHelper(HeroBattleChapterScenario.Unit reserve) {
        var helper = require(reserve.id());
        if (helper.position() != HeroBattleChapterScenario.RESERVE_POSITION || helper.hp() <= 0) {
            return;
        }
        var fallen = fieldUnits().filter(unit -> unit.faction() == helper.faction() && unit.hp() == 0)
                .min(Comparator.comparingInt(State::position)).orElse(null);
        if (fallen == null) {
            return;
        }
        units.put(helper.actor().id(), helper.withPosition(fallen.position()));
        units.put(fallen.actor().id(), fallen.withPosition(HeroBattleChapterScenario.RESERVE_POSITION));
        trace.add(new Trace("helper-enter", round, helper.actor().id(), fallen.actor().id(), 13_000_001,
                null, null, null, ""));
        for (var skill : reserve.skills()) {
            if (rules.requiresOpening(skill)) {
                initializeOpeningPassive(helper.actor().id(), skill.skillId(), skill.level());
            }
        }
        var art = rules.guildWarHelperArt(reserve.star());
        if (art != null) {
            applyImmediateArts(List.of(art), helper.actor().id(), List.of());
        }
    }

    /** 输出公会战跨场实际生命以及该场 HP_PERCENT 相对冻结属性的增量。 */
    HeroBattleChapterScenario.ContinuedHealth continuedHealth(int unitId) {
        var unit = require(unitId);
        var data = requireCombat(unitId);
        long bonusRate = Math.subtractExact(data.attributes().baseValue(HEALTH_RATE), data.initialHealthRate());
        return new HeroBattleChapterScenario.ContinuedHealth(unit.hp(), unit.maxHp(), bonusRate);
    }

    /** 303在回合伤害结束后按存活队友人数分配累计值，不触发普通施疗与受疗监听。 */
    private void applyPeriodicRecovery(int ownerId) {
        var owner = require(ownerId);
        if (owner.actor().isDead() || owner.actor().isHangUpSealed()) {
            return;
        }
        for (var entry : buffs.get(ownerId).snapshot()) {
            if (entry.spec().type() != 303) {
                continue;
            }
            var config = Objects.requireNonNull(rules.battlePeriodicRecovery(entry.spec().id()));
            var allies = fieldUnits()
                .filter(unit -> unit.faction() == owner.faction() && !unit.actor().isDead())
                .toList();
            var consumed = periodicRecovery.consume(ownerId, config.rate(), allies.size());
            if (consumed.isEmpty()) {
                continue;
            }
            long share = consumed.getAsLong();
            for (var ally : allies) {
                owner.actor().treatment(share);
                long healed = healingAmount(owner, ally, share);
                long actual = Math.min(healed, ally.maxHp() - ally.hp());
                units.put(ally.actor().id(), ally.withHp(Math.addExact(ally.hp(), actual)));
                recordRecovery(new Recovery(entry.spec().id(), ownerId, ally.actor().id(), share, healed, actual));
            }
        }
    }

    /** 战场在旧到期检查时点调用；只推进本批无周期效果的Buff，不模拟整回合战斗。 */
    public void expireAt(int currentRound) {
        if (currentRound < round || currentRound < 0) {
            throw new IllegalArgumentException("Buff回合不能倒退");
        }
        transaction(() -> {
            started = true;
            round = currentRound;
            events.round(currentRound);
            for (var id : units.keySet()) {
                // 逐实例移除后立刻通知，不能先批量删除导致lastExpired指向另一项。
                for (var entry : buffs.get(id).snapshot()) {
                    // 阵亡者不参与日服的常规到期检查，封魂继续阻止对其选取复活。
                    if (entry.spec().type() == 328 && require(id).actor().isDead()) {
                        continue;
                    }
                    if (entry.expiresAt() <= round) {
                        expireEntry(id, entry);
                    }
                }
            }
        });
    }

    /** 旧checkExpiredBuff先移除再向原施加者发209；周期和普通到期共用同一入口。 */
    private void expireEntry(int targetId, HeroBattleBuffState.Entry entry) {
        removed(targetId, buffs.get(targetId).removeInstance(entry.instanceId()), "expire");
        emit(209, require(entry.sourceId()).actor(), require(targetId).actor());
    }

    /** 驱散指定效果类别的可驱散实例；绝对到期回合>=999的实例按旧规则保留。 */
    public void dispel(int targetId, int effect) {
        require(targetId);
        if (effect < 0 || effect > 3) {
            throw new IllegalArgumentException("驱散类别无效");
        }
        transaction(() -> removed(targetId, buffs.get(targetId).dispel(effect), "dispel"));
    }

    /** 统一清除监听和控制，并在咒印及其他直接属性移除时归还其原始增量。 */
    private void removed(int unitId, List<HeroBattleBuffState.Entry> entries, String reason) {
        for (int controlType : Set.of(328, 1001, 1004, 1005, 1006, 1007, 1009, 1010, 1011, 1012, 1013, 1014, 1015)) {
            if (entries.stream().anyMatch(entry -> entry.spec().type() == controlType)) {
                require(unitId).actor().control(controlType, buffs.get(unitId).snapshot().stream()
                    .anyMatch(entry -> entry.spec().type() == controlType));
            }
        }
        for (var entry : entries) {
            lastExpired.put(unitId, entry);
            if (entry.spec().type() == 650) {
                units.put(unitId, require(unitId).withPosition(Math.toIntExact(entry.value())));
            } else if (entry.spec().type() == 1452) {
                var effect = rules.effect(entry.spec().id());
                require(unitId).actor().tryRevertSkill(effect.value(1), effect.value(0), rules);
            } else if (entry.spec().type() == 1451 && !require(unitId).actor().isDead()) {
                require(unitId).actor().deferTransformation(linkedSkill(rules.effect(entry.spec().id())));
            } else if (entry.spec().type() == 303) {
                periodicRecovery.clear(unitId);
            }
            int speedAttribute = 0;
            long speed = 0;
            if (entry.spec().type() == 161 || entry.spec().type() == 168) {
                int attribute = rules.effect(entry.spec().id()).value(0);
                requireCombat(unitId).attributes().addBase(attribute, -entry.value());
                if (attribute == 204 && entry.value() != 0) {
                    speedAttribute = attribute;
                    speed = -entry.value();
                }
            } else if (entry.spec().type() == 165) {
                int attribute = rules.effect(entry.spec().id()).value(1);
                requireCombat(unitId).attributes().addBase(attribute, -entry.value());
            } else if (entry.spec().type() == 140 || entry.spec().type() == 141
                    || entry.spec().type() == 151 || entry.spec().type() == 160) {
                var effect = rules.controlAttribute(entry.spec().id());
                if (effect.attribute() != 0) {
                    requireCombat(unitId).attributes().addBase(effect.attribute(), -effect.amount());
                }
                if ((effect.attribute() == 101 || effect.attribute() == 204) && effect.amount() != 0) {
                    speedAttribute = effect.attribute();
                    speed = -effect.amount();
                }
            } else if (entry.spec().type() == 1202) {
                speedAttribute = 204;
                speed = rules.frostSlowAmount(entry.spec().id());
                requireCombat(unitId).attributes().addBase(speedAttribute, speed);
            } else if (entry.spec().type() == 159) {
                speedAttribute = 204;
                speed = entry.value();
                requireCombat(entry.sourceId()).attributes().addBase(204, -speed);
                requireCombat(unitId).attributes().addBase(204, speed);
            } else if (entry.spec().type() == 166) {
                requireCombat(unitId).attributes().addBase(201, rules.battleAttackStealRate(entry.spec().id()));
                requireCombat(entry.sourceId()).attributes().addBase(220, Math.negateExact(entry.value()));
            } else if (entry.spec().type() == 142) {
                var attributes = requireCombat(unitId).attributes();
                for (var effect : rules.battleSoulMark(entry.spec().id())) {
                    attributes.addBase(effect.attribute(), -effect.amount());
                }
            }
            require(unitId).actor().remove(entry.instanceId());
            removals.add(new Removal(unitId, entry, reason));
            trace.add(new Trace("buff.remove", round, entry.sourceId(), unitId, entry.spec().id(),
                null, null, entry, reason, null, speedAttribute, speed));
            if (entry.spec().type() == 143 && entry.sourceId() == unitId) {
                var ward = rules.effect(entry.spec().id());
                int followup = ward != null ? ward.value(0) : rules.dailySoulWard(entry.spec().id());
                executeArt(new Invocation(entry.spec().id(), followup, unitId, unitId));
            }
        }
    }

    /** 返回当前单位的独立Buff实例快照，包括护盾值和绝对期限。 */
    public List<HeroBattleBuffState.Entry> buffs(int unitId) {
        require(unitId);
        return buffs.get(unitId).snapshot();
    }

    /** 返回成功移除记录，不暴露可写列表。 */
    public List<Removal> removals() {
        return List.copyOf(removals);
    }

    /** 记录事件时点并分别限制嵌套深度和事件总数，避免多目标反击与治疗误判为循环。 */
    private void emit(int event, Actor carrier, Actor target) {
        if (depth > 64 || ++steps > 8192) {
            throw new IllegalStateException("战斗监听超过执行上限，可能存在循环");
        }
        signals.add(new Signal(event, carrier.id(), target.id(), require(carrier.id()).hp(),
            require(target.id()).hp(), carrier.lastTreatment()));
        if (event == 180 && !hasSurvivor(require(carrier.id()).faction()) && !hasStatus(carrier.id(), 156)
                && !hasStatus(carrier.id(), 157)) {
            // 最后一名敌人死亡时普通监听已停止，献祭覆盖了通用的战斗结束判断。
            events.dispatch(205, carrier, target.id(), this);
            return;
        }
        events.dispatch(event, carrier, target.id(), this);
    }

    private boolean hasSurvivor(int faction) {
        return units.values().stream().anyMatch(unit -> unit.faction() == faction && unit.hp() > 0);
    }

    /** 事件顺序不可变快照；记录事件发生不代表该事件存在监听。 */
    public List<Signal> signals() {
        return List.copyOf(signals);
    }

    /** 根调用保留回滚点；嵌套动作失败时撤回属性消费、血量、Buff、记录、监听与临时治疗量。 */
    private void transaction(Runnable action) {
        boolean root = depth == 0;
        var before = root ? new LinkedHashMap<>(units) : null;
        var checkpoints = new HashMap<Actor, Actor.Checkpoint>();
        var buffBefore = new HashMap<Integer, List<HeroBattleBuffState.Entry>>();
        var controlsBefore = root ? new HashMap<>(lastControls) : null;
        var sheltersBefore = root ? new HashMap<>(shelters) : null;
        var expiredBefore = root ? new HashMap<>(lastExpired) : null;
        int roundBefore = round;
        long nextInstanceBefore = nextBuffInstance;
        int removalSize = removals.size();
        int damageSize = damages.size();
        int ordinarySize = ordinaryResults.size();
        int presentationSize = presentations.size();
        int traceSize = trace.size();
        var attributeBefore = new HashMap<Integer, Map<Integer, Long>>();
        var baseBefore = new HashMap<Integer, Map<Integer, Long>>();
        int recoverySize = recoveries.size();
        int signalSize = signals.size();
        var installedBefore = root ? new HashSet<>(installed) : null;
        var goddessEnergyBefore = root ? new HashMap<>(goddessEnergy) : null;
        var periodicRecoveryBefore = root ? periodicRecovery.checkpoint() : null;
        var extraTargetsBefore = root ? new HashMap<>(extraTargets) : null;
        boolean startedBefore = started;
        if (root) {
            steps = 0;
            combat.forEach((id, data) -> baseBefore.put(id, data.attributes().baseSnapshot()));
            combat.forEach((id, data) -> attributeBefore.put(id, data.attributes().snapshot()));
            buffs.forEach((id, state) -> buffBefore.put(id, state.snapshot()));
            units.values().forEach(unit -> checkpoints.put(unit.actor(), unit.actor().checkpoint()));
            dragons.values().forEach(caster -> checkpoints.put(caster.source().actor(), caster.source().actor().checkpoint()));
            goddessCasters.values().forEach(caster -> checkpoints.put(caster.source().actor(), caster.source().actor().checkpoint()));
        }
        depth++;
        try {
            if (depth > 32) {
                throw new IllegalStateException("治疗动作嵌套超过当前执行上限");
            }
            action.run();
        } catch (RuntimeException error) {
            if (root) {
                periodicRecovery.restore(periodicRecoveryBefore);
                extraTargets.clear();
                extraTargets.putAll(extraTargetsBefore);
                lastExpired.clear();
                lastExpired.putAll(expiredBefore);
                lastControls.clear();
                lastControls.putAll(controlsBefore);
                shelters.clear();
                shelters.putAll(sheltersBefore);
                baseBefore.forEach((id, values) -> combat.get(id).attributes().restoreBase(values));
                attributeBefore.forEach((id, values) -> combat.get(id).attributes().restore(values));
                ordinaryResults.subList(ordinarySize, ordinaryResults.size()).clear();
                presentations.subList(presentationSize, presentations.size()).clear();
                trace.subList(traceSize, trace.size()).clear();
                units.clear();
                units.putAll(before);
                goddessEnergy.clear();
                goddessEnergy.putAll(goddessEnergyBefore);
                checkpoints.forEach(Actor::rollback);
                damages.subList(damageSize, damages.size()).clear();
                recoveries.subList(recoverySize, recoveries.size()).clear();
                signals.subList(signalSize, signals.size()).clear();
                buffBefore.forEach((id, state) -> buffs.get(id).restore(state));
                round = roundBefore;
                events.round(roundBefore);
                nextBuffInstance = nextInstanceBefore;
                removals.subList(removalSize, removals.size()).clear();
                installed.clear();
                installed.addAll(installedBefore);
                started = startedBefore;
            }
            throw error;
        } finally {
            depth--;
        }
    }

    /** 返回当前生命快照，供战场或测试读取，不暴露可写状态Map。 */
    public State state(int id) {
        return require(id);
    }

    /** 读取战场当前速度，包含未结束的速度Buff，供每回合及回合内排序。 */
    long currentSpeed(int unitId) {
        return requireCombat(unitId).attributes().get(101);
    }

    /** 返回不可变的治疗记录快照。 */
    public List<Recovery> recoveries() {
        return List.copyOf(recoveries);
    }

    /** 从英雄及已登记女神、圣龙中查找战斗来源，未知身份不能猜测。 */
    private State require(int id) {
        State unit = units.get(id);
        if (unit == null) {
            var dragon = dragons.get(id);
            if (dragon != null) {
                return dragon.source();
            }
            var caster = goddessCasters.get(id);
            if (caster == null) {
                throw new IllegalArgumentException("治疗战场单位不存在：" + id);
            }
            return caster.source();
        }
        return unit;
    }

    /** 沿旧AttributeUtil逐步向零取整，溢出拒绝，不写入损坏状态。 */
    private static long percent(long value, long rate) {
        double result = value * (rate / 10000D);
        if (!Double.isFinite(result) || result >= 0x1p63 || result < -0x1p63) {
            throw new IllegalArgumentException("治疗数值溢出");
        }
        return (long) result;
    }
}
