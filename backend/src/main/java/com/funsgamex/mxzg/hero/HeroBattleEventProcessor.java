/**
 * 最小战斗行动与Buff事件处理：行动、受击及治疗事件；200/311交给专用处理器，不能当成普通动作列表。
 * 每场战斗独立创建；只操作临时单位，不写资产。动作效果必须由调用者提供执行器，不提供空实现。
 */
package com.funsgamex.mxzg.hero;

import java.util.*;

public final class HeroBattleEventProcessor {
    /** 本批明确支持的旧事件编号；其他类型不得当作已执行。 */
    private static final Set<Integer> SUPPORTED = Set.of(197, 172, 173, 170, 171, 186, 206, 199, 200, 205, 311, 174,
        143, 146, 175, 176, 177, 178, 179, 181, 182, 184, 187, 188, 190, 194, 201, 185, 207, 208, 209, 1004, 1014, 1204,
        231, 232, 234, 235, 236, 240, 180, 191, 192, 195, 196, 350, 352, 601, 652);
    /** 战斗是否已结束，触发处理器在每个监听前读取。 */
    private boolean ended;
    /** 当前事件所属回合，行动调度或战场回合入口显式设置。 */
    private int round;

    /** 设置本场回合，供174回合上限判断，不使用机器时间。 */
    public void round(int value) {
        if (value < 0) throw new IllegalArgumentException("战斗回合不能为负");
        round = value;
    }

    /** 原动作ID、施加者来源（0施加者/1携带者）、是否配置选目标；不在这里猜目标。 */
    public record Art(int id, int sourceType, boolean hasTargets) {
        /** 未知来源拒绝。 */
        public Art {
            if (id <= 0 || (sourceType != 0 && sourceType != 1)) {
                throw new IllegalArgumentException("触发动作来源无效");
            }
        }
    }

    /** 已解析的通用动作触发Buff配置；173可限制技能ID，动作保留配置顺序。 */
    public record Definition(int buffId, int event, int skillFilter, List<Art> arts,
                             int roundLimit, boolean sourceOnly, int triggerLimit) {
        /** 既有通用监听无额外次数或回合限制。 */
        public Definition(int buffId, int event, int skillFilter, List<Art> arts) {
            this(buffId, event, skillFilter, arts, 0, false, 0);
        }
        /** 未支持事件明确失败；不把未知处理器返回成功。 */
        public Definition {
            if (buffId <= 0 || (!SUPPORTED.contains(event) && BattleTalentTriggers.event(event) == 0) || skillFilter < 0 || roundLimit < 0 || triggerLimit < 0) {
                throw new IllegalArgumentException("尚未支持的战斗触发Buff");
            }
            arts = List.copyOf(arts);
        }
    }

    /** 本场监听实例；sourceId用于区分自身与外来Buff，同配置的不同实例不合并。 */
    public record Listener(long instanceId, int sourceId, Definition definition, long value) {
        /** 普通动作监听没有额外关联值；反向契约显式传入契约单位编号。 */
        public Listener(long instanceId, int sourceId, Definition definition) {
            this(instanceId, sourceId, definition, 0);
        }
    }
    /** 交给动作执行器的真实动作及来源、选目标上下文；targetContext不是最终目标列表。 */
    public record Invocation(int buffId, int artId, int sourceId, int targetContext) {}

