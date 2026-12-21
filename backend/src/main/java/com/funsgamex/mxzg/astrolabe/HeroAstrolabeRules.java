/**
 * 星盘只读规则。启动时核对两页门槛、属性、技能组选项及消耗，供星盘操作和英雄名册共用。
 * 角色已激活元素、已点节点和历史总星保存在数据库，规则不持有玩家状态。
 */
package com.funsgamex.mxzg.astrolabe;

import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
public final class HeroAstrolabeRules {
    public static final int ELEMENT_COUNT = 5;
    private static final int[] STARS = {
            25, 27, 29, 31, 33, 35, 37, 39, 42, 45, 48, 51, 54, 57, 60,
            61, 62, 63, 65, 67, 70, 72, 74, 77, 79, 81, 84, 86, 88, 91
    };
    public static final int NODE_COUNT = STARS.length;

    /** 元素 0 作用于全体；固定值与万分比按旧服属性编号区分。 */
    public record Attribute(int element, int type, long value) {}

    /** 普通节点只有全体属性且 cost 为空；技能节点仅提供五个候选和一项消耗。 */
    public record Node(int nodeIndex, int requiredStar, List<Attribute> attributes, List<Integer> skillIds,
                       Reward cost) {}

    private final int requiredLevel;
    private final Reward drawCost;
    private final Reward resetCost;
    private final List<List<Attribute>> elements;
    private final List<List<Attribute>> skills;
    private final List<Node> nodes;

    /** 一次性加载随包规则，缺表、错序或数值漂移均拒绝启动。 */
    @Autowired
    public HeroAstrolabeRules(ObjectMapper mapper) {
        this(mapper, new ClassPathResource("gameplay/hero-astrolabe-rules.json"));
    }

    HeroAstrolabeRules(ObjectMapper mapper, Resource source) {
        JsonNode root;
        try (var input = source.getInputStream()) {
            root = mapper.reader().with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .with(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY).readTree(input);
        } catch (IOException | JacksonException failure) {
            throw new IllegalStateException("星盘规则读取失败", failure);
        }
        requireFields(root, 6);
        requiredLevel = require(root, "requiredLevel", 30);
        drawCost = cost(root.path("drawCost"), 908001, 10);
        resetCost = cost(root.path("resetCost"), 908004, 20);
        elements = readElements(array(root, "elements", ELEMENT_COUNT));
        skills = readSkills(array(root, "skills", 15));
        var rows = array(root, "nodes", NODE_COUNT);
        var definitions = new ArrayList<Node>();
        for (int index = 1; index <= NODE_COUNT; index++) {
            definitions.add(readNode(rows.get(index - 1), index));
        }
        nodes = List.copyOf(definitions);
    }

    /** 发奖服务经英雄名册依赖星盘属性，另设启动检查以免规则反向依赖发奖服务。 */
    @Component
    static final class MaterialCheck {
        MaterialCheck(HeroAstrolabeRules rules, RewardGrantService grants) {
            var ids = new HashSet<Integer>();
            ids.add(rules.drawCost().itemId());
            ids.add(rules.resetCost().itemId());
            for (Node node : rules.nodes) {
                if (node.cost() != null) {
                    ids.add(node.cost().itemId());
                }
            }
            grants.requireSupported(ids);
        }
    }

    public int requiredLevel() {
        return requiredLevel;
    }

    public Reward drawCost() {
        return drawCost;
    }

    public Reward resetCost() {
        return resetCost;
    }

    /** 以原表的连续编号取得节点，两页共用同一编号空间。 */
    public Node node(int nodeIndex) {
        return at(nodes, nodeIndex, "节点");
    }

    /** 取得抽中元素后立即生效的三项属性。 */
    public List<Attribute> element(int element) {
        return at(elements, element, "元素");
    }

    /** 取得已选技能的元素属性，不叠加同组其他选项。 */
    public List<Attribute> skill(int skillId) {
        return at(skills, skillId, "技能");
    }

    private static <T> T at(List<T> rows, int id, String label) {
        if (id < 1 || id > rows.size()) {
            throw new IllegalArgumentException("星盘" + label + "编号无效：" + id);
        }
        return rows.get(id - 1);
    }

