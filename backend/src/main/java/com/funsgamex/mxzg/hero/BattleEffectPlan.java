/**
 * 解析有分支、条件和监听的战斗动作。由 HeroSkillPanelRules 构建，预检与执行读取同一棵不可变动作树。
 * 只收录结构完整的已核对组合，保留配置顺序、继承目标和零概率节点。战场状态、随机判定归执行器。
 */
package com.funsgamex.mxzg.hero;

import java.util.*;
import java.util.function.IntFunction;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

record BattleEffectPlan(boolean opening, List<Art> arts) {
    private static final List<Integer> SELF = List.of(1);
    private static final List<Integer> ENEMIES = List.of(3, 4);
    private static final List<Integer> RANDOM_ENEMY = List.of(3, 4, 8);
    private static final List<Integer> BY_ROW = List.of(3, 4, 23);
    private static final List<Integer> INHERIT = List.of();

    /** 兼容只读取顶层动作编号的依赖审计，战斗仍执行完整子树。 */
    List<HeroSkillPanelRules.DamageArt> rootArts() {
        return arts.stream().map(art -> new HeroSkillPanelRules.DamageArt(art.targets(),
            art.effects().stream().map(Effect::buffId).toList())).toList();
    }

    /** 单个动作按原选人计划执行全部效果，空选择器由父动作传递目标。 */
    record Art(HeroBattleTargetUtils.Plan targets, int sourceType, List<Effect> effects) {
        boolean matches(List<Integer> selectors, int count, Integer... types) {
            return matches(selectors, count, List.of(), types);
        }

        /** 严格比对选人和全部有序效果，避免只校验首个节点就漏掉后续。 */
        boolean matches(List<Integer> selectors, int count, List<Integer> values, Integer... types) {
            return targets.selectors().equals(selectors) && targets.count() == count && targets.values().equals(values)
                && effects.stream().map(Effect::type).toList().equals(List.of(types));
        }

        private boolean valid() {
            return effects.stream().allMatch(Effect::valid);
        }

        Effect first() {
            return effects.getFirst();
        }
    }

    /** 保留原效果参数与顺序。143、145 和 241 引用的是动作，111 第五项和 199 第三项直接指向效果。 */
    record Effect(HeroBattleBuffState.Spec spec, List<Integer> values, int percent, int copyTarget, int life, List<Art> children) {
        int buffId() { return spec.id(); }
        int type() { return spec.type(); }
        int value(int index) { return values.get(index); }
        double chance() { return percent / 10000D; }

        private boolean hasChild(List<Integer> selectors, int count, Integer... types) {
            return children.size() == 1 && children.getFirst().matches(selectors, count, types);
        }

        private boolean attribute(int key, int effect, int rounds) {
            return value(0) == key && spec.effect() == effect && spec.duration() == rounds;
        }

