/** 供 BattleReplayPreview 展开战报动作并规划特效与音效，播放状态和资源缓存由回放页面管理。 */
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import type { BattleAttackPlan } from "../data/BattleUtilityData";
import { BATTLE_LEGACY_ACTIONS, BATTLE_MISSING_FORMAT, BATTLE_MISSING_LAYER, BATTLE_SKILL_FRAMES } from "../../../game/config/BattleLegacyActions.generated";

export class BattleAttackUtils {
    /** 旧BuffFactory有持续帧装饰、由当前播放器恢复的状态类型。 */
    public static readonly roundEffectTypes = [1001, 1005, 1008, 234] as const;

    /** 纯配置工具不保存播放状态。 */
    private constructor() {}

    /** 返回旧状态栏会显示的 Buff 图标路径；原图集没有这三项，旧客户端也直接略过。 */
    public static buffIconPath(buffIcon: number): string | null {
        if (buffIcon === 0 || buffIcon === 101020023 || buffIcon === 102050105 || buffIcon === 101040133) {
            return null;
        }
        const path = GameAssetPathUtils.skill(buffIcon);
        return path ? path + "/spriteFrame" : null;
    }

    /** 旧BattleInfoFactory优先展开G_BATTLE_ACTIONS；恢复已核对的英雄覆盖，内部索引不写回战报。 */
    public static legacyActions<T extends { idx: number; type: number; ani_base: string; file: string; sound: string; delay: number; dimly: number }>(row: T): readonly T[] {
        const actions = BATTLE_LEGACY_ACTIONS[row.idx];
        return actions ? actions.map(action => ({ ...row, ...action })) : [row];
    }

