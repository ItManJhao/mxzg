/**
 * 旧 Excel 的女神解锁、共享养成及主动技能、被动属性档位。由启动时读取的
 * 同源规则确定成本、上限、外观和战斗属性，本类不持有角色状态。
 */
package com.funsgamex.mxzg.goddess;

import com.funsgamex.mxzg.goddess.GoddessRepository.Progress;
import com.funsgamex.mxzg.goddess.GoddessService.Cost;
import java.io.IOException;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
class GoddessRules {
    /** 旧 FetterReceiver 在阵容未选女神时采用的被动类型。 */
    static final int DEFAULT_GODDESS = 10101;

    /** 原表末档累计属性，亦限定洗炼允许写入的属性编号。 */
    private static final Map<Integer, Long> MAX_WASH_ATTRIBUTES = Map.of(
            201, 2000L, 102, 2000L, 219, 2000L, 212, 2000L, 207, 2000L,
            208, 2000L, 226, 2000L, 227, 2000L, 222, 4000L, 101, 160L);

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

    /** 当前基础等级的铸魂总上限、单魂消耗和单魂属性。 */
    record Soul(int level, int limit, List<Cost> costs, Map<Integer, Long> attributes) {}

    /** 消耗和门槛用于升到下一级，增量与累计属性均对应已到达的本级。 */
    record Wash(int washLevel, int requiredLevel, List<Cost> costs, Map<Integer, Long> addAttributes,
                Map<Integer, Long> attributes) {}

    /** 重置次数按从 1 起算的闭区间报价。 */
    record Reset(int timesLow, int timesUp, List<Cost> costs) {}