        /** 周期、概率、复制标志与子链同时约束。其他技能中的同型效果仍走原有预检。 */
        private boolean valid() {
            if (life != 0 || values.size() != 4 || children.stream().anyMatch(art -> !art.valid())) {
                return false;
            }
            int type = type();
            int rounds = spec.duration();
            int effect = spec.effect();
            int first = value(0);
            int second = value(1);
            boolean always = percent == 10000;
            boolean instant = rounds == 0 && effect == 0 && always;
            boolean listener = rounds == 999 && effect == 0 && always;
            boolean leaf = children.isEmpty();
            boolean copies = type == 172 || type == 173 || (type == 1207 && !leaf);
            boolean grouped = effect == 2 && (type == 160 || type == 1009);
            boolean dispellable = rounds != 100;
            if (percent < 0 || percent > 10000 || spec.stacking() != 10
                    || spec.dispelled() != dispellable || copyTarget != (copies ? 1 : 0)
                    || spec.conflict() < 0 || (spec.conflict() > 0) != grouped
                    || (type != 165 && type != 241 && (value(2) != 0 || value(3) != 0))) {
                return false;
            }
            return switch (type) {
                case 3 -> instant && first == 0 && second == 0 && (leaf || (hasChild(ENEMIES, 6, 100, 1207)
                    && children.getFirst().effects().stream().allMatch(child -> child.children().isEmpty())));
                case 100, 111 -> instant && first > 0 && second == 0;
                case 130, 131 -> instant && first > 0 && second == 0 && leaf;
                case 141 -> rounds == 2 && effect == 0 && (first == 291 || first == 201)
                    && second < 0 && (always || percent == 0) && leaf;
                case 160 -> leaf && validFixedAttribute();
                case 165 -> rounds == 2 && effect == 1 && (always || percent == 0) && first > 0
                    && second == 207 && value(2) == 5 && value(3) > 0 && leaf;
                case 167 -> switch (first) {
                    case 202 -> instant && second < 0 && leaf;
                    case 270 -> listener && second > 0 && leaf;
                    case 200 -> effect == 0 && rounds == 0 && second == 3000 && hasChild(ENEMIES, 6, 1207)
                        && children.getFirst().first().children().isEmpty();
                    default -> false;
                };
                case 170, 172, 173, 190 -> listener && first == 0 && second == 0 && children.size() == 1;
                case 218 -> listener && first == 3000 && second == 0 && hasChild(SELF, 0, 167)
                    && children.getFirst().first().value(0) == 270;
                case 219 -> instant && first == 1009 && second == 0 && hasChild(INHERIT, 0, 1005);
                case 236 -> rounds == 2 && effect == 1 && (always || percent == 0)
                    && first == 3000 && second == 3000 && leaf;
                case 241 -> instant && first == 1 && validRandomGroup();
                case 302 -> instant && first == 1 && second >= 3 && second <= 6 && leaf;
                case 328 -> rounds == 999 && effect == 0 && first == 0 && second == 0 && leaf;
                case 501 -> rounds == 2 && effect == 2 && always && first == 272 && second > 0 && leaf;
                case 510 -> listener && first == 1207 && second > 0 && leaf;
                case 1005 -> rounds == 0 && effect == 0 && first == 0 && second == 0 && leaf;
                case 1009 -> rounds == 2 && second == 0 && leaf
                    && ((effect == 0 && first == 10000) || (effect == 2 && first == 0 && always));
                case 1207 -> rounds == 2 && effect == 0 && first > 0 && second == 0
                    && (leaf || (hasChild(INHERIT, 1, 141, 141) && children.getFirst().first().value(0) == 291
                        && children.getFirst().effects().getLast().value(0) == 201));
                default -> false;
            };
        }

        /** 区分可驱散的短期属性、不可驱散的开场属性和按普攻累加的永久属性。 */
        private boolean validFixedAttribute() {
            int key = value(0);
            int delta = value(1);
            return switch (spec.effect()) {
                case 0 -> percent == 10000 && ((key == 225 && spec.duration() == 999 && delta > 0)
                    || (key == 201 && spec.duration() == 2 && delta > 0)
                    || (key == 202 && spec.duration() == 3 && delta < 0));
                case 1 -> percent == 10000 && delta > 0 && ((spec.duration() == 100 && (key == 201 || key == 222))
                    || (spec.duration() == 2 && (key == 201 || key == 202)));
                case 2 -> spec.duration() == 2 && delta < 0 && (key == 201 || key == 202 || key == 226);
                default -> false;
            };
        }

        /** 241 仅开放从三个独立选人组抽一个：后排降攻、前排禁疗、全体概率降防。 */
        private boolean validRandomGroup() {
            if (children.size() != 3) {
                return false;
            }
            var attack = children.getFirst();
            var control = children.get(1);
            var armor = children.getLast();
            return attack.matches(BY_ROW, 3, List.of(2), 160) && attack.first().attribute(201, 2, 2)
                && (control.matches(BY_ROW, 2, List.of(1), 1009) || control.matches(BY_ROW, 3, List.of(1), 1009))
                && control.first().spec().effect() == 2
                && armor.matches(ENEMIES, 6, 160) && armor.first().attribute(202, 2, 2);
        }
    }

