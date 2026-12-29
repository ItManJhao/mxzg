/**
 * 配置化战场：按真实关卡敌方、成长和技能驱动主线、各类副本和竞技场到胜负。
 * 正式阵容/挂机入口不依赖固定三关；旧initial仅保留独立审计用途，不接玩家库、进度或奖励。
 */
package com.funsgamex.mxzg.hero;

import java.util.*;
import java.util.function.DoublePredicate;
import com.funsgamex.mxzg.campaign.MainChapterRules;
import com.funsgamex.mxzg.goddess.GoddessFashionRules;
import com.funsgamex.mxzg.goddess.GoddessService.BattleGoddess;
import com.funsgamex.mxzg.lineup.MainFormationRules;
import tools.jackson.databind.*;

public final class HeroBattleChapterScenario {
    /** 原英雄阵型的第九格，只有公会战已接入助战换位。 */
    public static final int RESERVE_POSITION = 9;
    /** 同源配置解析器，不从客户端提交数据创建敌方。 */
    private final ObjectMapper mapper;
    /** 真实英雄成长规则。 */
    private final HeroGrowthRules growth;
    /** 真实技能选择和事件规则。 */
    private final HeroSkillPanelRules skills;
    /** 星级防御系数。 */
    private final HeroBattleDefenseRules defense;
    /** 同源元素克制及战力共用的队伍光环。 */
    private final HeroBattleElementRules elements;
    /** 我方已选阵型1的站位属性；怪物不走玩家FormationReceivers。 */
    private final MainFormationRules formations;

    /** 同源星级/进化头像规则，只在本场输入构建时使用。 */
    private final HeroBattleAppearanceRules appearance;
    /** 完整关卡与敌方目录；配置可读不代替服务端新挑战范围或依赖预检。 */
    private final MainChapterRules chapters;

    /** 初始单位信息；faction为1攻方/2守方，id为本场身份。开战冻结头像和穿戴，旧快照无 fashionId，不补查实时权益。 */
    public record Unit(int id, int faction, int template, int level, int star, int stage, int position,
                       Map<Integer, Long> attributes, HeroBattleAttributeUtils.Opening opening,
                       List<HeroBattleSkillUtils.Skill> skills, Integer portraitIconId, Integer fashionId) {
        /** 保留已有不带皮肤的固定输入。 */
        public Unit(int id, int faction, int template, int level, int star, int stage, int position,
                    Map<Integer, Long> attributes, HeroBattleAttributeUtils.Opening opening,
                    List<HeroBattleSkillUtils.Skill> skills, Integer portraitIconId) {
            this(id, faction, template, level, star, stage, position, attributes, opening, skills, portraitIconId, null);
        }

        /** 固定审计/怪物输入没有进化，开战入口按历史星级补齐头像。 */
        public Unit(int id, int faction, int template, int level, int star, int stage, int position,
                    Map<Integer, Long> attributes, HeroBattleAttributeUtils.Opening opening,
                    List<HeroBattleSkillUtils.Skill> skills) {
            this(id, faction, template, level, star, stage, position, attributes, opening, skills, null);
        }
        /** 不允许测试结束后反写输入或技能计划。 */
        public Unit {
            attributes = Map.copyOf(attributes);
            skills = List.copyOf(skills);
        }
    }

    /** 其他关卡配置使用的原守军行，属性、装备和符文保留源表数组格式。 */
    public record ConfiguredEnemy(int configId, int position, int template, int level, int star,
                                  String modifiers, String equipment, String runes) {}

    /**
     * 一次永恒梦境战斗和需交给下一层的触发次数。
     * 外层按单位编号和效果配置编号保存已成功消耗的次数。
     */
    public record DreamlandResult(Result report, Map<Integer, Map<Integer, Integer>> effectUses) {}
    /** 庇护所双方的稳定效果计数各随自己的冻结单位保存，不能串给同位置的下一名英雄。 */
    public record ShelterResult(Result report, Map<Integer, Integer> heroUses, Map<Integer, Integer> bossUses) {}

    /** 入场生命策略。梦境继承攻方次数，庇护所继承两侧次数，试炼与公会战只继承生命。 */
    enum EntryHealth {
        FRESH, DREAMLAND, SHELTER, TRIAL, GUILD_WAR, RUINS;

        boolean carriesUses(int faction) {
            return this == SHELTER || this == DREAMLAND && faction == 1;
        }
    }
    /** 公会战结算的实际生命和额外生命比例；旧存档未保存的最大生命为 null，按冻结阵容恢复。 */
    public record ContinuedHealth(long hp, Long maxHp, long bonusRate) {
        /** 新存档的实际生命必须在已记录上限内，旧存档只有余血。 */
        public ContinuedHealth {
            if (hp < 0 || (maxHp == null ? bonusRate != 0 : maxHp <= 0 || hp > maxHp)) {
                throw new IllegalArgumentException("公会战续战生命数据无效");
            }
        }
    }

    /** 公会战从冻结女神和零能量开局；女神的能力不属于英雄单位。 */
    public record GoddessCombatant(BattleGoddess goddess, int energy) {
        /** 校验冻结资料，禁止从错误技能族或其他玩法续入能量。 */
        public GoddessCombatant {
            Objects.requireNonNull(goddess);
            int family = (goddess.type() - 10001) / 100;
            if (energy != 0 || family < 1 || family > 5 || goddess.type() != 10001 + family * 100
                    || goddess.skillId() != 200000001 + family * 10000 || goddess.level() < 1
                    || goddess.skillLevel() < 1 || goddess.skillLevel() > 15 || goddess.breakLevel() < 0
                    || goddess.skin() < 1 || goddess.skin() > 3 || goddess.attack() <= 0
                    || (goddess.fashionId() != null && !GoddessFashionRules.validAppearance(goddess.fashionId()))) {
                throw new IllegalArgumentException("女神冻结属性无效");
            }
        }
    }

    /** 战报保存女神独立来源、冻结资料和本场起止能量，按攻守阵营排列。 */
    public record GoddessParticipation(int unitId, int faction, BattleGoddess goddess, int initialEnergy,
                                       int finalEnergy) {}
    /** 试炼保留原守军匹配，记录当前引擎缺少的技能及原因。 */
    record TrialSkillGap(int skillId, int level, String reason) {}
    /** 一次出手结束后的完整单位生命，包含死亡单位，不按阵营合并。 */
    public record Turn(int round, int sourceId, long skillEnergy, Map<Integer, Long> hp) {
        /** 冻结本次出手生命，后续行动不能改写历史记录。 */
        public Turn {
            hp = Map.copyOf(hp);
        }
    }
    /** 一个回合开始或出手阶段；完整快照便于拒绝丢单位、未知单位和半帧记录。 */
    public record Frame(int round, int sourceId, Map<Integer, Long> before, Map<Integer, Long> after,
                        List<HeroBattleHealingExecutor.Damage> damages,
                        List<HeroBattleHealingExecutor.Trace> trace) {
        /** 冻结前后生命与本阶段事件，防止事务外修改。 */
        public Frame {
            before = Map.copyOf(before);
            after = Map.copyOf(after);
            damages = List.copyOf(damages);
            trace = List.copyOf(trace);
        }
    }
    /** 圣龙保留独立身份与入场快照，不占英雄坑位。 */
    public record DragonParticipation(int unitId, int faction, HeroBattleDragon dragon) {}

