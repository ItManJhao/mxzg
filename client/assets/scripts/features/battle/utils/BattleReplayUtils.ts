/** 校验配置关卡、竞技场和历史样本的 Protobuf 战报，整理有序播放步骤；服务端负责伤害和奖励。 */
import { BattleReplayQueue } from "./BattleReplayQueue";
import type {
    BattleReplayGoddessData,
    BattleReplayDragonData,
    BattleReplayStep,
    BattleReplayUnitData,
    ParsedBattleReplayData,
} from "../data/BattleUtilityData";
import { DRAGON_RULES } from "../../../game/config/DragonRules.generated";
import { GODDESS_FASHION_RULES } from "../../../game/config/GoddessFashionRules.generated";
import { ARENA_REPLAY_ROSTERS } from "../../../game/config/ArenaReplayRoster.generated";
import {
    REPLAY_DEATH_STATUS, REPLAY_PERIODIC, REPLAY_REFLECTION, REPLAY_REVIVAL, REPLAY_ROUND_HITS,
} from "../../../game/config/BattleLegacyActions.generated";
import { DAILY_DUNGEON_REPLAY_ROSTERS } from "../../../game/config/DailyGoldReplayRoster.generated";
import { DREAMLAND_REPLAY_ROSTERS } from "../../../game/config/DreamlandReplayRoster.generated";
import { GUILD_DUNGEON_REPLAY_ROSTERS } from "../../../game/config/GuildDungeonReplayRoster.generated";
import { GUILD_WORLD_BOSS_REPLAY_ROSTERS } from "../../../game/config/GuildWorldBossReplayRoster.generated";
import { FLOATING_ISLANDS_RULES } from "../../../game/config/FloatingIslandsRules.generated";
import { HADES_RULES } from "../../../game/config/HadesRules.generated";
import { RUINS_REPLAY_GUARDS } from "../data/RuinsReplayRoster.generated";
import { SHELTER_REPLAY_GUARDS } from "../../../game/config/ShelterReplayRoster.generated";
import { timeTowerGuards } from "../../../game/config/TimeTowerRules.generated";
import { TOWER_REPLAY_ROSTERS } from "../../../game/config/TowerReplayRoster.generated";
import { mxzg } from "../../../game/protocol/GameProtocol.generated";
import type { GuildWarGoddess } from "../../../game/protocol/Protocol";
import { RAINBOW_REPLAY_ROSTERS } from "../../rainbow/data/RainbowReplayConfig";

/** 生成器运行时64位值；校验时显式转换，实例身份保持字符串。 */
type WireLong = number | { toString(): string };
/** Protobuf解码形状；可选字段存在性仍须通过hasOwnProperty检查。 */
interface WireEvent {
    kind: string; sourceId: number; targetId: number; configId: number;
    skillLevel: number; skillType: number; actualHpChange: WireLong;
    reportedHpChange: WireLong; dead: boolean; buffInstanceId: WireLong;
    expiresAtRound: number; buffValue: WireLong; removalReason: string;
    /** max-hp 事件记录变更后的上限，旧战报无此字段。 */
    maxHp?: WireLong;
    /** 女神独立能量推进后的值，第三点触发技能后归零。 */
    goddessEnergy?: number;
    dragonNextRound?: number;
}
/** 协议单位：身份、阵营和生命各自独立，不用模板或ID推断阵营。 */
interface WireUnit {
    unitId: number; faction: number; templateId: number; level: number; position: number;
    initialHp: WireLong; maxHp: WireLong; finalHp: WireLong;
    /** 动态生命上限在本场有记录时保存终值，用于校验跨场战报。 */
    finalMaxHp?: WireLong;
    /** 新战报的旧口径输出总量，须区分字段缺失和0。 */
    totalDamage?: WireLong;
    /** 新战报的实际承伤总量，须独立校验安全整数范围。 */
    totalTakenDamage?: WireLong;
    /** 施法者的旧口径治疗量，包含溢出治疗并保留符号。 */
    totalRecovery?: WireLong;
    /** 本场冻结星级，旧战报允许缺失。 */
    star?: number;
    /** 开战时冻结的头像资源ID，旧战报可缺失。 */
    portraitIconId?: number;
    fashionId?: number;
}

/** 仅声明本适配器使用的解码字段，不手改生成代码。 */
interface WireReplay {
    /** 开战名称字段；缺失与空字符串不同，空串保留原战报语义。 */
    attackerName?: string;
    defenderName?: string;
    schemaVersion: number; scenario: string; rounds: number; outcome: string;
    units: WireUnit[];
    phases: Array<{ round: number; sourceId: number; events: WireEvent[] }>;
    /** 只有公会战当前允许独立的女神施法队列。 */
    goddesses?: BattleReplayGoddessData[];
    dragons?: BattleReplayDragonData[];
}

type WirePhase = WireReplay["phases"][number];
type ReplayBuff = {
    configId: number; appliedRound: number; expiresAtRound: number;
    sourceId: number; targetId: number; triggers: number;
};
type FallenUnit = {
    phase: WirePhase; skill: WireEvent | null; position: number;
    banished: boolean; validHit: boolean; cleaned: boolean;
};

export class BattleReplayUtils {
    /** 只校验回放结构和来源。星级、技能与解锁关系来自同源规则，不读取当前养成。 */
    private static validateDragons(entries: readonly BattleReplayDragonData[], allowed: boolean,
                                   defender: boolean): readonly BattleReplayDragonData[] {
        const seen = new Set<number>();
        return entries.map(dragon => {
            const level = DRAGON_RULES.levels[dragon.levelIndex];
            if (!allowed || !level || level.stage !== dragon.stage || level.relicUnlock !== dragon.relicUnlock
                || (dragon.faction !== 1 && !(defender && dragon.faction === 2))
                || dragon.unitId !== 20 + dragon.faction || seen.has(dragon.unitId)
                || dragon.slotSkills.length !== 4 || dragon.slotSkillLevels.length !== 4) {
                throw new Error("圣龙来源或等级无效");
            }
            seen.add(dragon.unitId);
            const skills = new Set<number>();
            dragon.slotSkills.forEach((skill, index) => {
                const rank = dragon.slotSkillLevels[index];
                if (!skill && !rank) return;
                const relic = DRAGON_RULES.relics[2010000 + rank * 1000 + (skill - 400000001) / 10000];
                if (!relic || relic.skill !== skill || relic.star !== rank || index >= dragon.relicUnlock || skills.has(skill)) {
                    throw new Error("圣龙技能、星级或空槽无效");
                }
                skills.add(skill);
            });
            return dragon;
        });
    }

