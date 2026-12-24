/**
 * 正式服神装的部位、随机词条、套装、探宝、洗炼及回收规则。
 * 配置来自同源表，只计算属性和随机结果，不持有资产事务。
 */
package com.funsgamex.mxzg.hero;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.function.ToIntFunction;
import java.util.random.RandomGenerator;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
public class GodEquipmentRules {
    public static final int RANDOM_EQUIPMENT_ITEM_ID = 910200;

    /** 属性编号与数值，百分比保留原表的万分单位。 */
    public record Attribute(int type, long value) {}
    /** 同源表中的一项扣费或返还，包含钱包与普通道具。 */
    public record Cost(int itemId, long quantity) {}
    /** 神装模板、基础属性和精确升星配方。目标编号为零表示封顶。 */
    public record Definition(int templateId, int slot, int star, int quality, int setType, List<Attribute> attributes,
                             int combineTarget, List<Cost> upStarCost, List<Cost> recoverReward) {}
    /** 精确套装规则，佩戴同套装的最低星必须等于规则星级。 */
    public record SetRule(int setType, int star, int count, List<Attribute> attributes, int skillId) {}
    /** 探宝内层权重条目，保底条目同时参与其原普通池。 */
    public record DrawEntry(int type, int templateId, int quantity, int weight, boolean guarantee) {}
    /** 探宝的券模板、单次和十次费用及保底步数。 */
    public record DrawCost(int ticket, int ticketsOne, int ticketsTen, int diamondsOne, int diamondsTen, int guarantee) {}
    /** 初始随机词条使用的部位与权重。 */
    private record ModifierType(int slot, int type, int weight) {}
    /** 原配置随机词条编号及等级的真实数值。 */
    private record ModifierRule(int slot, int star, int type, int level, List<Attribute> attributes) {}
    /** 用唯一部位、星级、词条和等级查找原属性配置。 */
    private record ModifierKey(int slot, int star, int type, int level) {}
    /** 同一部位、星级和词条类型的连续等级段。 */
    private record LevelGroup(int slot, int star, int type) {}
    /** 品质决定初始条数、等级和每次基础洗费。 */
    private record Quality(int quality, int count, int startLevel, List<Cost> washCost) {}
    /** 外层奖池编号和抽中几率。 */
    private record DrawType(int type, int weight) {}
    /** 获得 910200 时从 itemexchange 原表按单层权重抽取一件神装。 */
    private record EquipmentDrop(int templateId, int weight) {}
    /** 同一套装的最小星级与件数，用于命中旧套装阈值。 */
    private record SetKey(int minStar, int count) {}
    /** 离线生成的唯一规则输入。 */
    private record Configuration(int requiredRoleLevel, int requiredWorldLevel, int requiredHeroStar,
                                 List<Definition> definitions, List<SetRule> sets, List<ModifierRule> modifiers,
                                 List<ModifierType> modifierTypes, List<Quality> qualities, List<DrawType> drawTypes,
                                 List<DrawEntry> drawRewards, DrawCost drawCost,
                                 List<EquipmentDrop> randomEquipmentDrops, List<List<Cost>> washLockCosts) {}

    /** 服务端可信展示和动作门槛，世界等级使用用户确认的日服门槛。 */
    private final Configuration configuration;
    /** 以模板编号查单件神装唯一规则。 */
    private final Map<Integer, Definition> definitions;
    /** 以部位、星级、编号和等级唯一查词条。 */
    private final Map<ModifierKey, ModifierRule> modifiers;
    /** 直接按词条数值表的最高可用等级封顶。 */
    private final Map<LevelGroup, Integer> maxLevels;
    /** 以部位和编号查询生成候选的权重。 */
    private final Map<Integer, List<ModifierType>> modifierTypes;
    /** 以品质查询初始条数与等级。 */
    private final Map<Integer, Quality> qualities;
    /** 探宝按抽中类型取普通候选。 */
    private final Map<Integer, List<DrawEntry>> drawPools;
    /** 达到保底次数后直接抽取的候选。 */
    private final List<DrawEntry> guaranteed;

