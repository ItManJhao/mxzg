/**
 * 一至六阶精灵的纯规则，由精灵库存生成和铁匠铺结算调用。
 * 按策划表提供各阶素材点、配方和逐槽随机，状态只包含启动时加载的规则，生成结果不带实例身份。
 */
package com.funsgamex.mxzg.spirit;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.random.RandomGenerator;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
public final class SpiritRules {
    static final Map<Integer, Integer> ITEM_RARITIES = Map.of(
            2000001, 1, 2000002, 2, 2000003, 3, 2000004, 4, 2000005, 5, 2000006, 6);
    private static final Map<Integer, Integer> SKILL_LEVEL_TOTALS = Map.of(1, 141, 2, 233, 3, 463);
    private static final Set<Integer> ABILITY_IDS = Set.of(1, 2, 3, 4);
    private final Map<Integer, ItemRule> items;
    private final int refundItemId;
    /** 技能等级到按旧idx升序保存的候选项。 */
    private final Map<Integer, List<SkillDefinition>> skillsByLevel;
    /** 技能ID及等级到只读说明，不包含角色技能状态。 */
    private final Map<SkillKey, SkillDefinition> skillsByKey;
    /** 实际投影原字节的内容摘要，随真实规则或展示闭包变化。 */
    private final String version;

    /** 单个已生成技能；sort是旧精灵内部技能位置，不是装备或背包位置。 */
    public record Skill(int sort, int skillId, int level) {
        /** 拒绝不合法的基本字段；具体成员资格由规则validate统一检查。 */
        public Skill {
            if (sort <= 0 || skillId <= 0 || level <= 0) {
                throw new IllegalArgumentException("精灵技能字段非法");
            }
        }
    }

    /** 不含实例身份的冻结生成结果，持久ID和角色归属由库存事务负责。 */
    public record Generation(int itemId, int abilityId, List<Skill> skills) {
        /** 冻结技能列表，允许一阶为空，实际槽位由各阶规则约束。 */
        public Generation {
            if (itemId <= 0 || abilityId <= 0 || skills == null) {
                throw new IllegalArgumentException("精灵生成结果非法");
            }
            skills = List.copyOf(skills);
        }
    }

    /** 当前物品稀有度的平值基础属性及同源中文说明，不参与英雄面板加成。 */
    public record Ability(int id, int attributeId, long value, String name, String description) {}

    /** 单个可抽技能的真实权重及只读展示，index保留旧策划idx优先顺序。 */
    public record SkillDefinition(int index, int skillId, int level, int weight,
                                  String name, String description, String icon) {}

    /** 一次升阶的目标、所需素材点数和金币。六阶的三个字段均为零。 */
    public record CombineRecipe(int targetItemId, int needPoints, int goldCost) {}

    /** 仅用于已加载配置索引，不保存角色技能或抽样进度。 */
    private record SkillKey(int skillId, int level) {}

    /** 候选顺序取自策划表的权重列表。 */
    private record WeightedValue(int value, int weight) {}

    private record Distribution(List<WeightedValue> values, Set<Integer> choices, int totalWeight) {
        /** 使用累计权重抽一个候选，固定候选也消费一次随机值。 */
        private int choose(RandomGenerator random) {
            int point = draw(random, totalWeight);
            for (var candidate : values) {
                point -= candidate.weight();
                if (point < 0) {
                    return candidate.value();
                }
            }
            throw new IllegalStateException("精灵权重抽样未命中合法区间");
        }
    }

    private record ItemRule(int materialPoints, int score, CombineRecipe recipe, List<Ability> abilities,
                            Distribution counts, List<Distribution> slots) {}

    /** 启动读取实际规则资源，缺失或坏配置拒绝启动，不返回假生成结果。 */
    @Autowired
    public SpiritRules(ObjectMapper json) {
        this(json, readContent());
    }