    /** 识别森林之主、莫露可及三种天赋的 150 自体重生效果，供解析与表现预检共用。 */
    public static isSelfRebirthBuff(configId: number): boolean {
        return Number.isInteger(configId)
            && ((configId >= 3233301 && configId <= 3233303) || (configId >= 5074301 && configId <= 5074303)
                || this.isRebirthTalent(configId - 100));
    }

    /** 神佑 156、保命 157、圣灵 307 的入场监听，三档对应的 150 效果号均为监听号加 100。 */
    private static isRebirthTalent(id: number): boolean {
        return (id >= 8131101 && id <= 8131103) || (id >= 8181101 && id <= 8181103)
            || (id >= 8201101 && id <= 8201103);
    }

    /** 只记录真正从存活到死亡的命中。驱灵看击杀者当时的状态，周期命中看回合开始时的实例。 */
    private static recordDeath(event: WireEvent, phase: WirePhase, skill: WireEvent | null, position: number,
        buffs: ReadonlyMap<string, ReplayBuff>, periodic: readonly ReplayBuff[]): FallenUnit {
        const active = Array.from(buffs.values()).filter(buff => buff.expiresAtRound >= phase.round);
        const banished = active.some(buff => buff.targetId === event.sourceId && REPLAY_DEATH_STATUS[buff.configId] === 308);
        const validHit = skill ? this.skillHit(event, skill.sourceId, active)
            : !phase.sourceId && periodic.some(buff => {
                if (buff.targetId !== event.targetId || buff.sourceId !== event.sourceId) {
                    return false;
                }
                // 201 每回合触发，203 只在到期时触发。普通持续伤害直接引用原实例的配置号。
                const art = REPLAY_ROUND_HITS[buff.configId];
                return art ? art[0] === event.configId && (art[1] === 201 || buff.expiresAtRound === phase.round)
                    : buff.configId === event.configId;
            });
        return { phase, skill, position, banished, validHit, cleaned: false };
    }

    /** 技能内直接伤害归当前施法者。契约与感电沿用原施加者，反伤只指向本次攻击者。 */
    private static skillHit(hit: WireEvent, caster: number, active: readonly ReplayBuff[]): boolean {
        if (hit.sourceId === caster) {
            return true;
        }
        return active.some(buff => {
            const type = REPLAY_DEATH_STATUS[buff.configId] ?? REPLAY_REFLECTION[buff.configId];
            if (type === 199 || type === 1204) {
                return buff.sourceId === hit.sourceId && buff.targetId === hit.targetId;
            }
            return hit.targetId === caster && buff.targetId === hit.sourceId
                && (type === 232 || type === 312 || (type === 236 && buff.configId === hit.configId));
        });
    }

    /**
     * 圣灵限死亡后 1–5 回合的死者阶段，神佑、保命限同一死亡回调。每次只消耗本人同级监听。
     * 回复量仍按战报实回与溢出关系检查，服务端额外叠加的施疗、受疗属性不在战报内。
     */
    private static consumeRebirth(event: WireEvent, phase: WirePhase, skill: WireEvent | null,
        position: number, fallen: FallenUnit | undefined, buffs: ReadonlyMap<string, ReplayBuff>,
        exhausted: Map<string, number>): void {
        if (!fallen || !fallen.validHit || position === 9 || position !== fallen.position
            || event.sourceId !== event.targetId) {
            throw new Error("战报天赋复活来源或阵位无效");
        }
        const spirit = event.configId >= 8201201;
        const elapsed = phase.round - fallen.phase.round;
        const validWindow = spirit
            ? phase.sourceId === 0 && !skill && elapsed >= 1 && elapsed <= 5 && !fallen.banished
            : phase === fallen.phase && skill === fallen.skill && !fallen.cleaned;
        if (!validWindow) {
            throw new Error("战报天赋复活时点无效");
        }
        let instance: [string, ReplayBuff] | undefined;
        for (const [key, buff] of Array.from(buffs)) {
            if (buff.targetId !== event.targetId) {
                continue;
            }
            if (buff.configId === event.configId - 100 && buff.expiresAtRound >= phase.round) {
                instance = [key, buff];
            }
        }
        const limit = spirit ? 1 : 3;
        if (!instance || instance[1].triggers >= limit) {
            throw new Error("战报天赋复活缺少可用的同级监听");
        }
        const [key, buff] = instance;
        buff.triggers++;
        if (buff.triggers === limit) {
            exhausted.set(key, spirit ? fallen.phase.round : limit);
        }
    }

    /** 328 只在存活者的到期轮自然移除，或因冲突、叠层紧接同目标的新封魂。 */
    private static checkSealRemoval(event: WireEvent, previous: ReplayBuff, phase: WirePhase,
        index: number, casting: boolean, alive: boolean): void {
        const expired = event.removalReason === "expire" && alive && !phase.sourceId && !casting
            && phase.round === previous.expiresAtRound;
        // 冲突和叠层同时命中时，服务端先逐个记录 replace，最后才记录新实例。
        const next = phase.events[index + 1];
        const replaced = event.removalReason === "replace" && next?.targetId === event.targetId
            && REPLAY_DEATH_STATUS[next.configId] === 328
            && (next.kind === "buff.upsert" || (next.kind === "buff.remove" && next.removalReason === "replace"))
            && next.buffInstanceId.toString() !== event.buffInstanceId.toString();
        if (previous.sourceId !== event.sourceId || (!expired && !replaced)) {
            throw new Error("战报复活封魂清理无效");
        }
    }

    /** 将协议内的战报编码为播放器使用的字节；字段和完整事件链都通过后才交付。 */
    public static encodeVerified(replay: object): Uint8Array {
        const codec = (mxzg as unknown as { game: { BattleReplay: {
            verify(value: object): string | null;
            encode(value: object): { finish(): Uint8Array };
        } } }).game.BattleReplay;
        const error = codec.verify(replay);
        if (error) {
            throw new Error("战报协议字段无效：" + error);
        }
        const bytes = codec.encode(replay).finish();
        this.parse(bytes);
        return bytes;
    }

    /** 读取已校验战报的冻结名称；缺失返回null，不读取当前角色资料。 */
    public static names(bytes: Uint8Array): ParsedBattleReplayData["names"] {
        return this.parse(bytes).names;
    }
    /** 校验整包后保留服务器单位身份、模板及站位，展示层不再把所有人塞入首槽。 */
    public static units(bytes: Uint8Array): readonly BattleReplayUnitData[] {
        return this.parse(bytes).units;
    }

    /** 完整校验原始战报，只向仅需播放步骤的调用方返回步骤。 */
    public static decode(bytes: Uint8Array): readonly BattleReplayStep[] {
        return this.parse(bytes).steps;
    }

