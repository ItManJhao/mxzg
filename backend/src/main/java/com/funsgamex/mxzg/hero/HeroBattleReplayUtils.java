/** 逐单位阶段回放校验：核对普通及先手行动顺序、生命连续性和整队胜负，不重算伤害。 */
package com.funsgamex.mxzg.hero;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.function.ToLongFunction;

public final class HeroBattleReplayUtils {
    /** 工具类不保存跨场状态。 */
    private HeroBattleReplayUtils() {}

    /** 仅接受真实公历日期。旧战报不依赖当前时钟或排期。 */
    private static boolean floatingScenario(String scenario) {
        if (!scenario.matches("floating:[0-9]{4}-[0-9]{2}-[0-9]{2}")) {
            return false;
        }
        try {
            return LocalDate.parse(scenario.substring("floating:".length())).getYear() > 0;
        } catch (DateTimeParseException invalidDate) {
            return false;
        }
    }

    /** 按顺序核对阵容、回合、当前和最大生命，并验证公会战换位及结算后的续战生命。 */
    public static void validate(HeroBattleChapterScenario.Result report) {
        boolean dailyDungeon = report.scenario().matches("dungeon:(gold|experience|hero|fetter|spirit):[1-9][0-9]{0,9}");
        boolean tower = report.scenario().matches("tower:[1-9][0-9]{0,9}")
                || report.scenario().matches("timetower:(?:[1-9][0-9]{0,2}|1000)");
        boolean dreamland = report.scenario().matches("dreamland:[1-9][0-9]{0,9}");
        boolean shelter = report.scenario().matches("shelter:(?:[1-9][0-9]?|1[0-9]{2}|200):[1-5]");
        boolean trial = report.scenario().matches("trial:[1-3]:(?:[1235679]|1[01345789])");
        boolean rainbow = report.scenario().matches("rainbow:[1-3]:(?:[1-9][0-9]{0,2}|1000)");
        boolean guildDungeon = report.scenario().matches("guild-dungeon:(?:[1-9][0-9]?|1[0-9]{2}|2[01][0-9]|220)");
        boolean worldBoss = report.scenario().matches("world-boss:(?:[1-9]|1[0-5])");
        boolean worldBossPlunder = report.scenario().matches("world-boss-plunder:(?:[1-9]|1[0-5])");
        boolean guildWar = report.scenario().matches("guild-war:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}");
        boolean robotArena = report.scenario().matches("arena:(?:[1-9]|1[0-9]|2[0-4])");
        boolean playerArena = report.scenario().matches("arena:pvp:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}");
        boolean ruins = report.scenario().matches("ruins:(?:[1-9]|[1-9][0-9]|[12][0-9]{2}|3[0-5][0-9]|360):[12]")
                && (report.scenario().endsWith(":1") || report.scenario().endsWith("0:2"));
        boolean hades = report.scenario().matches("hades:[12]:(?:[1-9]|1[0-2])");
        boolean floating = floatingScenario(report.scenario());
        boolean indexed = floating || hades || ruins || indexedScenario(report.scenario()) || dailyDungeon || tower || robotArena || playerArena
                || dreamland || shelter || trial || rainbow || guildDungeon || worldBoss || worldBossPlunder || guildWar;
        int maxRounds = robotArena || playerArena ? HeroBattleRoundUtils.ARENA_MAX_ROUNDS
                : hades ? HeroBattleRoundUtils.HADES_MAX_ROUNDS
                : dreamland ? HeroBattleRoundUtils.DREAMLAND_MAX_ROUNDS : HeroBattleRoundUtils.MAX_ROUNDS;
        if ((!indexed && !Set.of("main:1:1:1", "main:1:1:2", "main:1:1:3", "audit:duel", "audit:charm", "audit:charm-death", "audit:teams", "audit:control-teams", "audit:frozen", "audit:nanako", "audit:dark-cutter-bleed", "audit:round-limit").contains(report.scenario()))
            || report.rounds() < 1 || report.rounds() > maxRounds || report.frames().isEmpty()) {
            throw new IllegalArgumentException("战斗回放场景或回合范围无效");
        }
        var health = ruins && report.scenario().endsWith(":2") ? HeroBattleChapterScenario.EntryHealth.RUINS
                : shelter ? HeroBattleChapterScenario.EntryHealth.SHELTER
                : trial ? HeroBattleChapterScenario.EntryHealth.TRIAL
                : guildWar ? HeroBattleChapterScenario.EntryHealth.GUILD_WAR
                : dreamland ? HeroBattleChapterScenario.EntryHealth.DREAMLAND
                : HeroBattleChapterScenario.EntryHealth.FRESH;
        var units = HeroBattleChapterScenario.roster(report.initial(), health);
        if (ruins && units.stream().anyMatch(unit -> unit.opening().hp() != unit.opening().maxHp()
                && (unit.faction() == 2 || report.scenario().endsWith(":1")))) {
            throw new IllegalArgumentException("遗迹仅第二波攻方可带伤续战");
        }
        if (floating) {
            var defenders = units.stream().filter(unit -> unit.faction() == 2).toList();
            if (defenders.size() != 1 || defenders.getFirst().position() != 6
                    || defenders.getFirst().template() != 10701001 || defenders.getFirst().level() != 250
                    || defenders.getFirst().star() != 12 || defenders.getFirst().opening().maxHp() != 43_718_499_000_000L
                    || units.stream().anyMatch(unit -> unit.opening().hp() != unit.opening().maxHp())) {
                throw new IllegalArgumentException("浮空岛只接受六号位雷顿，双方须满血入场");
            }
        }
        if (hades) {
            var bosses = units.stream().filter(unit -> unit.faction() == 2).toList();
            if (bosses.size() != 1 || bosses.getFirst().position() != 2
                    || units.stream().anyMatch(unit -> unit.opening().hp() != unit.opening().maxHp())) {
                throw new IllegalArgumentException("冥域仅允许二号位单守军，双方须满血入场");
            }
        }
        if (ruins || dailyDungeon || tower || robotArena || dreamland || rainbow || guildDungeon || worldBoss) {
            long defenders = units.stream().filter(unit -> unit.faction() == 2).count();
            int expectedDefenders = guildDungeon ? 1 : worldBoss ? 2 : robotArena ? 4 : 6;
            if (defenders != expectedDefenders) {
                throw new IllegalArgumentException("配置化战报缺少原守军");
            }
        }
        if (!indexed && !Set.of("audit:charm", "audit:charm-death", "audit:teams", "audit:control-teams", "audit:frozen", "main:1:1:3").contains(report.scenario()) && units.size() != 2) {
            throw new IllegalArgumentException("该战斗来源未开放多单位");
        }
        if (indexed && units.stream().anyMatch(unit -> unit.id() != (guildWar
                ? HeroBattleChapterScenario.guildWarUnitId(unit.faction(), unit.position())
                : unit.position() + (unit.faction() == 2 ? 8 : 0)))) {
            throw new IllegalArgumentException("配置化战报名册身份与站位不一致");
        }
        if (report.scenario().equals("main:1:1:3")) {
            if (units.size() != 3) {
                throw new IllegalArgumentException("第3关必须保留真实三单位名册");
            }
            for (int index = 0; index < units.size(); index++) {
                var unit = units.get(index);
                if (unit.id() != index + 1 || unit.faction() != (index == 0 ? 1 : 2)
                    || unit.template() != (index == 2 ? 10104004 : 10101001)
                    || unit.position() != (index == 2 ? 3 : 2)
                    || unit.level() != (index == 0 ? 1 : 2)) {
                    throw new IllegalArgumentException("第3关名册与已核对配置不符");
                }
            }
        }
        var hp = new LinkedHashMap<Integer, Long>();
        var maxHp = new LinkedHashMap<Integer, Long>();
        boolean appearanceAllowed = indexed && !shelter && !report.scenario().startsWith("idle:");
        boolean hasDefendingRole = trial || guildWar || worldBossPlunder || playerArena;
        var goddesses = new HashMap<Integer, HeroBattleChapterScenario.GoddessParticipation>();
        var goddessEnergy = new HashMap<Integer, Integer>();
        for (var goddess : report.goddesses()) {
            new HeroBattleChapterScenario.GoddessCombatant(goddess.goddess(), goddess.initialEnergy());
            if (!appearanceAllowed || (goddess.faction() == 2 && !hasDefendingRole)
                    || (!guildWar && (goddess.goddess().fashionId() == null || goddess.goddess().type() != 10101
                    || goddess.finalEnergy() != 0))
                    || goddess.faction() < 1 || goddess.faction() > 2 || goddess.unitId() != 18 + goddess.faction()
                    || goddess.finalEnergy() < 0 || goddess.finalEnergy() >= 3
                    || goddesses.putIfAbsent(goddess.unitId(), goddess) != null) {
                throw new IllegalArgumentException("战报女神来源无效");
            }
            goddessEnergy.put(goddess.unitId(), goddess.initialEnergy());
        }
        var dragons = new HashMap<Integer, HeroBattleDragon>();
        for (var entry : report.dragons()) {
            if (!appearanceAllowed || entry.dragon() == null
                    || entry.faction() < 1 || entry.faction() > 2 || entry.unitId() != 20 + entry.faction()
                    || (entry.faction() == 2 && !hasDefendingRole)
                    || dragons.putIfAbsent(entry.unitId(), entry.dragon()) != null) {
                throw new IllegalArgumentException("圣龙来源与战场不符");
            }
        }
        var positions = new LinkedHashMap<Integer, Integer>();
        var factions = new LinkedHashMap<Integer, Integer>();
        units.forEach(unit -> {
            hp.put(unit.id(), unit.opening().hp());
            maxHp.put(unit.id(), unit.opening().maxHp());
            positions.put(unit.id(), unit.position());
            factions.put(unit.id(), unit.faction());
        });
        var speeds = new HashMap<Integer, HeroBattleAttributeState>();
        var initialSpeeds = new HashMap<Integer, Long>();
        units.forEach(unit -> initialSpeeds.put(unit.id(), unit.opening().speed()));
        var speedBuffs = new HashMap<Long, SpeedBuff>();
        var remaining = new ArrayList<Integer>();
        ToLongFunction<Integer> speed = id -> speeds.containsKey(id)
                ? speeds.get(id).get(101) : initialSpeeds.get(id);
        var order = Comparator.comparingLong(speed).reversed();
        int lastRound = 0;
        var turns = new ArrayList<HeroBattleChapterScenario.Turn>();
        var all = new ArrayList<HeroBattleHealingExecutor.Damage>();
        var recoveries = new ArrayList<HeroBattleHealingExecutor.Recovery>();
        for (var frame : report.frames()) {
            if (HeroBattleChapterScenario.outcome(units, hp, 0) != HeroBattleRoundUtils.Outcome.ONGOING) {
                throw new IllegalArgumentException("战斗已结束后仍有阶段");
            }
            if (!hp.equals(frame.before()) || frame.round() < 1 || frame.round() < lastRound || frame.round() > lastRound + 1) {
                throw new IllegalArgumentException("战斗阶段或前置生命不连续");
            }
            boolean roundStart = frame.round() != lastRound;
            if (roundStart) {
                skipUnavailable(remaining, hp, positions, factions, guildWar);
                if (frame.sourceId() != 0 || !remaining.isEmpty()) {
                    throw new IllegalArgumentException("战斗缺少回合开始或单位出手");
                }
                lastRound = frame.round();
            } else {
                skipUnavailable(remaining, hp, positions, factions, guildWar);
                if (remaining.isEmpty() || frame.sourceId() != remaining.removeFirst()) {
                    throw new IllegalArgumentException("战斗出手乱序、重复或死亡单位出手");
                }
            }
            var traced = frame.trace().stream().filter(trace -> trace.kind().equals("damage"))
                .map(HeroBattleHealingExecutor.Trace::damage).toList();
            if (!traced.equals(frame.damages())) throw new IllegalArgumentException("战斗伤害与事件不一致");
            for (var trace : frame.trace()) {
                boolean energy = trace.kind().equals("goddess-energy");
                boolean dragon = dragons.containsKey(trace.sourceId());
                if ((!guildWar && (energy || trace.goddessEnergy() != null || goddesses.containsKey(trace.sourceId())))
                        || (!hp.containsKey(trace.sourceId()) && !goddesses.containsKey(trace.sourceId()) && !dragon)
                        || (trace.dragonNextRound() != null) != (dragon && trace.kind().equals("skill.begin"))
                        || dragon && (energy || trace.goddessEnergy() != null || trace.round() != frame.round())
                        || !dragon && trace.skill() != null && trace.skill().skillId() / 100000000 == 4
                        || (energy ? trace.sourceId() != trace.targetId() : !hp.containsKey(trace.targetId()))) {
                    throw new IllegalArgumentException("战斗事件引用未知单位");
                }
            }
            // 治疗与伤害必须按原执行顺序重放，分开遍历会丢失同一招的中间血量。
            var charged = new HashSet<Integer>();
            var casts = new HashSet<Integer>();
            int castTarget = 0;
            int awaitingCast = 0;
            int casting = 0;
            for (var event : frame.trace()) {
                updateSpeed(event, units, speeds, speedBuffs);
                int source = event.sourceId();
                if (awaitingCast != 0 && (!event.kind().equals("skill.begin") || source != awaitingCast)) {
                    throw new IllegalArgumentException("女神能量归零后缺少真实施法");
                }
                if (dragons.containsKey(source) && (event.kind().equals("skill.begin") || event.kind().equals("skill.end"))) {
                    var expected = dragons.get(source).skillAt(lastRound);
                    boolean beginning = event.kind().equals("skill.begin");
                    if (!roundStart || expected == null || event.configId() != expected.skillId()
                            || !expected.equals(event.skill()) || factions.get(event.targetId()) == source - 20
                            || (beginning ? casting != 0 || !casts.add(source) || event.dragonNextRound() != lastRound + 3
                            || hp.get(event.targetId()) <= 0 || !bothAlive(hp, factions)
                            : casting != source || event.targetId() != castTarget)) {
                        throw new IllegalArgumentException("圣龙施法槽位、次序或冷却不符");
                    }
                    if (beginning && casts.size() == 1 && dragons.size() == 2) {
                        var other = dragons.get(43 - source);
                        if (other.skillAt(lastRound) != null && fastest(23 - source, hp, factions, positions, speed)
                                > fastest(source - 20, hp, factions, positions, speed)) {
                            throw new IllegalArgumentException("圣龙先手与英雄速度不符");
                        }
                    }
                    casting = beginning ? source : 0;
                    castTarget = beginning ? event.targetId() : 0;
                } else if (event.kind().equals("goddess-energy")) {
                    var goddess = goddesses.get(source);
                    if (!roundStart || goddess == null || casting != 0 || !casts.isEmpty() || !charged.add(source)
                            || event.configId() != goddess.goddess().skillId() || event.goddessEnergy() == null
                            || event.goddessEnergy() != (goddessEnergy.get(source) + 1) % 3) {
                        throw new IllegalArgumentException("女神回合能量事件无效");
                    }
                    goddessEnergy.put(source, event.goddessEnergy());
                    if (event.goddessEnergy() == 0) {
                        awaitingCast = source;
                    }
                } else if ((event.kind().equals("skill.begin") || event.kind().equals("skill.end"))
                        && goddesses.containsKey(source)) {
                    var goddess = goddesses.get(source).goddess();
                    boolean beginning = event.kind().equals("skill.begin");
                    if (!roundStart || event.configId() != goddess.skillId() || event.skill() == null
                            || event.skill().activeType() != 1 || event.skill().level() != goddess.skillLevel()
                            || (beginning ? awaitingCast != source || casting != 0 : casting != source)) {
                        throw new IllegalArgumentException("女神施法与冻结技能或能量不符");
                    }
                    awaitingCast = 0;
                    casting = beginning ? source : 0;
                } else if (event.kind().equals("helper-enter")) {
                    if (!guildWar || !roundStart) {
                        throw new IllegalArgumentException("助战英雄必须在公会战回合开始时换位");
                    }
                    verifyHelperEntry(event, hp, positions, factions);
                } else if (event.kind().equals("max-hp")) {
                    if (!guildWar || !roundStart || event.sourceId() != event.targetId()
                            || !HeroSkillPanelRules.isGuildWarMaximumHealthIncrease(event.configId())
                            || event.maxHp() == null || event.maxHp() <= maxHp.get(event.targetId())
                            || event.skill() != null || event.damage() != null || event.recovery() != null
                            || event.buff() != null || !event.reason().isEmpty()) {
                        throw new IllegalArgumentException("战斗最大生命事件无效");
                    }
                    maxHp.put(event.targetId(), event.maxHp());
                } else if (event.kind().equals("damage")) {
                    var hit = event.damage();
                    if (hit == null || hit.actual() > 0 || !hp.containsKey(hit.targetId())
                            || hit.sourceId() != source || hit.targetId() != event.targetId() || hit.buffId() != event.configId()) {
                        throw new IllegalArgumentException("战斗伤害目标或符号无效");
                    }
                    long value = Math.addExact(hp.get(hit.targetId()), hit.actual());
                    if (value < 0 || hit.dead() != (value == 0)) {
                        throw new IllegalArgumentException("战斗死亡状态不一致");
                    }
                    hp.put(hit.targetId(), value);
                    all.add(hit);
                } else if (event.kind().equals("recovery") || event.kind().equals("revival")) {
                    var heal = event.recovery();
                    if (heal == null || heal.sourceId() != event.sourceId() || heal.targetId() != event.targetId()
                        || heal.buffId() != event.configId()) {
                        throw new IllegalArgumentException("战斗治疗事件身份不一致");
                    }
                    long before = hp.get(heal.targetId());
                    long maximum = maxHp.get(heal.targetId());
                    long value = Math.addExact(before, heal.actual());
                    boolean revival = event.kind().equals("revival");
                    if ((revival ? before != 0 : before <= 0) || value <= 0 || value > maximum
                        || heal.actual() != Math.min(heal.reported(), maximum - before)) {
                        throw new IllegalArgumentException("战斗治疗血量或溢出量不一致");
                    }
                    hp.put(heal.targetId(), value);
                    recoveries.add(heal);
                }
            }
            if (roundStart && !dragons.isEmpty() && bothAlive(hp, factions)) {
                for (var dragon : dragons.entrySet()) {
                    if (dragon.getValue().skillAt(lastRound) != null && !casts.contains(dragon.getKey())) {
                        throw new IllegalArgumentException("圣龙缺失已到回合的技能");
                    }
                }
            }
            if (awaitingCast != 0 || casting != 0) {
                throw new IllegalArgumentException("女神施法没有在本回合完成");
            }
            if (!hp.equals(frame.after())) throw new IllegalArgumentException("战斗阶段结束生命不一致");
            HeroBattleChapterScenario.outcome(units, hp, 0);
            if (frame.sourceId() != 0) {
                turns.add(new HeroBattleChapterScenario.Turn(frame.round(), frame.sourceId(),
                    HeroBattleRoundUtils.NORMAL_SKILL_ENERGY, hp));
            }
            if (roundStart) {
                var deployed = units.stream().filter(unit -> positions.get(unit.id()) != HeroBattleChapterScenario.RESERVE_POSITION)
                        .toList();
                deployed.stream().map(HeroBattleChapterScenario.Unit::id).filter(id -> hp.get(id) > 0)
                        .forEach(remaining::add);
                order = HeroBattleSkillUtils.turnOrder(deployed, lastRound, speed);
            }
            remaining.sort(order);
        }
        skipUnavailable(remaining, hp, positions, factions, guildWar);
        if (HeroBattleChapterScenario.outcome(units, hp, 0) == HeroBattleRoundUtils.Outcome.ONGOING
            && !remaining.isEmpty()) {
            throw new IllegalArgumentException("最终回合仍缺存活单位出手");
        }
        var continuation = report.continuedHealth();
        if (goddesses.values().stream().anyMatch(goddess -> goddess.finalEnergy() != goddessEnergy.get(goddess.unitId()))) {
            throw new IllegalArgumentException("战报女神最终能量不符");
        }
        if (guildWar ? !hp.keySet().equals(continuation.keySet()) || continuation.entrySet().stream().anyMatch(entry ->
                entry.getValue().hp() != hp.get(entry.getKey())
                    || !Objects.equals(entry.getValue().maxHp(), maxHp.get(entry.getKey()))) : !continuation.isEmpty()) {
            throw new IllegalArgumentException("公会战续战生命与战报不符");
        }
        if (!turns.equals(report.turns()) || !hp.equals(report.finalHp()) || lastRound != report.rounds()
            || !all.equals(report.damages()) || !recoveries.equals(report.recoveries())
            || HeroBattleChapterScenario.outcome(units, hp, lastRound, maxRounds) != report.outcome()
            || report.outcome() == HeroBattleRoundUtils.Outcome.ONGOING) {
            throw new IllegalArgumentException("战斗最终结果不一致");
        }
    }

