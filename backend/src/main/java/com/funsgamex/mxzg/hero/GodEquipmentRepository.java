/**
 * 神装独立实例及穿戴状态的数据库入口。
 * 变更只能从持有当前角色锁的事务调用。快照属性由原表和已持久化的词条计算。
 */
package com.funsgamex.mxzg.hero;

import com.fasterxml.jackson.annotation.JsonSetter;
import com.fasterxml.jackson.annotation.Nulls;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.random.RandomGenerator;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class GodEquipmentRepository {
    /** 词条按位置排序，锁定只保留类型，不影响贡献值。 */
    public record Modifier(int type, int level, @JsonSetter(nulls = Nulls.AS_EMPTY) boolean locked) {
        public Modifier(int type, int level) {
            this(type, level, false);
        }
    }

    /** 私有库存含唯一一组待保存词条，attributes 始终仅汇总已生效属性。 */
    public record Item(String instanceId, int templateId, int slot, String heroId, List<Modifier> modifiers,
                       List<GodEquipmentRules.Attribute> attributes, int star, int quality,
                       @JsonSetter(nulls = Nulls.AS_EMPTY) int washNum,
                       @JsonSetter(nulls = Nulls.AS_EMPTY) int candidateRevision, List<Modifier> washModifiers) {
        /** V110 铁匠铺回执缺少洗炼字段，原始类型显式补零值，旧件无候选。 */
        public Item {
            modifiers = List.copyOf(modifiers);
            washModifiers = washModifiers == null ? List.of() : List.copyOf(washModifiers);
        }

        /** 初次创建及升星结果从零开始计次。 */
        public Item(String instanceId, int templateId, int slot, String heroId, List<Modifier> modifiers,
                    List<GodEquipmentRules.Attribute> attributes, int star, int quality) {
            this(instanceId, templateId, slot, heroId, modifiers, attributes, star, quality, 0, 0, List.of());
        }
    }

    /** 一次 SQL 查询聚合的原始行，相同实例共用词条容器。 */
    private record Entry(String instanceId, int templateId, int slot, String heroId, List<Modifier> modifiers,
                         int washNum, int candidateRevision, List<Modifier> washModifiers) {}

    /** 角色和装备关系均从同一持久库读取。 */
    private final JdbcTemplate jdbc;
    /** 实例属性和值来自同源配置，数据库只储存持久身份与词条。 */
    private final GodEquipmentRules rules;

    /** 使用共享连接和真实装备规则。 */
    public GodEquipmentRepository(JdbcTemplate jdbc, GodEquipmentRules rules) {
        this.jdbc = jdbc;
        this.rules = rules;
    }

    /** 返回本角色全部实例含穿戴状态，按实例和属性槽稳定读取。 */
    public List<Item> list(String roleId) {
        return readItems("e.role_id=?", roleId);
    }

    /** 在角色锁内只查本角色持有的指定实例，缺件由业务整批拒绝。 */
    List<Item> ownedItems(String roleId, List<String> ids) {
        return readItems("e.role_id=? AND e.id IN (" + placeholders(ids) + ")", arguments(roleId, ids));
    }

    private static String placeholders(List<String> ids) {
        return String.join(",", Collections.nCopies(ids.size(), "?"));
    }

    private static Object[] arguments(String roleId, List<String> ids) {
        var args = new ArrayList<String>(ids.size() + 1);
        args.add(roleId);
        args.addAll(ids);
        return args.toArray();
    }

    /** 使用相同投影读取快照和候选材料，可选条件由仓储内固定 SQL 提供。 */
    private List<Item> readItems(String filter, Object... args) {
        String query = """
                SELECT e.id,e.template_id,e.slot,e.hero_id,e.wash_num,e.candidate_revision,
                       m.position,m.attribute_type,m.attribute_level,m.locked,
                       c.modifier_type,c.modifier_level,c.locked AS candidate_locked
                FROM game_god_equipment e
                LEFT JOIN game_god_equipment_modifier m ON m.equipment_id=e.id
                LEFT JOIN game_god_equipment_wash_candidate c ON c.instance_id=e.id AND c.position=m.position
                WHERE %s ORDER BY e.id,m.position
                """.formatted(filter);
        var entries = jdbc.query(query, rows -> {
            var items = new LinkedHashMap<String, Entry>();
            while (rows.next()) {
                String id = rows.getString("id");
                var entry = items.get(id);
                if (entry == null) {
                    entry = new Entry(id, rows.getInt("template_id"), rows.getInt("slot"),
                            rows.getString("hero_id"), new ArrayList<>(), rows.getInt("wash_num"),
                            rows.getInt("candidate_revision"), new ArrayList<>());
                    items.put(id, entry);
                }
                int position = rows.getInt("position");
                if (!rows.wasNull()) {
                    if (position != entry.modifiers().size() + 1) {
                        throw new IllegalStateException("神装持久词条位置不连续：" + entry.instanceId());
                    }
                    entry.modifiers().add(new Modifier(rows.getInt("attribute_type"), rows.getInt("attribute_level"),
                            rows.getBoolean("locked")));
                    int candidateType = rows.getInt("modifier_type");
                    if (!rows.wasNull()) {
                        entry.washModifiers().add(new Modifier(candidateType, rows.getInt("modifier_level"),
                                rows.getBoolean("candidate_locked")));
                    }
                }
            }
            return List.copyOf(items.values());
        }, args);
        return entries.stream().map(this::project).toList();
    }

    /** 名册、战斗与冻结分享只取实际穿戴的生效词条，不带私有锁状态、洗次或候选。 */
    public Map<String, List<Item>> equipped(String roleId) {
        return readItems("e.role_id=? AND e.hero_id IS NOT NULL", roleId).stream()
                .map(item -> new Item(item.instanceId(), item.templateId(), item.slot(), item.heroId(),
                        item.modifiers().stream().map(value -> new Modifier(value.type(), value.level())).toList(),
                        item.attributes(), item.star(), item.quality()))
                .collect(Collectors.groupingBy(Item::heroId));
    }

    /** 将一个未绑定的神装按服务端规则入库，调用者负责版本及事务。 */
    public String create(String roleId, GodEquipmentRules.Definition definition, List<Modifier> modifiers) {
        return createItem(roleId, definition, modifiers).instanceId();
    }

    /** 创建实例并构造基于该模板与持久词条的权威结果，供升星回执冻结。 */
    Item createItem(String roleId, GodEquipmentRules.Definition definition, List<Modifier> modifiers) {
        var attributes = rules.itemAttributes(definition, modifiers);
        String id = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO game_god_equipment(id,role_id,template_id,slot) VALUES (?,?,?,?)",
                id, roleId, definition.templateId(), definition.slot());
        for (int index = 0; index < modifiers.size(); index++) {
            var modifier = modifiers.get(index);
            jdbc.update("""
                    INSERT INTO game_god_equipment_modifier(equipment_id,position,attribute_type,attribute_level,locked)
                    VALUES (?,?,?,?,?)
                    """, id, index + 1, modifier.type(), modifier.level(), modifier.locked());
        }
        return new Item(id, definition.templateId(), definition.slot(), null, List.copyOf(modifiers), attributes,
                definition.star(), definition.quality());
    }

    /** 固定神装奖励只接受能还原部位和词条的正式模板。 */
    public boolean supportsTemplate(int itemId) {
        return rules.find(itemId) != null;
    }

    /** 仅 910200 抽取模板，固定神装只随机词条。调用者持角色锁并登记资产版本。 */
    public int grantDrop(String roleId, int itemId, RandomGenerator random) {
        var definition = itemId == GodEquipmentRules.RANDOM_EQUIPMENT_ITEM_ID
                ? rules.randomEquipmentDrop(random) : rules.require(itemId);
        create(roleId, definition, rules.rollModifiers(definition, random));
        return definition.templateId();
    }

    /** 扣费后只更新当前锁标记，并在原事务内整组覆盖候选，旧属性继续生效。 */
    void wash(String roleId, Item item, List<Modifier> candidates) {
        int updated = jdbc.update("""
                UPDATE game_god_equipment SET wash_num=wash_num+1,candidate_revision=candidate_revision+1
                WHERE role_id=? AND id=? AND candidate_revision=?
                """, roleId, item.instanceId(), item.candidateRevision());
        if (updated != 1) {
            throw new IllegalStateException("神装洗炼版本已变化");
        }
        jdbc.update("DELETE FROM game_god_equipment_wash_candidate WHERE instance_id=?", item.instanceId());
        for (int i = 0; i < candidates.size(); i++) {
            var value = candidates.get(i);
            jdbc.update("UPDATE game_god_equipment_modifier SET locked=? WHERE equipment_id=? AND position=?",
                    value.locked(), item.instanceId(), i + 1);
            jdbc.update("""
                    INSERT INTO game_god_equipment_wash_candidate(instance_id,position,modifier_type,modifier_level,locked)
                    VALUES (?,?,?,?,?)
                    """, item.instanceId(), i + 1, value.type(), value.level(), value.locked());
        }
    }

    /** 持锁保存整组候选，不重置累计洗次与版本，防止迟到保存覆盖下一轮。 */
    void saveWash(Item item) {
        for (int i = 0; i < item.washModifiers().size(); i++) {
            var value = item.washModifiers().get(i);
            jdbc.update("""
                    UPDATE game_god_equipment_modifier SET attribute_type=?,attribute_level=?,locked=?
                    WHERE equipment_id=? AND position=?
                    """, value.type(), value.level(), value.locked(), item.instanceId(), i + 1);
        }
        if (jdbc.update("DELETE FROM game_god_equipment_wash_candidate WHERE instance_id=?",
                item.instanceId()) != item.washModifiers().size()) {
            throw new IllegalStateException("神装洗炼候选数量已变化");
        }
    }

    /** 升星与回收共用删除边界，候选随装备外键级联清理，少删任一件即整批回滚。 */
    void consumeUnworn(String roleId, List<String> ids) {
        String where = " WHERE role_id=? AND hero_id IS NULL AND id IN (" + placeholders(ids) + ")";
        Object[] args = arguments(roleId, ids);
        jdbc.update("DELETE FROM game_god_equipment_modifier WHERE equipment_id IN (SELECT id FROM game_god_equipment"
                + where + ")", args);
        if (jdbc.update("DELETE FROM game_god_equipment" + where, args) != ids.size()) {
            throw new IllegalStateException("神装持有或穿戴状态已变化");
        }
    }

    /** 同一角色锁事务中将背包已有实例装入指定英雄。 */
    public void wear(String roleId, String instanceId, String heroId) {
        if (jdbc.update("UPDATE game_god_equipment SET hero_id=? WHERE role_id=? AND id=? AND hero_id IS NULL",
                heroId, roleId, instanceId) != 1) {
            throw new IllegalStateException("神装背包状态已变化");
        }
    }

    /** 清除当前实例的原穿戴关系，装备与随机词条保留。 */
    public void remove(String roleId, String instanceId, String heroId) {
        if (jdbc.update("UPDATE game_god_equipment SET hero_id=NULL WHERE role_id=? AND id=? AND hero_id=?",
                roleId, instanceId, heroId) != 1) {
            throw new IllegalStateException("神装穿戴关联已变化");
        }
    }

    /** 英雄被合法消耗前返还其所有神装，仍由原角色持有。 */
    public void releaseHero(String roleId, String heroId) {
        jdbc.update("UPDATE game_god_equipment SET hero_id=NULL WHERE role_id=? AND hero_id=?", roleId, heroId);
    }

    /** 服务端保留真实实例并校验部位与配置对应。 */
    private Item project(Entry entry) {
        var definition = rules.require(entry.templateId());
        if (entry.slot() != definition.slot()) {
            throw new IllegalStateException("神装实例部位与配置不符：" + entry.instanceId());
        }
        if (!entry.washModifiers().isEmpty() && entry.washModifiers().size() != entry.modifiers().size()) {
            throw new IllegalStateException("神装候选词条不完整：" + entry.instanceId());
        }
        return new Item(entry.instanceId(), entry.templateId(), entry.slot(), entry.heroId(),
                entry.modifiers(), rules.itemAttributes(definition, entry.modifiers()), definition.star(),
                definition.quality(), entry.washNum(), entry.candidateRevision(), entry.washModifiers());
    }
}