    /** 一场战斗中的单位临时状态，与持久HeroProfile和输入快照分离。 */
    public static final class Actor {
        /** 本场单位编号，供来源/目标定位。 */
        private final int id;
        /** 当前场内技能计划，开场普攻替换可整体换表，原角色技能快照不随之修改。 */
        private List<HeroBattleSkillUtils.Skill> skills;
        /** 当前有效控制Buff类型；真实眩晕由执行器随安装、驱散、到期及死亡同步。 */
        private final Set<Integer> controls = new HashSet<>();
        /** 监听安装顺序；同优先级稳定保留，不按Buff ID排序。 */
        private final List<Listener> listeners = new ArrayList<>();
        /** 当前出手中断标记；与旧restore一致在每个监听处理后清空。 */
        private final Set<Integer> interrupts = new HashSet<>();
        /** 本次出手已关闭后置伤害触发的目标，合法新出手时清空；不能每段伤害重置。 */
        private final Set<Integer> closedDamageTargets = new HashSet<>();
        /** 当前选中的是队列反击动作；控制伤害后置事件资格，不代表已执行反击技能。 */
        private boolean counterattack;
        /** 回合清理阶段移除变身后，旧 ActionInfo 的解除技能占用下次个人行动。 */
        private HeroBattleSkillUtils.Skill pendingTransformation;
        /** 175/177监听各实例累计触发次数；移除实例时删除，动作失败恢复。 */
        private final Map<Long, Long> triggerCounts = new HashMap<>();
        /** 庇护所额外继承开场限次被动和复活，其他玩法仍按原有单场监听规则。 */
        private boolean carryPassives;
        /** 210 和续战被动按本单位与配置 ID 累计，失去监听也不重置，根动作失败恢复。 */
        private final Map<Integer, Integer> effectUses = new HashMap<>();
        /** 死亡优先阻止行动，不能被能量9999绕过。 */
        private boolean dead;
        /** 挂机封印与1007状态共同控制事件触发，不代替行动禁止集合。 */
        private boolean hangUpSeal;
        /** 最近一次基础治疗量；治疗前设置，嵌套治疗可按旧语义覆盖，不使用局部变量替代。 */
        private long lastTreatment;
        /** 本次已选定技能；行动前事件改变控制状态也不重新选技能。 */
        private HeroBattleSkillUtils.Skill current;
        /** 当前技能选定时能量，供主动伤害加成读取；不在此负责能量获得或扣除。 */
        private long currentEnergy;

        /** 从只读计划创建独立临时单位，不持有角色凭证或数据库。 */
        public Actor(int id, List<HeroBattleSkillUtils.Skill> skills) {
            if (id <= 0) {
                throw new IllegalArgumentException("战斗单位编号无效");
            }
            this.id = id;
            this.skills = List.copyOf(skills);
        }

        /** 动作事务只修改的临时状态，用于失败回滚与被动初始化回滚。 */
        record Checkpoint(List<HeroBattleSkillUtils.Skill> skills, Set<Integer> interrupts, List<Listener> listeners, long lastTreatment, boolean dead,
                          Set<Integer> closedDamageTargets, boolean counterattack,
                          Set<Integer> controls, boolean hangUpSeal, HeroBattleSkillUtils.Skill current,
                          Map<Long, Long> triggerCounts, Map<Integer, Integer> effectUses, long currentEnergy,
                          HeroBattleSkillUtils.Skill pendingTransformation) {}

        /** 保存本场动作状态，不包含数据库或角色资产。 */
        Checkpoint checkpoint() {
            return new Checkpoint(skills, Set.copyOf(interrupts), List.copyOf(listeners), lastTreatment, dead,
                Set.copyOf(closedDamageTargets), counterattack, Set.copyOf(controls), hangUpSeal, current,
                Map.copyOf(triggerCounts), Map.copyOf(effectUses), currentEnergy, pendingTransformation);
        }

        /** 失败时恢复动作前状态，不把失败的嵌套治疗残留到下一次动作。 */
        void rollback(Checkpoint state) {
            skills = state.skills();
            interrupts.clear();
            interrupts.addAll(state.interrupts());
            listeners.clear();
            listeners.addAll(state.listeners());
            lastTreatment = state.lastTreatment();
            dead = state.dead();
            closedDamageTargets.clear();
            closedDamageTargets.addAll(state.closedDamageTargets());
            counterattack = state.counterattack();
            controls.clear();
            controls.addAll(state.controls());
            hangUpSeal = state.hangUpSeal();
            current = state.current();
            currentEnergy = state.currentEnergy();
            pendingTransformation = state.pendingTransformation();
            triggerCounts.clear();
            triggerCounts.putAll(state.triggerCounts());
            effectUses.clear();
            effectUses.putAll(state.effectUses());
        }