    /** 助战必须是活的第九位，只能和同队最低阵亡普通位互换。 */
    private static void verifyHelperEntry(HeroBattleHealingExecutor.Trace event, Map<Integer, Long> hp,
                                          Map<Integer, Integer> positions, Map<Integer, Integer> factions) {
        int source = event.sourceId();
        int target = event.targetId();
        int former = positions.get(target);
        int reserve = HeroBattleChapterScenario.RESERVE_POSITION;
        boolean earlierFallen = positions.entrySet().stream().anyMatch(entry -> entry.getValue() < former
                && factions.get(entry.getKey()).equals(factions.get(source)) && hp.get(entry.getKey()) == 0);
        if (event.configId() != 13_000_001 || positions.get(source) != reserve || hp.get(source) <= 0
                || former >= reserve || hp.get(target) != 0 || !factions.get(source).equals(factions.get(target))
                || earlierFallen) {
            throw new IllegalArgumentException("助战战报换位与实际存活队伍不一致");
        }
        positions.put(source, former);
        positions.put(target, reserve);
    }

    /** 判断尚未分出胜负，保留公会战替补的存活资格。 */
    private static boolean bothAlive(Map<Integer, Long> hp, Map<Integer, Integer> factions) {
        return hp.keySet().stream().filter(id -> hp.get(id) > 0).map(factions::get).distinct().count() == 2;
    }