    /** 本场结果及单位最终生命；公会战额外输出可续战的生命上限、比例和独立女神记录。 */
    public record Result(String scenario, HeroBattleRoundUtils.Outcome outcome, int rounds, List<Unit> initial,
                         List<Turn> turns, List<HeroBattleHealingExecutor.Damage> damages, List<Frame> frames,
                         Map<Integer, Long> finalHp, List<HeroBattleHealingExecutor.Recovery> recoveries,
                         Map<Integer, ContinuedHealth> continuedHealth, List<GoddessParticipation> goddesses,
                         List<DragonParticipation> dragons) {
        /** 普通场只附加展示快照，严格隔离公会战的女神能量、技能和出手。 */
        Result withAppearance(BattleGoddess attacker, BattleGoddess defender) {
            if (attacker == null && defender == null) {
                return this;
            }
            var entries = new ArrayList<GoddessParticipation>(2);
            if (attacker != null) {
                entries.add(new GoddessParticipation(19, 1, attacker, 0, 0));
            }
            if (defender != null) {
                entries.add(new GoddessParticipation(20, 2, defender, 0, 0));
            }
            return new Result(scenario, outcome, rounds, initial, turns, damages, frames, finalHp, recoveries,
                    continuedHealth, entries, dragons);
        }

        /** 旧战报未登记圣龙。 */
        public Result(String scenario, HeroBattleRoundUtils.Outcome outcome, int rounds, List<Unit> initial,
                         List<Turn> turns, List<HeroBattleHealingExecutor.Damage> damages, List<Frame> frames,
                         Map<Integer, Long> finalHp, List<HeroBattleHealingExecutor.Recovery> recoveries,
                         Map<Integer, ContinuedHealth> continuedHealth, List<GoddessParticipation> goddesses) {
            this(scenario, outcome, rounds, initial, turns, damages, frames, finalHp, recoveries,
                    continuedHealth, goddesses, List.of());
        }

        /** 普通来源和只读校验样本没有公会战跨场状态。 */
        public Result(String scenario, HeroBattleRoundUtils.Outcome outcome, int rounds, List<Unit> initial,
                      List<Turn> turns, List<HeroBattleHealingExecutor.Damage> damages, List<Frame> frames,
                      Map<Integer, Long> finalHp, List<HeroBattleHealingExecutor.Recovery> recoveries) {
            this(scenario, outcome, rounds, initial, turns, damages, frames, finalHp, recoveries, Map.of(), List.of());
        }

        /** 冻结完整名册、伤害/治疗轨迹与最终逐单位生命，禁止结束后反写统计。 */
        public Result {
            initial = List.copyOf(initial);
            turns = List.copyOf(turns);
            damages = List.copyOf(damages);
            frames = List.copyOf(frames);
            finalHp = Map.copyOf(finalHp);
            recoveries = List.copyOf(recoveries);
            continuedHealth = Map.copyOf(continuedHealth);
            goddesses = List.copyOf(goddesses);
            dragons = dragons == null ? List.of() : List.copyOf(dragons);
        }
    }

    /** 注入现有规则；此验收器不注册业务接口。 */
    public HeroBattleChapterScenario(ObjectMapper mapper) {
        this.mapper = mapper;
        chapters = new MainChapterRules(mapper);
        growth = new HeroGrowthRules(mapper);
        appearance = new HeroBattleAppearanceRules(mapper);
        skills = new HeroSkillPanelRules(mapper);
        defense = new HeroBattleDefenseRules(mapper);
        elements = new HeroBattleElementRules(mapper);
        formations = new MainFormationRules(mapper);
    }

    /** 加载固定测试双方；配置变化超出验收范围时拒绝，不能继续假装原场景已覆盖。 */
    public List<Unit> initial() {
        return initial(1);
    }

    /** 只允许已核对的第一章前三关输入；第3关包含两个真实敌人，页面是否可播放另行验收。 */
    public List<Unit> initial(int mission) {
        if (mission < 1 || mission > 3) {
            throw new IllegalArgumentException("该主线关卡尚未接入");
        }
        var enemies = new ArrayList<JsonNode>();
        for (var row : rows("chapter")) {
            if (row.path("mode_id").asInt() == 1 && row.path("chapter_id").asInt() == 1
                && row.path("mission_id").asInt() == mission && row.path("hero_type").asInt() != 0) {
                enemies.add(row);
            }
        }
        int[] templates = mission == 3 ? new int[]{10101001, 10104004}
            : new int[]{mission == 1 ? 10101001 : 10505005};
        int[] stars = mission == 3 ? new int[]{1, 4} : new int[]{mission == 1 ? 1 : 5};
        if (enemies.size() != templates.length) {
            throw new IllegalStateException("选定关卡敌方数量变化，需重新核对依赖");
        }
        var result = new ArrayList<Unit>();
        result.add(unit(1, 0, null));
        for (int index = 0; index < enemies.size(); index++) {
            var enemy = enemies.get(index);
            if (enemy.path("hero_type").asInt() != templates[index]
                || enemy.path("hero_level").asInt() != (mission == 1 ? 1 : 2)
                || enemy.path("hero_star").asInt() != stars[index]
                || enemy.path("pos").asInt() != index + 2
                || !mapper.readTree(enemy.path("equipment").asString()).isEmpty()
                || !mapper.readTree(enemy.path("runes").asString()).isEmpty()) {
                throw new IllegalStateException("选定关卡内容变化，需扩展验收范围");
            }
            result.add(unit(index + 2, growth.npcStage(enemy.path("hero_level").asInt()), enemy));
        }
        for (var row : rows("battleroundaddition")) {
            if (row.path("battleType").asInt() == 1) {
                throw new IllegalStateException("主线出现回合加成，需接入后再验收");
            }
        }
        return applyElementHalo(result);
    }

    /**
     * 沿旧HeroBaseCommand入场光环：按阵营统计元素，按表顺序保留每类最后命中的档位。
     * 每类只加一次且作用于该阵营全部单位，叠加原始属性后重新折算入场面板。
     */
    private List<Unit> applyElementHalo(List<Unit> input) {
        var result = new ArrayList<Unit>();
        for (int faction : List.of(1, 2)) {
            var team = input.stream().filter(unit -> unit.faction() == faction).toList();
            var aura = elements.teamAura(team.stream().map(Unit::template).toList());
            for (var unit : team) {
                var attributes = HeroBattleElementRules.applyAura(unit.attributes(), aura);
                result.add(new Unit(unit.id(), unit.faction(), unit.template(), unit.level(), unit.star(),
                    unit.stage(), unit.position(), attributes, HeroBattleAttributeUtils.opening(attributes), unit.skills(), unit.portraitIconId(), unit.fashionId()));
            }
        }
        return List.copyOf(result);
    }

    /** 按旧基础成长→怪物初始修正→技能加成→玩家阵型顺序创建本场原始属性。 */
    private Unit unit(int id, int stage, JsonNode enemy) {
        return unit(id, stage, enemy, true);
    }

    /** 试炼只预览的守军也能冻结战力面板，技能仍需在真正进入战斗前检查。 */
    private Unit unit(int id, int stage, JsonNode enemy, boolean verifySkills) {
        int template = enemy == null ? 10101001 : enemy.path("hero_type").asInt();
        int star = enemy == null ? 1 : enemy.path("hero_star").asInt();
        int level = enemy == null ? 1 : enemy.path("hero_level").asInt();
        int position = enemy == null ? 2 : enemy.path("pos").asInt();
        return configuredUnit(id, enemy == null ? 1 : 2, position, template, level, star, stage, verifySkills, attributes -> {
            if (enemy != null) {
                for (var modifier : mapper.readTree(enemy.path("attr").asString())) {
                    int type = modifier.path("type").asInt();
                    attributes.put(type, HeroBattleRoundUtils.initialAttribute(attributes.getOrDefault(type, 0L),
                        modifier.path("kind").asInt(), modifier.path("value").asLong()));
                }
            }
        });
    }

    /** 初始修正在技能属性之前生效，守军无玩家阵型加成。 */
    private Unit configuredUnit(int id, int faction, int position, int template, int level, int star, int stage,
                                boolean verifySkills, java.util.function.Consumer<Map<Integer, Long>> adjust) {
        var base = growth.stats(template, star, level, stage);
        var attributes = new HashMap<Integer, Long>();
        attributes.put(220, (long) base.atk());
        attributes.put(223, (long) base.hp());
        attributes.put(224, (long) base.def());
        attributes.put(101, (long) base.spd());
        attributes.put(150, defense.coefficient(star));
        adjust.accept(attributes);
        skills.contribute(template, star, stage, (type, value) -> attributes.merge(type, value, Math::addExact));
        if (faction == 1) {
            formations.position(1, 2).attributes()
                .forEach((type, value) -> attributes.merge(type, value, Math::addExact));
        }
        var plan = skills.battleSchedule(skills.select(template, star, stage));
        if (verifySkills) {
            for (var skill : plan) {
                requireSupportedSkill(skill);
            }
        }
        return new Unit(id, faction, template, level, star, stage, position, attributes,
            HeroBattleAttributeUtils.opening(attributes), plan);
    }

