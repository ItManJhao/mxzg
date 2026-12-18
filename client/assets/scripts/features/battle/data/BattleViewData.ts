/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { BattleAnimationClip } from "./BattleAnimationData";
import type { MainChapterExperienceData } from "./BattleModelData";
import type {
    BattleNumberKind,
    BattleReplayUnitData,
    ChapterMilestoneHintData,
    SkillAuditEntry,
    SkillAuditEvidenceData,
} from "./BattleUtilityData";
import type { BitmapFont, Node, SpriteFrame, TTFFont } from "cc";

/** 来自该场已校验战报，不以当前名册或资产替换历史数据。 */
export interface BattleDetailArgs {
    /** 已校验的开战名称；缺失时显示明确占位，不能从当前角色或关卡猜历史。 */
    readonly names?: Readonly<{ attacker: string | null; defender: string | null }>;
    readonly units: readonly BattleReplayUnitData[];
    readonly won: boolean;
}

export interface IBattlePrefabShell {
    root: Node;
    roundLabel: Node;
    logLabel: Node;
    layerField: Node;
    slot(side: BattleSlotSide, index: number): Node;
    hpLabel(side: BattleSlotSide, index: number): Node | null;
    setHpFill(side: BattleSlotSide, index: number, hp: number | null, maxHp: number | null): void;
    clearSkillLabels(): void;
    setSkillLabel(index: number, text: string): void;
    vfxAnchor(role: BattleVfxRole): Node;
    placeVfx(holder: Node, role: "skill" | "hit", pageX: number, pageY: number): void;
    bindSkip(fn: () => void): void;
    bindRetreat(fn: () => void): void;
    bindClose(fn: () => void): void;
    /** 大伤害数字和中场技能名。等级、buff 挂在站位上，不在这里。 */
    present: BattlePresentMountData;
}

export type BattleSlotSide = "ally" | "enemy";

export type BattleVfxRole = "skill" | "hit" | "screen";

export interface BattlePresentMountData {
    /** 受击数字的共用显示层，坐标由各目标实际位置换算。 */
    floatRoot: Node;
    /** 隐藏模板，每个命中从它独立创建一个数字。 */
    floatTemplate: Node;
    /** 本战场预载的字库，缺失项使用同色系统字。 */
    numberFonts: ReadonlyMap<BattleNumberKind, BitmapFont>;
    skillBanner: Node;
    skillLabel: Node;
}

/** 已预载的旧状态飘字资源；整场共用，离场由战场资源域释放。 */
export interface BattleBuffTipStyle {
    /** 旧战斗的状态名称底板。 */
    readonly background: SpriteFrame;
    /** 旧状态飘字的中文字体。 */
    readonly font: TTFFont;
    /** 从游戏配置取得的一次动效时长，单位为战斗秒。 */
    readonly seconds: number;
}

export interface BattleOverheadData {
    /** plan.slots 下标。只含报告里真正带上的英雄，不含补位。 */
    slot: number;
    /** 没有 level 字段时是 null，不写成 0。出现的 0 仍是 0。 */
    level: number | null;
    /** 没有 buffs 字段时是 null。空数组表示列表在，但没有图标。 */
    buffIds: number[] | null;
}

/** 技能台展示上下文：主动按真实事件定位，被动保留完整触发过程。 */
export interface SkillReplayFocusData {
    skillId: number;
    level: number;
    name: string;
    passive: boolean;
    replay: () => void;
}

export interface ISpineActor {
    /** 骨架节点。挂机行军不挪父格，父格留在地砖槽上。 */
    readonly node: Node;
    /** bundles/spine 下的套名。演武用它找技能帧。 */
    readonly stem: string;
    /** 查询已加载骨架是否含指定动作；未加载或已销毁返回 false，不改变当前动作。 */
    hasGesture(name: string): boolean;
    play(clip: BattleAnimationClip): void;
    /** 变身方向由战报状态决定；跳播、回收时不播过渡动作。 */
    setTransformed(active: boolean, animate?: boolean): boolean;
    /** 命名特效。找不到动作时不播，也不当成加载失败。 */
    burst(name: string): void;
    /**
     * 按动作名播，变身时按骨架可用轨回退。没有必需动作时打日志并返回 false。
     * 骨架还在加载时先记下，加载完再播。
     */
    gesture(name: string): boolean;
}