    /** 只使用轮首实际在场者的当前速度，死亡或未入场助战不能决定先手。 */
    private static long fastest(int faction, Map<Integer, Long> hp, Map<Integer, Integer> factions,
                                Map<Integer, Integer> positions, ToLongFunction<Integer> speed) {
        return hp.keySet().stream().filter(id -> hp.get(id) > 0 && factions.get(id) == faction
                && positions.get(id) != HeroBattleChapterScenario.RESERVE_POSITION)
                .mapToLong(speed).max().orElse(Long.MIN_VALUE);
    }

    /** 记录来源及受术者，确保撤销双端速度时不会归还给其他人。 */
    private record SpeedBuff(HeroBattleBuffState.Entry entry, int targetId, int attribute, long amount) {}

    /** 重放真实速度变化，偷取的增益只登记原应撤回的值，直到移除时才改变速度。 */
    private static void updateSpeed(HeroBattleHealingExecutor.Trace event, List<HeroBattleChapterScenario.Unit> units,
                                    Map<Integer, HeroBattleAttributeState> speeds, Map<Long, SpeedBuff> buffs) {
        var entry = event.buff();
        var applied = entry == null ? null : buffs.get(entry.instanceId());
        long delta = event.speedDelta();
        int attribute = event.speedAttribute();
        boolean steal = entry != null && entry.spec().type() == 159;
        if (attribute == 0 && delta == 0 && applied == null && !steal) {
            return;
        }
        if (entry == null || (!steal && entry.spec().type() != 160 && entry.spec().type() != 161 && entry.spec().type() != 1202)
                || (steal && (attribute != 204 || entry.copiedFromEnemy() || entry.value() <= 0
                    || (event.kind().equals("buff.upsert") ? -entry.value() : entry.value()) != delta))
                || (attribute != 101 && attribute != 204) || (entry.spec().type() == 1202 && attribute != 204)
                || entry.spec().id() != event.configId()
                || entry.sourceId() != event.sourceId()) {
            throw new IllegalArgumentException("速度增量缺少对应属性Buff");
        }
        if (event.kind().equals("buff.upsert") && delta != 0 && applied == null) {
            buffs.put(entry.instanceId(), new SpeedBuff(entry, event.targetId(), attribute, delta));
            if (entry.copiedFromEnemy()) {
                return;
            }
        } else if (event.kind().equals("buff.remove") && applied != null
                && applied.entry().equals(entry)
                && applied.targetId() == event.targetId() && applied.attribute() == attribute
                && Math.negateExact(applied.amount()) == delta) {
            buffs.remove(entry.instanceId());
        } else {
            throw new IllegalArgumentException("速度Buff实例重复或移除增量不符");
        }
        speedState(event.targetId(), units, speeds).addBase(attribute, delta);
        if (steal) {
            speedState(event.sourceId(), units, speeds).addBase(attribute, -delta);
        }
    }