    /** 启动时建立原表索引并校验实际可抽取、可装配的配置。 */
    public GodEquipmentRules(ObjectMapper mapper) {
        configuration = readConfiguration(mapper);
        definitions = configuration.definitions().stream().collect(Collectors.toUnmodifiableMap(
                Definition::templateId, value -> value));
        modifiers = configuration.modifiers().stream().collect(Collectors.toUnmodifiableMap(
                row -> new ModifierKey(row.slot(), row.star(), row.type(), row.level()), row -> row));
        maxLevels = configuration.modifiers().stream().collect(Collectors.toUnmodifiableMap(
                row -> new LevelGroup(row.slot(), row.star(), row.type()), ModifierRule::level, Integer::max));
        modifierTypes = configuration.modifierTypes().stream().collect(Collectors.groupingBy(ModifierType::slot));
        qualities = configuration.qualities().stream().collect(Collectors.toUnmodifiableMap(Quality::quality, value -> value));
        drawPools = configuration.drawRewards().stream().collect(Collectors.groupingBy(DrawEntry::type));
        guaranteed = configuration.drawRewards().stream().filter(DrawEntry::guarantee).toList();
        validate();
    }

    /** 返回神装玩法共用的最小角色等级。 */
    public int requiredRoleLevel() {
        return configuration.requiredRoleLevel();
    }

    /** 返回神装玩法共用的最小世界等级。 */
    public int requiredWorldLevel() {
        return configuration.requiredWorldLevel();
    }

    /** 返回当前英雄穿戴的最小星级。 */
    public int requiredHeroStar() {
        return configuration.requiredHeroStar();
    }

    /** 返回策划表中的付费和保底配置。 */
    public DrawCost drawCost() {
        return configuration.drawCost();
    }

    /** 仅已知神装模板可作为独立实例创建。 */
    public Definition find(int templateId) {
        return definitions.get(templateId);
    }

    /** 持久神装配置缺失时拒绝整个快照，避免悄悄丢失属性。 */
    public Definition require(int templateId) {
        var definition = find(templateId);
        if (definition == null) {
            throw new IllegalStateException("神装配置不存在：" + templateId);
        }
        return definition;
    }

    /** 返回该品质正式词条数，生成与升星继承共用。 */
    int modifierCount(Definition definition) {
        return qualities.get(definition.quality()).count();
    }

    /** 按旧部位权重无放回抽取初始词条，品质给出条数和初始等级。 */
    public List<GodEquipmentRepository.Modifier> rollModifiers(Definition definition, RandomGenerator random) {
        var quality = qualities.get(definition.quality());
        var candidates = new ArrayList<>(modifierTypes.get(definition.slot()));
        var result = new ArrayList<GodEquipmentRepository.Modifier>();
        for (int index = 0; index < quality.count(); index++) {
            var selected = choose(candidates, ModifierType::weight, random);
            candidates.remove(selected);
            result.add(new GodEquipmentRepository.Modifier(selected.type(), quality.startLevel()));
        }
        return List.copyOf(result);
    }

    /** 基础洗费由品质决定，锁费按锁定总数只收一档。 */
    List<Cost> washCosts(Definition definition, int lockCount) {
        var costs = new ArrayList<>(qualities.get(definition.quality()).washCost());
        costs.addAll(configuration.washLockCosts().get(lockCount));
        return List.copyOf(costs);
    }

    /** 全锁时检查生效与候选两组，任一触顶就必须先解锁。 */
    boolean hasMaxLevel(GodEquipmentRepository.Item item) {
        return java.util.stream.Stream.concat(item.modifiers().stream(), item.washModifiers().stream())
                .anyMatch(modifier -> modifier.level() >= maxLevels.get(
                        new LevelGroup(item.slot(), item.star(), modifier.type())));
    }

