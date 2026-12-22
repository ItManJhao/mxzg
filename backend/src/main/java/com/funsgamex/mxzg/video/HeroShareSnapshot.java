/**
 * 由英雄分享事务在角色锁内采集只读镜像。只取本人所持实例与该英雄的穿戴，
 * 详情读取由分享服务使用已保存的快照，避免发送后换装、消耗英雄或规则更新改变历史。
 */
package com.funsgamex.mxzg.video;

import com.funsgamex.mxzg.hero.GodEquipmentRepository;
import com.funsgamex.mxzg.hero.GodEquipmentRules;
import com.funsgamex.mxzg.hero.HeroArtifactRepository;
import com.funsgamex.mxzg.hero.HeroEvolutionRules;
import com.funsgamex.mxzg.hero.HeroProfile;
import com.funsgamex.mxzg.hero.HeroRepository;
import com.funsgamex.mxzg.hero.HeroSkillPanelRules;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
public class HeroShareSnapshot {
    /** Hero 已含基础成长、面板、普通装备及附魂、宝石、进化和天赋。其余字段只补名册外的详情。 */
    public record Frozen(HeroProfile hero, List<HeroEvolutionRules.Skill> skills,
                         List<GodEquipmentRepository.Item> godEquipment, List<HeroArtifactRepository.Item> artifacts,
                         List<HeroArtifactRepository.ActivatedSlot> artifactSlots,
                         List<GodEquipmentRules.Attribute> attributes) {}

    private final HeroRepository heroes;
    private final HeroSkillPanelRules skills;
    private final HeroEvolutionRules evolution;
    private final GodEquipmentRepository godEquipment;
    private final HeroArtifactRepository artifacts;

    HeroShareSnapshot(HeroRepository heroes, HeroSkillPanelRules skills, HeroEvolutionRules evolution,
                      GodEquipmentRepository godEquipment, HeroArtifactRepository artifacts) {
        this.heroes = heroes;
        this.skills = skills;
        this.evolution = evolution;
        this.godEquipment = godEquipment;
        this.artifacts = artifacts;
    }

    /** 按名册同源面板冻结未折算属性。保留卸下圣器后仍开启的槽位，不泄露其他英雄或背包物品。 */
    public Frozen freeze(String roleId, String heroId) {
        // 数据库排序规则可能忽略大小写，实例键必须和名册精确一致才能关联同一份穿戴。
        var hero = heroes.find(roleId, heroId).filter(found -> found.id().equals(heroId))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT, "HERO_NOT_FOUND"));
        var attributes = hero.panelStats().rawAttributes().entrySet().stream()
                .sorted(Map.Entry.comparingByKey())
                .map(entry -> new GodEquipmentRules.Attribute(entry.getKey(), entry.getValue())).toList();
        return new Frozen(hero, effectiveSkills(hero),
                List.copyOf(godEquipment.equipped(roleId).getOrDefault(heroId, List.of())),
                List.copyOf(artifacts.equipped(roleId).getOrDefault(heroId, List.of())),
                artifacts.activated(roleId).stream().filter(slot -> heroId.equals(slot.heroId())).toList(),
                attributes);
    }

    /** 沿用战斗入场的选技顺序，进化覆盖后追加神装、圣器与天赋授予的技能，普攻保留真实零级。 */
    private List<HeroEvolutionRules.Skill> effectiveSkills(HeroProfile hero) {
        var base = skills.select(hero.templateId(), hero.star(), hero.stage());
        var evolved = evolution.resolve(hero.templateId(), hero.evolution().type(), hero.evolution().level());
        var selected = new ArrayList<>(evolution.applySkills(base, evolved));
        selected.addAll(hero.loadoutSkills());
        return List.copyOf(selected);
    }
}
