/** 计算、查询和展示数据契约，供模块逻辑和装配入口共享。 */
import type { GuildWarGoddess } from "../../../game/protocol/Protocol";

/** 按旧 G_BATTLE_ACTIONS 覆盖及 BattleActionUtils 解析近身、场地移动、投掷和独立特效时序，由战报播放器消费。 */
export interface BattleAttackPlan {
    /** true 为 type2/11 近身移动；type3/4 原地施法，不移动到目标。 */
    readonly melee: boolean;
    /** 1为空动作，6/7/9只播放独立特效，不覆盖施法骨骼；6定位施法者，7定位各目标，9定位战场。 */
    readonly effectOnly: boolean;
    readonly onSource: boolean;
    /** type9按战场宽高比例定位，仅播放一次；左右阵营按旧特效层镜像。 */
    readonly battlefieldOffset: readonly [number, number] | null;
    /** type8角色按显式战场宽高比例移动，敌方镜像横坐标；其他类型为null，不与type9特效位置混用。 */
    readonly moveOffset: readonly [number, number] | null;
    /** type5和type10投射，按旧帧计数飞行；type3在各目标脚下播放一次。 */
    readonly projectile: boolean;
    /** type10按施法者阵营镜像的战场目标比例；type5以各命中目标为终点。 */
    readonly projectileOffset: readonly [number, number] | null;
    /** 同源序列帧路径、帧间隔、缩放和锚点；只有无实际帧时为null。 */
    readonly effect: { paths: readonly string[]; interval: number; flightSeconds: number;
        scaleX: number; scaleY: number; anchorX: number; anchorY: number } | null;
    /** 秒；去程与回程分别使用相同移动时间。 */
    readonly moveSeconds: number;
    /** 按旧BattleHeroNode.Action映射骨骼动作；真正空type1为空串，skill为attack2，skill2为attack3，transform为skill。 */
    readonly action: string;
    /** 攻击开始后到附加效果时点的秒数。 */
    readonly attackSeconds: number;
    /** 攻击后、动作后及返回前分别等待的秒数，保持旧序列。 */
    readonly attackDelaySeconds: number;
    readonly actionSeconds: number;
    readonly beforeReturnSeconds: number;
    /** 原配置音效名，不将空file替换成技能ID特效。 */
    readonly sounds: readonly string[];
}

/** 战斗数字字体工具：为战报现有的普攻、技能和治疗选择旧版字体。 */
export type BattleNumberKind = "dmg" | "skill" | "heal";

/** 校验后的只读展示单位；生命为可精确显示的安全整数。 */
export interface BattleReplayUnitData {
    readonly unitId: number;
    readonly faction: number;
    readonly templateId: number;
    readonly level: number;
    readonly position: number;
    readonly initialHp: number;
    readonly maxHp: number;
    readonly finalHp: number;
    /** 本场最终生命上限，旧战报沿用开场上限。 */
    readonly finalMaxHp?: number;
    /** 服务端按旧护盾口径冻结的伤害输出；旧战报缺失为null，不能显示成0。 */
    readonly totalDamage?: number | null;
    /** 服务端冻结的实际承伤；与输出伤害口径不同。 */
    readonly totalTakenDamage?: number | null;
    /** 服务端冻结的治疗输出；缺失不补零，负治疗不取绝对值。 */
    readonly totalRecovery?: number | null;
    /** 历史星级；缺失时隐藏星级，不读取当前英雄。 */
    readonly star?: number | null;
    /** 历史头像资源ID；缺失时不读取当前英雄外观。 */
    readonly portraitIconId?: number | null;
}

/** 独立战报施法来源，任何英雄的可选目标列表都不含此单位。 */
export interface BattleReplayGoddessData {
    readonly unitId: number;
    readonly faction: number;
    readonly goddess: GuildWarGoddess;
    readonly initialEnergy: number;
    readonly finalEnergy: number;
}