    /** 在独立内存战场执行到真实胜负或15回合上限；调用方提供判定，不引入新随机推定。 */
    public Result run(DoublePredicate decision) {
        return runBattle("main:1:1:1", initial(), decision);
    }

    /** 读取已核对的真实前三关敌方并完成只读整场，不允许从调用方提交怪物属性。 */
    public Result runMission(int mission, DoublePredicate decision) {
        return runBattle("main:1:1:" + mission, initial(mission), decision);
    }

    /**
     * 独立双单位规则验收入口；输入来自同源配置或明确标识的边界夹具，不读取玩家数据。
     * 不代表新主线关卡已开放；调用方不得把互换攻守等测试输入标成原关卡战报。
     */
    public Result runIndependentDuel(List<Unit> input, DoublePredicate decision) {
        if (input.size() != 2) throw new IllegalArgumentException("独立双单位输入无效");
        return runBattle("audit:duel", input, decision);
    }

    /** 第3关敌方对两名一级测试英雄的独立演出夹具；双方光环各算一次，不冒充玩家阵容或真实关卡结果。 */
    public Result runIndependentControlTeam(DoublePredicate decision) {
        var chapter = initial(3);
        var first = chapter.getFirst();
        var second = new Unit(4, 1, first.template(), first.level(), first.star(), first.stage(), 1,
            first.attributes(), first.opening(), first.skills());
        var input = new ArrayList<>(applyElementHalo(List.of(first, second)));
        input.addAll(chapter.subList(1, chapter.size()));
        return runBattle("audit:control-teams", input, decision);
    }

    /** 独立冰冻表现夹具：第1回合显式安装真实2234801，非关卡技能或玩家阵容。 */
    public Result runIndependentFrozen(DoublePredicate decision) {
        return runBattle("audit:frozen", initial(3), decision);
    }

    /** 双方均为真实七星100级强化5奈奈子，完整技能及配置属性；固定判定仅用于独立演出验收。 */
    public Result runIndependentNanako(DoublePredicate decision) {
        return runIndependentNanako(7, decision);
    }

    /** 五至七星真实技能等级夹具；固定100级强化5，不改玩家养成或手工替换技能等级。 */
    public Result runIndependentNanako(int star, DoublePredicate decision) {
        if (star < 5 || star > 7) {
            throw new IllegalArgumentException("奈奈子等级验收只支持五星至七星");
        }
        var input = new ArrayList<Unit>();
        for (int id : List.of(1, 2)) {
            var enemy = mapper.createObjectNode();
            enemy.put("hero_type", 10205023);
            enemy.put("hero_star", star);
            enemy.put("hero_level", 100);
            enemy.put("pos", 2);
            enemy.put("attr", "[]");
            var built = unit(id, 5, enemy);
            input.add(new Unit(id, id, built.template(), built.level(), built.star(), built.stage(),
                built.position(), built.attributes(), built.opening(), built.skills()));
        }
        return runBattle("audit:nanako", applyElementHalo(input), decision);
    }

    /** 魅惑之拥完整初始技能对三个后排目标；真实100级配置，种子仅固定独立验收选人。 */
    public Result runIndependentCharm(int star, long seed, DoublePredicate decision) {
        if (star < 5 || star > 7) {
            throw new IllegalArgumentException("魅惑之拥验收仅支持五星至七星");
        }
        return runIndependentCharm("audit:charm", star, 0, 100, 100, seed, decision);
    }

    /** 恶魔魅影专用战报，强化3并保留所有已解锁技能，双方仍从真实成长表装配。 */
    public Result runIndependentCharmDeath(long seed, DoublePredicate decision) {
        return runIndependentCharm("audit:charm-death", 9, 3, 50, 25, seed, decision);
    }

    /** 构建同一四单位阵容，保留各演示配置的星级、强化和等级。 */
    private Result runIndependentCharm(String scenario, int star, int stage, int level, int enemyLevel,
                                       long seed, DoublePredicate decision) {
        var input = new ArrayList<Unit>();
        for (int id = 1; id <= 4; id++) {
            var config = mapper.createObjectNode();
            config.put("hero_type", id == 1 ? 10105011 : 10101001);
            config.put("hero_star", id == 1 ? star : 1);
            config.put("hero_level", id == 1 ? level : enemyLevel);
            config.put("pos", id == 1 ? 2 : id + 3);
            config.put("attr", "[]");
            var built = unit(id, id == 1 ? stage : 0, config);
            input.add(new Unit(id, id == 1 ? 1 : 2, built.template(), built.level(), built.star(), built.stage(),
                built.position(), built.attributes(), built.opening(), built.skills()));
        }
        return runBattle(scenario, applyElementHalo(input), decision, new Random(seed));
    }

    /** 黑暗切割者七星三级主动专项夹具：真实成长/静态属性，仅选主动一和普攻，非整英雄技能验收。 */
    public Result runIndependentDarkCutterBleed(DoublePredicate decision) {
        int template = 10505005;
        var base = growth.stats(template, 7, 100, 5);
        var attributes = new HashMap<Integer, Long>();
        attributes.put(220, (long) base.atk());
        attributes.put(223, (long) base.hp());
        attributes.put(224, (long) base.def());
        attributes.put(101, (long) base.spd());
        attributes.put(150, defense.coefficient(7));
        skills.contribute(template, 7, 5, (type, value) -> attributes.merge(type, value, Math::addExact));
        var selected = skills.battleSchedule(skills.select(template, 7, 5)).stream()
            .filter(skill -> skill.skillId() == 105050051 || skill.skillId() == 105050050).toList();
        if (selected.stream().noneMatch(skill -> skill.skillId() == 105050051 && skill.level() == 3)) {
            throw new IllegalStateException("专项夹具未选中真实三级主动");
        }
        var input = new ArrayList<Unit>();
        for (int id : List.of(1, 2)) {
            input.add(new Unit(id, id, template, 100, 7, 5, 2, attributes,
                HeroBattleAttributeUtils.opening(attributes), selected));
        }
        return runBattle("audit:dark-cutter-bleed", applyElementHalo(input), decision);
    }

    /** 普通战斗预检技能；先手与原排期一致，未知效果或演出明确拒绝。 */
    public void requireSupportedSkill(HeroBattleSkillUtils.Skill skill) {
        var plan = skills.effectPlan(skill.skillId(), skill.level());
        if ((skill.first() || plan != null)
                && !skills.battleSchedule(List.of(new HeroEvolutionRules.Skill(skill.skillId(), skill.level())))
                .getFirst().equals(skill)) {
            throw new IllegalArgumentException("战斗技能与原排期配置不符：" + skill.skillId());
        }
        if (plan != null) {
            return;
        }
        if (skill.activeType() == 1 || skill.activeType() == 2) {
            skills.damageSkillArts(skill);
        } else if (skills.requiresOpening(skill)) {
            skills.openingPassiveArts(skill.skillId(), skill.level());
        } else {
            skills.validateStaticPanelSkill(skill);
        }
    }

    /**
     * 将服务端已鉴权读取的持久阵容接入全局关卡，只读审计，不生成主线通关凭据。
     * 直接复用原始属性和完整技能排期，不替换为固定英雄，不重复添加阵型属性；助战暂不支持。
     */
    public Result runSavedFormation(int stageIndex, HeroBattleInputService.Input input, DoublePredicate decision) {
        var units = savedFormationUnits(input, 1);
        // 本场ID与持久英雄ID分离：攻方使用1至8，守方使用9至16，避免双方同站位碰撞。
        units.addAll(enemies(stageIndex));
        return runBattle("audit:lineup:" + stageIndex, applyElementHalo(units), decision, input.dragon(), null);
    }

    /** 日常副本按旧战斗类型2复用主阵容及15回合执行链，守军来自指定关卡原表。 */
    public Result runDailyFormation(String scenario, HeroBattleInputService.Input input,
                                    List<ConfiguredEnemy> enemyRows, DoublePredicate decision) {
        return runConfiguredFormation(scenario, input, enemyRows, decision, HeroBattleRoundUtils.MAX_ROUNDS, Map.of());
    }