    /** 校验双方阵容和开场、结束生命，公会战可各带一个第九助阵位。 */
    public static validateUnits(units: readonly WireUnit[], carriesDefeatedAllies = false,
        carriesDefeatedDefenders = false, carriesReserve = false): readonly BattleReplayUnitData[] {
        const maxPosition = carriesReserve ? 9 : 8;
        if (units.length < 2 || units.length > 2 * maxPosition) throw new Error("战报单位数量无效");
        const ids = new Set<number>();
        const seats = new Set<string>();
        const factions = new Set<number>();
        const result = units.map(unit => {
            this.required(unit, ["level", "faction", "maxHp"]);
            if (!Number.isInteger(unit.unitId) || unit.unitId <= 0 || ids.has(unit.unitId)
                || (unit.faction !== 1 && unit.faction !== 2)
                || !Number.isInteger(unit.position) || unit.position < 1 || unit.position > maxPosition
                || !Number.isInteger(unit.templateId) || unit.templateId <= 0) {
                throw new Error("战报单位身份或阵营站位无效");
            }
            if (!Number.isInteger(unit.level) || unit.level < 1) throw new Error("战报单位等级无效");
            const seat = unit.faction + ":" + unit.position;
            if (seats.has(seat)) throw new Error("战报同侧站位重复");
            ids.add(unit.unitId);
            seats.add(seat);
            factions.add(unit.faction);
            const initialHp = this.integer(unit.initialHp);
            const maxHp = this.integer(unit.maxHp);
            const finalHp = this.integer(unit.finalHp);
            const finalMaxHp = Object.prototype.hasOwnProperty.call(unit, "finalMaxHp")
                ? this.integer(unit.finalMaxHp!) : maxHp;
            const totalDamage = Object.prototype.hasOwnProperty.call(unit, "totalDamage") ? this.integer(unit.totalDamage!) : null;
            const totalTakenDamage = Object.prototype.hasOwnProperty.call(unit, "totalTakenDamage") ? this.integer(unit.totalTakenDamage!) : null;
            const totalRecovery = Object.prototype.hasOwnProperty.call(unit, "totalRecovery") ? this.integer(unit.totalRecovery!, true) : null;
            const portraitIconId = Object.prototype.hasOwnProperty.call(unit, "portraitIconId") ? this.integer(unit.portraitIconId!) : null;
            if (portraitIconId !== null && portraitIconId <= 0) {
                throw new Error("战报历史头像ID无效");
            }
            const fashionId = Object.prototype.hasOwnProperty.call(unit, "fashionId") ? unit.fashionId : undefined;
            if (fashionId && portraitIconId !== fashionId) {
                throw new Error("战报历史皮肤与头像不匹配");
            }
            const star = Object.prototype.hasOwnProperty.call(unit, "star") ? this.integer(unit.star!) : null;
            if (star !== null && (star < 1 || star > 14)) {
                throw new Error("战报星级范围无效");
            }
            const lowHpAllowed = unit.faction === 1 ? carriesDefeatedAllies : carriesDefeatedDefenders;
            if (maxHp <= 0 || finalMaxHp <= 0 || (initialHp === 0 && !lowHpAllowed)
                || initialHp > maxHp || finalHp > finalMaxHp) {
                throw new Error("战报单位生命范围无效");
            }
            return Object.freeze({unitId: unit.unitId, faction: unit.faction, templateId: unit.templateId,
                level: unit.level, position: unit.position, initialHp, maxHp, finalHp, finalMaxHp, totalDamage, totalTakenDamage,
                totalRecovery, star, portraitIconId, fashionId});
        });
        if (factions.size !== 2) throw new Error("战报缺少对战阵营");
        return Object.freeze(result);
    }

