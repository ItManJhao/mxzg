/** 英雄成长视图事件，成功回包携带实际等级或阶级变化用于本次光效。 */
export class HeroLevelEvent {
    /** 普通升级或强化进阶改变忙态和收到成功回包时通知详情。 */
    public static readonly Updated = "hero.level.updated";

    /** 业务事件常量不需要实例。 */
    private constructor() {}
}

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [HeroLevelEvent.Updated]: {
            heroId?: string;
            fromLevel?: number;
            toLevel?: number;
            fromStage?: number;
            toStage?: number;
        };
    }
}