    /** 锁位从 1 开始。先排除全部锁定类型，未锁位按部位权重无放回抽取，锁位同样升级。 */
    List<GodEquipmentRepository.Modifier> rollWash(GodEquipmentRepository.Item item, Set<Integer> locks,
                                                    RandomGenerator random) {
        var available = new ArrayList<>(modifierTypes.get(item.slot()));
        for (int position : locks) {
            int type = item.modifiers().get(position - 1).type();
            available.removeIf(candidate -> candidate.type() == type);
        }
        var result = new ArrayList<GodEquipmentRepository.Modifier>();
        for (int i = 0; i < item.modifiers().size(); i++) {
            boolean locked = locks.contains(i + 1);
            int type;
            if (locked) {
                type = item.modifiers().get(i).type();
            } else {
                var selected = choose(available, ModifierType::weight, random);
                available.remove(selected);
                type = selected.type();
            }
            int cap = maxLevels.get(new LevelGroup(item.slot(), item.star(), type));
            int level = (int) Math.min(item.washNum() + 2L, cap);
            result.add(new GodEquipmentRepository.Modifier(type, level, locked));
        }
        return List.copyOf(result);
    }

    /** 退当前模板基础价和每次已付基础洗费，未保存也计次，锁钻不计入返还。 */
    public List<Cost> recover(GodEquipmentRepository.Item item) {
        var definition = require(item.templateId());
        var totals = new LinkedHashMap<Integer, Long>();
        for (var reward : definition.recoverReward()) {
            totals.merge(reward.itemId(), reward.quantity(), Math::addExact);
        }
        if (item.washNum() > 0) {
            for (var cost : qualities.get(definition.quality()).washCost()) {
                totals.merge(cost.itemId(), Math.multiplyExact(cost.quantity(), item.washNum()), Math::addExact);
            }
        }
        return totals.entrySet().stream().map(entry -> new Cost(entry.getKey(), entry.getValue())).toList();
    }

    /** 合并单件基础值和实例词条各行，保留攻击、暴击等真实属性编号。 */
    public List<Attribute> itemAttributes(Definition definition, List<GodEquipmentRepository.Modifier> rolled) {
        if (rolled.size() != modifierCount(definition)) {
            throw new IllegalStateException("神装实例词条数量无效：" + definition.templateId());
        }
        var types = new HashSet<Integer>();
        var result = new ArrayList<Attribute>(definition.attributes());
        for (var modifier : rolled) {
            var rule = modifiers.get(new ModifierKey(definition.slot(), definition.star(), modifier.type(), modifier.level()));
            if (rule == null || !types.add(modifier.type())) {
                throw new IllegalStateException("神装实例词条配置无效：" + definition.templateId());
            }
            result.addAll(rule.attributes());
        }
        return List.copyOf(result);
    }

    /** 累加单件和已激活套装的属性，同次返回战斗技能；技能等级取同套最低星。 */
    public List<HeroEvolutionRules.Skill> contribute(List<GodEquipmentRepository.Item> equipped,
                                                     BiConsumer<Integer, Long> add) {
        if (equipped.isEmpty()) {
            return List.of();
        }
        for (var item : equipped) {
            item.attributes().forEach(value -> add.accept(value.type(), value.value()));
        }
        var skills = new ArrayList<HeroEvolutionRules.Skill>();
        for (var set : activeSets(equipped)) {
            set.attributes().forEach(value -> add.accept(value.type(), value.value()));
            if (set.skillId() != 0) {
                skills.add(new HeroEvolutionRules.Skill(set.skillId(), set.star()));
            }
        }
        return List.copyOf(skills);
    }