    /** 用同一守军组装与光环计算其真实满血，展示边界可先不检查技能完整性。 */
    long guildBossMaximumHealth(ConfiguredEnemy enemy, boolean checkSkills) {
        return applyElementHalo(List.of(configuredEnemy(enemy, checkSkills))).getFirst().opening().maxHp();
    }

    /** 公会成员攻方每场新开，守方仅承接前一场的实际余血，沿同一十五回合 PvE 战斗链。 */
    Result runGuildBossFormation(String scenario, HeroBattleInputService.Input input,
                                 ConfiguredEnemy enemy, long remainingHealth, DoublePredicate decision) {
        var units = savedFormationUnits(input, 1);
        var defender = configuredEnemy(enemy);
        units.add(defender);
        var prepared = applyElementHalo(units).stream()
                .map(unit -> unit.faction() == 2
                        ? withEntryHealth(unit, Map.of(defender.id(), remainingHealth), 0) : unit)
                .toList();
        return runBattle(scenario, prepared, decision, input.dragon(), null);
    }

    /** 单人锁队不带阵型。名册原始面板已包含全局属性和天赋，仅补入战斗防御系数和精确技能排期。 */
    Unit shelterHero(HeroProfile hero, HeroEvolutionRules evolution) {
        var attributes = new HashMap<>(hero.panelStats().rawAttributes());
        attributes.merge(150, defense.coefficient(hero.star()), Math::addExact);
        var state = hero.evolution();
        var evolved = evolution.resolve(hero.templateId(), state.type(), state.level());
        var selected = new ArrayList<>(evolution.applySkills(
                skills.select(hero.templateId(), hero.star(), hero.stage()), evolved));
        selected.addAll(hero.loadoutSkills());
        return new Unit(1, 1, hero.templateId(), hero.level(), hero.star(), hero.stage(), 1, attributes,
                HeroBattleAttributeUtils.opening(attributes), skills.battleSchedule(selected),
                appearance.icon(hero), hero.fashionId());
    }

    /** 守军为独立第六位。只放大基础攻击和生命，按万分比整数向零截断。 */
    Unit shelterGuard(int floor, int template, int level, int star) {
        if (floor < 1 || floor > 200) {
            throw new IllegalArgumentException("庇护所守军层数越界");
        }
        long factor = 15000 + 1000L * Math.max(floor - 100, 0);
        return configuredUnit(14, 2, 6, template, level, star, growth.npcStage(level), true, attributes -> {
            for (int key : List.of(220, 223)) {
                attributes.put(key, Math.multiplyExact(attributes.get(key), factor) / 10000);
            }
        });
    }

    /** 单挑与普通战斗共用 15 回合上限，每次入场重建监听、能量及冷却。 */
    ShelterResult runShelter(int floor, int bossIndex, Unit hero, Unit boss, Map<Integer, Integer> heroUses,
                             Map<Integer, Integer> bossUses, Random random) {
        var counts = new HashMap<Integer, Map<Integer, Integer>>();
        counts.put(hero.id(), heroUses);
        counts.put(boss.id(), bossUses);
        var report = runBattle("shelter:" + floor + ":" + bossIndex, List.of(hero, boss),
                chance -> random.nextDouble() < chance, random, HeroBattleRoundUtils.MAX_ROUNDS,
                Map.of(), EntryHealth.SHELTER, counts);
        return new ShelterResult(report, counts.get(hero.id()), counts.get(boss.id()));
    }

    /** 冻结永恒梦境开战身份、基础属性及技能；切换装备和等级不会中途改动本次冒险。 */
    List<Unit> freezeDreamlandFormation(HeroBattleInputService.Input input) {
        return List.copyOf(savedFormationUnits(input, 1));
    }

    /** 逐层使用原守军、冻结攻方及上层的生命和稳定触发计数，在本层重新计算选中的增益。 */
    DreamlandResult runDreamlandFormation(int floor, List<Unit> attacker, List<ConfiguredEnemy> enemies,
                                           Map<Integer, Long> remainingHp, Map<Integer, Map<Integer, Integer>> used,
                                           int buffAttribute, long buffValue, DoublePredicate decision) {
        return runDreamlandFormation(floor, attacker, enemies, remainingHp, used, buffAttribute, buffValue, decision, null);
    }

    /** 本轮开始时冻结的圣龙不受层内增益和英雄剩余生命影响。 */
    DreamlandResult runDreamlandFormation(int floor, List<Unit> attacker, List<ConfiguredEnemy> enemies,
                                           Map<Integer, Long> remainingHp, Map<Integer, Map<Integer, Integer>> used,
                                           int buffAttribute, long buffValue, DoublePredicate decision,
                             HeroBattleDragon attackerDragon) {
        var units = new ArrayList<Unit>();
        for (var unit : attacker) {
            var attributes = new HashMap<>(unit.attributes());
            if (buffAttribute != 0 && buffAttribute != 105) {
                attributes.merge(buffAttribute, buffValue, Math::addExact);
            }
            units.add(new Unit(unit.id(), unit.faction(), unit.template(), unit.level(), unit.star(), unit.stage(),
                    unit.position(), attributes, unit.opening(), unit.skills(), unit.portraitIconId(), unit.fashionId()));
        }
        for (var enemy : enemies) {
            units.add(configuredEnemy(enemy));
        }
        var ordered = applyElementHalo(units).stream()
                .map(unit -> unit.faction() == 1
                        ? withEntryHealth(unit, remainingHp, buffAttribute == 105 ? buffValue : 0) : unit)
                .toList();
        var counts = new HashMap<>(used);
        var report = runBattle("dreamland:" + floor, ordered, decision, new Random(),
                HeroBattleRoundUtils.DREAMLAND_MAX_ROUNDS, Map.of(), EntryHealth.DREAMLAND, counts,
                null, null, null, attackerDragon, null);
        return new DreamlandResult(report, Map.copyOf(counts));
    }

    /** 用本场编号恢复持久生命，治疗仅对存活单位生效且不超过该场满血值。 */
    private static Unit withEntryHealth(Unit unit, Map<Integer, Long> remainingHp, long healRate) {
        var opening = unit.opening();
        long health = Math.min(opening.maxHp(), remainingHp.getOrDefault(unit.id(), opening.maxHp()));
        if (health > 0 && healRate > 0) {
            long recovery = Math.round(Math.floor(opening.maxHp() * (healRate / 10000D)));
            health += Math.min(opening.maxHp() - health, recovery);
        }
        var carried = new HeroBattleAttributeUtils.Opening(health, opening.maxHp(), opening.attack(),
                opening.defense(), opening.speed());
        return new Unit(unit.id(), unit.faction(), unit.template(), unit.level(), unit.star(), unit.stage(),
                unit.position(), unit.attributes(), carried, unit.skills(), unit.portraitIconId(), unit.fashionId());
    }

    /** 冻结试炼的机器人或真人守军，属性保持为加光环前的状态供逐场重建。 */
    List<Unit> freezeTrialDefense(HeroBattleInputService.Input defender, List<ConfiguredEnemy> robots) {
        if (defender != null) {
            return List.copyOf(savedFormationUnits(defender, 2));
        }
        return robots.stream().map(enemy -> configuredEnemy(enemy, false)).toList();
    }

    /** 枚举该守军仍不可执行的技能，供地图可用性与离线旧表审计共用。 */
    List<TrialSkillGap> trialDefenseGaps(List<Unit> defender) {
        var gaps = new ArrayList<TrialSkillGap>();
        for (var skill : defender.stream().flatMap(unit -> unit.skills().stream()).distinct().toList()) {
            try {
                requireSupportedSkill(skill);
            } catch (IllegalArgumentException | UnsupportedOperationException failure) {
                gaps.add(new TrialSkillGap(skill.skillId(), skill.level(), failure.getMessage()));
            }
        }
        return gaps;
    }

    /** 返回试炼守军应用队伍光环后的展示属性；续战只覆盖当前生命。 */
    List<Unit> trialDefensePanel(List<Unit> defender, Map<Integer, Long> health) {
        return applyElementHalo(defender).stream().map(unit -> withEntryHealth(unit, health, 0)).toList();
    }