    private static HeroBattleAttributeState speedState(int unitId, List<HeroBattleChapterScenario.Unit> units,
                                                       Map<Integer, HeroBattleAttributeState> speeds) {
        return speeds.computeIfAbsent(unitId, id -> new HeroBattleAttributeState(units.stream()
            .filter(unit -> unit.id() == id).findFirst().orElseThrow().attributes()));
    }

    /** 通用生产来源使用正十进制全局uint32索引；历史审计别名另保留原固定准入。 */
    private static boolean indexedScenario(String scenario) {
        if (scenario == null || !scenario.matches("(?:audit:lineup|idle:chapter):[1-9][0-9]{0,9}")) {
            return false;
        }
        long index = Long.parseLong(scenario.substring(scenario.lastIndexOf(':') + 1));
        return index <= 4_294_967_295L;
    }

    /** 跳过阵亡单位，以及等待敌方替补进场而无目标的普通单位。 */
    private static void skipUnavailable(List<Integer> remaining, Map<Integer, Long> hp,
                                        Map<Integer, Integer> positions, Map<Integer, Integer> factions,
                                        boolean guildWar) {
        while (!remaining.isEmpty()) {
            int actor = remaining.getFirst();
            if (hp.get(actor) > 0 && (!guildWar || hp.entrySet().stream().anyMatch(entry -> entry.getValue() > 0
                    && !factions.get(entry.getKey()).equals(factions.get(actor))
                    && positions.get(entry.getKey()) != HeroBattleChapterScenario.RESERVE_POSITION))) {
                break;
            }
            remaining.removeFirst();
        }
    }
}
