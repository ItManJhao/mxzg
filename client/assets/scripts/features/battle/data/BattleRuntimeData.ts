/** 模块运行入口和协作契约，供模块逻辑和装配入口共享。 */
import type { BattleReplayStep } from "./BattleUtilityData";

/** 页面负责真实资源与动画完成通知；stop必须停止当前动画和释放本次挂点。 */
export interface IBattleReplayPresentation {
    /** 正式战报在动作组起点等待本组素材，其他步骤同步放行。索引对应完整战报的步骤顺序。 */
    beforeStep?(index: number): Promise<void> | undefined;
    /** 开始播放单次技能前关联其中的动作与命中，只准备表现时序。 */
    prepareSkill?(steps: readonly BattleReplayStep[]): void;
    /** 同组表现只驱动一次施法；targets保留每个实际目标，不合并伤害或Buff实例。 */
    play(step: BattleReplayStep, targets?: readonly BattleReplayStep[]): Promise<void>;
    /** 定位前恢复真实战报快照，不播放动画、不重新计算伤害。 */
    restore?(step: BattleReplayStep): void;
    /** 已由显示配置确认需要等待后续同目标命中的状态耗尽；播放器不读取配置或猜Buff编号。 */
    waitForFollowingHit?(step: BattleReplayStep): boolean;
    /** 正常结束前等待视图的末次表现，关闭仍通过 stop 立即取消。 */
    finish?(): Promise<void>;
    /** 结束本次表现并释放等待；重复结束由页面自身保证安全。 */
    stop(): void;
}