    /**
     * 解码并校验各玩法战报，公会战支持助阵换位、独立女神施法及接力时继承的生命。
     * 死亡到可行动只接受同阵营复活，单独按事件校验动态生命上限及治疗溢出量。
     * 同阶段保留权威反击顺序，回合伤害先于过期时按死亡移除已登记实例。
     * 校验失败保留原错误，不交付部分结果。成功仅确认战报数据有效，技能表现资源另行核对。
     */
    public static parse(bytes: Uint8Array): ParsedBattleReplayData {
        if (!bytes.length || bytes.length > 256 * 1024) {
            throw new Error("战报大小无效");
        }
        const codec = (mxzg as unknown as {
            game: { BattleReplay: { decode(bytes: Uint8Array): WireReplay } }
        }).game.BattleReplay;
        const report = codec.decode(bytes);
        for (const name of ["attackerName", "defenderName"] as const) {
            if (Object.prototype.hasOwnProperty.call(report, name)
                && (typeof report[name] !== "string" || report[name]!.length > 128
                    || /[\u0000-\u001f\u007f]/.test(report[name]!))) {
                throw new Error("战报双方名称无效");
            }
        }
        const chapter = this.chapterScenario(report.scenario);
        const configuredRoster = this.configuredRoster(report.scenario);
        const dreamland = !!configuredRoster && report.scenario.startsWith("dreamland:");
        const guildDungeon = !!configuredRoster && report.scenario.startsWith("guild-dungeon:");
        const trial = /^trial:[1-3]:(?:[1235679]|1[01345789])$/.test(report.scenario);
        const playerArena = /^arena:pvp:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(report.scenario);
        const worldBossPlunder = /^world-boss-plunder:(?:[1-9]|1[0-5])$/.test(report.scenario);
        const guildWar = /^guild-war:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(report.scenario);
        const indexedRoster = !!chapter || !!configuredRoster || playerArena || trial || worldBossPlunder || guildWar;
        const hades = !!configuredRoster && report.scenario.startsWith("hades:");
        const maxRounds = hades ? HADES_RULES.roundLimit : dreamland ? 10
            : playerArena || (configuredRoster && report.scenario.startsWith("arena:")) ? 20 : 15;
        if (report.schemaVersion !== 1 || (!indexedRoster && ["main:1:1:1", "main:1:1:2", "main:1:1:3", "audit:charm", "audit:charm-death", "audit:control-teams", "audit:frozen", "audit:nanako", "audit:dark-cutter-bleed"].indexOf(report.scenario) < 0)
            || (!indexedRoster && report.units.length !== ((["audit:control-teams", "audit:charm", "audit:charm-death"].includes(report.scenario)) ? 4 : (report.scenario === "main:1:1:3" || report.scenario === "audit:frozen") ? 3 : 2)) || report.rounds < 1 || report.rounds > maxRounds) {
            throw new Error("战报版本或场景不支持");
        }
        const ruinsSecond = !!configuredRoster && report.scenario.startsWith("ruins:") && report.scenario.endsWith(":2");
        const roster = this.validateUnits(report.units, dreamland || trial || guildWar || ruinsSecond, trial || guildWar, guildWar);
        const companionsAllowed = indexedRoster && !report.scenario.startsWith("shelter:") && !report.scenario.startsWith("idle:");
        const defenderAllowed = playerArena || trial || guildWar || worldBossPlunder;
        const goddesses = this.validateGoddesses(report.goddesses ?? [], guildWar, companionsAllowed, defenderAllowed);
        const dragons = this.validateDragons(report.dragons ?? [], companionsAllowed, defenderAllowed);
        const byDragonId = new Map(dragons.map(unit => [unit.unitId, unit]));
        const byGoddessId = new Map(goddesses.map(unit => [unit.unitId, unit]));
        const goddessEnergy = new Map(goddesses.map(unit => [unit.unitId, unit.initialEnergy]));
        if (configuredRoster) {
            this.validateConfiguredRoster(report.scenario, roster, configuredRoster);
        }
        if (guildDungeon && roster.some(unit => unit.faction === 1 && unit.initialHp !== unit.maxHp)) {
            throw new Error("公会副本只继承首领剩余生命");
        }
        const hp = new Map<number, number>();
        const maximumHp = new Map(roster.map(unit => [unit.unitId, unit.maxHp]));
        const faction = new Map(roster.map(unit => [unit.unitId, unit.faction]));
        const positions = new Map(roster.map(unit => [unit.unitId, unit.position]));
        const expected = report.scenario === "audit:charm-death"
            ? [[1, 1, 10105011, 2, 50], [2, 2, 10101001, 5, 25], [3, 2, 10101001, 6, 25], [4, 2, 10101001, 7, 25]]
            : report.scenario === "audit:charm"
            ? [[1, 1, 10105011, 2, 100], [2, 2, 10101001, 5, 100], [3, 2, 10101001, 6, 100], [4, 2, 10101001, 7, 100]]
            : report.scenario === "audit:dark-cutter-bleed"
            ? [[1, 1, 10505005, 2, 100], [2, 2, 10505005, 2, 100]]
            : report.scenario === "audit:nanako"
            ? [[1, 1, 10205023, 2, 100], [2, 2, 10205023, 2, 100]]
            : report.scenario === "audit:control-teams"
            ? [[1, 1, 10101001, 2, 1], [4, 1, 10101001, 1, 1], [2, 2, 10101001, 2, 2], [3, 2, 10104004, 3, 2]]
            : (report.scenario === "main:1:1:3" || report.scenario === "audit:frozen")
            ? [[1, 1, 10101001, 2, 1], [2, 2, 10101001, 2, 2], [3, 2, 10104004, 3, 2]]
            : [[1, 1, 10101001, 2, 1], [2, 2, report.scenario === "main:1:1:2" ? 10505005 : 10101001, 2,
                report.scenario === "main:1:1:2" ? 2 : 1]];
        for (const unit of roster) {
            if (indexedRoster) {
                const expectedId = unit.position === 9 ? 16 + unit.faction
                    : unit.position + (unit.faction === 2 ? 8 : 0);
                if (unit.unitId !== expectedId) throw new Error("阵容战报身份无效");
            } else {
                const entry = expected.find(value => value[0] === unit.unitId);
                if (!entry || unit.faction !== entry[1] || unit.templateId !== entry[2]
                    || unit.position !== entry[3] || unit.level !== entry[4]) {
                    throw new Error("战报单位无效");
                }
            }
            hp.set(unit.unitId, unit.initialHp);
        }
        const bothAlive = () => [1, 2].every(side => roster.some(unit =>
            unit.faction === side && hp.get(unit.unitId)! > 0));
        const queue = new BattleReplayQueue(roster, hp, report.scenario);
        const steps: BattleReplayStep[] = [];
        // 记录真实实例施加时点和原期限；一次属性仍有实例，下一回合过期不能凭配置ID猜测。
        const buffs = new Map<string, ReplayBuff>();
        const fallen = new Map<number, FallenUnit>();
        // 同一入场天赋不能靠重装监听刷新次数。助阵英雄只在实际上场时安装。
        const installed = new Set<string>();
        // 一场内同一方只可动用一名候补，后续对局由新战报名册确定剩余助阵。
        const promotedSides = new Set<number>();
        let round = 0;
        for (const phase of report.phases) {
            if (phase.sourceId === 0) {
                if (phase.round !== round + 1) throw new Error("战报回合不连续");
                round = phase.round;
            } else if (!hp.has(phase.sourceId) || positions.get(phase.sourceId) === 9 || phase.round !== round || round === 0) {
                throw new Error("战报出手阶段无效");
            }
            queue.beginPhase(phase.sourceId, round);
            let skill: WireEvent | null = null;
            // 回合阶段内每位女神只推进一次，能量归零必须紧随真实技能起止。
            const dragonCasts = new Set<number>();
            const slot = (round - 1) % 4;
            const goddessTicks = new Set<number>();
            let castingGoddess: number | null = null;
            const deathsInPhase = new Set<number>();
            const exhausted = new Map<string, number>();
            // 回合开始时已入队的持续伤害即使被本回合清心移除，仍会执行这一次。
            const periodic = phase.sourceId ? [] : Array.from(buffs.values()).filter(buff =>
                buff.expiresAtRound >= round && (REPLAY_PERIODIC.includes(buff.configId) || REPLAY_ROUND_HITS[buff.configId]));
            const helpers = new Set<number>();
            for (const [eventIndex, event] of phase.events.entries()) {
                const goddessTick = event.kind === "goddess-energy";
                // 只有公会战的出战女神可以成为事件来源，普通场仅保存外观。
                const goddess = guildWar ? byGoddessId.get(event.sourceId) : undefined;
                const dragon = byDragonId.get(event.sourceId);
                const dragonBegin = dragon && event.kind === "skill.begin";
                if (Object.prototype.hasOwnProperty.call(event, "dragonNextRound") !== !!dragonBegin
                    || (dragonBegin && event.dragonNextRound !== round + 3)
                    || (goddessTick && dragonCasts.size > 0)) {
                    throw new Error("圣龙冷却或女神次序无效");
                }
                if ((!hp.has(event.sourceId) && !goddess && !dragon) || (!hp.has(event.targetId) && !goddessTick)
                    || event.configId <= 0 || (castingGoddess !== null && event.kind !== "skill.begin")) {
                    throw new Error("战报事件单位或配置无效");
                }
                const isSkill = event.kind === "skill.begin" || event.kind === "skill.end";
                const isHealthChange = event.kind === "damage" || event.kind === "recovery" || event.kind === "revival";
                const isBuff = event.kind === "buff.upsert" || event.kind === "buff.remove";
                const hpLimit = event.kind === "max-hp";
                if (Object.prototype.hasOwnProperty.call(event, "maxHp") !== hpLimit) {
                    throw new Error("战报生命上限事件字段无效");
                }
                if (Object.prototype.hasOwnProperty.call(event, "goddessEnergy") !== goddessTick) {
                    throw new Error("战报女神能量字段无效");
                }
                if (isSkill) {
                    this.required(event, ["skillLevel", "skillType"]);
                    if (!Number.isInteger(event.skillLevel) || event.skillLevel < 0
                        || (event.skillType !== 1 && event.skillType !== 2)) {
                        throw new Error("战报技能等级或类型无效");
                    }
                }
                if (isHealthChange) this.required(event, ["actualHpChange", "reportedHpChange", "dead"]);
                if (isBuff) {
                    this.required(event, ["buffInstanceId", "expiresAtRound", "buffValue"]);
                    const previousRoundExpiry = event.kind === "buff.remove" && phase.sourceId === 0
                        && event.expiresAtRound === round - 1 && (event.removalReason === "expire"
                            || (event.removalReason === "death" && deathsInPhase.has(event.targetId)
                                && hp.get(event.targetId) === 0));
                    if (!Number.isInteger(event.expiresAtRound) || event.expiresAtRound <= 0
                        || (event.expiresAtRound < round && !previousRoundExpiry)) {
                        throw new Error("Buff期限无效");
                    }
                }
                if (event.kind === "buff.remove") {
                    this.required(event, ["removalReason"]);
                    // 晓的追加斩击只能移除施法者刚消耗的原怒气实例。
                    const angerConsumed = event.removalReason === "anger-consumed" && skill?.configId === 101050213
                        && skill.sourceId === event.sourceId && event.sourceId === event.targetId
                        && event.configId >= 1214201 && event.configId <= 1214206;
                    if (!angerConsumed && ["expire", "death", "replace", "dispel", "trigger-limit", "shield-depleted",
                        "break-ice", "pure-heart", "counter-crit", "wake", "detonate"].indexOf(event.removalReason) < 0) {
                        throw new Error("Buff移除原因无效");
                    }
                    if (event.removalReason === "shield-depleted"
                        && !this.hasShieldHit(phase.events, eventIndex, event.targetId)) {
                        throw new Error("护盾耗尽缺少同阶段命中");
                    }
                }
                switch (event.kind) {
                    case "goddess-energy": {
                        const energy = (goddessEnergy.get(event.sourceId)! + 1) % 3;
                        if (!goddess || phase.sourceId !== 0 || skill || goddessTicks.has(event.sourceId)
                            || event.sourceId !== event.targetId || goddess.goddess.skillId !== event.configId
                            || event.goddessEnergy !== energy) {
                            throw new Error("战报女神能量变更无效");
                        }
                        goddessTicks.add(event.sourceId);
                        goddessEnergy.set(event.sourceId, energy);
                        if (energy === 0) {
                            castingGoddess = event.sourceId;
                        }
                        break;
                    }
                    case "skill.begin": {
                        const goddessCasting = goddess && phase.sourceId === 0 && castingGoddess === event.sourceId
                            && event.configId === goddess.goddess.skillId && event.skillLevel === goddess.goddess.skillLevel
                            && event.skillType === 1;
                        if (dragon) {
                            if (skill || castingGoddess !== null || phase.sourceId !== 0 || dragonCasts.has(event.sourceId)
                                || !bothAlive() || !hp.get(event.targetId) || faction.get(event.targetId) === dragon.faction
                                || event.configId !== dragon.slotSkills[slot] || event.skillLevel !== dragon.slotSkillLevels[slot]
                                || event.skillType !== 1) {
                                throw new Error("圣龙技能槽、目标或回合无效");
                            }
                            dragonCasts.add(event.sourceId);
                        } else if (skill || Math.floor(event.configId / 100000000) === 4
                            || (castingGoddess !== null ? !goddessCasting : !queue.consume(event))) {
                            throw new Error("技能开始顺序无效");
                        }
                        castingGoddess = null;
                        skill = event;
                        break;
                    }
                    case "skill.end":
                        if (!skill || event.configId !== skill.configId || event.sourceId !== skill.sourceId
                            || event.targetId !== skill.targetId || event.skillType !== skill.skillType
                            || event.skillLevel !== skill.skillLevel) {
                            throw new Error("技能结束不匹配");
                        }
                        queue.endCast();
                        skill = null;
                        break;
                    case "presentation":
                        if (!skill) throw new Error("表现缺少技能上下文");
                        break;
                    case "damage": {
                        if (!Object.prototype.hasOwnProperty.call(event, "actualHpChange")) {
                            throw new Error("战报缺少实际扣血");
                        }
                        const change = this.integer(event.actualHpChange, true);
                        const next = hp.get(event.targetId)! + change;
                        if (change > 0 || next < 0 || !Number.isSafeInteger(next)
                            || !Object.prototype.hasOwnProperty.call(event, "dead") || event.dead !== (next === 0)) {
                            throw new Error("战报扣血或死亡状态无效");
                        }
                        hp.set(event.targetId, next);
                        queue.damage(event.sourceId, event.targetId, event.configId, skill?.sourceId,
                            this.integer(event.reportedHpChange, true), maximumHp.get(event.targetId)!);
                        if (event.dead) {
                            deathsInPhase.add(event.targetId);
                            if (change < 0) {
                                fallen.set(event.targetId, this.recordDeath(event, phase, skill,
                                    positions.get(event.targetId)!, buffs, periodic));
                            }
                        }
                        break;
                    }
                    case "helper-enter": {
                        const targetPosition = positions.get(event.targetId)!;
                        const side = faction.get(event.sourceId)!;
                        if (!guildWar || phase.sourceId !== 0 || event.configId !== 13000001
                            || promotedSides.has(side) || positions.get(event.sourceId) !== 9 || hp.get(event.sourceId)! <= 0
                            || faction.get(event.targetId) !== side || targetPosition === 9 || hp.get(event.targetId) !== 0
                            || roster.some(unit => unit.faction === side && positions.get(unit.unitId)! < targetPosition
                                && hp.get(unit.unitId) === 0)) {
                            throw new Error("助阵替换位置无效");
                        }
                        positions.set(event.sourceId, targetPosition);
                        positions.set(event.targetId, 9);
                        helpers.add(event.sourceId);
                        promotedSides.add(side);
                        break;
                    }
                    case "max-hp": {
                        const next = this.integer(event.maxHp!);
                        if (!guildWar || next <= maximumHp.get(event.targetId)! || next < hp.get(event.targetId)!
                            || ["actualHpChange", "reportedHpChange", "dead"].some(
                                field => Object.prototype.hasOwnProperty.call(event, field))) {
                            throw new Error("战报生命上限变更无效");
                        }
                        maximumHp.set(event.targetId, next);
                        break;
                    }
                    case "recovery":
                    case "revival": {
                        const before = hp.get(event.targetId)!;
                        const target = roster.find(unit => unit.unitId === event.targetId)!;
                        const maximum = maximumHp.get(event.targetId)!;
                        const change = this.integer(event.actualHpChange, true);
                        const reported = this.integer(event.reportedHpChange, true);
                        const next = before + change;
                        const reviving = event.kind === "revival";
                        if (reviving) {
                            const source = roster.find(unit => unit.unitId === event.sourceId);
                            if (!source) {
                                throw new Error("战报复活来源无效");
                            }
                            if (before !== 0 || change <= 0 || source.faction !== target.faction) {
                                throw new Error("战报复活目标或技能上下文无效");
                            }
                            if (Array.from(buffs.values()).some(buff => buff.targetId === event.targetId
                                && REPLAY_DEATH_STATUS[buff.configId] === 328)) {
                                throw new Error("战报复活受封魂限制");
                            }
                            if (this.isRebirthTalent(event.configId - 100)) {
                                this.consumeRebirth(event, phase, skill, positions.get(event.targetId)!,
                                    fallen.get(event.targetId), buffs, exhausted);
                            } else if (this.isSelfRebirthBuff(event.configId)
                                ? source.unitId !== target.unitId || !deathsInPhase.has(event.targetId) || (!skill && phase.sourceId !== 0)
                                : !skill || !REPLAY_REVIVAL.includes(event.configId)) {
                                throw new Error("战报复活目标或技能上下文无效");
                            }
                            fallen.delete(event.targetId);
                            queue.revive(event.configId, event.sourceId, event.targetId, skill?.sourceId);
                        }
                        if ((!reviving && before <= 0) || next <= 0 || next > maximum || !Number.isSafeInteger(next)
                            || event.dead || change !== Math.min(reported, maximum - before)) {
                            throw new Error(reviving ? "战报复活血量或溢出量无效" : "战报治疗血量或溢出量无效");
                        }
                        hp.set(event.targetId, next);
                        break;
                    }
                    case "buff.upsert": {
                        const key = event.targetId + ":" + this.instance(event.buffInstanceId);
                        const existing = buffs.get(key);
                        const type = REPLAY_DEATH_STATUS[event.configId];
                        // 普通护盾可刷新数值，但封魂、驱灵和复活被动不能被其他效果复用实例号覆盖。
                        if (existing && (this.isRebirthTalent(existing.configId)
                            || [308, 328].includes(REPLAY_DEATH_STATUS[existing.configId]) || type === 308 || type === 328)) {
                            throw new Error("战报复活关联实例被覆盖");
                        }
                        if (type === 308 && (event.sourceId !== event.targetId || event.expiresAtRound < 999)) {
                            throw new Error("战报复活驱灵监听无效");
                        }
                        if (this.isRebirthTalent(event.configId)) {
                            const family = event.targetId + ":" + Math.trunc(event.configId / 100);
                            if (event.sourceId !== event.targetId || phase.sourceId || skill || installed.has(family)
                                || (round !== 1 && !helpers.has(event.targetId)) || positions.get(event.targetId) === 9
                                || !hp.get(event.targetId) || buffs.has(key) || event.buffValue.toString() !== "0") {
                                throw new Error("战报天赋复活监听安装无效");
                            }
                            installed.add(family);
                        }
                        queue.install(key, event.configId, event.sourceId, event.targetId, skill !== null,
                            event.expiresAtRound);
                        buffs.set(key, { configId: event.configId, appliedRound: round, expiresAtRound: event.expiresAtRound,
                            sourceId: event.sourceId, targetId: event.targetId, triggers: 0 });
                        break;
                    }
                    case "buff.remove": {
                        const key = event.targetId + ":" + this.instance(event.buffInstanceId);
                        const previous = buffs.get(key);
                        if (this.isRebirthTalent(event.configId)) {
                            const expectedValue = exhausted.get(key);
                            const consumed = event.removalReason === "trigger-limit";
                            if (previous?.configId !== event.configId || event.sourceId !== event.targetId
                                || consumed !== (expectedValue !== undefined)
                                || (!consumed && (event.configId < 8201101 || event.removalReason !== "dispel"
                                    || !deathsInPhase.has(event.targetId)))
                                || (consumed && event.buffValue.toString() !== String(expectedValue))) {
                                throw new Error("战报天赋复活监听移除无效");
                            }
                            exhausted.delete(key);
                        }
                        if (!previous || previous.configId !== event.configId) throw new Error("移除了不存在的Buff");
                        // 常驻驱灵不参与普通清理。180 死亡回调先重生后清理。
                        const type = REPLAY_DEATH_STATUS[event.configId];
                        if (type === 308) {
                            throw new Error("战报复活驱灵监听不可移除");
                        }
                        if (type === 328) {
                            this.checkSealRemoval(event, previous, phase, eventIndex, skill !== null, hp.get(event.targetId)! > 0);
                        }
                        const death = fallen.get(event.targetId);
                        if (death && event.removalReason === "death") {
                            death.cleaned = true;
                        }
                        if (previous.expiresAtRound !== event.expiresAtRound
                            || (event.removalReason === "expire" && event.expiresAtRound < round
                                && previous.appliedRound !== event.expiresAtRound)) {
                            throw new Error("Buff移除期限与原实例不一致");
                        }
                        queue.remove(key, event.configId, event.sourceId, event.targetId, event.removalReason,
                            event.expiresAtRound, skill !== null);
                        buffs.delete(key);
                        break;
                    }
                    default: throw new Error("战报效果尚未支持：" + event.kind);
                }
                steps.push(Object.freeze({ round, kind: event.kind, sourceId: event.sourceId,
                    targetId: event.targetId, configId: event.configId,
                    skillLevel: isSkill ? event.skillLevel : null,
                    skillType: isSkill ? event.skillType : null,
                    actualHpChange: isHealthChange ? this.integer(event.actualHpChange, true) : null,
                    reportedHpChange: isHealthChange ? this.integer(event.reportedHpChange, true) : null,
                    activeSkillDamage: event.kind === "damage" && skill?.skillType === 1,
                    dead: isHealthChange ? event.dead : null,
                    buffInstanceId: isBuff ? this.instance(event.buffInstanceId) : null,
                    expiresAtRound: isBuff ? event.expiresAtRound : null,
                    buffValue: isBuff ? event.buffValue.toString() : null,
                    removalReason: event.kind === "buff.remove" ? event.removalReason : null,
                    ...(hpLimit ? { maxHpAfter: maximumHp.get(event.targetId)! } : {}),
                    ...(dragonBegin ? { dragonNextRound: event.dragonNextRound } : {}),
                    ...(goddessTick ? { goddessEnergy: event.goddessEnergy } : {}),
                    hpByUnit: Object.freeze(Array.from(hp).reduce((snapshot, [id, value]) => {
                        snapshot[id] = value;
                        return snapshot;
                    }, {} as Record<number, number>)) }));
            }
            if (skill || castingGoddess !== null) throw new Error("战报技能未结束");
            if (exhausted.size) {
                throw new Error("战报天赋复活缺少原实例消耗");
            }
            if (phase.sourceId === 0 && dragons.length && bothAlive()
                && dragons.some(dragon => dragon.slotSkills[slot] && !dragonCasts.has(dragon.unitId))) {
                throw new Error("圣龙缺失已到回合的技能");
            }
            queue.finishPhase();
            if (phase.sourceId === 0) {
                // 旧BattleController：回合准备1秒，有回合前Buff再停2秒；控制跳过行动也保留可见状态。
                steps.push(Object.freeze({
                    round, kind: "round.ready", sourceId: 0, targetId: 0, configId: 0,
                    readySeconds: phase.events.some(event => event.kind === "buff.upsert" || event.kind === "buff.remove") ? 3 : 1,
                    skillLevel: null, skillType: null, actualHpChange: null, reportedHpChange: null,
                    dead: null, buffInstanceId: null, expiresAtRound: null, buffValue: null, removalReason: null,
                    hpByUnit: Object.freeze(Array.from(hp).reduce((snapshot, [id, value]) => {
                        snapshot[id] = value;
                        return snapshot;
                    }, {} as Record<number, number>))
                }));
            }
        }
        if (round !== report.rounds) throw new Error("战报总回合不匹配");
        if (goddesses.some(unit => goddessEnergy.get(unit.unitId) !== unit.finalEnergy)) {
            throw new Error("战报女神最终能量不匹配");
        }
        for (const unit of roster) {
            if (hp.get(unit.unitId) !== unit.finalHp || maximumHp.get(unit.unitId) !== unit.finalMaxHp) {
                throw new Error("战报最终血量或上限不匹配");
            }
        }
        const attackersAlive = roster.some(unit => unit.faction === 1 && hp.get(unit.unitId)! > 0);
        const defendersAlive = roster.some(unit => unit.faction === 2 && hp.get(unit.unitId)! > 0);
        const outcome = !attackersAlive ? "DEFENDER_WIN" : !defendersAlive ? "ATTACKER_WIN"
            : round === maxRounds ? "DEFENDER_WIN" : "ONGOING";
        if (outcome === "ONGOING" || report.outcome !== outcome) throw new Error("战报胜负无效");
        return Object.freeze({
            scenario: report.scenario,
            steps: Object.freeze(steps),
            units: roster,
            goddesses,
            dragons,
            maxRounds,
            outcome,
            names: Object.freeze({
                attacker: Object.prototype.hasOwnProperty.call(report, "attackerName") ? report.attackerName! : null,
                defender: Object.prototype.hasOwnProperty.call(report, "defenderName") ? report.defenderName! : null,
            }),
        });
    }