    /** 每系恰好三项固定加成，逐项校验元素归属。 */
    private static List<List<Attribute>> readElements(JsonNode rows) {
        var result = new ArrayList<List<Attribute>>();
        for (int id = 1; id <= rows.size(); id++) {
            var row = rows.get(id - 1);
            requireFields(row, 2);
            int element = require(row, "element", id);
            var attrs = array(row, "attributes", 3);
            result.add(List.of(attribute(attrs.get(0), element, 223, 10_000),
                    attribute(attrs.get(1), element, 220, 500), attribute(attrs.get(2), element, 101, 30)));
        }
        return List.copyOf(result);
    }

    /** 暴击、暴伤、成长率各五个技能，每组元素从 1 开始。 */
    private static List<List<Attribute>> readSkills(JsonNode rows) {
        var result = new ArrayList<List<Attribute>>();
        for (int id = 1; id <= rows.size(); id++) {
            var row = rows.get(id - 1);
            requireFields(row, 2);
            require(row, "skillId", id);
            int element = (id - 1) % ELEMENT_COUNT + 1;
            var attr = array(row, "attributes", 1).get(0);
            result.add(List.of(switch ((id - 1) / ELEMENT_COUNT) {
                case 0 -> attribute(attr, element, 207, 700);
                case 1 -> attribute(attr, element, 222, 1_200);
                default -> attribute(attr, element, 120, 500);
            }));
        }
        return List.copyOf(result);
    }

    /** 仅全盘最初两点加固定值。每页第 6、9 点给暴击、暴伤，其余技能点给成长率。 */
    private static Node readNode(JsonNode row, int index) {
        requireFields(row, 5);
        require(row, "nodeIndex", index);
        int star = require(row, "requiredStar", STARS[index - 1]);
        if (index % 3 != 0) {
            array(row, "skillIds", 0);
            if (!row.path("cost").isNull()) {
                throw new IllegalStateException("星盘普通点不能有消耗：" + index);
            }
            var attr = array(row, "attributes", 1).get(0);
            var bonus = switch (index) {
                case 1 -> attribute(attr, 0, 220, 500);
                case 2 -> attribute(attr, 0, 223, 10_000);
                default -> attribute(attr, 0, index % 3 == 1 ? 201 : 102, 300);
            };
            return new Node(index, star, List.of(bonus), List.of(), null);
        }
        array(row, "attributes", 0);
        var options = array(row, "skillIds", ELEMENT_COUNT);
        int first = switch (index) {
            case 6, 21 -> 1;
            case 9, 24 -> 6;
            default -> 11;
        };
        var ids = new ArrayList<Integer>();
        for (int offset = 0; offset < ELEMENT_COUNT; offset++) {
            ids.add(integer(options.get(offset), "节点 " + index + " 技能", first + offset));
        }
        var cost = cost(row.path("cost"), index % 15 == 0 ? 908003 : 908002, index <= 15 ? 10 : 20);
        return new Node(index, star, List.of(), List.copyOf(ids), cost);
    }

    private static Attribute attribute(JsonNode row, int element, int type, int value) {
        requireFields(row, 3);
        return new Attribute(require(row, "element", element), require(row, "type", type), require(row, "value", value));
    }

    private static Reward cost(JsonNode row, int itemId, int quantity) {
        requireFields(row, 2);
        return new Reward(require(row, "itemId", itemId), require(row, "quantity", quantity));
    }

    private static void requireFields(JsonNode row, int count) {
        if (!row.isObject() || row.size() != count) {
            throw new IllegalStateException("星盘规则字段数应为 " + count + "，实际为 " + row);
        }
    }

    private static JsonNode array(JsonNode row, String key, int count) {
        var value = row.path(key);
        if (!value.isArray() || value.size() != count) {
            throw new IllegalStateException("星盘 " + key + " 必须包含 " + count + " 项");
        }
        return value;
    }

    private static int require(JsonNode row, String key, int expected) {
        return integer(row.path(key), key, expected);
    }

    /** 先检查原始类型，禁止小数、数字字符串及越界整数隐式转型。 */
    private static int integer(JsonNode value, String key, int expected) {
        if (!value.isIntegralNumber() || !value.canConvertToInt() || value.asInt() != expected) {
            throw new IllegalStateException("星盘 " + key + " 应为 " + expected + "，实际为 " + value);
        }
        return value.asInt();
    }
}
