/**
 * 按角色读取持久英雄、图鉴和历史获得进度。
 * 名册和详情共用穿戴、神位、科技、女神、星盘及当前有效的皮肤属性，VIP 任务读取原发放记录和升星回执。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.astrolabe.HeroAstrolabeAttributes;
import com.funsgamex.mxzg.goddess.GoddessAttributes;
import com.funsgamex.mxzg.guild.GuildTechnologyAttributes;
import com.funsgamex.mxzg.magiccube.MagicCubeRepository;
import com.funsgamex.mxzg.magiccube.MagicCubeRules;
import com.funsgamex.mxzg.rainbow.RainbowAttributes;
import com.funsgamex.mxzg.talent.HeroTalentState;
import com.funsgamex.mxzg.time.GameClock;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Set;
import java.util.function.Function;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.BiConsumer;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class HeroRepository {
    /** 以角色曾经实际达到的最高星级解锁形象，英雄离开名册时保留进度。 */
    public record Illustration(int templateId, int maxStar) {}

    /** 已核对的旧基础成长规则，仅计算基础属性，不冒充装备等完整加成。 */
    private final HeroGrowthRules rules;
    /** 映射持久英雄的基础属性、锁定和阵容占用，穿戴和套装技能在批量读取后装配。 */
    private org.springframework.jdbc.core.RowMapper<HeroProfile> heroRows(String roleId, String heroId) {
        var talents = new HashMap<String, List<HeroTalentState.Slot>>();
        String sql = "SELECT hero_id, slot, skill_type, level FROM game_hero_talent WHERE role_id=?";
        Object[] args = heroId == null ? new Object[]{roleId} : new Object[]{roleId, heroId};
        if (heroId != null) {
            sql += " AND hero_id=?";
        }
        jdbc.query(sql + " ORDER BY hero_id, slot", row -> {
            talents.computeIfAbsent(row.getString(1), key -> new ArrayList<>())
                    .add(new HeroTalentState.Slot(row.getInt(2), row.getInt(3), row.getInt(4)));
        }, args);
        var selections = HeroAwakenRepository.selections(jdbc, roleId, heroId);
        return (row, index) -> {
            var id = row.getString("id");
            return map(row, new HeroTalentState(talents.getOrDefault(id, List.of())), selections.get(id));
        };
    }

    private HeroProfile map(java.sql.ResultSet row, HeroTalentState talents,
                            HeroProfile.Awaken awaken) throws java.sql.SQLException {
        int templateId = row.getInt("template_id");
        int level = row.getInt("hero_level");
        int star = row.getInt("star");
        int stage = row.getInt("stage");
        return new HeroProfile(row.getString("id"), templateId, level, star, row.getBoolean("is_locked"),
                row.getBoolean("deployed"), stage, rules.stats(templateId, star, level, stage),
                null, null, readEvolution(row), null, talents, awaken, row.getInt("fashion_id"), null, Map.of(), List.of());
    }
    /** 从持久字段解析精确进化配置；不推断、不默认吞掉非法状态。 */
    private HeroEvolutionRules.State readEvolution(java.sql.ResultSet row) throws java.sql.SQLException {
        int type=row.getInt("evolve_type"),level=row.getInt("evolve_level");
        var definition=evolutionRules.resolve(row.getInt("template_id"),type,level);
        return new HeroEvolutionRules.State(type,level,definition.skill());
    }
    /** 与面板共用的服务端进化配置校验器。 */
    private final HeroEvolutionRules evolutionRules;
    /** 容器注入的数据库入口，按角色读写名册相关记录。 */
    private final JdbcTemplate jdbc;
    /** 快照共用的本角色持久装备读取入口。 */
    private final HeroEquipmentRepository equipment;
    /** 面板属性在同一快照读取时计算，不另存过期数值。 */
    private final HeroPanelRules panelRules;
    /** 技能面板贡献在服务器统一计算，客户端不重复叠加。 */
    private final HeroSkillPanelRules skillRules;
    /** 当前角色全部已镶嵌宝石的批量读取入口。 */
    private final HeroJewelRepository jewels;
    /** 单枚宝石与全部三槽套装共用的权威规则。 */
    private final HeroJewelRules jewelRules;
    /** 当前角色已穿戴神装的批量读取入口。 */
    private final GodEquipmentRepository godEquipment;
    /** 神装基础、随机属性和套装查询共用规则。 */
    private final GodEquipmentRules godEquipmentRules;
    /** 同一角色持久圣器及穿戴关系。 */
    private final HeroArtifactRepository artifacts;
    /** 圣器基础、特殊和套装属性的真实配置。 */
    private final HeroArtifactRules artifactRules;
    /** 读取角色当前有效神位属性，在同一批名册只读取一次。 */
    private final RainbowAttributes rainbowAttributes;
    /** 在同一批名册中一次读取角色当前生效的各职业科技。 */
    private final GuildTechnologyAttributes guildTechnologyAttributes;
    /** 同一批名册共用角色的女神养成和默认被动。 */
    private final GoddessAttributes goddessAttributes;
    /** 星盘以战斗模板元素为准，与科技所用的职业独立。 */
    private final HeroAstrolabeAttributes astrolabeAttributes;
    private final HeroBattleElementRules elements;
    /** 一次名册查询只读一个时点的皮肤集合，面板和冻结战斗共用结果。 */
    private final HeroFashionRepository fashions;
    private final HeroFashionRules fashionRules;
    private final GameClock clock;
    private final MagicCubeRepository cubes;
    private final MagicCubeRules cubeRules;

    /** 注入持久名册和属性来源，列表与详情共用同一属性构造。 */
    public HeroRepository(JdbcTemplate jdbc, HeroGrowthRules rules, HeroEquipmentRepository equipment,
                          HeroPanelRules panelRules, HeroSkillPanelRules skillRules, HeroEvolutionRules evolutionRules,
                          HeroJewelRepository jewels, HeroJewelRules jewelRules,
                          GodEquipmentRepository godEquipment, GodEquipmentRules godEquipmentRules,
                          HeroArtifactRepository artifacts, HeroArtifactRules artifactRules,
                          RainbowAttributes rainbowAttributes, GuildTechnologyAttributes guildTechnologyAttributes,
                          GoddessAttributes goddessAttributes, HeroAstrolabeAttributes astrolabeAttributes,
                          HeroBattleElementRules elements, HeroFashionRepository fashions,
                          HeroFashionRules fashionRules, GameClock clock,
                          MagicCubeRepository cubes, MagicCubeRules cubeRules) {
        this.cubes = cubes;
        this.cubeRules = cubeRules;
        this.jdbc = jdbc;
        this.rules = rules;
        this.equipment = equipment;
        this.panelRules = panelRules;
        this.skillRules = skillRules;
        this.evolutionRules = evolutionRules;
        this.jewels = jewels;
        this.jewelRules = jewelRules;
        this.godEquipment = godEquipment;
        this.godEquipmentRules = godEquipmentRules;
        this.artifacts = artifacts;
        this.artifactRules = artifactRules;
        this.rainbowAttributes = rainbowAttributes;
        this.guildTechnologyAttributes = guildTechnologyAttributes;
        this.goddessAttributes = goddessAttributes;
        this.astrolabeAttributes = astrolabeAttributes;
        this.elements = elements;
        this.fashions = fashions;
        this.fashionRules = fashionRules;
        this.clock = clock;
    }

    /** 批量读取本角色全部实例和生效角色属性，界面排序由旧版展示规则决定。 */
    public List<HeroProfile> list(String roleId) {
        return list(roleId, clock.epochSeconds());
    }

    /** 快照与到期处理共用锁内取到的同一秒，避免组装过程中跨秒而拆开头像与名册。 */
    public List<HeroProfile> list(String roleId, long now) {
        return roster(roleId, now, Set.copyOf(cubes.members(roleId)), false).heroes();
    }

    /** 供奉顺序只取未共鸣的面板分。名册不足时仍展示已入榜者，参照等级与阶段均为零。 */
    public record Roster(List<HeroProfile> heroes, List<String> guardians, int anchorLevel, int anchorStage) {}

    /** 魔方状态和操作校验使用同一个名册视图。 */
    public Roster roster(String roleId, long now) {
        return roster(roleId, now, Set.copyOf(cubes.members(roleId)), true);
    }

    /** 批量装配真实面板后一次选榜，仅对有效槽员再装配共鸣面板。无槽的常规名册免排序。 */
    private Roster roster(String roleId, long now, Set<String> members, boolean needRank) {
        var equipped = equipment.equipped(roleId);
        var gems = jewels.byRole(roleId);
        var divine = godEquipment.equipped(roleId);
        var reiki = artifacts.equipped(roleId);
        var shrine = rainbowAttributes.current(roleId);
        var technology = guildTechnologyAttributes.current(roleId);
        var goddess = goddessAttributes.defaultAttributes(roleId);
        var astrolabe = astrolabeAttributes.current(roleId);
        var active = fashions.active(roleId, now);
        var base = jdbc.query("""
                SELECT h.*, EXISTS (SELECT 1 FROM game_lineup_slot s WHERE s.role_id=h.role_id AND s.hero_id=h.id) AS deployed
                FROM game_hero h WHERE h.role_id=? ORDER BY id
                """, heroRows(roleId, null), roleId);
        Function<HeroProfile, HeroProfile> load = hero -> {
            var worn = reiki.getOrDefault(hero.id(), List.of());
            // 共鸣才达到穿戴条件的圣器不参与供奉榜。降级清退前读面板也不能计入失效加成。
            if (members.contains(hero.id()) && !worn.isEmpty()) {
                worn = worn.stream().filter(item -> artifactRules.eligible(hero, item.slot())).toList();
            }
            return withLoadout(hero, equipped.get(hero.id()), gems.getOrDefault(hero.id(), List.of()),
                    divine.getOrDefault(hero.id(), List.of()), worn, shrine, technology, goddess, astrolabe, active);
        };
        var raw = base.stream().map(load).toList();
        if (members.isEmpty() && !needRank) {
            return new Roster(raw, List.of(), 0, 0);
        }
        var top = raw.stream().sorted(Comparator.comparingInt(HeroProfile::rawLevel).reversed()
                .thenComparing(Comparator.comparingInt((HeroProfile hero) -> hero.panelStats().power()).reversed())
                .thenComparing(HeroProfile::id)).limit(cubeRules.guardianCount()).toList();
        var ids = top.stream().map(HeroProfile::id).toList();
        if (top.size() < cubeRules.guardianCount()) {
            return new Roster(raw, ids, 0, 0);
        }
        var anchor = top.getLast();
        var result = new ArrayList<>(raw);
        for (int i = 0; i < base.size(); i++) {
            var hero = base.get(i);
            if (members.contains(hero.id()) && !ids.contains(hero.id())) {
                result.set(i, load.apply(hero.resonate(anchor.level(), anchor.stage(), rules)));
            }
        }
        return new Roster(List.copyOf(result), ids, anchor.level(), anchor.stage());
    }

    /** 以角色和英雄实例限定详情查询，与名册共用相同的生效属性构造。 */
    public Optional<HeroProfile> find(String roleId, String heroId) {
        if (cubes.members(roleId).contains(heroId)) {
            return list(roleId).stream().filter(hero -> hero.id().equals(heroId)).findFirst();
        }
        return jdbc.query("SELECT h.*, EXISTS (SELECT 1 FROM game_lineup_slot s WHERE s.role_id=h.role_id AND s.hero_id=h.id) AS deployed FROM game_hero h WHERE h.role_id = ? AND h.id = ?", heroRows(roleId, heroId), roleId, heroId)
            .stream().filter(hero -> hero.id().equals(heroId)).findFirst()
            .map(hero -> withLoadout(hero, equipment.equipped(roleId).get(heroId),
                    List.copyOf(jewels.forHero(roleId, heroId)),
                    godEquipment.equipped(roleId).getOrDefault(heroId, List.of()),
                    artifacts.equipped(roleId).getOrDefault(heroId, List.of()), rainbowAttributes.current(roleId),
                    guildTechnologyAttributes.current(roleId), goddessAttributes.defaultAttributes(roleId),
                    astrolabeAttributes.current(roleId), fashions.active(roleId, clock.epochSeconds())));
    }

    /** 按模板原职业匹配科技，按原元素匹配星盘，并将同次穿戴授予的套装技能交给战斗。 */
    private HeroProfile withLoadout(HeroProfile hero, HeroEquipmentRepository.State equipmentState,
                                   List<HeroJewelRepository.Item> gemSlots,
                                   List<GodEquipmentRepository.Item> divineSlots,
                                   List<HeroArtifactRepository.Item> artifactSlots,
                                   Map<Integer, Long> shrine,
                                   Map<Integer, Map<Integer, Long>> technologyByProfession,
                                   Map<Integer, Long> goddess,
                                   Map<Integer, Map<Integer, Long>> astrolabeByElement,
                                   List<HeroFashionRepository.Fashion> active) {
        var attributes = new HashMap<Integer, Long>();
        BiConsumer<Integer, Long> add = (type, value) -> attributes.merge(type, value, Math::addExact);
        jewelRules.addAttributes(gemSlots, add);
        HeroAwakenRules.contribute(hero, add);
        var loadoutSkills = new ArrayList<>(godEquipmentRules.contribute(divineSlots, add));
        loadoutSkills.addAll(artifactRules.contribute(artifactSlots, add));
        // 精灵实例尚未开放穿戴，已合成但未穿戴的精灵不能贡献技能。
        var talents = hero.talents().mergeSkills(List.of());
        loadoutSkills.addAll(skillRules.contributeTalents(talents, add));
        var ordinary = equipmentState == null ? new HeroEquipmentRepository.State(List.of()) : equipmentState;
        var technology = technologyByProfession.isEmpty() ? Map.<Integer, Long>of()
                : technologyByProfession.getOrDefault(skillRules.battleIdentity(hero.templateId()).job(), Map.of());
        var astrolabe = astrolabeByElement.isEmpty() ? Map.<Integer, Long>of()
                : astrolabeByElement.getOrDefault(elements.element(hero.templateId()), Map.of());
        // 属性按模板共享，每款只取当前等级整行。穿戴只决定该实例的历史外观。
        var fashionAttributes = new HashMap<Integer, Long>();
        Integer worn = null;
        for (var skin : active) {
            if (skin.templateId() == hero.templateId()) {
                fashionRules.attributes(skin.fashionId(), skin.level())
                        .forEach((key, amount) -> fashionAttributes.merge(key, amount.longValue(), Math::addExact));
                if (hero.fashionId() == skin.fashionId()) {
                    worn = skin.fashionId();
                }
            }
        }
        return hero.withLoadout(ordinary, new HeroProfile.Gems(gemSlots), attributes, shrine, technology, goddess, astrolabe,
                fashionAttributes, worn, panelRules, skillRules, evolutionRules, loadoutSkills);
    }

    /** 角色锁内按原模板和星级比较更新，换模时只清该实例的皮肤穿戴，保留原模板权益和装备。 */
    boolean replaceTemplate(String roleId, HeroProfile source, int targetTemplateId) {
        return jdbc.update("""
                UPDATE game_hero SET template_id=?, fashion_id=0
                WHERE role_id=? AND id=? AND template_id=? AND star=? AND is_locked=FALSE
                """, targetTemplateId, roleId, source.id(), source.templateId(), source.star()) == 1;
    }

    /** 读取本角色持久图鉴，供个人空间生成已解锁形象。 */
    public List<Illustration> illustrations(String roleId) {
        return jdbc.query("SELECT template_id,max_star FROM game_hero_illustration WHERE role_id=? ORDER BY template_id",
            (row, index) -> new Illustration(row.getInt("template_id"), row.getInt("max_star")), roleId);
    }

    /** 统计初始星级恰为五星的发放，以及升星恰好到五星的原回执。英雄离开名册后仍保留进度。 */
    public int countFiveStarAcquisitions(String roleId) {
        long count = jdbc.queryForObject("""
                SELECT COALESCE((SELECT SUM(quantity) FROM game_hero_five_star_grant WHERE role_id=?), 0)
                     + (SELECT COUNT(*) FROM game_hero_star_request WHERE role_id=? AND to_star=5)
                """, Long.class, roleId, roleId);
        return (int) Math.min(count, Integer.MAX_VALUE);
    }

    /** 同一发放事务中记录一个新建五星实例，将历史获得与名册消耗解耦。 */
    void recordFiveStarGrant(String roleId, String instanceId) {
        jdbc.update("INSERT INTO game_hero_five_star_grant(role_id,acquisition_key,quantity) VALUES (?,?,1)",
                roleId, instanceId);
    }

    /** 调用者持有角色锁并已保存真实英雄实例，图鉴只提高该模板的历史最高星级。 */
    public void recordIllustration(String roleId, int templateId, int star) {
        Integer previous = jdbc.query("SELECT max_star FROM game_hero_illustration WHERE role_id=? AND template_id=?",
            row -> row.next() ? row.getInt("max_star") : null, roleId, templateId);
        if (previous == null) {
            jdbc.update("INSERT INTO game_hero_illustration(role_id,template_id,max_star) VALUES (?,?,?)",
                roleId, templateId, star);
        } else if (star > previous) {
            jdbc.update("UPDATE game_hero_illustration SET max_star=? WHERE role_id=? AND template_id=?",
                star, roleId, templateId);
        }
    }
}