    /** 使用试炼回合上限及双方已记录的生命，保留完整攻守阵容供战报校验。 */
    Result runTrialFormation(String scenario, HeroBattleInputService.Input attacker, List<Unit> defender,
                             Map<Integer, Long> health, int rounds, DoublePredicate decision) {
        return runTrialFormation(scenario, attacker, defender, health, rounds, decision, null);
    }

    /** 试炼使用当前攻方与对手入池时冻结的圣龙。 */
    Result runTrialFormation(String scenario, HeroBattleInputService.Input attacker, List<Unit> defender,
                             Map<Integer, Long> health, int rounds, DoublePredicate decision,
                             HeroBattleDragon defenderDragon) {
        var units = savedFormationUnits(attacker, 1);
        units.addAll(defender);
        var prepared = applyElementHalo(units).stream().map(unit -> withEntryHealth(unit, health, 0)).toList();
        return runBattle(scenario, prepared, decision, new Random(), rounds, Map.of(), EntryHealth.TRIAL,
                new HashMap<>(), null, null, null, attacker.dragon(), defenderDragon);
    }

    /** 冻结公会战普通阵容与第九格助战，入场时再根据攻守重新编号。 */
    List<Unit> freezeGuildWarFormation(HeroBattleInputService.Input input) {
        return List.copyOf(savedFormationUnits(input, 2, true));
    }

    /** 公会战使用两支冻结队伍；按当前站位恢复实际生命、上限和上一场已生效的比例。 */
    Result runGuildWarFormation(String scenario, List<Unit> attacker, List<Unit> defender,
                                 Map<Integer, ContinuedHealth> attackerHealth, Map<Integer, ContinuedHealth> defenderHealth,
                                 Random random) {
        return runGuildWarFormation(scenario, attacker, defender, attackerHealth, defenderHealth, null, null, random);
    }

    /** 续用英雄生命快照，按阵营登记当前队伍冻结女神。新的一场女神从零能量开始。 */
    Result runGuildWarFormation(String scenario, List<Unit> attacker, List<Unit> defender,
                                 Map<Integer, ContinuedHealth> attackerHealth, Map<Integer, ContinuedHealth> defenderHealth,
                                 GoddessCombatant attackerGoddess, GoddessCombatant defenderGoddess, Random random) {
        return runGuildWarFormation(scenario, attacker, defender, attackerHealth, defenderHealth,
                attackerGoddess, defenderGoddess, random, null, null);
    }

    /** 公会战双方按报名锁定圣龙，续战仅重置技能轮次。 */
    Result runGuildWarFormation(String scenario, List<Unit> attacker, List<Unit> defender,
                                 Map<Integer, ContinuedHealth> attackerHealth, Map<Integer, ContinuedHealth> defenderHealth,
                                 GoddessCombatant attackerGoddess, GoddessCombatant defenderGoddess, Random random,
                             HeroBattleDragon attackerDragon, HeroBattleDragon defenderDragon) {
        var units = new ArrayList<Unit>();
        var remaining = new HashMap<Integer, ContinuedHealth>();
        addGuildWarTeam(units, remaining, attacker, attackerHealth, 1);
        addGuildWarTeam(units, remaining, defender, defenderHealth, 2);
        var prepared = applyElementHalo(units).stream().map(unit -> withGuildWarHealth(unit, remaining.get(unit.id()))).toList();
        return runBattle(scenario, prepared, probability -> random.nextDouble() < probability, random,
                HeroBattleRoundUtils.MAX_ROUNDS, Map.of(), EntryHealth.GUILD_WAR, new HashMap<>(),
                attackerGoddess, defenderGoddess, null, attackerDragon, defenderDragon);
    }

    /** 将本场站位转换为阵营唯一的战报编号，再绑定该英雄上一场的生命状态。 */
    private static void addGuildWarTeam(List<Unit> units, Map<Integer, ContinuedHealth> remaining, List<Unit> snapshot,
                                       Map<Integer, ContinuedHealth> health, int faction) {
        for (var unit : snapshot) {
            int position = unit.position();
            int id = guildWarUnitId(faction, position);
            units.add(new Unit(id, faction, unit.template(), unit.level(), unit.star(), unit.stage(), position,
                    unit.attributes(), unit.opening(), unit.skills(), unit.portraitIconId(), unit.fashionId()));
            if (health.containsKey(position)) {
                remaining.put(id, health.get(position));
            }
        }
    }

    /** 应用冻结阵容光环后覆盖继承值，首战使用满血，旧续战只有余血时沿用开场上限。 */
    private static Unit withGuildWarHealth(Unit unit, ContinuedHealth health) {
        if (health == null) {
            return unit;
        }
        var opening = unit.opening();
        long maximum = health.maxHp() == null ? opening.maxHp() : health.maxHp();
        var carried = new HeroBattleAttributeUtils.Opening(Math.min(maximum, health.hp()), maximum,
            opening.attack(), opening.defense(), opening.speed());
        var attributes = new HashMap<>(unit.attributes());
        attributes.put(104, health.bonusRate());
        return new Unit(unit.id(), unit.faction(), unit.template(), unit.level(), unit.star(), unit.stage(),
            unit.position(), attributes, carried, unit.skills(), unit.portraitIconId(), unit.fashionId());
    }

    /** 保留普通位原编号，新增两方的第九格使用 17、18 避免冲突。 */
    static int guildWarUnitId(int faction, int position) {
        return position == RESERVE_POSITION ? 16 + faction : (faction - 1) * 8 + position;
    }

    /** 世界首领掠夺按普通十五回合开场。守方属性来自最近一次挑战时冻结的阵容。 */
    Result runWorldBossPlunder(String scenario, HeroBattleInputService.Input attacker, List<Unit> defender,
                               DoublePredicate decision) {
        return runWorldBossPlunder(scenario, attacker, defender, decision, null);
    }

    /** 使用本次掠夺两侧的独立圣龙。 */
    Result runWorldBossPlunder(String scenario, HeroBattleInputService.Input attacker, List<Unit> defender,
                               DoublePredicate decision,
                             HeroBattleDragon defenderDragon) {
        var units = savedFormationUnits(attacker, 1);
        units.addAll(defender);
        return runBattle(scenario, applyElementHalo(units), decision, attacker.dragon(), defenderDragon);
    }

    /** 按旧战斗类型4使用主阵容挑战指定机器人，接入竞技场独立回合上限和每回合累计攻击倍率。 */
    Result runArenaFormation(String scenario, HeroBattleInputService.Input input, List<ConfiguredEnemy> enemyRows,
                             Map<Integer, Long> attackRates, DoublePredicate decision) {
        return runConfiguredFormation(scenario, input, enemyRows, decision,
                HeroBattleRoundUtils.ARENA_MAX_ROUNDS, attackRates);
    }

    /** 真人竞技场分别使用两名角色已保存的阵容，保留双方战斗属性、技能和元素光环。 */
    Result runArenaFormation(String scenario, HeroBattleInputService.Input attacker, HeroBattleInputService.Input defender,
                             Map<Integer, Long> attackRates, DoublePredicate decision) {
        return runArenaFormation(scenario, attacker, defender, attackRates, decision, new Random());
    }

    /** 独立传入本场随机源，便于复现入场被动抽取和后续随机选人。 */
    Result runArenaFormation(String scenario, HeroBattleInputService.Input attacker, HeroBattleInputService.Input defender,
                             Map<Integer, Long> attackRates, DoublePredicate decision, Random random) {
        var units = savedFormationUnits(attacker, 1);
        units.addAll(savedFormationUnits(defender, 2));
        return runBattle(scenario, applyElementHalo(units), decision, random,
                HeroBattleRoundUtils.ARENA_MAX_ROUNDS, attackRates, EntryHealth.FRESH,
                new HashMap<>(), null, null, null, attacker.dragon(), defender.dragon());
    }

    /** 原机器人战力先加队伍元素光环，再使用同源评分权重逐人取整。 */
    int configuredPower(List<ConfiguredEnemy> enemies, HeroPowerRules powers) {
        int total = 0;
        var units = enemies.stream().map(this::configuredEnemy).toList();
        for (var unit : applyElementHalo(units)) {
            total = Math.addExact(total, powers.score(unit.attributes()));
        }
        return total;
    }