        /** 按旧UseLimit消耗一次配置次数；达上限只阻止本次效果链。 */
        boolean useLimitedEffect(int buffId, int limit) {
            int used = effectUses.getOrDefault(buffId, 0);
            if (used >= limit) {
                return false;
            }
            effectUses.put(buffId, used + 1);
            return true;
        }

        /** 返回续战应继承的成功触发次数，键为稳定的效果配置编号。 */
        Map<Integer, Integer> continuedEffectUses() {
            return Map.copyOf(effectUses);
        }

        /** 恢复已有配置的累计触发次数；临时监听和控制仍由本场重新初始化。 */
        void restoreEffectUses(Map<Integer, Integer> carried, boolean carryPassives) {
            this.carryPassives = carryPassives;
            effectUses.putAll(carried);
        }

        /** 庇护所的被动跨场重新安装时，次数以原效果编号恢复，不能用临时实例号。 */
        int passiveUses(int buffId) {
            return carryPassives ? effectUses.getOrDefault(buffId, 0) : 0;
        }

        void rememberPassiveUses(int buffId, long count) {
            if (carryPassives) {
                effectUses.put(buffId, Math.toIntExact(count));
            }
        }

        /** 当前已选技能的主动标志，尚未出手时不能假设为主动。 */
        HeroBattleSkillUtils.Skill currentSkill() { return current; }

        public boolean activeSkill() { return current != null && current.activeType() == 1; }

        /** 光环拥有者阵亡时，按旧规则撤回该单位施加在存活队友身上的效果。 */
        boolean hasHaloSkill() {
            return skills.stream().anyMatch(skill -> skill.activeType() == 3);
        }

        /** 当前技能实例的能量值，反击由队列入口显式传入。 */
        public long skillEnergy() { return currentEnergy; }

        /** 反击1301取当前技能计划中的普通攻击，不借用主动技能。 */
        public HeroBattleSkillUtils.Skill generalAttack() {
            return skills.stream().filter(skill -> skill.activeType() == 2).reduce((a, b) -> b)
                .orElseThrow(() -> new IllegalStateException("单位缺少普通攻击技能"));
        }

        /** 日服 1452 按原等级切换，缺任一原槽时整击回滚，普攻保留原位置。 */
        void switchSkill(int from, int to, HeroSkillPanelRules rules) {
            var previous = skills.stream().filter(skill -> skill.skillId() == from)
                .findFirst().orElseThrow(() -> new IllegalStateException("换技缺少原技能：" + from));
            var next = rules.battleSchedule(List.of(new HeroEvolutionRules.Skill(to, previous.level()))).getFirst();
            if (next.activeType() != previous.activeType() || rules.effectPlan(to, previous.level()) == null
                    || skills.stream().anyMatch(skill -> skill.skillId() == to)) {
                throw new IllegalStateException("换技目标无效：" + to);
            }
            if (previous.activeType() == 2) {
                replaceOrdinaryAttack(next);
                return;
            }
            // SkillInfo.switchSkill 移除后追加主动，保持同回合的排期先后。
            var updated = new ArrayList<>(skills);
            updated.remove(previous);
            updated.add(next);
            skills = List.copyOf(updated);
        }

        /** 解除只查实际携带者。背叛或混乱把 1452 挂到未换技的单位时不逆切。 */
        void tryRevertSkill(int from, int to, HeroSkillPanelRules rules) {
            if (skills.stream().anyMatch(skill -> skill.skillId() == from)) {
                switchSkill(from, to, rules);
            }
        }

