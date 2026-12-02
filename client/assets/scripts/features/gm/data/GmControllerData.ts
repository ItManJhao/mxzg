/** 请求、回执与操作契约，供模块逻辑和装配入口共享。 */
export interface GmGrant {
    /** 本次发放的持久幂等键；结果不明时沿用。 */
    requestId: string;
    /** 服务端登记的发放分类：英雄或道具。 */
    kind: "hero" | "item";
    /** 当前选择的真实配置 ID。 */
    configId: number;
    /** 发放数量；金币和钻石允许超过普通道具的每次上限。 */
    quantity: number;
}