    /** 统计同套不同部位的最低星，精确匹配套装星级并累加达成的件数档位。 */
    private List<SetRule> activeSets(List<GodEquipmentRepository.Item> equipped) {
        var seenSlots = new HashSet<Integer>();
        var sets = new HashMap<Integer, SetKey>();
        for (var item : equipped) {
            if (!seenSlots.add(item.slot())) {
                throw new IllegalStateException("英雄同一神装部位有多个实例");
            }
            int type = require(item.templateId()).setType();
            sets.merge(type, new SetKey(item.star(), 1),
                    (current, added) -> new SetKey(Math.min(current.minStar(), added.minStar()), current.count() + 1));
        }
        return configuration.sets().stream().filter(rule -> {
            var set = sets.get(rule.setType());
            return set != null && set.minStar() == rule.star() && set.count() >= rule.count();
        }).toList();
    }

    /** 按旧两级权重抽取一项，达到保底次数则跳过普通类型选择。 */
    public DrawEntry draw(boolean guarantee, RandomGenerator random) {
        if (guarantee) {
            return choose(guaranteed, DrawEntry::weight, random);
        }
        var kind = choose(configuration.drawTypes(), DrawType::weight, random);
        return choose(drawPools.get(kind.type()), DrawEntry::weight, random);
    }

    /** 兑换掉落道具直接得神装，复用真实模板，独立于探宝的扣费和保底。 */
    public Definition randomEquipmentDrop(RandomGenerator random) {
        return require(choose(configuration.randomEquipmentDrops(), EquipmentDrop::weight, random).templateId());
    }

    /** 在权重总分布中选取一个候选，零权重条目不会中奖。 */
    private static <T> T choose(List<T> candidates, ToIntFunction<T> weight, RandomGenerator random) {
        long ticket = random.nextLong(candidates.stream().mapToLong(weight::applyAsInt).sum());
        for (var candidate : candidates) {
            ticket -= weight.applyAsInt(candidate);
            if (ticket < 0) {
                return candidate;
            }
        }
        throw new IllegalStateException("神装随机候选权重不一致");
    }

    /** 校验所有初始词条、升星和探宝规则在实际配置中可用。 */
    private void validate() {
        if (definitions.isEmpty() || configuration.sets().isEmpty() || configuration.drawTypes().isEmpty()
                || requiredRoleLevel() <= 0 || requiredWorldLevel() <= 0 || requiredHeroStar() <= 0
                || drawCost().ticket() <= 0 || drawCost().ticketsOne() <= 0 || drawCost().ticketsTen() <= 0
                || drawCost().diamondsOne() <= 0 || drawCost().diamondsTen() <= 0 || drawCost().guarantee() <= 0
                || guaranteed.stream().mapToLong(DrawEntry::weight).sum() <= 0) {
            throw new IllegalStateException("神装基础配置无效");
        }
        validateWash();
        for (var definition : definitions.values()) {
            var quality = qualities.get(definition.quality());
            var options = modifierTypes.get(definition.slot());
            if (definition.slot() < 1 || definition.slot() > 4 || definition.star() < 1 || definition.star() > 5
                    || quality == null || options == null || quality.count() < 0 || quality.startLevel() <= 0
                    || options.stream().filter(option -> option.weight() > 0).count() < quality.count()) {
                throw new IllegalStateException("神装词条生成规则无效：" + definition.templateId());
            }
            for (var option : options) {
                if (option.weight() < 0 || !modifiers.containsKey(
                        new ModifierKey(definition.slot(), definition.star(), option.type(), quality.startLevel()))) {
                    throw new IllegalStateException("神装缺少词条定义：" + definition.templateId());
                }
            }
            requireCosts(definition.recoverReward(), Set.of(901813, 901814, 901816));
            validateUpgrade(definition);
        }
        for (var type : configuration.drawTypes()) {
            if (type.weight() <= 0 || drawPools.getOrDefault(type.type(), List.of()).stream().mapToLong(DrawEntry::weight).sum() <= 0) {
                throw new IllegalStateException("神装奖池为空：" + type.type());
            }
        }
        for (var entry : configuration.drawRewards()) {
            if (entry.weight() < 0 || entry.quantity() <= 0
                    || find(entry.templateId()) == null && !List.of(901812, 901813, 901814).contains(entry.templateId())) {
                throw new IllegalStateException("神装探宝奖励不受支持：" + entry.templateId());
            }
        }
        if (configuration.randomEquipmentDrops().isEmpty() || configuration.randomEquipmentDrops().stream()
                .anyMatch(drop -> drop.weight() <= 0 || find(drop.templateId()) == null)) {
            throw new IllegalStateException("910200 神装兑换奖池无效");
        }
    }