    /** 判断该表现是否由通用攻击动作播放器解析，供资源准备与播放共用。 */
    public static isActionType(type: number): boolean {
        return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13].includes(type);
    }

    /** 从原版女神的纯音效段得到资源名，其他空动作仍按无音效校验。 */
    private static goddessCastSound(configId: number | undefined): string | undefined {
        if (configId === undefined) {
            return undefined;
        }
        const firstIds = [9011601, 9021501, 9031501, 9041401, 9051501];
        const family = firstIds.findIndex(first => configId >= first && configId < first + 15);
        return family < 0 ? undefined : `god0${family + 1}`;
    }

    /** 解析同源 Buff 动作和已核对的帧格式，空段保留原版女神音效及公共暗屏。 */
    public static plan(row: { idx?: number; type: number; ani_base: string; file: string; sound: string;
        shake?: number; dimly?: number }): BattleAttackPlan {
        if (!this.isActionType(row.type)) {
            throw new Error("尚未支持该战斗动作类型");
        }
        const base: unknown = JSON.parse(row.ani_base);
        const files: unknown = JSON.parse(row.file);
        const sounds: unknown = JSON.parse(row.sound);
        if (!base || typeof base !== "object" || Array.isArray(base)
            || !Array.isArray(files)
            || !Array.isArray(sounds) || !sounds.every(value => typeof value === "string")) {
            throw new Error("攻击动作配置超出当前支持范围");
        }
        const values = base as Record<string, unknown>;
        if (row.type === 1) {
            const goddessSound = this.goddessCastSound(row.idx);
            const validSounds = goddessSound === undefined
                ? sounds.length === 0 : sounds.length === 1 && sounds[0] === goddessSound;
            if (Object.keys(values).length || files.length || !validSounds
                || (row.shake !== undefined && row.shake !== 0)
                || (row.dimly !== undefined && ![0, 1].includes(row.dimly))) {
                throw new Error("空动作包含尚未恢复的位移、特效、音效或画面副作用");
            }
        }
        const known = ["move_time", "attack_time", "attack_delay", "action_time", "move_back", "action", "format", "duration", "scale_x", "scale_y", "anchor_x", "anchor_y", "flipped"];
        if ([6, 7, 8, 9, 10, 11].includes(row.type)) known.push("offset_x", "offset_y");
        // 旧type5的投掷和施法函数不消费delay_time。策划表直读和代码覆盖均保留此字段但不计时。
        if (row.type === 5) {
            known.push("delay_time");
        }
        if (Object.keys(values).some(key => known.indexOf(key) < 0)) {
            throw new Error("攻击动作存在未支持参数");
        }
        const action = values.action === undefined ? "attack" : values.action;
        if (["attack", "skill", "skill2", "transform"].indexOf(action as string) < 0) {
            throw new Error("攻击动作名称无效");
        }
        if ((row.type === 13) !== (action === "transform") || (row.type === 13 && (files.length || values.format !== undefined))) {
            throw new Error("变身必须使用独立骨骼动作");
        }
        // 旧type8只移动角色；其独立帧由另一个覆盖子动作承担，不能把file误画在目标脚下。
        if (row.type === 8 && (files.length || values.format !== undefined)) {
            throw new Error("场地移动动作不支持内嵌序列帧");
        }
        // 旧缺横坐标时保持0且不镜像，与显式0的敌方坐标不同；本轮不猜缺省，只有完整比例进入播放。
        if (row.type === 8 && (values.offset_x === undefined || values.offset_y === undefined)) {
            throw new Error("场地移动动作缺少显式双轴比例");
        }
        const moveOffset = row.type === 8
            ? Object.freeze([this.seconds(values, "offset_x", 0), this.seconds(values, "offset_y", 0)]) as readonly [number, number]
            : null;
        if (moveOffset && moveOffset.some(value => value > 1)) {
            throw new Error("角色移动比例超出战场范围");
        }
        let projectileOffset: BattleAttackPlan["projectileOffset"] = null;
        if (row.type === 10) {
            if (typeof values.offset_x !== "number" || typeof values.offset_y !== "number") {
                throw new Error("战场投掷动作缺少显式双轴比例");
            }
            projectileOffset = Object.freeze([this.seconds(values, "offset_x", 0), this.seconds(values, "offset_y", 0)]);
            if (projectileOffset.some(value => value > 1)) {
                throw new Error("投掷终点比例超出战场范围");
            }
        }
        let effect: BattleAttackPlan["effect"] = null;
        const frameSuffix = "/%d.png";
        const format = typeof values.format === "string" ? values.format : "";
        // 旧 type3 按 format 逐帧播放。唤潮剑姬的同技能前段已经声明预载，独立表现段可以省略 file。
        const directFrames = row.type === 3 && files.length === 0 && format.endsWith(frameSuffix);
        // 4A 只跳过已核实缺图的一层，仍保留该段时点和音轨。
        const missing = row.idx === BATTLE_MISSING_LAYER && row.type === 7 && format === BATTLE_MISSING_FORMAT
            && files.length === 1 && format === files[0] + frameSuffix;
        if (!missing && (files.length || row.type === 10 || directFrames)) {
            const knownArrow = row.type === 10 && format.endsWith("/arrow-%d.png");
            const file = knownArrow || directFrames ? format.split("/")[0] : files[0];
            const count = BATTLE_SKILL_FRAMES[format];
            if (!count || (knownArrow ? files.length !== 0
                : (!directFrames && files.length !== 1) || format !== file + frameSuffix || [2, 4, 11].includes(row.type))) {
                throw new Error("战斗帧资源尚未核对：type=" + row.type + "，file=" + JSON.stringify(files));
            }
            const interval = this.seconds(values, "duration", 0.05);
            if (interval <= 0) throw new Error("特效帧间隔无效");
            if (values.flipped !== undefined && values.flipped !== 0 && values.flipped !== 1) {
                throw new Error("特效水平翻转配置无效");
            }
            const onHero = row.type === 6 || row.type === 7;
            // 旧附身特效将offset直接加进锚点，包括2041401的大偏移。
            const anchorX = this.coordinate(values, "anchor_x", 0.5) + (onHero ? this.coordinate(values, "offset_x", 0) : 0);
            const anchorY = this.coordinate(values, "anchor_y", 0.5) - 0.07 + (onHero ? this.coordinate(values, "offset_y", 0) : 0);
            effect = {
                paths: Array.from({ length: count }, (_, index) =>
                    GameAssetPathUtils.effectBattleSkill(file, index, knownArrow) + "/spriteFrame"),
                interval,
                // 旧getAnimateCount包含首次查找失败的那一帧，7张图实际飞行8个间隔。
                flightSeconds: (count + 1) * interval,
                // 旧flipped只翻图像；反转锚点配合负缩放保持原图几何边界，不修改共享SpriteFrame。
                scaleX: (typeof values.scale_x === "number" && Number.isFinite(values.scale_x) ? values.scale_x : 1) * (values.flipped === 1 ? -1 : 1), scaleY: this.seconds(values, "scale_y", 1),
                anchorX: values.flipped === 1 ? 1 - anchorX : anchorX, anchorY,
            };
        } else if (!missing && values.format !== undefined) {
            throw new Error("投射或序列帧缺少资源");
        }
        return {
            effectOnly: row.type === 1 || row.type === 6 || row.type === 7 || row.type === 9, onSource: row.type === 6 || row.type === 9,
            battlefieldOffset: row.type === 9 ? Object.freeze([this.seconds(values, "offset_x", 0), this.seconds(values, "offset_y", 0)]) as readonly [number, number] : null,
            moveOffset, projectileOffset,
            melee: row.type === 2 || row.type === 11, projectile: row.type === 5 || row.type === 10, effect,
            moveSeconds: row.type === 2 || row.type === 8 || row.type === 11 ? this.seconds(values, "move_time", 0.1) : 0,
            action: row.type === 1 ? "" : action === "skill" ? "attack2" : action === "skill2" ? "attack3" : action === "transform" ? "skill" : "attack",
            attackSeconds: this.seconds(values, "attack_time", 0),
            attackDelaySeconds: this.seconds(values, "attack_delay", 0),
            actionSeconds: this.seconds(values, "action_time", 0),
            beforeReturnSeconds: this.seconds(values, "move_back", 0),
            sounds
        };
    }

    /** 旧1005固定头顶循环眩晕帧，与技能图标分别加载；实例移除不能删除同类型剩余实例的装饰。 */
    public static dizzyFrames(): readonly string[] {
        return Object.freeze(Array.from({length: 10}, (_, index) =>
            GameAssetPathUtils.effectBattleStatus("dizzy", "hero-skill_effect-1-" + index) + "/spriteFrame"));
    }

    /** 旧BuffFactory按类型共享持续帧；只有最后一份同类型实例移除才应撤下，返回值不持有节点或资产。 */
    public static roundEffect(type: typeof BattleAttackUtils.roundEffectTypes[number]): {
        paths: readonly string[]; interval: number; scale: number; anchorY: number; nodeName: string;
    } {
        if (type === 1005) {
            return { paths: this.dizzyFrames(), interval: 0.05, scale: 1, anchorY: 0.43, nodeName: "DizzyEffect" };
        }
        const names = {
            1001: ["skill-effect-slient", "SilenceEffect"],
            1008: ["skill-effect-shield", "ShieldEffect"],
            234: ["skill-effect-parry", "ParryEffect"],
        } as const;
        const [stem, nodeName] = names[type];
        const count = type === 1001 ? 8 : 10;
        return {
            paths: Object.freeze(Array.from({ length: count }, (_, index) =>
                GameAssetPathUtils.effectBattleStatus(stem, stem + "_" + index) + "/spriteFrame")),
            interval: type === 1001 ? 0.05 : 0.15,
            scale: type === 1001 ? 1 : 2,
            // 旧盾罩默认纵锚点0.8，BuffFactory统一扣0.07，与格挡盾相同。
            anchorY: type === 1001 ? 0.43 : 0.73,
            nodeName,
        };
    }

    /** 旧SkillController每个效果从技能起点延迟delay帧，按60帧换算，不叠加攻击动作耗时。 */
    public static delaySeconds(row: { delay: number }): number {
        if (!Number.isFinite(row.delay) || row.delay < 0) {
            throw new Error("战斗效果延迟无效");
        }
        return row.delay / 60;
    }

    /** 估算命中特效的时点，用于同一目标有多个表现时选主命中。实际伤害还等对应表现到位。 */
    public static impactSeconds(plan: BattleAttackPlan): number | null {
        if (plan.melee) {
            return plan.moveSeconds + plan.attackSeconds;
        }
        if (!plan.effect || plan.onSource || plan.projectileOffset) {
            return null;
        }
        return plan.attackSeconds + (plan.projectile ? plan.effect.flightSeconds : 0);
    }

    /** 旧暗屏淡入、停留、淡出参数；读取效果自身ani_base，零秒配置有效。 */
    public static dimly(row: { ani_base: string }): readonly number[] {
        const base = JSON.parse(row.ani_base);
        if (!base || typeof base !== "object" || Array.isArray(base)) {
            throw new Error("暗屏配置无效");
        }
        return Object.freeze([this.seconds(base, "time_in", 0.5),
            this.seconds(base, "time_delay", 1), this.seconds(base, "time_out", 0.5)]);
    }

    /** 伤害音效属于伤害Buff本身；不可从攻击表现或技能ID猜测，非法配置须中止播放。 */
    public static damageSounds(row: { type: number; sound: string }): readonly string[] {
        if (row.type !== 100) {
            throw new Error("伤害音效类型尚未支持：" + row.type);
        }
        const sounds: unknown = JSON.parse(row.sound);
        if (!Array.isArray(sounds) || !sounds.every(value => typeof value === "string" && /^[a-zA-Z0-9_-]+$/.test(value))) {
            throw new Error("伤害音效配置无效");
        }
        return Object.freeze(sounds.slice()) as readonly string[];
    }

    /** 缺省值来自旧常量；零值有效，负值或非数值不可进入动画计时。 */
    private static seconds(values: Record<string, unknown>, key: string, fallback: number): number {
        const value = values[key] === undefined ? fallback : values[key];
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
            throw new Error("攻击动作时间无效：" + key);
        }
        return value;
    }

    /** 原锚点可超出0～1或为负（如毁灭之烬施法者特效），只拒绝非有限数，不借时间非负规则裁图。 */
    private static coordinate(values: Record<string, unknown>, key: string, fallback: number): number {
        const value = values[key] === undefined ? fallback : values[key];
        if (typeof value !== "number" || !Number.isFinite(value)) {
            throw new Error("攻击动作坐标无效：" + key);
        }
        return value;
    }
}
