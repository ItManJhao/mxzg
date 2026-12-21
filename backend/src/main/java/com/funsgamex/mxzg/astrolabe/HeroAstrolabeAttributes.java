/**
 * 为英雄名册及详情批量读取一次本角色的星盘属性。已抽元素立即生效，已开盘的节点和技能按配置叠加。
 * 只合并未折算的属性值，基础四维成长、百分比和战力由英雄公共规则计算。
 */
package com.funsgamex.mxzg.astrolabe;

import com.funsgamex.mxzg.astrolabe.HeroAstrolabeRules.Attribute;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class HeroAstrolabeAttributes {
    private final JdbcTemplate jdbc;
    private final HeroAstrolabeRules rules;

    HeroAstrolabeAttributes(JdbcTemplate jdbc, HeroAstrolabeRules rules) {
        this.jdbc = jdbc;
        this.rules = rules;
    }

    /** 单条查询读取同一时刻的元素与节点，避免名册中逐英雄查询或把未开盘的元素加成漏掉。 */
    public Map<Integer, Map<Integer, Long>> current(String roleId) {
        var byElement = new HashMap<Integer, Map<Integer, Long>>();
        jdbc.query("""
                SELECT element, 0 AS node_index, 0 AS skill_id
                FROM game_hero_astrolabe_element WHERE role_id=?
                UNION ALL
                SELECT 0, n.node_index, n.skill_id FROM game_hero_astrolabe_node n
                JOIN game_hero_astrolabe a ON a.role_id=n.role_id
                WHERE n.role_id=? AND a.active=TRUE
                """, row -> {
            int element = row.getInt("element");
            if (element != 0) {
                contribute(byElement, rules.element(element));
                return;
            }
            var node = rules.node(row.getInt("node_index"));
            int skill = row.getInt("skill_id");
            if (node.skillIds().isEmpty() ? skill != 0 : !node.skillIds().contains(skill)) {
                throw new IllegalStateException("星盘节点与已选技能不匹配：" + node.nodeIndex());
            }
            contribute(byElement, node.attributes());
            if (skill != 0) {
                contribute(byElement, rules.skill(skill));
            }
        }, roleId, roleId);
        byElement.replaceAll((element, values) -> Map.copyOf(values));
        return Map.copyOf(byElement);
    }

    /** 元素 0 的全体属性与本系合并。同系多个 120 先加总，交给面板和战斗各自一次截断。 */
    private static void contribute(Map<Integer, Map<Integer, Long>> byElement, List<Attribute> attributes) {
        for (var attr : attributes) {
            for (int element = 1; element <= HeroAstrolabeRules.ELEMENT_COUNT; element++) {
                if (attr.element() == 0 || attr.element() == element) {
                    byElement.computeIfAbsent(element, key -> new HashMap<>())
                            .merge(attr.type(), attr.value(), Math::addExact);
                }
            }
        }
    }
}
