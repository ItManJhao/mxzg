/**
 * 单位本场Buff实例集合：沿旧BuffsInfo管理冲突、叠层、到期和可驱散筛选。
 * 不执行效果或移除回调；调用方必须同步移除监听/状态。快照不可变，支持动作失败回滚。
 */
package com.funsgamex.mxzg.hero;

import java.util.*;

public final class HeroBattleBuffState {
    /** 按安装顺序保留实例，不按配置ID覆盖。 */
    private final List<Entry> entries = new ArrayList<>();

    /** 原Buff元数据；attribute区分按配置ID叠层还是按类型叠层，effect为旧0/1/2/3编号。 */
    public record Spec(int id, int type, int duration, boolean dispelled, int effect,
                       int conflict, int stacking, boolean attribute) {
        /** 无效期限/层数拒绝，避免伪造可用实例。 */
        public Spec {
            if (id <= 0 || type <= 0 || duration < 0 || stacking < 1 || effect < 0 || effect > 3) {
                throw new IllegalArgumentException("Buff实例配置无效");
            }
        }
    }

    /** 绝对到期保留原施加者；偷取的增益标记用于回放时区分挂载实例和实际属性变化。 */
    public record Entry(long instanceId, int sourceId, int expiresAt, Spec spec, long value,
                        boolean copiedFromEnemy) {}
    /** 安装结果与需要触发移除回调的旧实例；列表去重避免冲突/层数命中同一实例两次。 */
    public record Change(Entry current, List<Entry> removed) {}

    /** 安装新实例；1008护盾优先复用首个现有护盾，只替换数值，不刷新来源、配置或期限。 */
    public Change add(long instanceId, int sourceId, int round, Spec spec, long value) {
        if (round < 0) {
            throw new IllegalArgumentException("Buff安装回合无效");
        }
        return addUntil(instanceId, sourceId, Math.addExact(round, spec.duration()), spec, value);
    }

    /** 迁移减益时沿用原绝对期限，不重新延长持续时间。 */
    Change addUntil(long instanceId, int sourceId, int expiresAt, Spec spec, long value) {
        if (instanceId <= 0 || sourceId <= 0 || expiresAt < 0) {
            throw new IllegalArgumentException("Buff安装身份或回合无效");
        }
        if (spec.type() == 1008) {
            for (int i = 0; i < entries.size(); i++) {
                var old = entries.get(i);
                if (old.spec().type() == 1008) {
                    var updated = new Entry(old.instanceId(), old.sourceId(), old.expiresAt(), old.spec(), value,
                            old.copiedFromEnemy());
                    entries.set(i, updated);
                    return new Change(updated, List.of());
                }
            }
        }
        return addResolved(new Entry(instanceId, sourceId, expiresAt, spec, value, false));
    }

    /** 旧偷取动作创建新实例，保留增益的原来源与绝对期限，并把触发次数等实例值归零。 */
    Change addStolenGain(long instanceId, Entry donor) {
        return addResolved(new Entry(instanceId, donor.sourceId(), donor.expiresAt(), donor.spec(), 0, true));
    }

    /** 按原配置处理冲突与叠层；调用方负责已移除项的回调及战报。 */
    private Change addResolved(Entry current) {
        if (entries.stream().anyMatch(entry -> entry.instanceId() == current.instanceId())) {
            throw new IllegalArgumentException("Buff实例编号重复");
        }
        var spec = current.spec();
        var removed = new LinkedHashSet<Entry>();
        if (spec.conflict() != 0) {
            entries.stream().filter(entry -> entry.spec().conflict() == spec.conflict()).forEach(removed::add);
        }
        var layers = entries.stream().filter(entry -> entry.sourceId() == current.sourceId()
            && (spec.attribute() ? entry.spec().id() == spec.id() : entry.spec().type() == spec.type())).toList();
        if (layers.size() >= spec.stacking()) {
            removed.add(layers.stream().min(Comparator.comparingInt(Entry::expiresAt)).orElseThrow());
        }
        entries.removeAll(removed);
        entries.add(current);
        return new Change(current, List.copyOf(removed));
    }

    /** 更新已安装实例的效果值，供攻击偷取在移除旧冲突后保存可归还的固定攻击。 */
    Entry setValue(long instanceId, long value) {
        for (int index = 0; index < entries.size(); index++) {
            var previous = entries.get(index);
            if (previous.instanceId() == instanceId) {
                var updated = new Entry(instanceId, previous.sourceId(), previous.expiresAt(), previous.spec(), value,
                        previous.copiedFromEnemy());
                entries.set(index, updated);
                return updated;
            }
        }
        throw new IllegalStateException("待更新的效果实例已失效");
    }

    /** 修改已有实例的计数，不刷新期限或重排监听；不存在时拒绝。 */
    public long decrement(long instanceId) {
        for (int i = 0; i < entries.size(); i++) {
            var entry = entries.get(i);
            if (entry.instanceId() == instanceId) {
                long next = Math.subtractExact(entry.value(), 1);
                entries.set(i, new Entry(instanceId, entry.sourceId(), entry.expiresAt(), entry.spec(), next,
                        entry.copiedFromEnemy()));
                return next;
            }
        }
        throw new IllegalStateException("冰冻实例已失效");
    }