        /** 旧 executeRoundBuff 和 roundRemoveBuff 取走队列中的单位，角色上的变身或解除动作留到下次选技。 */
        void deferTransformation(HeroBattleSkillUtils.Skill skill) {
            if (pendingTransformation != null) {
                throw new IllegalStateException("已有变身动作待执行");
            }
            pendingTransformation = skill;
        }

        /** 变身和解除与强制队列动作同样绕过控制。 */
        HeroBattleSkillUtils.Skill takeTransformation() {
            var skill = pendingTransformation;
            pendingTransformation = null;
            return skill;
        }

        /** 原 162 只替换本场有效普攻，主动技能的次序、回合和持久名册保持原值。 */
        void replaceOrdinaryAttack(HeroBattleSkillUtils.Skill replacement) {
            if (replacement.activeType() != 2) {
                throw new IllegalArgumentException("普攻替换目标不是普通攻击");
            }
            var updated = new ArrayList<>(skills);
            updated.set(updated.lastIndexOf(generalAttack()), replacement);
            skills = List.copyOf(updated);
        }

        /** 旧isCounterattack条件：控制整组伤害后置事件，不是单纯是否追加反击动作。 */
        public boolean canTriggerDamage(boolean fixedAttack, boolean buffAllowsCounterattack, int targetId) {
            return !fixedAttack && buffAllowsCounterattack && !counterattack
                && !closedDamageTargets.contains(targetId);
        }

        /** 命中且后置处理完成后关闭目标；未命中提前返回时不得调用，防止下一段错误跳过事件。 */
        public void finishDamage(boolean buffAllowsCounterattack, int targetId) {
            if (buffAllowsCounterattack || counterattack) {
                closedDamageTargets.add(targetId);
            }
        }

        /** 仅在合法出手开始时清空本次目标标记，不在目标循环、嵌套伤害或事件回调中重置。 */
        private void beginDamageAction() {
            closedDamageTargets.clear();
        }

        /** 取得当前单位未使用的监听实例编号，保留已有手工安装的监听。 */
        long nextListenerId() {
            return Math.addExact(listeners.stream().mapToLong(Listener::instanceId).max().orElse(0), 1);
        }

        /** 治疗前设置基础量，供治疗相关事件读取。 */
        void treatment(long value) {
            lastTreatment = value;
        }

        /** 返回最近基础治疗量，尚未发生治疗时为0。 */
        public long lastTreatment() {
            return lastTreatment;
        }

        /** 返回本场编号。 */
        public int id() { return id; }
        /** 由实际效果处理器更新死亡状态。 */
        public void setDead(boolean value) { dead = value; }
        /** 设置旧挂机封印标志；不开放挂机玩法。 */
        public void setHangUpSeal(boolean value) { hangUpSeal = value; }
        /** 回合Buff阶段只检查旧挂机封印，不能用普通封印替代。 */
        public boolean isHangUpSealed() { return hangUpSeal; }
        /** 查询当前控制状态，供效果执行器判断禁疗与未支持的目标改选。 */
        public boolean hasControl(int type) {
            return controls.contains(type);
        }

        /** 查询战场标记的死亡状态，不通过施法者配置推测。 */
        public boolean isDead() {
            return dead;
        }

        /** 安装或移除当前有效控制类型；持续时间管理后续接入。 */
        public void control(int type, boolean present) {
            if (present) {
                controls.add(type);
            } else {
                controls.remove(type);
            }
        }
        /** 安装独立监听；同一实例重复登记拒绝，避免重复触发。 */
        public void listen(Listener listener) {
            Objects.requireNonNull(listener.definition());
            if (listener.instanceId() <= 0 || listener.sourceId() <= 0
                || listeners.stream().anyMatch(row -> row.instanceId() == listener.instanceId())) {
                throw new IllegalArgumentException("战斗Buff实例无效或重复");
            }
            listeners.add(listener);
        }
        /** 移除后续事件的监听；不修改本次已经捕获的触发快照。 */
        public void remove(long instanceId) {
            listeners.removeIf(row -> row.instanceId() == instanceId);
            triggerCounts.remove(instanceId);
        }
        /** 记录当前出手被中断的目标。 */
        public void interrupt(int target) { interrupts.add(target); }
        /** 查询当前出手中断标记，供真实动作执行器使用。 */
        public boolean interrupted(int target) { return interrupts.contains(target); }
        /** 旧restore只清中断标记，不清Buff或控制状态。 */
        void restore() { interrupts.clear(); }
    }