    /** 仅存活于一次挑战的调用栈，禁止跨角色、跨请求或进数据库。 */
    private static final class RuinsChain {
        HeroBattleHealingExecutor previous;
    }

    /** 同一批英雄连续对战两队全新守军，重置的是波内回合与日志，首波失败即停。 */
    List<Result> runRuins(int missionId, HeroBattleInputService.Input input, List<List<ConfiguredEnemy>> waves,
                          Random random) {
        return runRuinsWaves(missionId, savedFormationUnits(input, 1), waves, random, input.dragon());
    }

    /** 复用既有成长、光环与技能预检。预检夹具可注入已冻结的标准战斗单位。 */
    public List<Result> runRuinsWaves(int missionId, List<Unit> attackers, List<List<ConfiguredEnemy>> waves,
                                      Random random) {
        return runRuinsWaves(missionId, attackers, waves, random, null);
    }

    /** 遗迹双波复用同一份圣龙快照，每波重新按回合排期。 */
    private List<Result> runRuinsWaves(int missionId, List<Unit> attackers, List<List<ConfiguredEnemy>> waves,
                                      Random random,
                             HeroBattleDragon dragon) {
        if (missionId < 1 || missionId > 360 || waves.size() != (missionId % 10 == 0 ? 2 : 1)
                || waves.stream().anyMatch(wave -> wave.size() != 6)) {
            throw new IllegalArgumentException("遗迹关卡或波次无效");
        }
        var chain = new RuinsChain();
        var reports = new ArrayList<Result>();
        for (var wave : waves) {
            var all = new ArrayList<>(attackers);
            wave.forEach(enemy -> all.add(configuredEnemy(enemy)));
            var prepared = applyElementHalo(all);
            if (chain.previous != null) {
                var hp = reports.getLast().finalHp();
                prepared = prepared.stream().map(unit -> unit.faction() == 1
                        ? withEntryHealth(unit, hp, 0) : unit).toList();
            }
            var report = runBattle("ruins:" + missionId + ":" + (reports.size() + 1), prepared,
                    chance -> random.nextDouble() < chance, random, HeroBattleRoundUtils.MAX_ROUNDS, Map.of(),
                    EntryHealth.RUINS, Map.of(), null, null, chain, dragon, null);
            reports.add(report);
            if (report.outcome() != HeroBattleRoundUtils.Outcome.ATTACKER_WIN) {
                break;
            }
        }
        return List.copyOf(reports);
    }

    /** 按调用方战斗类型组装已经鉴权的队伍、原守军和本场的回合规则。 */
    Result runConfiguredFormation(String scenario, HeroBattleInputService.Input input,
                                          List<ConfiguredEnemy> enemyRows, DoublePredicate decision, int maxRounds,
                                          Map<Integer, Long> attackRates) {
        var units = savedFormationUnits(input, 1);
        for (var enemy : enemyRows) {
            units.add(configuredEnemy(enemy));
        }
        return runBattle(scenario, applyElementHalo(units), decision, new Random(), maxRounds, attackRates,
                EntryHealth.FRESH, new HashMap<>(), null, null, null, input.dragon(), null);
    }

    /** 将已核验的普通阵容转为开场单位，守方使用 9 至 16 的本场编号。 */
    private ArrayList<Unit> savedFormationUnits(HeroBattleInputService.Input input, int faction) {
        return savedFormationUnits(input, faction, false);
    }

    /** 公会战允许第九助战位，其余玩法仍按原已接通的八格处理。 */
    private ArrayList<Unit> savedFormationUnits(HeroBattleInputService.Input input, int faction, boolean assistance) {
        if (input.units().isEmpty()) {
            throw new IllegalArgumentException("请先保存非空战斗阵容");
        }
        var units = new ArrayList<Unit>();
        var heroIds = new HashSet<String>();
        for (var source : input.units()) {
            var hero = source.hero();
            if (!heroIds.add(hero.id()) || source.position() < 1 || source.position() > (assistance ? RESERVE_POSITION : 8)) {
                throw new IllegalArgumentException("阵容英雄重复或包含尚未接入的助战位");
            }
            int unitId = guildWarUnitId(faction, source.position());
            units.add(new Unit(unitId, faction, hero.templateId(), hero.level(), hero.star(), hero.stage(),
                source.position(), source.attributes(), HeroBattleAttributeUtils.opening(source.attributes()),
                source.skillSchedule(), appearance.icon(hero), hero.fashionId()));
        }
        return units;
    }

    /**
     * 按全局索引构建原顺序敌方输入，保留成长、初始属性和完整技能预检；不在此重复添加元素光环。
     * 按 chapter.note 获取该关独立守军，遇到尚未支持的配置明确拒绝。
     */
    public List<Unit> enemies(int stageIndex) {
        for (var addition : rows("battleroundaddition")) {
            if (addition.path("battleType").asInt() == 1) {
                throw new IllegalArgumentException("主线回合加成尚未支持：" + stageIndex);
            }
        }
        var result = new ArrayList<Unit>();
        for (var enemy : chapters.enemies(stageIndex)) {
            result.add(configuredEnemy(new ConfiguredEnemy(enemy.configId(), enemy.position(), enemy.template(),
                    enemy.level(), enemy.star(), mapper.writeValueAsString(enemy.modifiers()), enemy.equipment(),
                    enemy.runes())));
        }
        return List.copyOf(result);
    }

    /** 将原守军行交给统一成长和技能预检，装备或符文尚未实现时拒绝生成战报。 */
    private Unit configuredEnemy(ConfiguredEnemy enemy) {
        return configuredEnemy(enemy, true);
    }

    /** 保留原守军技能；试炼先做展示快照，战斗可用性单独检查。 */
    private Unit configuredEnemy(ConfiguredEnemy enemy, boolean verifySkills) {
        if (!mapper.readTree(enemy.equipment()).isEmpty() || !mapper.readTree(enemy.runes()).isEmpty()) {
            throw new IllegalArgumentException("关卡守军装备或符文尚未支持：" + enemy.configId());
        }
        var row = mapper.createObjectNode();
        row.put("hero_type", enemy.template());
        row.put("hero_level", enemy.level());
        row.put("hero_star", enemy.star());
        row.put("pos", enemy.position());
        row.put("attr", enemy.modifiers());
        return unit(8 + enemy.position(), growth.npcStage(enemy.level()), row, verifySkills);
    }

    /** 旧3006：持久挂机三人、当前关卡单个怪物、双方仅普攻、怪物初始生命1；不修改主线资产。 */
    public Result runIdle(int stageIndex, HeroBattleInputService.Input input, int firstPos, int enemyIndex,
                          DoublePredicate decision) {
        if (input.units().isEmpty() || input.units().size() > 3 || firstPos < 0 || firstPos > 2) {
            throw new IllegalArgumentException("挂机阵容或首行动位置无效");
        }
        var units = new ArrayList<Unit>();
        int first = firstPos % input.units().size();
        for (int index = 0; index < input.units().size(); index++) {
            var source = input.units().get(index);
            var hero = source.hero();
            var opening = source.opening();
            units.add(new Unit(source.position(), 1, hero.templateId(), hero.level(), hero.star(), hero.stage(),
                source.position(), source.attributes(), opening, ordinary(source.skillSchedule()),
                appearance.icon(hero), hero.fashionId()));
        }
        var enemies = enemies(stageIndex);
        if (enemyIndex < 0 || enemyIndex >= enemies.size()) throw new IllegalArgumentException("挂机怪物索引无效");
        var enemy = enemies.get(enemyIndex);
        var attributes = new HashMap<>(enemy.attributes());
        attributes.put(223, 1L);
        units.add(new Unit(8 + enemy.position(), 2, enemy.template(), enemy.level(), enemy.star(), enemy.stage(),
            enemy.position(), attributes, HeroBattleAttributeUtils.opening(attributes), ordinary(enemy.skills())));
        int firstId = input.units().get(first).position();
        var prepared = applyElementHalo(units).stream().map(unit -> {
            if (unit.id() != firstId) {
                return unit;
            }
            // 原挂机首动属于本场临时速度，战斗属性池和冻结战报必须采用同一数值。
            var battleAttributes = new HashMap<>(unit.attributes());
            battleAttributes.put(101, 999999L);
            battleAttributes.remove(204);
            var opening = unit.opening();
            var firstOpening = new HeroBattleAttributeUtils.Opening(opening.hp(), opening.maxHp(),
                opening.attack(), opening.defense(), 999999);
            return new Unit(unit.id(), unit.faction(), unit.template(), unit.level(), unit.star(), unit.stage(),
                unit.position(), battleAttributes, firstOpening, unit.skills(), unit.portraitIconId(), unit.fashionId());
        }).toList();
        return runBattle("idle:chapter:" + stageIndex, prepared, decision);
    }