    /** 普通场只允许默认女神的零能量幻化快照。旧公会战可没有幻化，仍校验出战女神和能量。 */
    private static validateGoddesses(goddesses: readonly BattleReplayGoddessData[], guildWar: boolean,
                                    allowed: boolean, defender: boolean): readonly BattleReplayGoddessData[] {
        if ((!allowed && goddesses.length !== 0) || goddesses.length > 2) {
            throw new Error("战报女神场景无效");
        }
        const units = new Set<number>();
        return Object.freeze(goddesses.map(unit => {
            const value = unit.goddess;
            const hasFashion = value && Object.prototype.hasOwnProperty.call(value, "fashionId");
            if ((unit.faction !== 1 && !(defender && unit.faction === 2)) || unit.unitId !== 18 + unit.faction || units.has(unit.unitId)
                || !value || ![10101, 10201, 10301, 10401, 10501].includes(value.type)
                || (hasFashion && !GODDESS_FASHION_RULES.fashions.some(entry => entry.fashionId === value.fashionId))
                || (!guildWar && (!hasFashion || value.type !== 10101 || unit.initialEnergy !== 0 || unit.finalEnergy !== 0))
                || value.skillId !== 200000001 + (value.type - 10001) * 100
                || !Number.isInteger(value.level) || value.level < 1 || !Number.isInteger(value.skillLevel) || value.skillLevel < 1
                || !Number.isInteger(value.breakLevel) || value.breakLevel < 0 || !Number.isInteger(value.skin)
                || value.skin < 1 || value.skin > 3
                || ![unit.initialEnergy, unit.finalEnergy].every(energy => Number.isInteger(energy) && energy >= 0 && energy < 3)) {
                throw new Error("战报女神快照无效");
            }
            units.add(unit.unitId);
            return Object.freeze({ ...unit, goddess: Object.freeze({ ...value }) });
        }));
    }

