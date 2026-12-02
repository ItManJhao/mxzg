/** 状态、快照和展示数据，供模块逻辑和装配入口共享。 */
/** 关卡奖励预览或结算确认的物品条目。 */
export interface DailyDungeonItem {
    readonly itemId: number;
    readonly quantity: number;
}

/** 服务端校验的单关进度、门槛和产物；ribbon 为原关卡牌匾图编号。 */
export interface DailyDungeonStage {
    readonly stageId: number;
    readonly titleLanguageId: number;
    readonly minimumLevel: number;
    readonly requiredPower: number;
    readonly cleared: boolean;
    readonly unlocked: boolean;
    readonly canChallenge: boolean;
    readonly ribbon: number;
    readonly rewardPreview: readonly DailyDungeonItem[];
}

/** 同一类型的关卡共用当日胜场和报价，resetAtSeconds 是服务器 Unix 秒。 */
export interface DailyDungeonState extends Omit<DailyDungeonStage, "minimumLevel" | "ribbon"> {
    readonly wins: number;
    readonly freeLimit: number;
    readonly totalLimit: number;
    readonly nextCostDiamonds: number;
    readonly resetAtSeconds: number;
    readonly power: number;
    /** 新回包包含完整列表；兼容已有首关冻结回执只保存其单关状态。 */
    readonly stages?: readonly DailyDungeonStage[];
}

/** 真实战报和实际到账数量，播放结束只消费展示，无须再发结算协议。 */
export interface DailyDungeonBattleData {
    readonly bytes: Uint8Array;
    readonly won: boolean;
    readonly rewards: readonly DailyDungeonItem[];
}