    /** 隔离纯规则测试入口，与生产入口共用全部结构、权重和展示校验。 */
    SpiritRules(ObjectMapper json, byte[] content) {
        var root = json.readTree(new ByteArrayInputStream(content));
        if (root == null || !root.isObject() || integer(root, "schema") != 3) {
            throw new IllegalStateException("精灵规则投影版本非法");
        }
        refundItemId = positive(root, "refundItemId");
        if (refundItemId != 901401) {
            throw new IllegalStateException("精灵合成溢出返还配置非法");
        }
        var itemIndex = new HashMap<Integer, ItemRule>();
        for (var item : array(root, "items")) {
            int itemId = positive(item, "itemId");
            int rarity = integer(item, "rare");
            if (!ITEM_RARITIES.containsKey(itemId) || rarity != ITEM_RARITIES.get(itemId)
                    || itemIndex.putIfAbsent(itemId, readItemRule(item, rarity)) != null) {
                throw new IllegalStateException("精灵规则超出已核实物品范围或重复");
            }
        }
        if (!itemIndex.keySet().equals(ITEM_RARITIES.keySet())) {
            throw new IllegalStateException("精灵规则缺少已恢复物品");
        }
        items = Map.copyOf(itemIndex);

        var grouped = new HashMap<Integer, List<SkillDefinition>>();
        var totals = new HashMap<Integer, Integer>();
        var skillIndex = new HashMap<SkillKey, SkillDefinition>();
        var indices = new HashSet<Integer>();
        for (var row : array(root, "skills")) {
            int index = positive(row, "index");
            int id = positive(row, "id");
            int level = positive(row, "level");
            int weight = positive(row, "weight");
            if (!SKILL_LEVEL_TOTALS.containsKey(level) || !indices.add(index)) {
                throw new IllegalStateException("精灵技能等级未知或索引重复");
            }
            var skill = new SkillDefinition(index, id, level, weight, text(row, "name"),
                    text(row, "description"), text(row, "icon"));
            if (skillIndex.put(new SkillKey(id, level), skill) != null) {
                throw new IllegalStateException("精灵技能ID及等级重复");
            }
            grouped.computeIfAbsent(level, ignored -> new ArrayList<>()).add(skill);
            totals.put(level, sum(totals.getOrDefault(level, 0), weight));
        }
        if (!totals.equals(SKILL_LEVEL_TOTALS) || grouped.values().stream().anyMatch(rows -> rows.size() != 49)) {
            throw new IllegalStateException("精灵技能候选数量或总权重非法");
        }
        grouped.replaceAll((level, rows) -> rows.stream()
                .sorted(Comparator.comparingInt(SkillDefinition::index)).toList());
        skillsByLevel = Map.copyOf(grouped);
        skillsByKey = Map.copyOf(skillIndex);
        try {
            version = "spirit-rules-v3:" + HexFormat.of().formatHex(
                    MessageDigest.getInstance("SHA-256").digest(content));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("缺少精灵规则摘要算法", error);
        }
    }

    /** 读取各阶配方和能力，拒绝缺失或无法完成的技能槽位配置。 */
    private static ItemRule readItemRule(JsonNode item, int rarity) {
        int maximum = rarity == 1 ? 0 : rarity <= 3 ? 1 : 2;
        int target = integer(item, "combineTarget");
        int needPoints = integer(item, "combineNeedPoints");
        int gold = integer(item, "combineGoldCost");
        if (rarity == ITEM_RARITIES.size()
                ? target != 0 || needPoints != 0 || gold != 0
                : ITEM_RARITIES.getOrDefault(target, 0) != rarity + 1 || needPoints <= 0 || gold <= 0) {
            throw new IllegalStateException("精灵升阶配方非法");
        }
        var counts = distribution(array(item, "skillCounts"), "count");
        var slotRows = item.path("skillSlots");
        if (integer(item, "skillMaximum") != maximum || !slotRows.isArray() || slotRows.size() != maximum
                || !counts.choices().equals(rarity == 4 ? Set.of(1, 2) : Set.of(maximum))) {
            throw new IllegalStateException("精灵技能数量或槽位非法");
        }
        var slots = new ArrayList<Distribution>();
        for (var row : slotRows) {
            var slot = distribution(row, "level");
            if (!SKILL_LEVEL_TOTALS.keySet().containsAll(slot.choices())) {
                throw new IllegalStateException("精灵技能槽位包含未知等级");
            }
            slots.add(slot);
        }

        var loadedAbilities = new ArrayList<Ability>();
        var abilityIds = new HashSet<Integer>();
        for (var row : array(item, "abilities")) {
            int id = positive(row, "id");
            int attribute = positive(row, "attributeId");
            long value = positive(row, "value");
            if (!ABILITY_IDS.contains(id) || !Set.of(101, 220, 223, 224).contains(attribute)) {
                throw new IllegalStateException("精灵基础能力超出已核实范围");
            }
            var ability = new Ability(id, attribute, value, text(row, "name"), text(row, "description"));
            if (!abilityIds.add(id)) {
                throw new IllegalStateException("精灵基础能力ID重复");
            }
            loadedAbilities.add(ability);
        }
        if (!abilityIds.equals(ABILITY_IDS)) {
            throw new IllegalStateException("精灵四项基础能力配置不完整");
        }
        loadedAbilities.sort(Comparator.comparingInt(Ability::id));
        return new ItemRule(positive(item, "materialPoints"), positive(item, "score"),
                new CombineRecipe(target, needPoints, gold), List.copyOf(loadedAbilities), counts, List.copyOf(slots));
    }