    /** 按战报场景定位同源守军，世界首领使用每日轮换配置，圣殿按实际进化档定位。 */
    private static configuredRoster(scenario: string): readonly (readonly [number, number, number, number])[] | undefined {
        const timeTower = /^timetower:([1-9][0-9]{0,2}|1000)$/.exec(scenario);
        if (timeTower) {
            const guards = timeTowerGuards(Number(timeTower[1]));
            return guards.length === 6 ? guards : undefined;
        }
        if (scenario.startsWith("floating:")) {
            // 旧场次按冻结的上海自然日核验。UTC 仅用来拒绝诸如 2 月 30 日的无效日期。
            const day = scenario.slice("floating:".length);
            if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day) || day.startsWith("0000")) {
                return undefined;
            }
            const date = new Date(day + "T00:00:00Z");
            const row = FLOATING_ISLANDS_RULES.boss;
            return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day
                ? [[row.position, row.templateId, row.level, row.star]] : undefined;
        }
        if (scenario.startsWith("hades:")) {
            const row = HADES_RULES.floors.find(entry => scenario === `hades:${entry.domain}:${entry.floor}`);
            return row && [[row.position, row.templateId, row.level, row.star]];
        }
        const ruins = /^ruins:([1-9][0-9]{0,2}):([12])$/.exec(scenario);
        if (ruins) {
            const guards = RUINS_REPLAY_GUARDS.filter(([mission, wave]) =>
                mission === Number(ruins[1]) && wave === Number(ruins[2]));
            return guards.length === 6 ? guards.map(([, , pos, template, level, star]) =>
                [pos, template, level, star] as const) : undefined;
        }
        const shelter = /^shelter:([1-9][0-9]?|1[0-9]{2}|200):([1-5])$/.exec(scenario);
        if (shelter) {
            const index = (Number(shelter[1]) - 1) * 5 + Number(shelter[2]) - 1;
            const [, , template, level, star] = SHELTER_REPLAY_GUARDS[index];
            return [[6, template, level, star]];
        }
        const dreamland = /^dreamland:([1-9][0-9]*)$/.exec(scenario);
        if (dreamland) {
            return DREAMLAND_REPLAY_ROSTERS[Number(dreamland[1])];
        }
        const guildDungeon = /^guild-dungeon:([1-9][0-9]*)$/.exec(scenario);
        if (guildDungeon) {
            return GUILD_DUNGEON_REPLAY_ROSTERS[Number(guildDungeon[1])];
        }
        const worldBoss = /^world-boss:([1-9][0-9]*)$/.exec(scenario);
        if (worldBoss) {
            return GUILD_WORLD_BOSS_REPLAY_ROSTERS[Number(worldBoss[1])];
        }
        const rainbow = /^rainbow:([1-3]):([1-9][0-9]{0,2}|1000)$/.exec(scenario);
        if (rainbow) {
            const config = RAINBOW_REPLAY_ROSTERS[Number(rainbow[1])];
            const guardian = config?.levels[Number(rainbow[2]) - 1];
            if (!config || !guardian) {
                return undefined;
            }
            const [formationIndex, level, star] = guardian;
            return config.formations[formationIndex].map(([position, template]) => [position, template, level, star] as const);
        }
        const indexed = /^(tower|arena):([1-9][0-9]*)$/.exec(scenario);
        if (indexed) {
            const source = indexed[1] === "tower" ? TOWER_REPLAY_ROSTERS : ARENA_REPLAY_ROSTERS;
            return source[Number(indexed[2])];
        }
        const match = /^dungeon:([a-z]+):([1-9][0-9]*)$/.exec(scenario);
        if (!match) {
            return undefined;
        }
        const kind = match[1] as keyof typeof DAILY_DUNGEON_REPLAY_ROSTERS;
        return Object.prototype.hasOwnProperty.call(DAILY_DUNGEON_REPLAY_ROSTERS, kind)
            ? DAILY_DUNGEON_REPLAY_ROSTERS[kind][Number(match[2])]
            : undefined;
    }

    /** 按同源配置核对冻结的守军；我方沿用出战阵容的通用身份校验。 */
    private static validateConfiguredRoster(scenario: string, roster: readonly BattleReplayUnitData[],
        expected: readonly (readonly [number, number, number, number])[]): void {
        if (scenario.startsWith("floating:") && roster.some(unit => unit.initialHp !== unit.maxHp
            || (unit.faction === 2 && unit.maxHp !== FLOATING_ISLANDS_RULES.boss.maxHp))) {
            throw new Error("浮空岛战报初始生命无效");
        }
        // 时空魔塔逐关独立出战，自动跳过的关卡不生成续战战报。
        if (scenario.startsWith("timetower:") && roster.some(unit => unit.initialHp !== unit.maxHp)) {
            throw new Error("时空魔塔战报初始生命未满");
        }
        // 冥域每层均为独立战斗。守军入场上限已含永久被动，直接按冻结值核对。
        if (scenario.startsWith("hades:") && roster.some(unit => unit.initialHp !== unit.maxHp)) {
            throw new Error("冥域战报初始生命未满");
        }
        // 只有遗迹第二波我方允许带伤或阵亡，守军每波独立。
        if (scenario.startsWith("ruins:") && (roster.some(unit =>
            (unit.faction === 2 || scenario.endsWith(":1")) && unit.initialHp !== unit.maxHp)
            || !roster.some(unit => unit.faction === 1 && unit.initialHp > 0))) {
            throw new Error("遗迹战报初始生命与波次不符");
        }
        // 庇护所只允许前排首位单挑，双方可带伤。身份、死亡与复活沿用完整战报校验。
        if (scenario.startsWith("shelter:") && (roster.length !== 2
            || !roster.some(unit => unit.faction === 1 && unit.position === 1))) {
            throw new Error("庇护所单挑人数或站位无效");
        }
        const enemies = roster.filter(unit => unit.faction === 2);
        if (enemies.length !== expected.length || expected.some(([position, template, level, star]) => {
            const unit = enemies.find(enemy => enemy.position === position);
            return !unit || unit.templateId !== template || unit.star !== star || unit.level !== level;
        })) {
            throw new Error(scenario.startsWith("dungeon:") ? "日常副本战报名册与原关卡不符" : "战报守军与原配置不符");
        }
    }

    /**
     * 通用主线身份使用同源表全局idx；只接受规范正uint32十进制，不把章节内序号或含糊后缀当关卡。
     * 此处不读GlobalConfigStore，登录首包和历史回放不依赖页面配置准备，也不据战报身份开放新挑战。
     */
    private static chapterScenario(scenario: string): number | null {
        const match = /^(?:audit|chapter):lineup:([1-9][0-9]*)$/.exec(scenario);
        if (!match) {
            return null;
        }
        const index = Number(match[1]);
        if (!Number.isInteger(index) || index > 0xffffffff) {
            throw new Error("战报关卡索引无效");
        }
        return index;
    }

    /**
     * 服务端先记录护盾耗尽，再记录原命中；同技能或回合流血均须在本阶段找到对应目标。
     * 不跨技能起止借用后续伤害，避免播放器把无关命中当作旧护盾的移除时点。
     */
    private static hasShieldHit(events: readonly WireEvent[], removedIndex: number, targetId: number): boolean {
        for (let index = removedIndex + 1; index < events.length; index++) {
            const event = events[index];
            if (event.kind === "skill.begin" || event.kind === "skill.end") {
                return false;
            }
            if (event.kind === "damage" && event.targetId === targetId) {
                return true;
            }
        }
        return false;
    }

    /** 可选协议字段在对应业务事件中必须存在，不能把protobuf默认值误当真实下发。 */
    private static required(event: object, fields: readonly string[]): void {
        for (const field of fields) {
            if (!Object.prototype.hasOwnProperty.call(event, field)) {
                throw new Error("战报缺少事件字段：" + field);
            }
        }
    }

    /** 血量须可精确显示；超出JS安全整数明确拒绝，不静默舍入。 */
    private static integer(value: { toString(): string } | number, signed = false): number {
        const text = value.toString();
        if (!/^-?\d+$/.test(text)) throw new Error("战报整数无效");
        const number = Number(text);
        if (!Number.isSafeInteger(number) || (!signed && number < 0)) throw new Error("战报整数越界");
        return number;
    }

    /** Buff实例保持十进制字符串，不转换为number丢失精度。 */
    private static instance(value: { toString(): string } | number): string {
        const text = value.toString();
        if (!/^[1-9]\d*$/.test(text)) throw new Error("Buff实例无效");
        return text;
    }
}
