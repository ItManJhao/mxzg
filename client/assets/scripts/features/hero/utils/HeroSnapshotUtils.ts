/** 校验统一 Protobuf 快照中的英雄名册与阵容，生成冻结的数据供 HeroRosterModel 提交。 */
import type { HeroIllustrationProgress, HeroRosterInfo, HeroStats, MainFormation, OwnedHeroData } from "../data/HeroSnapshotData";
import { HeroEquipmentUtils } from "./HeroEquipmentUtils";
import { HeroJewelUtils } from "./HeroJewelUtils";

/** 英雄快照校验工具：整批校验持久英雄、容量、阵容、装备及属性来源，返回冻结数据供唯一Model提交。 */
export class HeroSnapshotUtils {
    /** 纯展示或数据转换入口，无需创建工具类实例。 */
    private constructor() { }

    /** 校验英雄身份和已同步的成长、穿戴及面板字段，返回冻结副本。 */
    public static readOwnedHero(value: unknown): OwnedHeroData {
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            throw new Error("英雄资料无效");
        }
        const row = value as Record<string, unknown>;
        if (typeof row.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(row.id) ||
            !HeroSnapshotUtils.positiveInteger(row.templateId) || !HeroSnapshotUtils.positiveInteger(row.level) || !HeroSnapshotUtils.positiveInteger(row.star)) {
            throw new Error("英雄资料无效");
        }
        if (row.locked !== undefined && typeof row.locked !== "boolean") {
            throw new Error("英雄锁定状态无效");
        }
        if (row.deployed !== undefined && typeof row.deployed !== "boolean") {
            throw new Error("英雄上阵状态无效");
        }
        if (row.stage !== undefined && (!Number.isSafeInteger(row.stage) || Number(row.stage) < 0)) {
            throw new Error("英雄阶段无效");
        }
        const baseStats = row.baseStats === undefined ? undefined
            : HeroSnapshotUtils.readStats(row.baseStats, "Invalid hero baseStats");
        let equipment: OwnedHeroData["equipment"];
        if (row.equipment !== undefined) {
            const state = row.equipment as Record<string, unknown>;
            if (!state || typeof state !== "object" || Array.isArray(state)) {
                throw new Error("英雄装备状态无效");
            }
            equipment = Object.freeze({ items: HeroEquipmentUtils.readHeroEquipment(state.items) });
        }
        const gemState = row.gems as { items?: unknown } | undefined;
        const gems = gemState === undefined ? undefined : Object.freeze({ items: HeroJewelUtils.read(gemState?.items) });
        const panelStats = HeroSnapshotUtils.readPanelStats(row.panelStats);
        return Object.freeze({
            evolution: HeroSnapshotUtils.readEvolution(row.evolution),
            resonance: row.resonance as OwnedHeroData["resonance"],
            awaken: row.awaken as OwnedHeroData["awaken"],
            fashionId: row.fashionId as OwnedHeroData["fashionId"],
            talents: row.talents as OwnedHeroData["talents"],
            panelStats, equipment, gems, baseStats, stage: row.stage as number | undefined,
            deployed: row.deployed as boolean | undefined, locked: row.locked as boolean | undefined,
            id: row.id, templateId: row.templateId, level: row.level, star: row.star,
        });
    }

    /** 基础等级、星级和配置 ID 必须是安全的正整数。 */
    private static positiveInteger(value: unknown): value is number {
        return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
    }

    /** 基础属性和最终面板使用相同的四个正整数；按调用方提供的字段名称报告错误。 */
    private static readStats(value: unknown, error: string): HeroStats {
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            throw new Error(error);
        }
        const { hp, atk, def, spd } = value as Record<string, unknown>;
        if (!HeroSnapshotUtils.positiveInteger(hp) || !HeroSnapshotUtils.positiveInteger(atk)
            || !HeroSnapshotUtils.positiveInteger(def) || !HeroSnapshotUtils.positiveInteger(spd)) {
            throw new Error(error);
        }
        return Object.freeze({ hp, atk, def, spd });
    }

    /** 整组校验并拒绝重复实例 ID；空名册是有效状态。 */
    public static readOwnedHeroes(value: unknown): readonly OwnedHeroData[] {
        if (!Array.isArray(value)) {
            throw new Error("英雄列表无效");
        }
        const heroes = value.map(HeroSnapshotUtils.readOwnedHero);
        if (new Set(heroes.map(hero => hero.id)).size !== heroes.length) {
            throw new Error("英雄实例 ID 重复");
        }
        const equipmentIds = new Set<string>();
        for (const hero of heroes) {
            for (const item of hero.equipment?.items || []) {
                if (equipmentIds.has(item.instanceId)) {
                    throw new Error("装备实例跨英雄重复");
                }
                equipmentIds.add(item.instanceId);
            }
        }
        return Object.freeze(heroes);
    }

    /** 缺字段保留未同步状态；非法容量拒绝整包，不将旧快照解释为零容量。 */
    public static readHeroRosterInfo(value: unknown): HeroRosterInfo | undefined {
        if (value === undefined) {
            return undefined;
        }
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            throw new Error("英雄容量无效");
        }
        const row = value as Record<string, unknown>;
        if (!HeroSnapshotUtils.positiveInteger(row.capacity) || !Number.isSafeInteger(row.buySpaceTimes) || Number(row.buySpaceTimes) < 0) {
            throw new Error("英雄容量无效");
        }
        return Object.freeze({ capacity: row.capacity, buySpaceTimes: row.buySpaceTimes as number });
    }

    /** 校验模板和最高星级的唯一性。旧快照缺字段时保留未同步含义。 */
    public static readIllustrations(value: unknown): readonly HeroIllustrationProgress[] | undefined {
        if (value === undefined) {
            return undefined;
        }
        const records = value && typeof value === "object" ? (value as Record<string, unknown>).entries : null;
        if (!Array.isArray(records)) {
            throw new Error("英雄图鉴进度无效");
        }
        const templates = new Set<number>();
        return Object.freeze(records.map((entry: unknown) => {
            const row = entry && typeof entry === "object" ? entry as Record<string, unknown> : {};
            if (!HeroSnapshotUtils.positiveInteger(row.templateId) || !HeroSnapshotUtils.positiveInteger(row.maxStar)
                    || templates.has(row.templateId)) {
                throw new Error("英雄图鉴模板或最高星级无效");
            }
            templates.add(row.templateId);
            return Object.freeze({ templateId: row.templateId, maxStar: row.maxStar });
        }));
    }

    /** 校验服务端面板、可选战力和来源覆盖声明；缺失字段保留未同步状态。 */
    private static readPanelStats(value: unknown): OwnedHeroData["panelStats"] {
        if (value === undefined) {
            return undefined;
        }
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            throw new Error("英雄面板无效");
        }
        const row = value as Record<string, unknown>;
        const values = HeroSnapshotUtils.readStats(row.values, "Invalid hero panel values");
        if (typeof row.complete !== "boolean" || !Array.isArray(row.includedSources) || !Array.isArray(row.pendingSources) || ![...row.includedSources, ...row.pendingSources].every(v => typeof v === "string" && !!v.trim())) {
            throw new Error("英雄面板来源无效");
        }
        const included = row.includedSources as string[], pending = row.pendingSources as string[];
        if (new Set([...included, ...pending]).size !== included.length + pending.length || !included.length || row.complete !== (pending.length === 0)) {
            throw new Error("英雄面板覆盖状态矛盾");
        }
        const power = row.power;
        if (power !== undefined && (typeof power !== "number" || !Number.isSafeInteger(power) || power < 0)) {
            throw new Error("英雄个人战力无效");
        }
        return Object.freeze({
            values,
            includedSources: Object.freeze([...included]), pendingSources: Object.freeze([...pending]), complete: row.complete,
            ...(typeof power === "number" ? { power } : {}),
        });
    }

    /** 严格区分未同步/未进化/已进化，技能字段不得与状态矛盾。 */
    private static readEvolution(value: unknown): OwnedHeroData["evolution"] {
        if (value === undefined) {
            return undefined;
        }
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            throw new Error("英雄进化状态无效");
        }
        const row = value as Record<string, unknown>;
        if (!Number.isSafeInteger(row.type) || !Number.isSafeInteger(row.level) || Number(row.type) < 0 || Number(row.level) < 0 || (row.type === 0) !== (row.level === 0)) {
            throw new Error("英雄进化状态无效");
        }
        let skill: Readonly<{
            skillId: number;
            level: number;
        }> | undefined;
        if (row.type !== 0) {
            const source = row.skill as Record<string, unknown>;
            if (!source || typeof source !== "object" || Array.isArray(source) || !HeroSnapshotUtils.positiveInteger(source.skillId) || !HeroSnapshotUtils.positiveInteger(source.level)) {
                throw new Error("进化技能无效");
            }
            skill = Object.freeze({ skillId: source.skillId, level: source.level });
        }
        else if (row.skill !== undefined) {
            throw new Error("未进化英雄不能附带进化技能");
        }
        return Object.freeze({ type: row.type as number, level: row.level as number, skill });
    }

    /** 同时验证解锁、版本、站位与名册归属；不能接受半包或跨角色英雄。 */
    public static readMainFormation(value: unknown, heroes: readonly OwnedHeroData[]): MainFormation | undefined {
        if (value === undefined) {
            return undefined;
        }
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            throw new Error("阵型状态无效");
        }
        const row = value as Record<string, unknown>;
        if (!HeroSnapshotUtils.positiveInteger(row.formationId) || !Array.isArray(row.unlockedIds) || !row.unlockedIds.every(HeroSnapshotUtils.positiveInteger) || new Set(row.unlockedIds).size !== row.unlockedIds.length || !row.unlockedIds.includes(1) || !row.unlockedIds.includes(row.formationId) || typeof row.assistanceUnlocked !== "boolean" || !Number.isSafeInteger(row.version) || Number(row.version) < 0 || !Array.isArray(row.slots)) {
            throw new Error("阵型状态矛盾");
        }
        const owned = new Set(heroes.map(hero => hero.id)), positions = new Set<number>(), ids = new Set<string>();
        const slots = row.slots.map(value => {
            if (!value || typeof value !== "object" || Array.isArray(value)) {
                throw new Error("阵容站位无效");
            }
            const slot = value as Record<string, unknown>;
            if (!HeroSnapshotUtils.positiveInteger(slot.position) || slot.position > 9 || typeof slot.heroId !== "string" || !owned.has(slot.heroId) || positions.has(slot.position) || ids.has(slot.heroId)) {
                throw new Error("阵容归属或站位无效");
            }
            positions.add(slot.position);
            ids.add(slot.heroId);
            return Object.freeze({ position: slot.position, heroId: slot.heroId });
        });
        const unlockedIds = row.unlockedIds as number[];
        let options: MainFormation["options"];
        if (row.options !== undefined) {
            if (!Array.isArray(row.options)) {
                throw new Error("阵型选项无效");
            }
            const seen = new Set<number>();
            options = Object.freeze(row.options.map(value => {
                const option = value as {
                    formationId: number;
                    openPositions: number[];
                };
                if (!option || !unlockedIds.includes(option.formationId) || seen.has(option.formationId) ||
                    !Array.isArray(option.openPositions) || option.openPositions.some(pos => !HeroSnapshotUtils.positiveInteger(pos) || pos > 9 || (pos === 9 && !row.assistanceUnlocked)) ||
                    new Set(option.openPositions).size !== option.openPositions.length) {
                    throw new Error("阵型允许位置无效");
                }
                seen.add(option.formationId);
                return Object.freeze({ formationId: option.formationId, openPositions: Object.freeze([...option.openPositions]) });
            }));
            if (options.length && seen.size !== row.unlockedIds.length) {
                throw new Error("阵型选项不完整");
            }
        }
        return Object.freeze({ options, formationId: row.formationId, unlockedIds: Object.freeze([...row.unlockedIds]), assistanceUnlocked: row.assistanceUnlocked, version: row.version as number, slots: Object.freeze(slots) });
    }
}