    /** 必须实现真实动作处理；未支持的动作应抛错，不能空回调伪造战斗完成。 */
    public interface Executor {
        /** 执行选中技能的动作；此接口不默认计算伤害或奖励。 */
        void skill(Actor actor, HeroBattleSkillUtils.Skill skill);

        default boolean physicalSkill(Actor actor) { return false; }
        /** 按动作ID执行效果，来源和目标上下文已经依旧规则确定。 */
        void art(Invocation invocation);
        /** 达到触发次数时移除实例；战场执行器覆写以同步Buff集合及移除记录。 */
        default void triggerExpired(Actor carrier, Listener listener) {
            carrier.remove(listener.instanceId());
        }
        /** 到期监听由战场核对目标最近移除配置；缺少上下文时明确拒绝。 */
        default boolean expiryMatches(Listener listener, Actor carrier, int target) {
            throw new UnsupportedOperationException("到期监听上下文未接入");
        }
        /** 控制监听按最近控制类型过滤；缺少战场上下文时拒绝，不能默认放行。 */
        default boolean controlMatches(Listener listener, Actor carrier, int target) {
            throw new UnsupportedOperationException("控制监听上下文未接入");
        }
        /** 检查承伤后跨过门槛；缺少当前命中结果时不得触发生命阈值子动作。 */
        default boolean crossedHealthThreshold(int buffId, Actor carrier) {
            throw new UnsupportedOperationException("生命阈值伤害上下文未接入：" + buffId);
        }
        /** 专用监听处理器；未实现时必须拒绝，不能用空回调冒充驱散/契约。 */
        default void special(Listener listener, Actor carrier, int target) {
            throw new UnsupportedOperationException("尚未支持的特殊Buff：" + listener.definition().event());
        }
    }

    /** 显式标记战斗结束，后续Buff处理不执行动作。 */
    public void end() { ended = true; }

    /**
     * 候选选择→行动前事件→资格校验→技能动作→使用事件→攻击事件；反击省略最后两类。
     * @return true仅表示本批范围的技能执行器已调用，不代表完整伤害、战斗或结算完成。
     */
    public boolean act(Actor actor, int round, HeroBattleSkillUtils.Skill queuedAction,
                       long skillEnergy, Executor executor) {
        Objects.requireNonNull(executor);
        round(round);
        if (ended) {
            return false;
        }
        actor.current = HeroBattleSkillUtils.choose(actor.skills, round, queuedAction,
            HeroBattleActionUtils.onlyAttack(actor.controls));
        actor.counterattack = queuedAction != null;
        actor.currentEnergy = skillEnergy;
        dispatch(197, actor, actor.id, executor);
        if (!HeroBattleActionUtils.canAct(actor.dead, actor.current, skillEnergy, actor.controls)) {
            return false;
        }
        actor.beginDamageAction();
        executor.skill(actor, actor.current);
        if (queuedAction == null) {
            dispatch(actor.current.activeType() == 1 ? 173 : 172, actor, actor.id, executor);
            dispatch(170, actor, actor.id, executor);
            if (actor.activeSkill() && actor.listeners.stream().anyMatch(l -> l.definition().event() == 192)
                    && executor.physicalSkill(actor)) {
                dispatch(192, actor, actor.id, executor);
            }
        }
        return true;
    }