    /**
     * 按旧版顺序抽取能力、技能数量和逐槽技能。撞已出现的技能ID时连同当前槽等级重抽。
     * R2/R3 仍按原顺序、原权重及原候选消耗四次随机。
     */
    public Generation create(int itemId, RandomGenerator random) {
        var rule = items.get(itemId);
        if (rule == null || random == null) {
            throw new IllegalArgumentException("精灵生成物品或随机源非法");
        }
        int abilityId = rule.abilities().get(draw(random, rule.abilities().size())).id();
        int count = rule.counts().choose(random);
        var appeared = new HashSet<Integer>();
        var skills = new ArrayList<Skill>(count);
        for (int index = 0; index < count; index++) {
            var slot = rule.slots().get(index);
            int level;
            int skillId;
            do {
                level = slot.choose(random);
                skillId = chooseSkill(level, random);
            } while (!appeared.add(skillId));
            skills.add(new Skill(index + 1, skillId, level));
        }
        return new Generation(itemId, abilityId, skills);
    }

    /** 在当前槽抽中的技能等级内选择策划权重区间。 */
    private int chooseSkill(int level, RandomGenerator random) {
        int skillPoint = draw(random, SKILL_LEVEL_TOTALS.get(level));
        for (var candidate : skillsByLevel.get(level)) {
            skillPoint -= candidate.weight();
            if (skillPoint < 0) {
                return candidate.skillId();
            }
        }
        throw new IllegalStateException("精灵权重抽样未命中合法区间");
    }

    /** 校验已保存生成结果仍属于当前已核实规则；不重抽、不修改原技能或回退配置。 */
    public void validate(Generation generation) {
        var rule = generation == null ? null : items.get(generation.itemId());
        if (rule == null || !ABILITY_IDS.contains(generation.abilityId())
                || !rule.counts().choices().contains(generation.skills().size())) {
            throw new IllegalArgumentException("精灵实例不属于已核实规则");
        }
        var unique = new HashSet<Integer>();
        for (int index = 0; index < generation.skills().size(); index++) {
            var skill = generation.skills().get(index);
            if (skill.sort() != index + 1 || !rule.slots().get(index).choices().contains(skill.level())
                    || !skillsByKey.containsKey(new SkillKey(skill.skillId(), skill.level()))
                    || !unique.add(skill.skillId())) {
                throw new IllegalArgumentException("精灵实例技能位置、等级或配置非法");
            }
        }
    }

    /** 英雄推荐使用穿戴精灵的原表评分，和合成素材点数相互独立。 */
    public int score(int itemId) {
        return items.get(itemId).score();
    }

    /** 返回该物品作为素材时提供的策划点数。 */
    public int materialPoints(int itemId) {
        return items.get(itemId).materialPoints();
    }

    /** 返回当前阶的升阶配方，六阶应在扣费前按目标为零拒绝。 */
    public CombineRecipe recipe(int itemId) {
        return items.get(itemId).recipe();
    }