    /** 旧testType=6只使用普攻；不存在普攻时拒绝，不改用主动技能。 */
    private static List<HeroBattleSkillUtils.Skill> ordinary(List<HeroBattleSkillUtils.Skill> skills) {
        var attacks = skills.stream().filter(skill -> skill.activeType() == 2).toList();
        if (attacks.size() != 1) throw new IllegalArgumentException("挂机普攻配置不唯一");
        return attacks;
    }

    /** 独立多单位审计，只接受已支持技能；不能借此宣称真实主线画面已验收。 */
    public Result runIndependentTeams(List<Unit> input, DoublePredicate decision) {
        return runBattle("audit:teams", input, decision);
    }

    /** 校验本场身份/站位/生命并规范为攻方在前；同模板不同单位合法，同侧站位不得重叠。 */
    public static List<Unit> roster(List<Unit> input) {
        return roster(input, EntryHealth.FRESH);
    }

    /** 按玩法允许首帧阵亡和助战位，攻守双方各保留一位存活英雄。 */
    static List<Unit> roster(List<Unit> input, EntryHealth mode) {
        int lastPosition = mode == EntryHealth.GUILD_WAR ? RESERVE_POSITION : 8;
        if (input.size() < 2 || input.size() > lastPosition * 2) throw new IllegalArgumentException("战斗单位数量无效");
        var ids = new HashSet<Integer>();
        var seats = new HashSet<String>();
        var factions = new HashSet<Integer>();
        for (var unit : input) {
            if (unit.id() <= 0 || !ids.add(unit.id()) || (unit.faction() != 1 && unit.faction() != 2)
                || unit.position() < 1 || unit.position() > lastPosition
                || !seats.add(unit.faction() + ":" + unit.position())
                || unit.opening().maxHp() <= 0 || unit.opening().hp() < 0
                || (unit.opening().hp() == 0 && (mode == EntryHealth.FRESH
                    || ((mode == EntryHealth.DREAMLAND || mode == EntryHealth.RUINS) && unit.faction() != 1)))
                || unit.opening().hp() > unit.opening().maxHp()) {
                throw new IllegalArgumentException("战斗单位身份、站位或生命无效");
            }
            factions.add(unit.faction());
        }
        if (factions.size() != 2 || input.stream().noneMatch(unit -> unit.faction() == 1 && unit.opening().hp() > 0)
                || input.stream().noneMatch(unit -> unit.faction() == 2 && unit.opening().hp() > 0)) {
            throw new IllegalArgumentException("战斗缺少存活的对战阵营");
        }
        if (mode == EntryHealth.SHELTER && (input.size() != 2 || input.stream().anyMatch(unit ->
                unit.position() != (unit.faction() == 1 ? 1 : 6)))) {
            throw new IllegalArgumentException("庇护所必须单挑且双方站位固定");
        }
        return input.stream().sorted(Comparator.comparingInt(Unit::faction)).toList();
    }

    /** 每个阶段前后记录全部单位；按阵营存活判胜负，不在首个敌人死亡时提前结束。 */
    private Result runBattle(String scenario, List<Unit> input, DoublePredicate decision) {
        return runBattle(scenario, input, decision, new Random());
    }

    /** 审计夹具沿用普通战斗条件并注入独立随机源。 */
    private Result runBattle(String scenario, List<Unit> input, DoublePredicate decision, Random random) {
        return runBattle(scenario, input, decision, random, HeroBattleRoundUtils.MAX_ROUNDS, Map.of());
    }

    /** 冻结开战头像，按战斗类型的回合规则完整执行并生成只读战报。 */
    private Result runBattle(String scenario, List<Unit> input, DoublePredicate decision, Random random,
                             int maxRounds, Map<Integer, Long> attackRates) {
        return runBattle(scenario, input, decision, random, maxRounds, attackRates, EntryHealth.FRESH,
                new HashMap<>());
    }

    /** 按各副本或关卡入口的生命规则执行，普通玩法使用当前无女神的配置。 */
    private Result runBattle(String scenario, List<Unit> input, DoublePredicate decision, Random random,
                             int maxRounds, Map<Integer, Long> attackRates, EntryHealth mode,
                             Map<Integer, Map<Integer, Integer>> effectUses) {
        return runBattle(scenario, input, decision, random, maxRounds, attackRates, mode, effectUses,
                null, null, null, null, null);
    }

    /** 满血入场、默认回合数的阵容战斗。 */
    private Result runBattle(String scenario, List<Unit> input, DoublePredicate decision,
                             HeroBattleDragon attacker, HeroBattleDragon defender) {
        return runBattle(scenario, input, decision, new Random(), HeroBattleRoundUtils.MAX_ROUNDS, Map.of(),
                EntryHealth.FRESH, new HashMap<>(), null, null, null, attacker, defender);
    }