    /** 只读取玩法实际用到的持有、养成和战斗字段。 */
    record Source(int requiredTrainingVip, List<Definition> goddesses, List<Level> levels,
                  List<Skill> skills, List<Break> breaks, List<Refine> refines,
                  List<Soul> souls, List<Wash> washes, List<Reset> resets) {}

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
        validate(source);
    }

    /** 原表缺档或不满足按次返还的条件时拒绝启动，防止培养和重置计价不一致。 */
    static void validate(Source source) {
        if (source.requiredTrainingVip() != 13 || source.goddesses().stream().noneMatch(g -> g.type() == DEFAULT_GODDESS)
                || source.levels().size() != 50 || source.skills().size() != 12 || source.breaks().isEmpty()
                || source.refines().isEmpty() || source.souls() == null || source.souls().size() != 50
                || source.washes() == null || source.washes().size() != 201 || source.resets() == null) {
            throw new IllegalStateException("女神养成规则不完整");
        }
        for (int i = 0; i < source.levels().size(); i++) {
            var level = source.levels().get(i);
            if (level.level() != i + 1 || level.points() <= 0 || level.targetPoints() <= 0
                    || level.targetPoints() % level.points() != 0) {
                throw new IllegalStateException("女神基础等级或培养点数无效，等级 " + (i + 1));
            }
            validateCosts(level.costs(), i == source.levels().size() - 1, "基础", i + 1);
            var soul = source.souls().get(i);
            if (soul.level() != i + 1 || soul.limit() != 30 + 100 * i
                    || !List.of(new Cost(901811, 1)).equals(soul.costs())
                    || !Map.of(223, 500L, 220, 50L).equals(soul.attributes())) {
                throw new IllegalStateException("女神铸魂档位无效，等级 " + (i + 1));
            }
        }
        validateWashes(source.washes());
        validateResets(source.resets());
    }

    /** 非末档必须收取正数费用，同种物品在一次报价中只能出现一次。 */
    private static void validateCosts(List<Cost> costs, boolean last, String table, int level) {
        var ids = new HashSet<Integer>();
        if (costs == null || costs.isEmpty() != last || costs.stream().anyMatch(cost ->
                cost.itemId() <= 0 || cost.quantity() <= 0 || !ids.add(cost.itemId()))) {
            throw new IllegalStateException("女神" + table + "消耗无效，等级 " + level);
        }
    }

    /** 比较相邻累计值与单步增量，零级必须无加成，满级累计与原表逐属性一致。 */
    private static void validateWashes(List<Wash> washes) {
        Map<Integer, Long> previous = Map.of();
        for (int i = 0; i < washes.size(); i++) {
            var row = washes.get(i);
            boolean last = i == washes.size() - 1;
            validateCosts(row.costs(), last, "洗炼", i);
            if (row.washLevel() != i || (i == 0 && row.requiredLevel() != 2)
                    || (!last && (row.requiredLevel() < 1 || row.requiredLevel() > 50))
                    || row.attributes() == null || !row.attributes().keySet().equals(MAX_WASH_ATTRIBUTES.keySet())
                    || row.addAttributes() == null || row.addAttributes().isEmpty() != (i == 0)
                    || !row.attributes().keySet().containsAll(row.addAttributes().keySet())
                    || row.addAttributes().values().stream().anyMatch(value -> value <= 0)
                    || (last && !row.attributes().equals(MAX_WASH_ATTRIBUTES))) {
                throw new IllegalStateException("女神洗炼档位无效，等级 " + i);
            }
            for (int id : MAX_WASH_ATTRIBUTES.keySet()) {
                long current = row.attributes().get(id);
                if (current < 0 || current > MAX_WASH_ATTRIBUTES.get(id)
                        || current - previous.getOrDefault(id, 0L) != row.addAttributes().getOrDefault(id, 0L)) {
                    throw new IllegalStateException("女神洗炼累计值与增量不符，等级 " + i + "，属性 " + id);
                }
            }
            previous = row.attributes();
        }
    }

    /** 按原表区间覆盖每次重置，禁止空档、重叠或同一行跨越两个价格档。 */
    private static void validateResets(List<Reset> resets) {
        int next = 1;
        for (var row : resets) {
            int end = next <= 5 ? 5 : next <= 10 ? 10 : 99999;
            int diamonds = next <= 5 ? 100 : next <= 10 ? 200 : 500;
            if (row.timesLow() != next || row.timesUp() < next || row.timesUp() > end
                    || !List.of(new Cost(900002, diamonds)).equals(row.costs())) {
                throw new IllegalStateException("女神重置区间或费用错误，次数 " + next);
            }
            next = row.timesUp() + 1;
        }
        if (next != 100000) {
            throw new IllegalStateException("女神重置区间未覆盖至 99999 次");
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
        return level(progress.level());
    }

    private Level level(int level) {
        return source.levels().get(level - 1);
    }

    /** 当前技能档的等级要求和升级价格。 */
    Skill skill(Progress progress) {
        return skill(progress.skillLevel());
    }

    private Skill skill(int level) {
        return source.skills().get(level - 1);
    }

    /** 突破为从 0 开始的连续等级，同一行提供现有属性和下一次价格。 */
    Break breakthrough(Progress progress) {
        return breakthrough(progress.breakLevel());
    }

    private Break breakthrough(int level) {
        return source.breaks().get(level);
    }

    /** 精炼从 0 开始，报价不随女神类型改变。 */
    Refine refine(Progress progress) {
        return refine(progress.refineLevel());
    }

    private Refine refine(int level) {
        return source.refines().get(level);
    }

    /** 按当前基础等级查询单魂报价和总上限。 */
    Soul soul(int level) {
        return source.souls().get(level - 1);
    }

    /** 洗炼从零级开始，重置基础等级后仍直接按保留的洗炼等级取值。 */
    Wash wash(int washLevel) {
        return source.washes().get(washLevel);
    }

    int washMaxLevel() {
        return source.washes().size() - 1;
    }

    /** 按下一次重置序号取价，超过最大配置次数后沿用最后一档。 */
    List<Cost> resetCosts(int nextReset) {
        for (var row : source.resets()) {
            if (nextReset <= row.timesUp()) {
                return row.costs();
            }
        }
        return source.resets().getLast().costs();
    }

    /** 预览和发奖共用，按已支付次数返还培养、突破、技能、精炼及铸魂，保留洗炼不退款。 */
    List<Cost> refunds(Progress progress) {
        var totals = new TreeMap<Integer, Long>();
        for (int i = 1; i < progress.level(); i++) {
            var row = level(i);
            accumulate(totals, row.costs(), row.targetPoints() / row.points());
        }
        if (progress.experience() > 0) {
            var current = level(progress);
            if (progress.experience() % current.points() != 0) {
                throw new IllegalStateException("女神当前经验不能完整折算为培养次数");
            }
            accumulate(totals, current.costs(), progress.experience() / current.points());
        }
        for (int i = 0; i < progress.breakLevel(); i++) {
            accumulate(totals, breakthrough(i).costs(), 1);
        }
        for (int i = 1; i < progress.skillLevel(); i++) {
            accumulate(totals, skill(i).costs(), 1);
        }
        for (int i = 0; i < progress.refineLevel(); i++) {
            accumulate(totals, refine(i).costs(), 1);
        }
        if (progress.soulCount() > 0) {
            accumulate(totals, soul(progress.level()).costs(), progress.soulCount());
        }
        return totals.entrySet().stream().map(entry -> new Cost(entry.getKey(), entry.getValue())).toList();
    }

    /** 单价乘实际次数后合并同物品，溢出时停止计价，不能按截断值发奖。 */
    private static void accumulate(Map<Integer, Long> totals, List<Cost> costs, int times) {
        for (var cost : costs) {
            totals.merge(cost.itemId(), Math.multiplyExact(cost.quantity(), times), Math::addExact);
        }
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