    /** 入口和子动作都按用途核对，监听、回合到期、一次性开场属性各有独立触发时机。 */
    private boolean validOpening(int activeType) {
        var root = arts.getFirst();
        if (activeType == 3) {
            return arts.size() == 1 && root.matches(List.of(2), 6, 510);
        }
        if (arts.size() == 2) {
            var next = arts.getLast();
            if (root.matches(SELF, 0, 170)) {
                return root.first().hasChild(INHERIT, 0, 218) && next.matches(SELF, 0, 190)
                    && next.first().hasChild(INHERIT, 0, 328);
            }
            return root.matches(SELF, 0, 160, 160) && root.first().attribute(222, 1, 100)
                && root.effects().getLast().attribute(201, 1, 100)
                && next.matches(List.of(2, 4, 0, 25), 6, List.of(4), 160) && next.first().attribute(201, 1, 100);
        }
        if (root.matches(SELF, 0, 172)) {
            return root.first().hasChild(SELF, 0, 160)
                && root.first().children().getFirst().first().attribute(225, 0, 999);
        }
        if (!root.matches(SELF, 0, 172, 173) || !root.first().children().equals(root.effects().getLast().children())) {
            return false;
        }
        var transfer = root.first().children().getFirst();
        int count = transfer.targets().count();
        return (count >= 1 && count <= 2 && transfer.matches(BY_ROW, count, List.of(2), 302))
            || (transfer.matches(BY_ROW, 3, List.of(2), 302, 1009)
                && transfer.effects().getLast().spec().effect() == 0);
    }

    /** 伤害、继承命中目标的后继与自行重新选人的子动作不能交换。 */
    private boolean validActive() {
        var root = arts.getFirst();
        var effects = root.effects();
        var next = arts.size() == 2 ? arts.getLast() : null;
        if (root.matches(ENEMIES, 6, 3)) {
            return !root.first().children().isEmpty() && next != null && next.matches(SELF, 1, 167, 131)
                && next.first().value(0) == 200;
        }
        if (!root.first().children().isEmpty()) {
            return false;
        }
        if (root.matches(RANDOM_ENEMY, 1, 3, 167, 100)) {
            return effects.get(1).value(0) == 202 && effects.getLast().hasChild(INHERIT, 1, 219)
                && (next == null || (next.matches(SELF, 0, 160) && next.first().attribute(201, 0, 2)));
        }
        if (next != null) {
            return root.matches(ENEMIES, 6, 3, 100) && effects.getLast().children().isEmpty()
                && next.matches(RANDOM_ENEMY, 1, 241);
        }
        if (root.matches(RANDOM_ENEMY, 2, 3, 100) || root.matches(RANDOM_ENEMY, 3, 3, 100)) {
            var children = effects.getLast().children();
            return children.size() == 2 && children.getFirst().matches(INHERIT, 0, 160)
                && children.getFirst().first().attribute(202, 0, 3) && children.getLast().matches(INHERIT, 0, 1009)
                && children.getLast().first().spec().effect() == 0;
        }
        if (root.matches(List.of(3, 4, 12), 2, 3, 100, 501) || root.matches(RANDOM_ENEMY, 1, 3, 111, 160)) {
            return effects.get(1).hasChild(SELF, 0, 236)
                && (effects.getLast().type() == 501 || effects.getLast().attribute(226, 2, 2));
        }
        if (root.matches(List.of(2, 4), 6, 3, 130, 160, 165) || root.matches(List.of(2, 4), 6, 3, 130, 160, 165, 160)) {
            return effects.get(2).attribute(201, 1, 2)
                && (effects.size() == 4 || effects.getLast().attribute(202, 1, 2));
        }
        return (root.matches(RANDOM_ENEMY, 4, 3, 100, 1207) || root.matches(ENEMIES, 6, 3, 100, 1207))
            && effects.get(1).children().isEmpty() && !effects.getLast().children().isEmpty();
    }