    /** 按旧监听快照稳定排序，受击反弹及其他守护效果走各自专用处理。 */
    public void dispatch(int event, Actor carrier, int target, Executor executor) {
        if (!SUPPORTED.contains(event) && !Set.of(188, 189, 191, 176, 183, 204, 185, 207).contains(event)) {
            throw new IllegalArgumentException("尚未支持的战斗事件：" + event);
        }
        Objects.requireNonNull(executor);
        if (carrier == null || carrier.hangUpSeal || carrier.controls.contains(1007)) {
            return;
        }
        var pending = carrier.listeners.stream().filter(row -> row.definition().event() == event
            || BattleTalentTriggers.event(row.definition().event()) == event
            || (event == 171 && Set.of(146, 1004, 1014, 1204, 232, 235).contains(row.definition().event()))
            || (event == 185 && row.definition().event() == 196)
            || (event == 187 && Set.of(352, 601).contains(row.definition().event()))
            || (event == 206 && row.definition().event() == 200)
            || ((event == 180 || event == 189) && row.definition().event() == 205)
            || (event == 189 && Set.of(143, 199, 231, 234, 236, 240, 350, 652).contains(row.definition().event())))
            .sorted(Comparator.comparing((Listener row) -> row.definition().event() != 306)
                .thenComparing(row -> row.sourceId() == carrier.id)).toList();
        for (var listener : pending) {
            var definition = listener.definition();
            if (event == 209 && !executor.expiryMatches(listener, carrier, target)) {
                carrier.restore();
                continue;
            }
            if ((definition.event() == 185 || event == 207 || event == 208)
                    && !executor.controlMatches(listener, carrier, target)) {
                carrier.restore();
                continue;
            }
            if (definition.event() == 174 && definition.roundLimit() != 0 && round > definition.roundLimit()) {
                carrier.restore();
                continue;
            }
            if (definition.event() == 175 && definition.sourceOnly() && listener.sourceId() != target) {
                carrier.restore();
                continue;
            }
            if (event == 177 && !executor.crossedHealthThreshold(definition.buffId(), carrier)) {
                carrier.restore();
                continue;
            }
            if (BattleTalentTriggers.event(definition.event()) != 0
                    || Set.of(1004, 1014, 1204, 143, 146, 176, 195, 196, 199, 205, 231, 232, 234, 235, 236, 240,
                    200, 311, 350, 352, 601, 652).contains(definition.event())) {
                // 普通动作按派发快照执行，专用处理器不能再消费已被前序伤害或驱散移除的实例。
                if (carrier.listeners.contains(listener)) {
                    executor.special(listener, carrier, target);
                }
            } else if (!ended && (event != 173 || definition.skillFilter() == 0
                || (carrier.current != null && carrier.current.skillId() == definition.skillFilter()))) {
                int targetContext = target;
                for (var art : definition.arts()) {
                    int source = art.sourceType() == 0 ? listener.sourceId() : carrier.id;
                    targetContext = art.hasTargets() || listener.sourceId() != carrier.id ? carrier.id : targetContext;
                    executor.art(new Invocation(definition.buffId(), art.id(), source, targetContext));
                }
            }
            if (definition.event() == 175 || definition.event() == 177 && definition.triggerLimit() > 0) {
                // 旧 Becritical 和 BedamageHpMaxmum在super.trigger之后计数，即使战斗结束导致通用动作跳过也会计数。
                long count = Math.addExact(carrier.triggerCounts.getOrDefault(listener.instanceId(), listener.value()), 1);
                carrier.triggerCounts.put(listener.instanceId(), count);
                if (definition.triggerLimit() > 0) {
                    carrier.rememberPassiveUses(definition.buffId(), count);
                    if (count >= definition.triggerLimit()) {
                        executor.triggerExpired(carrier, listener);
                    }
                }
            }
            carrier.restore();
        }
    }
}