    public int refundItemId() {
        return refundItemId;
    }

    /** 返回对应精灵的基础属性，不以其他稀有度的数值代替。 */
    public Ability ability(int itemId, int abilityId) {
        var rule = items.get(itemId);
        if (rule == null || !ABILITY_IDS.contains(abilityId)) {
            throw new IllegalArgumentException("精灵能力配置不存在：" + itemId + "/" + abilityId);
        }
        return rule.abilities().get(abilityId - 1);
    }

    /** 返回精确技能ID及等级的说明；不使用邻级或同名技能回退。 */
    public SkillDefinition skill(int skillId, int level) {
        var result = skillsByKey.get(new SkillKey(skillId, level));
        if (result == null) {
            throw new IllegalArgumentException("精灵技能配置不存在：" + skillId + "/" + level);
        }
        return result;
    }

    /** 返回实际规则内容版本，用于发放回执记录生成依据。 */
    public String version() {
        return version;
    }

    /** 消费一个有界随机值；自定义随机源违反范围契约时明确拒绝。 */
    private static int draw(RandomGenerator random, int bound) {
        int value = random.nextInt(bound);
        if (value < 0 || value >= bound) {
            throw new IllegalArgumentException("精灵随机源返回越界值");
        }
        return value;
    }

    /** 校验重复选项和总权重后，冻结策划顺序及成员集合。 */
    private static Distribution distribution(JsonNode rows, String field) {
        if (!rows.isArray() || rows.isEmpty()) {
            throw new IllegalStateException("精灵权重候选缺失：" + field);
        }
        var choices = new HashSet<Integer>();
        var values = new ArrayList<WeightedValue>();
        int total = 0;
        for (var row : rows) {
            int value = integer(row, field);
            int weight = positive(row, "weight");
            if (!choices.add(value)) {
                throw new IllegalStateException("精灵权重候选重复：" + field);
            }
            total = sum(total, weight);
            values.add(new WeightedValue(value, weight));
        }
        return new Distribution(List.copyOf(values), Set.copyOf(choices), total);
    }

    /** 读取必要数组，空候选和结构缺失均拒绝。 */
    private static JsonNode array(JsonNode parent, String field) {
        var value = parent.path(field);
        if (!value.isArray() || value.isEmpty()) {
            throw new IllegalStateException("精灵规则数组缺失：" + field);
        }
        return value;
    }

    /** 读取明确的整数，不让Jackson默认0掩盖缺失或过大字段。 */
    private static int integer(JsonNode parent, String field) {
        var value = parent.path(field);
        if (!value.isIntegralNumber() || !value.canConvertToInt()) {
            throw new IllegalStateException("精灵规则整数字段非法：" + field);
        }
        return value.asInt();
    }

    /** 读取正整数权重、ID或当前已核实平值属性。 */
    private static int positive(JsonNode parent, String field) {
        int value = integer(parent, field);
        if (value <= 0) {
            throw new IllegalStateException("精灵规则正整数字段非法：" + field);
        }
        return value;
    }

    /** 在任何随机消费之前拒绝权重求和溢出。 */
    private static int sum(int left, int right) {
        try {
            return Math.addExact(left, right);
        } catch (ArithmeticException error) {
            throw new IllegalStateException("精灵规则总权重溢出", error);
        }
    }

    /** 展示配置必须有真实非空文本，不用策划备注或默认图标掩盖缺失。 */
    private static String text(JsonNode parent, String field) {
        var value = parent.path(field);
        if (!value.isTextual() || value.asText().isBlank()) {
            throw new IllegalStateException("精灵规则展示文本缺失：" + field);
        }
        return value.asText();
    }

    /** 只读加载构建资源，缺失时阻止不完整生成链启动。 */
    private static byte[] readContent() {
        try (var input = SpiritRules.class.getResourceAsStream("/gameplay/spirit-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("精灵生成规则资源缺失");
            }
            return input.readAllBytes();
        } catch (IOException error) {
            throw new IllegalStateException("精灵生成规则读取失败", error);
        }
    }
}