    /** 封顶和计费都来自导出规则。拒绝残缺等级段、重复候选或超出钱包分路的费用。 */
    private void validateWash() {
        for (var group : maxLevels.entrySet()) {
            var key = group.getKey();
            for (int level = 1; level <= group.getValue(); level++) {
                if (!modifiers.containsKey(new ModifierKey(key.slot(), key.star(), key.type(), level))) {
                    throw new IllegalStateException("神装洗炼词条等级不连续：" + key);
                }
            }
        }
        for (var pool : modifierTypes.values()) {
            if (pool.stream().map(ModifierType::type).distinct().count() != pool.size()) {
                throw new IllegalStateException("神装词条类型重复");
            }
        }
        var locks = configuration.washLockCosts();
        if (locks.size() != qualities.values().stream().mapToInt(Quality::count).max().orElseThrow() + 1
                || !locks.getFirst().isEmpty()) {
            throw new IllegalStateException("神装洗炼锁费档位无效");
        }
        for (int i = 1; i < locks.size(); i++) {
            requireCosts(locks.get(i), Set.of(900002));
        }
        for (var quality : qualities.values()) {
            if (quality.count() > 0) {
                requireCosts(quality.washCost(), Set.of(901814, 900001));
            }
        }
    }

    /** 每份扣返清单都必须非空、数量为正、同一物品只出现一次。 */
    private static void requireCosts(List<Cost> costs, Set<Integer> allowed) {
        var ids = new HashSet<Integer>();
        if (costs.isEmpty() || costs.stream().anyMatch(cost -> cost.quantity() <= 0
                || !allowed.contains(cost.itemId()) || !ids.add(cost.itemId()))) {
            throw new IllegalStateException("神装扣返配置无效");
        }
    }

    /** 进程启动时拒绝缺失或与模板不相符的升星配方。 */
    private void validateUpgrade(Definition source) {
        if (source.star() == 5) {
            if (source.combineTarget() != 0) {
                throw new IllegalStateException("五星神装仍有升星目标：" + source.templateId());
            }
            return;
        }
        var target = find(source.combineTarget());
        if (target == null || target.star() != source.star() + 1 || target.slot() != source.slot()
                || target.quality() != source.quality() || target.setType() != source.setType()
                || source.upStarCost() == null || source.upStarCost().isEmpty()) {
            throw new IllegalStateException("神装升星配置无效：" + source.templateId());
        }
        var costs = new HashSet<Integer>();
        for (var cost : source.upStarCost()) {
            if (cost.quantity() <= 0 || (cost.itemId() != 901813 && cost.itemId() != 901816)
                    || !costs.add(cost.itemId())) {
                throw new IllegalStateException("神装升星消耗无效：" + source.templateId());
            }
        }
    }

    /** 从包内读取生成规则，缺失或结构不合法时拒绝应用装配。 */
    private static Configuration readConfiguration(ObjectMapper mapper) {
        try (var input = GodEquipmentRules.class.getResourceAsStream("/gameplay/god-equipment-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("神装配置资源缺失");
            }
            return mapper.readValue(input, Configuration.class);
        } catch (IOException error) {
            throw new IllegalStateException("神装配置读取失败", error);
        }
    }
}
