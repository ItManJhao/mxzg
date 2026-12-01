/**
 * 定义英雄普通升级请求和成长回执，供控制器核对操作结果及联调检查使用。
 * 实际等级、阶级和余额由服务端统一快照交付。
 */

/** 服务端用原请求编号绑定英雄实例、起始等级和升级级数。 */
export interface HeroLevelRequest {
    readonly requestId: string;
    readonly heroId: string;
    readonly expectedLevel: number;
    readonly levels: number;
}

/** 普通升级成功回执，assetRevision 对应事务提交后的资产版本。 */
export interface HeroLevelReceipt {
    readonly requestId: string;
    readonly heroId: string;
    readonly roleId: string;
    readonly fromLevel: number;
    readonly toLevel: number;
    readonly configVersion: string;
    readonly assetRevision: number;
}

/** 进阶成功回执，assetRevision 对应事务提交后的资产版本。 */
export interface HeroStageReceipt {
    readonly requestId: string;
    readonly heroId: string;
    readonly roleId: string;
    readonly fromStage: number;
    readonly toStage: number;
    readonly configVersion: string;
    readonly assetRevision: number;
}
