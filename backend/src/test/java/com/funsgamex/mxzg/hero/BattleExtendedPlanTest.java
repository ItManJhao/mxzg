/**
 * 用真实配置覆写一个字段构造反例，验证复合动作整树拒绝、跨技能引用闭合以及面板被动去重。
 * 单独建表副本，不修改共享规则和持久阵容。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.hero.BattleEffectPlan.Index;
import com.funsgamex.mxzg.hero.HeroBattleTargetUtils.Plan;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import static org.junit.jupiter.api.Assertions.*;

class BattleExtendedPlanTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final Map<Integer, JsonNode> BUFFS = rows("buff");
    private static final Map<Integer, JsonNode> ARTS = rows("buffart");
    private static final Map<Integer, JsonNode> SKILLS = rows("heroskill");
    private static final HeroSkillPanelRules RULES = new HeroSkillPanelRules(MAPPER);

    private final Map<Integer, JsonNode> buffs = new HashMap<>(BUFFS);
    private final Map<Integer, JsonNode> arts = new HashMap<>(ARTS);
    private final Map<String, JsonNode> skills = new HashMap<>();

    /** 复合变身中，另一个合法的主动伤害技能也不能冒充治疗槽。 */
    @Test
    void rejectsForeignHealingSlot() {
        for (var key : List.of("105050210:0", "105050211:1", "105050213:1", "105050214:1",
                "105050215:1", "105050216:0", "105050217:1", "105050218:1", "105050203:1")) {
            include(key);
        }
        assertTrue(compile().skills().containsKey("105050214:1"));
        change(buffs, 5214901).put("value", "105050203|105050217|0|0");
        assertFalse(compile().skills().containsKey("105050214:1"));
    }

    /** 199 第三参直指 200 效果，不能按同号动作展开，也不能忽略被引用效果的非法类型。 */
    @Test
    void contractResolvesReverseBuffWithoutArt() {
        include("105050181:3");
        arts.remove(5181503);
        assertTrue(compile().effects().containsKey(5181503));
        change(buffs, 5181503).put("type", 653);
        assertRejected();
    }

    /** 四类结构的属性编号、条件、冲突、计次和 value 引用都不能携带未知参数。 */
    @ParameterizedTest
    @CsvSource({
        "101050234:2,1234302,200|1000|1|0", "105050182:3,5182203,201|2000|0|1",
        "105050184:1,5184201,1000|1|0|0", "105050201:2,5201302,1|2|0|0",
        "104050051:4,4051604,9|0|0|0", "101050221:4,1221604,12000|1|0|7",
        "101050203:4,1203304,102|70|0|0", "104050203:2,4203502,-1|0|0|0",
        "105050041:4,5041304,-30|0|2|0", "105050054:4,5054404,270|0|0|0",
        "101050071:5,1071205,10001|0|0|0", "102050093:5,2093805,0|0|0|0",
        "101050204:6,1204306,1204406|3|1204106|0", "101050233:2,1233202,28000|0|1000|0",
        "104050053:6,4053306,9999999|0|0|0", "104050171:3,4171303,5000|1|0|0",
        "105050171:2,5171302,13000|0|0|0", "102050095:5,2095505,18000|0|0|0",
        "104050181:1,4181201,32100|0|0|1|4181201"
    })
    void rejectsUnknownArguments(String key, int id, String invalid) {
        include(key);
        assertTrue(compile().skills().containsKey(key));
        change(buffs, id).put("value", invalid);
        assertRejected();
    }

    /** 第五段允许落地。深层未知类型、六层链、短环和未知选择器必须同时拒绝整条技能。 */
    @Test
    void rejectsLoopsAndHiddenBranches() {
        include("101050221:4");
        assertTrue(compile().effects().containsKey(1221604));
        change(buffs, 1221604).put("type", 99999);
        assertRejected();
        change(buffs, 1221604).put("art_list", "[1203104]");
        assertRejected();
        buffs.put(1221604, BUFFS.get(1221604));
        change(buffs, 1221304).put("art_list", "[1221104]");
        assertRejected();
        buffs.put(1221304, BUFFS.get(1221304));
        change(arts, 1221504).put("target", "[999]");
        assertRejected();
    }

    /** 同形树允许更换技能号和等级键。变更排己顺序、暴击来源或 count_stats 不能误入旁支。 */
    @Test
    void requiresExactSelectorOwnerAndCount() {
        var aura = include("101050234:2");
        skills.clear();
        aura.put("type", 81).put("level", 7);
        skills.put("81:7", aura);
        assertTrue(compile().skills().containsKey("81:7"));
        change(arts, 1234102).put("target", "[2,4,0,25]").put("target_value", "[4]");
        assertRejected();
        skills.clear();
        var critical = include("105050184:1");
        assertEquals(1, compile().arts().get(5184201).sourceType());
        for (int flag : List.of(-1, 0, 1, 2, 4)) {
            critical.put("count_stats", flag);
            assertRejected();
        }
        critical.put("count_stats", 3);
        change(arts, 5184201).put("source_type", 0);
        assertRejected();
    }

    /** 已预处理的 163 和 160 不入动作索引。死亡监听只保留独立根，不重复展开静态属性子链。 */
    @Test
    void keepsOneDeathListenerAndNoPanelEffects() {
        include("105050182:3");
        var plan = compile();
        assertEquals(1, plan.skills().get("105050182:3").arts().size());
        assertEquals(2, plan.effects().size());
        assertEquals(180, plan.effects().get(5182403).type());
        assertEquals(1207, plan.effects().get(5182503).type());
        change(buffs, 5182303).put("art_list", "[]");
        assertRejected();
    }

    /** 双重冲突组被错误合并、字段类型损坏或变为未知挂载形式，都必须阻断。 */
    @Test
    void rejectsOverlappingGroupsAndMalformedFields() {
        include("104050051:4");
        change(buffs, 4051704).put("conflict_type", BUFFS.get(4051504).get("conflict_type").asInt());
        assertRejected();
        change(buffs, 4051704).put("round", 2.5);
        assertRejected();
        change(buffs, 4051704).remove("copy_target");
        assertRejected();
        change(buffs, 4051704).put("life", 1);
        assertRejected();
        change(buffs, 4051704).put("value", "207|2000|0|0|0");
        assertRejected();
    }

    /** 指定技能和可逆换技均须实际找到目标，错误等级、回指以及缺少附加眩晕均要拒绝。 */
    @Test
    void verifiesAllLinkedPlansBeforeIndexing() {
        include("102050094:5");
        assertRejected();
        include("102050095:5");
        assertTrue(compile().effects().containsKey(2094205));
        change(buffs, 2094205).put("value", "102050094|5|0|0");
        var counter = compile();
        assertFalse(counter.skills().containsKey("102050094:5"));
        assertFalse(counter.effects().containsKey(2094205));
        skills.clear();
        include("104050183:2");
        include("104050186:2");
        include("104050181:1");
        assertFalse(compile().skills().containsKey("104050183:2"));
        include("104050185:1");
        assertTrue(compile().effects().containsKey(4183802));
        include("104050181:2");
        assertFalse(compile().skills().containsKey("104050183:2"));
        include("104050185:2");
        assertTrue(compile().effects().containsKey(4185302));
        buffs.remove(4185302);
        var broken = compile();
        assertFalse(broken.skills().containsKey("104050183:2"));
        assertFalse(broken.skills().containsKey("104050185:2"));
        assertFalse(broken.effects().containsKey(4183802));
    }

    /** 受击后才调度的技能也必须在组装整棵树时核验排期。 */
    @Test
    void rejectsBadLinkedSchedule() {
        include("102050094:5");
        include("102050095:5").put("cool_round", -1);
        assertRejected();
        include("102050095:5").put("cool_round", 2.5);
        assertRejected();
        include("102050095:5").remove("initial_round");
        assertRejected();
    }

    /** 反击标志按整数读取，非标准拼写不能让指定反击再次入队。 */
    @Test
    void numericCounterFlagsAndFanOutLimits() {
        include("102050095:5");
        for (String flag : List.of("01", "+1")) {
            change(buffs, 2095505).put("value", "18000|" + flag + "|0|0");
            assertEquals(1, compile().effects().get(2095505).value(1));
        }
        skills.clear();
        include("101050234:1");
        change(arts, 1234101).put("buff_list", "[1,2,3,4,5,6,7,8,9]");
        assertRejected();
        change(arts, 1234101);
        change(buffs, 1234101).put("art_list", "[1,2,3,4,5]");
        assertRejected();
    }

    /** 投掷使用三段空资源声明，普通旧伤害入口不能借用已编译计划绕开子链。 */
    @Test
    void projectileAndFollowupCannotEscapeTheirTree() {
        include("101050203:4");
        change(buffs, 1203104).put("ani_base", "{\"offset_x\":3}");
        assertRejected();
        change(buffs, 1203104).put("file", "[1]");
        assertRejected();
        change(buffs, 1203104).put("shake", 0.5);
        assertRejected();
        assertThrows(IllegalArgumentException.class, () -> RULES.battleOrdinaryDamageRate(5171202, true));
    }

    /** 欧娅在现表没有模板和等级行。此处既不构造替代行，也不为缺失的效果枚举开兜底。 */
    @Test
    void missingTemplateNeverSchedules() {
        assertThrows(IllegalStateException.class, () -> RULES.select(10405021, 5, 0));
        for (int slot = 0; slot <= 4; slot++) {
            for (int level = slot == 0 ? 0 : 1; level <= (slot == 0 ? 0 : 3); level++) {
                var missing = new HeroEvolutionRules.Skill(104050210 + slot, level);
                assertThrows(IllegalStateException.class, () -> RULES.battleSchedule(List.of(missing)));
            }
        }
        include("104050184:1");
        for (int type : List.of(653, 654, 655, 658, 659)) {
            change(buffs, 4184301).put("type", type);
            assertRejected();
        }
    }

    /** 判空仅限零键零值。复活、先手、牺牲、均摊及契约中的间接引用也不能绕过完整性校验。 */
    @ParameterizedTest
    @CsvSource({
        "104050184:1,4184301,0|50|0|0", "101050224:4,1224204,1224104|1224404|1|0",
        "102050113:4,2113204,24600|2113104|0|0", "105050183:1,5183401,10000|5183501|99999999|0",
        "105050181:3,5181303,4000|30000|5181303|0", "105050203:3,5203203,72000|0|40000|0",
        "105050203:3,5203203,72000|0|0|0|0", "101050154:4,1154304,7000|2|0|0",
        "105050174:4,5174204,5000|1|3|0", "104050204:1,4204301,5000|5000|1|0"
    })
    void failsClosedOnInvalidBranch(String key, int buff, String value) {
        include(key);
        assertTrue(compile().skills().containsKey(key));
        change(buffs, buff).put("value", value);
        assertRejected();
    }

    /** 只有现表替换技使用 100000。其他越界概率与不匹配的等级必须拒绝。 */
    @Test
    void replacementRequiresSameLevelAndValidInstallRate() {
        include("105050042:4");
        include("105050045:5");
        assertFalse(compile().skills().containsKey("105050042:4"));
        include("105050045:4");
        assertTrue(compile().skills().containsKey("105050042:4"));
        for (int chance : List.of(10001, 99999, -1, Integer.MAX_VALUE)) {
            change(buffs, 5042104).put("attach_percent", chance);
            assertFalse(compile().skills().containsKey("105050042:4"));
        }
    }

    private static Map<Integer, JsonNode> rows(String table) {
        try (var input = BattleExtendedPlanTest.class.getResourceAsStream("/gameplay/" + table + ".json")) {
            var map = new HashMap<Integer, JsonNode>();
            for (var row : MAPPER.readTree(input).path("rows")) {
                map.put(row.get("idx").asInt(), row);
            }
            return Map.copyOf(map);
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }

    private ObjectNode include(String key) {
        var row = SKILLS.values().stream()
            .filter(s -> key.equals(s.get("type").asInt() + ":" + s.get("level").asInt()))
            .findFirst().orElseThrow().asObject().deepCopy();
        skills.put(key, row);
        return row;
    }

    private ObjectNode change(Map<Integer, JsonNode> table, int index) {
        var row = (table == buffs ? BUFFS : ARTS).get(index).asObject().deepCopy();
        table.put(index, row);
        return row;
    }

    private Index compile() {
        return new BattleEffectPlan.Parser(MAPPER, arts, buffs, id -> {
            var art = arts.get(id);
            if (art == ARTS.get(id)) {
                return RULES.battleTargets(id);
            }
            var selectors = MAPPER.readTree(art.path("target").asString()).values().stream().map(JsonNode::asInt).toList();
            var values = MAPPER.readTree(art.path("target_value").asString()).values().stream().map(JsonNode::asInt).toList();
            int count = art.get("target_num").asInt();
            return Plan.rejection(id, selectors, count, values) == null ? new Plan(id, selectors, count, values) : null;
        }).compile(skills);
    }

    private void assertRejected() {
        var rejected = compile();
        assertTrue(rejected.skills().isEmpty() && rejected.arts().isEmpty() && rejected.effects().isEmpty());
    }
}