/** 每步保留真实事件及执行后的逐单位血量，供播放器按顺序消费。 */
export interface BattleReplayStep {
    /** 本地回合准备步骤的旧版停顿秒数，不属于服务端业务事件。 */
    readonly readySeconds?: number;
    readonly round: number;
    readonly kind: string;
    readonly sourceId: number;
    readonly targetId: number;
    readonly configId: number;
    /** 技能起止使用真实等级和类型，非技能事件为null。 */
    readonly skillLevel: number | null;
    readonly skillType: number | null;
    /** 扣血、治疗或复活的实际变更用于血条，报告变更用于飘字。 */
    readonly actualHpChange: number | null;
    readonly reportedHpChange: number | null;
    /** 伤害是否来自战报明确的主动技能段，供飘字选用技能字体。 */
    readonly activeSkillDamage?: boolean;
    readonly dead: boolean | null;
    /** Buff身份为字符串，期限为绝对回合；非Buff事件为null。 */
    readonly buffInstanceId: string | null;
    readonly expiresAtRound: number | null;
    readonly buffValue: string | null;
    readonly removalReason: string | null;
    /** 生命上限变更后的绝对值，供更新血条分母。 */
    readonly maxHpAfter?: number;
    /** 女神回合开始后剩余的能量；零值对应本回合实际施法。 */
    readonly goddessEnergy?: number;
    /** 按本场unitId索引的冻结生命快照，不固定为攻守双方各一个数。 */
    readonly hpByUnit: Readonly<Record<number, number>>;
}

/** 一次完整解码和校验后交付的只读战报，统一提供播放步骤、名册和双方名称。 */
export interface ParsedBattleReplayData {
    /** 服务端冻结的来源标签，验证真实关卡后供玩法识别。 */
    readonly scenario: string;
    /** 按服务端顺序整理的播放步骤，含本地回合准备步骤。 */
    readonly steps: readonly BattleReplayStep[];
    /** 已校验的本场冻结名册，不依赖玩家现有阵容。 */
    readonly units: readonly BattleReplayUnitData[];
    /** 与存活名册分开冻结的双方女神。 */
    readonly goddesses: readonly BattleReplayGoddessData[];
    /** 开战时保存的双方名称，缺失为null，保留已记录的空串。 */
    readonly names: Readonly<{ attacker: string | null; defender: string | null }>;
    /** 当前战斗类型的最大回合数，用于显示播放进度。 */
    readonly maxRounds: number;
    /** 已按最终生命和回合上限验证的胜方。 */
    readonly outcome: "ATTACKER_WIN" | "DEFENDER_WIN";
}

/** 单项数值与进度；null明确表示旧战报缺失，不能用零替代。 */
export interface BattleStatisticValueData {
    readonly value: number | null;
    readonly ratio: number;
}

/** 每个战场单位独立成格，重复模板也不合并；顺序沿用战报名册。 */
export interface BattleStatisticsRow {
    readonly unit: BattleReplayUnitData;
    readonly damage: BattleStatisticValueData;
    readonly taken: BattleStatisticValueData;
    readonly recovery: BattleStatisticValueData;
}

/** 一次背景切换的完整目标；同地图内换关不重复下载。 */
export interface ChapterBackgroundPlan {
    /** 资源身份由原map及正式/挂机模式组成，不使用角色、连接或本地版本作为缓存键。 */
    readonly key: string;
    /** 已结束主线结算的全局关卡；尚未通关时按旧clamp使用第1关背景。 */
    readonly stage: number;
    /** 原chapterreward.map字段，不根据章节或关卡号猜素材。 */
    readonly map: string;
    /** 正式整图或挂机远景的现有Bundle SpriteFrame路径。 */
    readonly background: string;
    /** 挂机前景；正式整图为null，避免将循环地板重复覆盖到正式地图。 */
    readonly floor: string | null;
}

/** 一个旧奖励格只保存配置预览，不表示当前库存或实际发奖。 */
export interface ChapterClearRewardItem {
    /** 原物品配置ID。 */
    readonly itemId: number;
    /** 原奖励面值。 */
    readonly quantity: number;
}

/** 原目录一行，列表不根据实际开放关卡截断。 */
export interface ChapterClearRewardConfig {
    /** 原配置展示序号，只用于排序。 */
    readonly idx: number;
    /** 请求和进度使用的原绝对通关号。 */
    readonly chapter: number;
    /** 原配置展示物品及数量。 */
    readonly items: readonly ChapterClearRewardItem[];
}

/** 旧领取/前往/已领取的投影；旧快照缺字段或超开放范围时明确不可操作。 */
export type ChapterClearRewardStatus = "unavailable" | "battle" | "claim" | "claimed";