    /** 累加旧触发次数；保持来源、期限及安装顺序，失效实例不能重新创建。 */
    public long increment(long instanceId) {
        for (int i = 0; i < entries.size(); i++) {
            var entry = entries.get(i);
            if (entry.instanceId() == instanceId) {
                long next = Math.addExact(entry.value(), 1);
                entries.set(i, new Entry(instanceId, entry.sourceId(), entry.expiresAt(), entry.spec(), next,
                        entry.copiedFromEnemy()));
                return next;
            }
        }
        throw new IllegalStateException("触发实例已失效");
    }

    /** 按实例身份移除一次触发耗尽的Buff，不误清同配置其他来源或层数。 */
    public List<Entry> removeInstance(long instanceId) {
        return remove(entries.stream().filter(entry -> entry.instanceId() == instanceId).toList());
    }

    /** 偷速只在受术方挂实例，来源阵亡时精确筛出，不能连带清除其他来源的偷速。 */
    List<Entry> removeSpeedStealsFrom(int sourceId) {
        return remove(entries.stream().filter(entry -> entry.spec().type() == 159 && entry.sourceId() == sourceId).toList());
    }

    /** 光环拥有者倒下后，只撤回该来源在本单位上的全部实例。 */
    public List<Entry> removeFromSource(int sourceId) {
        return remove(entries.stream().filter(entry -> entry.sourceId() == sourceId).toList());
    }

    /** 沿旧getBuffersByType顺序移除首个指定类型实例；由调用方同步记录和清理关联监听。 */
    public List<Entry> removeFirst(int type) {
        return remove(entries.stream().filter(entry -> entry.spec().type() == type).limit(1).toList());
    }

    /** 在旧到期检查时点移除expiry<=当前回合的实例，不执行回合伤害或死亡处理。 */
    public List<Entry> expire(int round) {
        return remove(entries.stream().filter(entry -> entry.expiresAt() <= round).toList());
    }

    /** 沿旧getBuffersBy过滤：绝对到期回合小于999、允许驱散、效果类别相等。 */
    public List<Entry> dispel(int effect) {
        return remove(dispellable(effect));
    }

    /** 旧 type1103 按安装顺序移除首项可驱散的主动增益，永久被动不会进入候选。 */
    public List<Entry> removeFirstGain() {
        return remove(dispellable(1).stream().limit(1).toList());
    }

    /** 旧 type1102 按安装顺序移除允许驱散的负面和控制，0 表示不限个数。 */
    public List<Entry> removeDebuffs(int count) {
        return remove(entries.stream().filter(entry -> entry.spec().dispelled()
            && (entry.spec().effect() == 2 || entry.spec().effect() == 3))
            .limit(count == 0 ? Long.MAX_VALUE : count).toList());
    }

    /** 旧 type1101 按安装顺序移除允许驱散的控制，不清除其余的负面效果。 */
    public List<Entry> removeControls() {
        return remove(entries.stream().filter(entry -> entry.spec().dispelled() && entry.spec().effect() == 3).toList());
    }

    /** 返回可驱散项而不提前删除，清心据此选择英雄，再统一调用移除入口。 */
    public List<Entry> dispellable(int effect) {
        return entries.stream().filter(entry -> entry.expiresAt() < 999
            && entry.spec().dispelled() && entry.spec().effect() == effect).toList();
    }

    /** 删除给定快照并返回实际移除项，供调用方执行清理。 */
    private List<Entry> remove(List<Entry> selected) {
        entries.removeAll(selected);
        return List.copyOf(selected);
    }

    /** 护盾实际消耗量及耗尽实例，供调用方走统一移除入口。 */
    public record Absorption(long absorbed, List<Entry> removed) {}

    /** 按安装顺序消耗1008护盾，耗尽即删除；未覆盖的伤害由战场继续处理。 */
    public Absorption absorb(long damage) {
        if (damage < 0) {
            throw new IllegalArgumentException("护盾吸收量不能为负");
        }
        long remaining = damage;
        var depleted = new ArrayList<Entry>();
        for (var old : List.copyOf(entries)) {
            if (old.spec().type() != 1008) {
                continue;
            }
            long used = Math.min(remaining, old.value());
            long next = old.value() - used;
            int index = entries.indexOf(old);
            if (next == 0) {
                entries.remove(index);
                depleted.add(old);
            } else {
                entries.set(index, new Entry(old.instanceId(), old.sourceId(), old.expiresAt(), old.spec(), next,
                        old.copiedFromEnemy()));
            }
            remaining -= used;
            if (remaining == 0) {
                break;
            }
        }
        return new Absorption(damage - remaining, List.copyOf(depleted));
    }

    /** 封魂和动作树的永久被动保留到复活，来源光环另外撤销。旧路径的死亡监听仍按原契约清除。 */
    List<Entry> clearOnDeath(java.util.function.IntPredicate isPlanned) {
        return remove(entries.stream().filter(entry -> entry.spec().type() != 328 && entry.spec().type() != 307
            && (entry.expiresAt() < 999 || !isPlanned.test(entry.spec().id()))).toList());
    }

    /** 返回安装顺序快照，不允许外部改写实例集合。 */
    public List<Entry> snapshot() {
        return List.copyOf(entries);
    }

    /** 根动作失败时恢复此前实例及数值。 */
    public void restore(List<Entry> saved) {
        entries.clear();
        entries.addAll(saved);
    }
}
