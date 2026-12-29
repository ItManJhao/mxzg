/** 持久英雄只读投影。面板合入生效的穿戴、神位、科技、女神、星盘、天赋、觉醒与有效皮肤属性，未折算属性和套装技能供战斗使用。 */
package com.funsgamex.mxzg.hero;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.funsgamex.mxzg.talent.HeroTalentState;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public record HeroProfile(String id, int templateId, int level, int star, boolean locked, boolean deployed,
                          int stage, HeroGrowthRules.Stats baseStats, HeroEquipmentRepository.State equipment,
                          HeroPanelRules.State panelStats, HeroEvolutionRules.State evolution, Gems gems,
                          HeroTalentState talents, Awaken awaken,
                          @JsonInclude(JsonInclude.Include.NON_NULL) Integer fashionId,
                          @JsonInclude(JsonInclude.Include.NON_NULL) Resonance resonance,
                          @JsonIgnore Map<Integer, Long> growthAttributes,
                          @JsonIgnore List<HeroEvolutionRules.Skill> loadoutSkills) {
    /** 只有共鸣槽员携带真实培养值。对外 level 和 stage 始终是当次生效值。 */
    public record Resonance(int rawLevel, int rawStage) {}

    public int rawLevel() {
        return resonance == null ? level : resonance.rawLevel();
    }

    public int rawStage() {
        return resonance == null ? stage : resonance.rawStage();
    }

    public boolean inMagicCubeSlot() {
        return resonance != null;
    }

    /** 仅从未装配的原始行派生，在面板、技能、成长率折算之前更换基础属性。 */
    HeroProfile resonate(int anchorLevel, int anchorStage, HeroGrowthRules growth) {
        int effectiveLevel = Math.max(level, anchorLevel);
        int effectiveStage = Math.max(stage, Math.min(anchorStage, star));
        return new HeroProfile(id, templateId, effectiveLevel, star, locked, deployed, effectiveStage,
                growth.stats(templateId, star, effectiveLevel, effectiveStage), equipment, panelStats,
                evolution, gems, talents, awaken, fashionId, new Resonance(level, stage), growthAttributes, loadoutSkills);
    }

    /** 下标按配置原序，未选时整个 awaken 缺失。 */
    public record Awaken(int baseIndex, List<Integer> specialIndices) {
        public Awaken {
            specialIndices = List.copyOf(specialIndices);
        }
    }

    /** 唯一角色快照中的已镶嵌槽；空集合表示尚未镶嵌。 */
    public record Gems(List<HeroJewelRepository.Item> items) {}

    /** 旧冻结镜像已含结算所需的总属性与技能，不回查实时天赋槽。 */
    public HeroProfile(String id, int templateId, int level, int star, boolean locked, boolean deployed,
                       int stage, HeroGrowthRules.Stats baseStats, HeroEquipmentRepository.State equipment,
                       HeroPanelRules.State panelStats, HeroEvolutionRules.State evolution, Gems gems,
                       Map<Integer, Long> growthAttributes, List<HeroEvolutionRules.Skill> loadoutSkills) {
        this(id, templateId, level, star, locked, deployed, stage, baseStats, equipment, panelStats, evolution,
                gems, null, null, null, null, growthAttributes, loadoutSkills);
    }

    /** 保留领域调用方式；持久读取时才补齐装备和进化，null不冒充未进化。 */
    public HeroProfile(String id, int templateId, int level, int star, boolean locked, boolean deployed,
                       int stage, HeroGrowthRules.Stats baseStats) {
        this(id, templateId, level, star, locked, deployed, stage, baseStats, null, null, null, null, Map.of(), List.of());
    }

    /** 冻结快照只存一个 120 合计。把分源取整差额保存在四维中，重建时无需回查实时星盘。 */
    private void mergeAstrolabe(Map<Integer, Long> bonuses, Map<Integer, Long> astrolabe) {
        long previous = bonuses.getOrDefault(120, 0L);
        long growth = astrolabe.getOrDefault(120, 0L);
        astrolabe.forEach((type, amount) -> bonuses.merge(type, amount, Math::addExact));
        if (previous != 0 && growth != 0) {
            HeroPanelRules.addGrowth(bonuses, baseStats, previous);
            HeroPanelRules.addGrowth(bonuses, baseStats, growth);
            HeroPanelRules.addGrowth(bonuses, baseStats, -bonuses.get(120));
        }
    }

    /** 按相同属性编号合并穿戴与角色加成，个人评分与开战读取同一份未折算结果。 */
    public HeroProfile withLoadout(HeroEquipmentRepository.State value, Gems gemSlots, Map<Integer, Long> attributes,
                                  Map<Integer, Long> shrineAttributes, Map<Integer, Long> technologyAttributes,
                                  Map<Integer, Long> goddessAttributes, Map<Integer, Long> astrolabeAttributes,
                                  Map<Integer, Long> fashionAttributes, Integer equippedFashion,
                                  HeroPanelRules rules, HeroSkillPanelRules skillRules,
                                  HeroEvolutionRules evolutionRules, List<HeroEvolutionRules.Skill> loadoutSkills) {
        var bonuses = new HashMap<>(attributes);
        shrineAttributes.forEach((type, amount) -> bonuses.merge(type, amount, Math::addExact));
        technologyAttributes.forEach((type, amount) -> bonuses.merge(type, amount, Math::addExact));
        goddessAttributes.forEach((type, amount) -> bonuses.merge(type, amount, Math::addExact));
        mergeAstrolabe(bonuses, astrolabeAttributes);
        fashionAttributes.forEach((type, amount) -> bonuses.merge(type, amount, Math::addExact));
        var definition = evolutionRules.resolve(templateId, evolution.type(), evolution.level());
        var panel = rules.calculate(baseStats, value, add -> {
            skillRules.contribute(templateId, star, stage, add);
            definition.attributes().forEach(add);
            bonuses.forEach(add);
        });
        var included = new java.util.ArrayList<>(panel.includedSources());
        included.add("evolution");
        included.add("jewels");
        included.add("god_equipment");
        included.add("artifacts");
        if (awaken != null) {
            included.add("awakening");
        }
        if (!shrineAttributes.isEmpty()) {
            included.add("rainbow");
        }
        if (!technologyAttributes.isEmpty()) {
            included.add("guild_technology");
        }
        if (!goddessAttributes.isEmpty()) {
            included.add("goddess");
        }
        if (!astrolabeAttributes.isEmpty()) {
            included.add("astrolabe");
        }
        if (!fashionAttributes.isEmpty()) {
            included.add("fashion");
        }
        panel = new HeroPanelRules.State(panel.values(), List.copyOf(included), panel.pendingSources(),
                panel.complete(), panel.power(), panel.rawAttributes());
        return new HeroProfile(id, templateId, level, star, locked, deployed, stage, baseStats, value, panel,
                evolution, gemSlots, talents, awaken, equippedFashion, resonance, Map.copyOf(bonuses), List.copyOf(loadoutSkills));
    }
}
