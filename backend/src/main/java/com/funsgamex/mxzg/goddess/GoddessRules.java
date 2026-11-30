/**
 * 旧 Excel 的女神解锁、共享养成及主动技能、被动属性档位。由启动时读取的
 * 同源规则确定成本、上限、外观和战斗属性，本类不持有角色状态。
 */
package com.funsgamex.mxzg.goddess;

import com.funsgamex.mxzg.goddess.GoddessRepository.Progress;
import com.funsgamex.mxzg.goddess.GoddessService.Cost;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
class GoddessRules {
    /** 旧 FetterReceiver 在阵容未选女神时采用的被动类型。 */
    static final int DEFAULT_GODDESS = 10101;

    /** 对单个英雄应用的女神生命和攻击绝对值，已经折合突破万分比。 */
    record Bonus(long maxHp, long attack) {}

    /** 一位女神的参与等级限制、主动技，以及按培养进度读取的攻击和属性。 */
    record Definition(int type, int requiredVip, int skillId, List<ActiveLevel> activeLevels,
                      List<RefineAttack> refineAttacks) {}

    /** 每个基础等级的已获得基础值、每十点成长值、本等级培养报价。 */
    record Level(int level, int hpBase, int attackBase, int hpProgress, int attackProgress,
                 int points, int targetPoints, List<Cost> costs) {}

    /** 当前技能档的下一次升级要求及逐物品成本。 */
    record Skill(int level, int requiredLevel, List<Cost> costs) {}

    /** 指定类型主动技的基础攻击以及向战队附加的原始属性。 */
    record ActiveLevel(int level, long attack, Map<Integer, Long> passives) {}

    /** 当前突破档给女神生命、攻击的万分比增量，skin 为原版出场档位。 */
    record Break(int level, int skin, long hpRate, long attackRate, List<Cost> costs) {}

    /** 当前精炼档的下一次升级成本。 */
    record Refine(int level, List<Cost> costs) {}

    /** 指定女神在该精炼档给主动技能增加的攻击绝对值。 */
    record RefineAttack(int level, long attack) {}

    /** 只读取玩法实际用到的持有、养成和战斗字段。 */
    record Source(int requiredTrainingVip, List<Definition> goddesses, List<Level> levels,
                  List<Skill> skills, List<Break> breaks, List<Refine> refines) {}

    /** 加载完成后只读，角色的调用不会改变配置。 */
    private final Source source;

    /** 启动时读取同源导出的完整投影，配置缺失不能按零值开放培养。 */
    GoddessRules(ObjectMapper mapper) throws IOException {
        try (var input = GoddessRules.class.getResourceAsStream("/gameplay/goddess-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("缺少女神养成规则");
            }
            source = mapper.readValue(input, Source.class);
        }
        if (source.requiredTrainingVip() < 1 || definition(DEFAULT_GODDESS) == null
                || source.levels().isEmpty() || source.skills().isEmpty() || source.breaks().isEmpty()
                || source.refines().isEmpty()) {
            throw new IllegalStateException("女神养成规则不完整");
        }
    }

    /** 原版须达到女神 VIP 最大档才能培养。 */
    int requiredTrainingVip() {
        return source.requiredTrainingVip();
    }

    /** 返回按解锁次序排列的图鉴，外部获取不可变副本。 */
    List<Definition> definitions() {
        return List.copyOf(source.goddesses());
    }

    /** 未配置类型返回空，由业务入口区分参数异常和未持有。 */
    Definition definition(int type) {
        return source.goddesses().stream().filter(entry -> entry.type() == type).findFirst().orElse(null);
    }

    /** 当前基础等级、培养点数和消耗，连续等级从 1 开始。 */
    Level level(Progress progress) {
        return source.levels().get(progress.level() - 1);
    }

    /** 当前技能档的等级要求和升级价格。 */
    Skill skill(Progress progress) {
        return source.skills().get(progress.skillLevel() - 1);
    }

    /** 突破为从 0 开始的连续等级，同一行提供现有属性和下一次价格。 */
    Break breakthrough(Progress progress) {
        return source.breaks().get(progress.breakLevel());
    }

    /** 精炼从 0 开始，报价不随女神类型改变。 */
    Refine refine(Progress progress) {
        return source.refines().get(progress.refineLevel());
    }

    /** 返回选定女神当前技能等级的主动攻击和被动加成。 */
    ActiveLevel active(Definition definition, Progress progress) {
        return definition.activeLevels().get(progress.skillLevel() - 1);
    }

    /** 主动技能攻击取同类型技能档与精炼档之和。 */
    long attack(Definition definition, Progress progress) {
        var refined = definition.refineAttacks().get(progress.refineLevel());
        return Math.addExact(active(definition, progress).attack(), refined.attack());
    }

    /** 沿旧 FetterReceiver 先按经验整数除十增加基础值，突破只乘女神本身的贡献。 */
    Bonus bonus(Progress progress) {
        var level = level(progress);
        var breakthrough = breakthrough(progress);
        long points = progress.experience() / 10;
        long hp = level.hpBase() + points * level.hpProgress();
        long attack = level.attackBase() + points * level.attackProgress();
        return new Bonus((long) (hp * (1 + breakthrough.hpRate() / 10000D)),
                (long) (attack * (1 + breakthrough.attackRate() / 10000D)));
    }
}