    /** 仅在整棵树受支持时登记动作和效果。其他配置继续交给原预检，不能借单个节点放行整条技能。 */
    record Index(Map<String, BattleEffectPlan> skills, Map<Integer, Art> arts, Map<Integer, Effect> effects,
                 Map<String, BattleEffectPlan> dragons) {
        private static void collect(List<Art> roots, Map<Integer, Art> arts, Map<Integer, Effect> effects) {
            for (var art : roots) {
                if (arts.putIfAbsent(art.targets().artId(), art) == null) {
                    for (var effect : art.effects()) {
                        effects.put(effect.buffId(), effect);
                        collect(effect.children(), arts, effects);
                    }
                }
            }
        }
    }

    /** 只读配置表。全表含未开放技能和不完整旁支，无法完整解析时保持原有拒绝路径。 */
    record Parser(ObjectMapper mapper, Map<Integer, JsonNode> artRows, Map<Integer, JsonNode> buffRows,
                  IntFunction<HeroBattleTargetUtils.Plan> targets) {
        /** 随规则表一次建索引，运行期只读，预检和执行没有调用顺序要求。 */
        Index compile(Map<String, JsonNode> skills) {
            var plans = new HashMap<String, BattleEffectPlan>();
            var dragons = new HashMap<String, BattleEffectPlan>();
            var arts = new HashMap<Integer, Art>();
            var effects = new HashMap<Integer, Effect>();
            for (var entry : skills.entrySet()) {
                var skill = entry.getValue();
                if (skill.path("type").asInt() / 100000000 == 4) {
                    var roots = new ArrayList<Art>();
                    for (int artId : ids(skill, "art_list")) {
                        var art = parseArt(artId, 0, new HashSet<>());
                        if (art == null) {
                            throw new IllegalArgumentException("圣龙动作引用错误：" + artId);
                        }
                        roots.add(art);
                    }
                    if (roots.isEmpty() || roots.stream().anyMatch(art -> !validDragonArt(art))
                            || skill.path("active_type").asInt() != 1 || skill.path("initial_round").asInt() != 0
                            || skill.path("cool_round").asInt() != 3 || skill.path("count_stats").asInt() != 0) {
                        throw new IllegalArgumentException("圣龙主动技能结构异常：" + entry.getKey());
                    }
                    dragons.put(entry.getKey(), new BattleEffectPlan(false, List.copyOf(roots)));
                    Index.collect(roots, arts, effects);
                    continue;
                }
                var plan = parse(skill, effects);
                if (plan != null) {
                    plans.put(entry.getKey(), plan);
                }
            }
            // 按整张表校验指定技能和变身引用，消除配置行顺序的影响。链接目标本身不能继续跳转。
            plans.entrySet().removeIf(entry -> !BattleSkillLinks.resolved(entry.getValue(), plans, skills)
                || !BattleSkillLinks.resolvedReplacement(entry.getValue(), skills.get(entry.getKey()), plans, skills));
            for (var plan : plans.values()) {
                Index.collect(plan.arts(), arts, effects);
            }
            return new Index(Map.copyOf(plans), Map.copyOf(arts), Map.copyOf(effects), Map.copyOf(dragons));
        }

        /** 圣龙只接受已实现的动作结构。表现以外的效果不能因缺少子链而变成空动作。 */
        private static boolean validDragonArt(Art art) {
            if (art.targets().selectors().equals(SELF) && !art.matches(SELF, 1, 2, 221)) {
                return false;
            }
            for (var effect : art.effects()) {
                int children = effect.children().size();
                boolean valid = switch (effect.type()) {
                    case 2, 132, 134, 150, 160, 1004, 1005, 1202, 1203, 1206 -> children == 0;
                    case 100 -> children == 0 || effect.hasChild(List.of(2, 4, 11), 1, 132);
                    case 108 -> children == 0 && effect.value(2) > 0 && effect.value(3) > 0;
                    case 109 -> effect.hasChild(INHERIT, 0, 1005);
                    case 161 -> children == 0 && effect.value(0) == 204;
                    case 167 -> children == 0 && (effect.value(0) == 206 || effect.value(0) == 331);
                    case 168 -> children == 0 && effect.value(0) == 201;
                    case 180 -> effect.hasChild(INHERIT, 0, 210);
                    case 203 -> effect.hasChild(INHERIT, 0, 100);
                    case 210 -> effect.hasChild(INHERIT, 0, 150);
                    case 216 -> effect.hasChild(INHERIT, 0, 167);
                    case 217 -> effect.hasChild(INHERIT, 0, 1005);
                    case 218 -> effect.hasChild(INHERIT, 0, 180) || effect.hasChild(INHERIT, 0, 167)
                            || effect.hasChild(INHERIT, 1, 167);
                    case 219 -> effect.hasChild(INHERIT, 0, 1004);
                    case 221 -> children == 2 && effect.value(0) >= 0 && effect.value(0) <= 10_000
                            && effect.children().getFirst().matches(List.of(3, 4, 10), 1, 100)
                            && effect.children().getLast().matches(ENEMIES, 6, 100);
                    default -> false;
                };
                if (!valid || effect.percent() < 0 || effect.percent() > 10_000
                        || effect.children().stream().anyMatch(child -> !validDragonArt(child))) {
                    return false;
                }
            }
            return true;
        }

        /** 随机多段的每档为累计权重、目标数、伤害倍率、附加率与共享动作引用。 */
        private static boolean validDamageBands(List<Integer> values) {
            int previous = 0;
            for (int index = 0; index < values.size(); index += 5) {
                if (values.get(index) <= previous || values.get(index + 1) != index / 5 + 1
                        || values.get(index + 2) <= 0 || values.get(index + 3) < 0 || values.get(index + 3) > 10_000
                        || !values.get(index + 4).equals(values.get(4))) {
                    return false;
                }
                previous = values.get(index);
            }
            return previous == 10_000;
        }

        private BattleEffectPlan parse(JsonNode skill, Map<Integer, Effect> effects) {
            if (!integer(skill, "active_type") || !integer(skill, "count_stats")
                    || !integer(skill, "initial_round") || skill.get("initial_round").asInt() < 0
                    || !integer(skill, "cool_round") || skill.get("cool_round").asInt() < 0) {
                return null;
            }
            int active = skill.path("active_type").asInt();
            int count = skill.path("count_stats").asInt();
            // 天赋只开放已导出的三档。未命中天赋形态时仍须满足原英雄技能入口。
            int level = skill.path("level").asInt();
            boolean passive = active == 0 && (count == 0 || count == 1) && level >= 1 && level <= 3;
            if (!passive && (active < 0 || active > 3 || (count != 0 && (active != 3 || (count != 1 && count != 3))))) {
                return null;
            }
            var roots = ids(skill, "art_list");
            if (roots.isEmpty() || roots.size() > 3 || (!passive && roots.stream().noneMatch(this::candidate))) {
                return null;
            }
            var arts = new ArrayList<Art>();
            for (int id : roots) {
                var art = parseArt(id, 0, new HashSet<>());
                if (art == null) {
                    return null;
                }
                arts.add(art);
            }
            if (passive) {
                // 未计面板的永久属性没有后继，必须在触发类候选筛选之前识别。
                if (count == 0 && arts.size() == 1 && BattleTalentEffects.permanentSelf(arts.getFirst())) {
                    return new BattleEffectPlan(true, List.copyOf(arts));
                }
                var talent = BattleTalentEffects.parse(count, arts);
                if (talent != null || count != 0 || roots.stream().noneMatch(this::candidate)) return talent;
            }
            if (count != 0) {
                return BattleExtendedEffects.counted(count, arts);
            }
            var plan = new BattleEffectPlan(active == 0 || active == 3, List.copyOf(arts));
            if (active == 1 && BattleSkillLinks.sharedDamage(arts)) {
                // AverageDamageBuffHandler 对整组选定单位附加第五项指定的眩晕，不再经过选人。
                int id = arts.getFirst().effects().getLast().value(4);
                var stun = parseEffect(id, 0, new HashSet<>());
                if (stun == null || !BattleSkillLinks.sharedStun(stun)) {
                    return null;
                }
                effects.put(id, stun);
                return plan;
            }
            if (BattleExtendedEffects.supports(active, arts) || BattleSkillLinks.supports(active, arts)
                    || BattleOpeningEffects.supports(active, arts)) {
                return plan;
            }
            if (BattleCastEffects.supports(active, arts)) {
                var last = arts.getLast().first();
                if (last.type() == 199 && last.value(2) != 0) {
                    var reverse = parseEffect(last.value(2), 0, new HashSet<>());
                    if (reverse == null || !BattleCastEffects.reverseContract(reverse)) {
                        return null;
                    }
                    effects.put(reverse.buffId(), reverse);
                }
                return plan;
            }
            if (active == 2 || arts.size() > 2) {
                return null;
            }
            if (arts.size() == 1 && BattleCommonEffects.supports(active, arts.getFirst())) {
                return plan;
            }
            return arts.stream().allMatch(Art::valid)
                && (plan.opening() ? plan.validOpening(active) : plan.validActive()) ? plan : null;
        }

        /** 只让含已核对入口的技能递归解析。缺失的旁支引用仍交给原预检独立报告。 */
        private boolean candidate(int id) {
            var row = artRows.get(id);
            if (row == null) {
                return false;
            }
            for (int key : ids(row, "buff_list")) {
                var effect = buffRows.get(key);
                if (effect != null && switch (effect.path("type").asInt()) {
                    case 2, 3, 5, 100, 104, 154, 162, 180, 187, 188, 196, 218, 219, 328, 350, 352, 650 -> true;
                    case 10, 13, 112, 113, 143, 164, 174, 201, 212, 231, 1102 -> true;
                    case 130, 171, 175, 177, 181, 1202, 1205 -> true;
                    case 160 -> !ids(effect, "art_list").isEmpty()
                        || (effect.path("round").asInt() == 100 && effect.path("dispelled").asInt() == 0);
                    case 111, 165, 170, 172, 241, 501, 510, 1207 -> true;
                    default -> false;
                }) {
                    return true;
                }
            }
            return false;
        }

        /** 最长是五段连击。只检查当前路径，允许不同监听复用同一组后继。 */
        private Art parseArt(int id, int parent, Set<Integer> path) {
            var row = artRows.get(id);
            if (row == null || !integer(row, "source_type") || path.size() >= 5 || !path.add(id)) {
                return null;
            }
            int source = row.path("source_type").asInt();
            var buffs = ids(row, "buff_list");
            if (buffs.isEmpty() || buffs.size() > 8 || source != (parent == 174 ? 1 : 0)) {
                return null;
            }
            var effects = new ArrayList<Effect>();
            for (int buff : buffs) {
                var effect = parseEffect(buff, parent, path);
                if (effect == null) {
                    return null;
                }
                effects.add(effect);
            }
            path.remove(id);
            var plan = targets.apply(id);
            return plan == null ? null : new Art(plan, source, List.copyOf(effects));
        }

        private static final List<String> EFFECT_FIELDS = List.of("type", "round", "dispelled", "effecttype",
            "conflict_type", "stacking_max", "attach_percent", "life");

        private static boolean integer(JsonNode row, String key) {
            var value = row.path(key);
            return value.isIntegralNumber() && value.canConvertToInt();
        }

        /** 拒绝缺字段、越界或隐式转零的效果，未收录的配置仍由原技能预检诊断。 */
        private Effect parseEffect(int id, int parent, Set<Integer> path) {
            var row = buffRows.get(id);
            if (row == null || EFFECT_FIELDS.stream().anyMatch(key -> !integer(row, key))
                    || row.path("type").asInt() <= 0 || row.path("dispelled").asInt() < 0
                    || row.path("dispelled").asInt() > 1) {
                return null;
            }
            int type = row.path("type").asInt();
            if (type == 10 && !emptyProjectile(row)) {
                return null;
            }
            // 双仓 112 的眩晕子项 copy_target 为空，日服按继承集合执行；其余缺字段仍拒绝。
            boolean blankCopy = parent == 112 && type == 1005 && !row.has("copy_target");
            if ((!blankCopy && !integer(row, "copy_target")) || !row.path("value").isString()) {
                return null;
            }
            var parts = row.path("value").asString().split("\\|", -1);
            if (type == 109 && parts.length > 1 && parts[parts.length - 1].isEmpty()) {
                parts = Arrays.copyOf(parts, parts.length - 1);
            }
            if (type == 109 ? parts.length != 25 : parts.length != 4 && !(type == 111 && parts.length == 5)) {
                return null;
            }
            var values = Arrays.stream(parts).map(Integer::parseInt).toList();
            var childIds = ids(row, "art_list");
            if (type == 109 && !validDamageBands(values)) {
                return null;
            }
            if (!childIds.isEmpty() && (type == 109 || type == 221 || type == 143 || type == 145 || type == 241 || type == 244
                    || type == 154 || type == 205 || type == 156 || type == 157 || type == 307 || type == 325 || type == 327)) {
                return null;
            }
            childIds = switch (type) {
                case 109 -> List.of(values.get(4));
                case 221 -> values.subList(1, 3);
                case 143 -> List.of(values.getFirst());
                case 145 -> List.of(values.getFirst(), values.get(2));
                case 241 -> values.subList(1, 4);
                case 154 -> values.get(1) == 0 ? List.of() : List.of(values.get(1));
                case 205 -> values.subList(1, 3);
                case 156, 157 -> List.of(values.get(1));
                case 307 -> List.of(values.get(3));
                case 325, 327 -> List.of(values.get(2));
                case 244 -> values.subList(0, 2);
                default -> childIds;
            };
            if (childIds.size() > 4) {
                return null;
            }
            var children = new ArrayList<Art>();
            for (int child : childIds) {
                var art = parseArt(child, type, path);
                if (art == null) {
                    return null;
                }
                children.add(art);
            }
            var spec = new HeroBattleBuffState.Spec(id, type, row.path("round").asInt(),
                row.path("dispelled").asInt() == 1, row.path("effecttype").asInt(),
                row.path("conflict_type").asInt(), row.path("stacking_max").asInt(),
                type == 160 || type == 161 || type == 165 || type == 167 || type == 168 || type == 501);
            return new Effect(spec, values, row.path("attach_percent").asInt(), blankCopy ? 0 : row.path("copy_target").asInt(),
                row.path("life").asInt(), List.copyOf(children));
        }

        /** 10 号组合投掷在此只支持原动作表提供资源的空声明，带坐标的投掷走原独立校验。 */
        private boolean emptyProjectile(JsonNode row) {
            return "{}".equals(row.path("ani_base").asString(""))
                && "[]".equals(row.path("file").asString("")) && "[]".equals(row.path("sound").asString(""))
                && List.of("delay", "shake", "dimly").stream().allMatch(key -> integer(row, key) && row.get(key).asInt() == 0);
        }

        private List<Integer> ids(JsonNode row, String name) {
            var raw = mapper.readTree(row.path(name).asString());
            if (!raw.isArray()) {
                throw new IllegalArgumentException("战斗动作引用不是列表：" + name);
            }
            var result = new ArrayList<Integer>();
            for (var id : raw) {
                if (!id.isIntegralNumber() || !id.canConvertToInt() || id.asInt() <= 0) {
                    throw new IllegalArgumentException("战斗动作引用无效：" + name);
                }
                result.add(id.asInt());
            }
            return result;
        }
    }
}