/** 窗口当前可显示的数据，数量来自配置，领取资格来自服务端快照。 */
export interface ChapterClearRewardRow extends ChapterClearRewardConfig {
    /** 该行操作及显示形态。 */
    readonly status: ChapterClearRewardStatus;
    /** 当前权威绝对进度，用于旧标题的分子。 */
    readonly progress: number | null;
    /** 等待服务端响应时暂停窗口的领奖按钮。 */
    readonly enabled: boolean;
    /** 当前行按钮文案由原状态投影统一确定。 */
    readonly actionText: string;
}

/** 结果页消费的不可变提示；未同步和全部领取必须明确区分。 */
export interface ChapterMilestoneHintData {
    /** target显示旧目标，complete清空目标，unavailable只显示明确不可用状态。 */
    readonly kind: "target" | "complete" | "unavailable";
    /** 已转换为Cocos颜色标签的只读文字；complete时为空。 */
    readonly text: string;
    /** 最小未领配置ID；没有可信目标时为null，不代表已领取最大ID。 */
    readonly rewardId: number | null;
    /** 该配置要求的绝对关卡编号；只读提示不改变服务端控制的挑战范围。 */
    readonly targetChapter: number | null;
    /** 距离目标的非负绝对关卡差，已达成未领为0；不是领取资格或请求参数。 */
    readonly remaining: number | null;
}

/** 收益提示由上至下的资源顺序，和底栏使用相同配置 ID。 */
export const chapterIdleIncomeIds = [900101, 900003, 900001] as const;

/** 按同一结算周期规范为每分钟的两列，只用于中部展示。 */
export interface ChapterIdleIncomeComparisonData {
    /** 物品配置 ID，可对照预制体上固定的三行图标。 */
    readonly itemId: number;
    /** 上一关基础收益，首关前为零。 */
    readonly previous: number;
    /** 新通关快照中的当前收益。 */
    readonly current: number;
}

/** 一个关卡的两类产物配置；只包含物品种类，不代表已经获得的数量。 */
export interface ChapterRewardInfoRow {
    /** 旧配置关卡编号，用于章节标题，不作为挑战开放条件。 */
    readonly stage: number;
    /** 首通奖励按配置顺序保留，旧说明页不展示数量。 */
    readonly firstItems: readonly number[];
    /** 基础产物优先，再追加随机产物，按物品ID去重。 */
    readonly idleItems: readonly number[];
}

/** 挂机对话规则：沿用旧 herotalk 的开区间等级筛选，文案读取 language；不改变角色或资产。 */
export interface HeroTalkRow { level_min: number; level_max: number; lan: number; }

/** 一个临时资源图标的视觉参数，不包含物品数量或任何奖励结果。 */
export interface IdleResourceFlightSpecData {
    /** 四种旧资源图片的下标，0至3。 */
    readonly icon: number;
    /** 旧随机叠放顺序，1000至10000，仅影响图标遮挡。 */
    readonly order: number;
    /** 起始缩放，0.605至0.8，结束时为0.6。 */
    readonly scale: number;
    /** 相对死亡点的横向偏移，设计像素。 */
    readonly x: number;
    /** 相对死亡点的纵向偏移，设计像素。 */
    readonly y: number;
    /** 缩放用时，秒；飞行动作始终为1秒。 */
    readonly scaleSeconds: number;
}

/** 一份已通过当前播放器配置预检、确实出现过的技能出手。 */
export interface SkillAuditEvidenceData {
    /** 战报sourceId对应的真实英雄模板，不以文件名推断。 */
    readonly heroId: number;
    /** 原skill.begin记录的技能配置ID。 */
    readonly skillId: number;
    /** 原skill.begin记录的精确技能等级。 */
    readonly level: number;
    /** 本机开发资源目录中的二进制文件名，不是任意URL。 */
    readonly fixture: string;
}

/** 可选择的真实技能等级；状态只说明演示可用性，不保存开发完成进度。 */
export interface SkillAuditEntry {
    /** 技能配置ID，与level共同定位一行配置。 */
    readonly id: number;
    /** 原配置技能等级，不能以其他等级代替。 */
    readonly level: number;
    /** 原配置类型，区分普通/主动出手和被动触发。 */
    readonly activeType: number;
    /** 唯一语言表中的技能名称。 */
    readonly name: string;
    /** 唯一语言表中的原技能说明。 */
    readonly description: string;
    /** 自动检测状态，不用“已验收”表示静态可解析。 */
    readonly status: string;
    /** 当前条目可播放或需要场景证据的原因。 */
    readonly reason: string;
    /** 匹配英雄、技能与等级的真实战报；null表示没有对应出手证据。 */
    readonly fixture: string | null;
}