    /** 上一波状态只在遗迹场景注入，不影响其余战斗的起始属性和监听。 */
    private Result runBattle(String scenario, List<Unit> input, DoublePredicate decision, Random random,
                             int maxRounds, Map<Integer, Long> attackRates, EntryHealth mode,
                             Map<Integer, Map<Integer, Integer>> effectUses,
                             GoddessCombatant attackerGoddess, GoddessCombatant defenderGoddess, RuinsChain chain,
                             HeroBattleDragon attackerDragon, HeroBattleDragon defenderDragon) {
        boolean guildWar = mode == EntryHealth.GUILD_WAR;
        // 在战斗开始前冻结资源身份；之后的名册/配置变化不重算已持久战报。
        var prepared = roster(input, mode).stream().map(unit -> new Unit(unit.id(), unit.faction(), unit.template(),
            unit.level(), unit.star(), unit.stage(), unit.position(), unit.attributes(), unit.opening(),
            unit.skills(), unit.portraitIconId() == null
                ? appearance.icon(unit.template(), unit.star(), 0, 0) : unit.portraitIconId(), unit.fashionId())).toList();
        for (var unit : prepared) {
            for (var skill : unit.skills()) {
                requireSupportedSkill(skill);
                BattleSkillLinks.requireSwitchSlots(skills.effectPlan(skill.skillId(), skill.level()), unit.skills());
            }
        }
        var states = prepared.stream().map(unit -> new HeroBattleHealingExecutor.State(
            new HeroBattleEventProcessor.Actor(unit.id(), unit.skills()), unit.faction(), unit.position(),
            unit.opening().hp(), unit.opening().maxHp(), unit.opening().attack(), 0, 0, 0)).toList();
        var engine = new HeroBattleHealingExecutor(skills, states, HeroBattleHealingExecutor.inferredRandom(random), guildWar);
        prepared.forEach(unit -> engine.bindCombatData(unit.id(), unit.template(), unit.attributes()));
        engine.bindGuildWarGoddess(1, attackerGoddess);
        engine.bindGuildWarGoddess(2, defenderGoddess);
        engine.bindDragon(1, attackerDragon);
        engine.bindDragon(2, defenderDragon);
        boolean continuing = chain != null && chain.previous != null;
        if (continuing) {
            engine.inheritRuinsAttackers(chain.previous);
        }
        if (chain != null) {
            chain.previous = engine;
        }
        var reserves = new LinkedHashMap<Integer, Unit>();
        for (var unit : prepared) {
            var actor = engine.state(unit.id()).actor();
            if (mode != EntryHealth.FRESH && unit.opening().hp() == 0) {
                actor.setDead(true);
            }
            if (mode.carriesUses(unit.faction())) {
                actor.restoreEffectUses(effectUses.getOrDefault(unit.id(), Map.of()), mode == EntryHealth.SHELTER);
            }
            if (continuing && unit.faction() == 1) {
                // 状态与限次监听沿用同一实例，避免刷新已消耗的复活或重复叠加被动属性。
                continue;
            }
            if (guildWar && unit.position() == RESERVE_POSITION) {
                reserves.put(unit.id(), unit);
                continue;
            }
            for (var skill : unit.skills()) {
                if (skills.requiresOpening(skill)) {
                    engine.initializePassive(unit.id(), skill.skillId(), skill.level());
                }
            }
        }
        // 普通战的正向生命被动在旧服 initReport 之前完成。速度等属性仍由开场 Buff 事件还原。
        var initial = guildWar ? prepared : prepared.stream().map(unit -> {
            var state = engine.state(unit.id());
            var base = unit.opening();
            if (state.maxHp() == base.maxHp()) {
                return unit;
            }
            var opening = new HeroBattleAttributeUtils.Opening(state.hp(), state.maxHp(),
                    base.attack(), base.defense(), base.speed());
            return new Unit(unit.id(), unit.faction(), unit.template(), unit.level(), unit.star(), unit.stage(),
                    unit.position(), unit.attributes(), opening, unit.skills(), unit.portraitIconId(), unit.fashionId());
        }).toList();
        var turns = new ArrayList<Turn>();
        var frames = new ArrayList<Frame>();
        var outcome = HeroBattleRoundUtils.Outcome.ONGOING;
        int completed = 0;
        for (int round = 1; round <= maxRounds; round++) {
            var roundOrder = currentOrder(engine, initial);
            var before = snapshot(engine, initial);
            int damageStart = engine.damages().size();
            int traceStart = round == 1 ? 0 : engine.trace().size();
            Long attackRate = attackRates.get(round);
            if (attackRate != null) {
                engine.addRoundAttackRate(attackRate);
            }
            engine.beginRound(round, roundOrder, elements, decision, reserves);
            if (scenario.equals("audit:frozen") && round == 1) {
                engine.applyFrozen(2234801, 1, 2, rate -> true);
            }
            frames.add(frame(engine, initial, round, 0, before, damageStart, traceStart));
            outcome = outcome(initial, snapshot(engine, initial), 0);
            if (outcome == HeroBattleRoundUtils.Outcome.ONGOING) {
                // 先手按回合开始后冻结的顺序优先，之后速度增减只会重排普通候选。
                var deployed = initial.stream().filter(unit -> engine.state(unit.id()).position() != RESERVE_POSITION).toList();
                var order = HeroBattleSkillUtils.turnOrder(deployed, round, engine::currentSpeed);
                // 普通行动资格在回合开始时冻结，原已阵亡者复活后可被选中但不插队。
                var remaining = new ArrayList<>(deployed.stream().map(Unit::id)
                        .filter(id -> engine.state(id).hp() > 0).toList());
                remaining.sort(order);
                while (!remaining.isEmpty()) {
                    int id = remaining.removeFirst();
                    if (engine.state(id).hp() <= 0) continue;
                    int faction = engine.state(id).faction();
                    var target = deployed.stream().filter(unit -> unit.faction() != faction && engine.state(unit.id()).hp() > 0)
                            .findFirst().orElse(null);
                    if (target == null) {
                        // 敌方本轮已无普通位存活，但替补仍在等待下一回合开始。
                        continue;
                    }
                    before = snapshot(engine, initial);
                    damageStart = engine.damages().size();
                    traceStart = engine.trace().size();
                    // context仅提供合法存活对手，真实动作的目标仍由各自配置选择器决定。
                    engine.act(id, target.id(), HeroBattleRoundUtils.NORMAL_SKILL_ENERGY, elements, decision);
                    var after = snapshot(engine, initial);
                    frames.add(frame(engine, initial, round, id, before, damageStart, traceStart));
                    turns.add(new Turn(round, id, HeroBattleRoundUtils.NORMAL_SKILL_ENERGY, after));
                    outcome = outcome(initial, after, 0);
                    if (outcome != HeroBattleRoundUtils.Outcome.ONGOING) break;
                    remaining.sort(order);
                }
            }
            completed = round;
            outcome = outcome(initial, snapshot(engine, initial), completed, maxRounds);
            if (outcome != HeroBattleRoundUtils.Outcome.ONGOING) break;
        }
        for (var unit : initial) {
            if (mode.carriesUses(unit.faction())) {
                effectUses.put(unit.id(), engine.state(unit.id()).actor().continuedEffectUses());
            }
        }
        var continuation = new HashMap<Integer, ContinuedHealth>();
        if (guildWar) {
            initial.forEach(unit -> continuation.put(unit.id(), engine.continuedHealth(unit.id())));
        }
        return new Result(scenario, outcome, completed, initial, turns, engine.damages(), frames,
            snapshot(engine, initial), engine.recoveries(), continuation, engine.goddessResults(), engine.dragonResults());
    }

    /** 保留名册的同速顺序，按该时点的战斗属性池计算完整候选。 */
    private static List<Integer> currentOrder(HeroBattleHealingExecutor engine, List<Unit> initial) {
        return HeroBattleRoundUtils.order(initial.stream()
            .map(unit -> new HeroBattleRoundUtils.Unit(unit.id(), engine.currentSpeed(unit.id()))).toList());
    }

    /** 按普通战场上限验证完整生命快照与胜负。 */
    public static HeroBattleRoundUtils.Outcome outcome(List<Unit> units, Map<Integer, Long> hp, int rounds) {
        return outcome(units, hp, rounds, HeroBattleRoundUtils.MAX_ROUNDS);
    }

    /** 完整生命快照严格匹配名册；双方同时全灭仍由旧规则先判攻方失败。 */
    static HeroBattleRoundUtils.Outcome outcome(List<Unit> units, Map<Integer, Long> hp, int rounds, int maxRounds) {
        var ids = new HashSet<Integer>();
        for (var unit : units) {
            ids.add(unit.id());
            var value = hp.get(unit.id());
            if (value == null || value < 0 || value > unit.opening().maxHp()) {
                throw new IllegalArgumentException("战斗单位生命快照无效");
            }
        }
        if (!ids.equals(hp.keySet())) throw new IllegalArgumentException("战斗单位生命快照不完整");
        return HeroBattleRoundUtils.outcome(
            units.stream().anyMatch(unit -> unit.faction() == 1 && hp.get(unit.id()) > 0),
            units.stream().anyMatch(unit -> unit.faction() == 2 && hp.get(unit.id()) > 0), rounds, maxRounds);
    }

    /** 捕获引擎中所有单位生命，死亡单位保留0，避免改变名册身份。 */
    private static Map<Integer, Long> snapshot(HeroBattleHealingExecutor engine, List<Unit> units) {
        var result = new LinkedHashMap<Integer, Long>();
        units.forEach(unit -> result.put(unit.id(), engine.state(unit.id()).hp()));
        return Map.copyOf(result);
    }

    /** 成功阶段截取新增伤害与事件，异常事务不会生成半帧。 */
    private Frame frame(HeroBattleHealingExecutor engine, List<Unit> units, int round, int source,
                        Map<Integer, Long> before, int start, int traceStart) {
        var damages = engine.damages();
        return new Frame(round, source, before, snapshot(engine, units),
            damages.subList(start, damages.size()), engine.trace().subList(traceStart, engine.trace().size()));
    }

    /** 读取同源表，缺表或空表明确失败，不回退早期简化关卡投影。 */
    private JsonNode rows(String name) {
        try (var input = getClass().getResourceAsStream("/gameplay/" + name + ".json")) {
            if (input == null) {
                throw new IllegalStateException("关卡依赖表缺失：" + name);
            }
            var rows = mapper.readTree(input).path("rows");
            if (!rows.isArray() || rows.isEmpty()) {
                throw new IllegalStateException("关卡依赖表无效：" + name);
            }
            return rows;
        } catch (java.io.IOException error) {
            throw new IllegalStateException("关卡依赖表读取失败：" + name, error);
        }
    }
}