export interface SpineMountOptions {
    /** batch2 特效。不要求套里有 stand。 */
    effect?: boolean;
    /** 1 面向右（左场的敌方）。-1 面向左（右场的我方）。缺省面向右。 */
    face?: -1 | 1;
    /** 骨架已经挂上并且播了开场动作。加载失败不调用。 */
    onReady?: () => void;
    /** 相对父节点的竖直座位。缺省：特效和点缀在 0，英雄在地砖 -36。 */
    seatY?: number;
    /** 英雄缩放。缺省 0.58。挂机站场传 HANG_ACTOR_SCALE。特效不读这项。 */
    scale?: number;
}

export interface NamedSpinePlayData {
    /** 仅已核实旧PNG上传预乘的特效显式启用；采样RGB乘纹理A并保留原PMA/slot混合，缺省不改既有行为。 */
    legacyPmaTexture?: boolean;
    /** 缺省循环。收起这类动作传 false，播完走 onComplete。 */
    loop?: boolean;
    onFail?: () => void;
    onComplete?: () => void;
    /** 骨架已经挂上并开始播。加载失败不调用。 */
    onReady?: () => void;
}

/** 展示结果由调用方提供；奖励只允许使用服务端确认回执，关闭通知不修改资产。 */
export interface ChapterEndArgs {
    /** 本场冻结的双方名称；旧战报或只读演示可缺失，不用当前昵称补齐。 */
    names?: Readonly<{ attacker: string | null; defender: string | null }>;
    /** 经过战报校验的我方胜负；独立失败样式验收须明确标注。 */
    won: boolean;
    /** 区分真实主线与只读技能/GM演示。 */
    persistentChapter?: boolean;
    /** true 表示仅验收失败样式，不宣称为真实失败战报。 */
    presentationOnly?: boolean;
    /** 主线控制器确认的本次奖励；只读试战不传入。 */
    rewards?: readonly { itemId: number; quantity: number }[];
    /** 已校验战报名册与服务端统计；不使用当前英雄属性反推历史排名。 */
    units?: readonly BattleReplayUnitData[];
    /** 此战报对应结算回执的历史经验，缺失时不播放虚构动画。 */
    experience?: MainChapterExperienceData;
    /** 应用唯一角色状态提供的当前头像；不用于历史经验或英雄排名。 */
    roleAppearance?: { headId: number; borderId: number } | null;
    /** 已结算或待恢复说明，不以客户端播放结果伪造奖励。 */
    notice?: string;
    /** 专用玩法已结算，可展示败场奖励、积分及冻结战报统计。 */
    settledBattle?: boolean;
    /** 已校验的里程碑下一目标；缺失明确显示未同步，不从本次奖励或当前关卡猜测。 */
    readonly nextTarget?: ChapterMilestoneHintData;
    /** 结果窗口关闭后通知主线返回主页；不触发结算。 */
    onClosed?: () => void;
}

export interface HangSpotData {
    x: number;
    y: number;
    face: -1 | 1;
}

/** 页面提供的已就绪骨骼能力；返回值沿用实际引擎，不要求本类拥有引擎对象。 */
export interface IIdleChestAnimation {
    /** 查找真实动作，缺失返回空值；不能把不存在的动作报告为已播放。 */
    findAnimation(name: string): unknown;
    /** 将指定轨道切换为旧收取或待机动作。 */
    setAnimation(track: number, name: string, loop: boolean): unknown;
    /** 保留旧队列延迟参数，不能按资源总时长自行重算。 */
    addAnimation(track: number, name: string, loop: boolean, delay: number): unknown;
    /** 关闭时可清理已有轨道；不具备该能力时仍撤销本类状态，不销毁骨骼。 */
    clearTracks?(): void;
}

/** 页面只接收服务端确认的胜负、冻结战报和可显示物品。 */
export interface SettledBattleData {
    readonly bytes: Uint8Array;
    readonly won: boolean;
    readonly notice: string;
    readonly rewards: readonly { itemId: number; quantity: number }[];
    /** 已结算后直接打开结算窗，只供主动跳过演出的玩法。 */
    readonly skipPlayback?: boolean;
}

/** 应用提供本机目录读取和战报播放能力，不携带角色令牌。 */
export interface SkillAuditOpenArgs {
    /** 开窗读取宿主预检的精确出手目录，不下载战报正文。 */
    load: () => Promise<readonly SkillAuditEvidenceData[]>;
    /** 按需下载并复检所选英雄的技能等级，返回时恢复目录。 */
    play: (heroId: number, skill: SkillAuditEntry, returned: () => void) => Promise<void>;
    /** 关闭本窗时撤销本次目录读取及所属演示，不影响其他开发窗口。 */
    cancel: () => void;
}
