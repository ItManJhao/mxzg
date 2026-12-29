/**
 * 从一次角色进度读取合成全英雄共享的女神属性。普通面板使用默认被动，
 * 公会战只替换被动，不回写培养、英雄名册或已冻结的战斗。
 */
package com.funsgamex.mxzg.goddess;

import static com.funsgamex.mxzg.goddess.GoddessRules.DEFAULT_GODDESS;

import com.funsgamex.mxzg.goddess.GoddessRepository.Progress;
import java.util.HashMap;
import java.util.Map;
import org.springframework.stereotype.Component;

@Component
public class GoddessAttributes {
    private final GoddessRepository repository;
    private final GoddessRules rules;

    private final GoddessFashionRepository fashions;
    private final GoddessFashionRules fashionRules;

    /** 只依赖进度读口和配置，英雄及战力服务可直接复用。 */
    GoddessAttributes(GoddessRepository repository, GoddessRules rules,
                      GoddessFashionRepository fashions, GoddessFashionRules fashionRules) {
        this.fashions = fashions;
        this.fashionRules = fashionRules;
        this.repository = repository;
        this.rules = rules;
    }

    /** 名册和详情按角色读取一次，未解锁首位女神时不提供属性来源。 */
    public Map<Integer, Long> defaultAttributes(String roleId) {
        var progress = repository.progress(roleId);
        var shared = sharedAttributes(roleId, progress);
        if (shared.isEmpty()) {
            return Map.of();
        }
        var attributes = new HashMap<>(shared);
        passive(progress, DEFAULT_GODDESS).forEach((id, amount) -> attributes.merge(id, amount, Math::addExact));
        return Map.copyOf(attributes);
    }

    /** 突破只折算等级和经验贡献。每魂按数量累加，洗炼仅读当前档的累计值。 */
    Map<Integer, Long> sharedAttributes(String roleId, Progress progress) {
        if (progress.vip() < rules.definition(DEFAULT_GODDESS).requiredVip()) {
            return Map.of();
        }
        var bonus = rules.bonus(progress);
        var attributes = new HashMap<Integer, Long>();
        attributes.put(223, bonus.maxHp());
        attributes.put(220, bonus.attack());
        if (progress.soulCount() > 0) {
            rules.soul(progress.level()).attributes().forEach((id, amount) ->
                    attributes.merge(id, Math.multiplyExact(amount, progress.soulCount()), Math::addExact));
        }
        if (progress.washLevel() > 0) {
            rules.wash(progress.washLevel()).attributes().forEach((id, amount) -> {
                if (amount != 0) {
                    attributes.merge(id, amount, Math::addExact);
                }
            });
        }
        // 每个激活类型只计一次。穿戴和公会战改选女神都不改变这份常驻加成。
        for (int type : fashions.activeTypes(roleId)) {
            fashionRules.fashion(type).attributes().forEach((id, value) -> attributes.merge(id, value, Math::addExact));
        }
        return Map.copyOf(attributes);
    }

    /** 选择已解锁的其他女神时按属性编号扣除默认被动，保留需要移除的负差额。 */
    Map<Integer, Long> passiveDelta(Progress progress, int selectedType) {
        if (selectedType == 0 || selectedType == DEFAULT_GODDESS
                || progress.vip() < rules.definition(DEFAULT_GODDESS).requiredVip()) {
            return Map.of();
        }
        var delta = new HashMap<>(passive(progress, selectedType));
        passive(progress, DEFAULT_GODDESS).forEach((id, amount) ->
                delta.merge(id, Math.negateExact(amount), Math::addExact));
        delta.values().removeIf(amount -> amount == 0);
        return Map.copyOf(delta);
    }

    /** 被动随共享技能等级变化，精炼仅影响主动技能。 */
    private Map<Integer, Long> passive(Progress progress, int type) {
        return rules.active(rules.definition(type), progress).passives();
    }
}
