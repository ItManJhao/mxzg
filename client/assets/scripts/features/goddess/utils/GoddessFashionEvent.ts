/** 女神殿堂与背包共享幻化入口。应用处理跳转，展示按服务端投影刷新。 */

export const GoddessFashionEvent = {
    OPEN: "goddessFashion.open",
    SMELT: "goddessFashion.openSmelt",
    STALL: "goddessFashion.stall",
    UPDATED: "goddessFashion.updated",
    SETTLED: "goddessFashion.settled",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [GoddessFashionEvent.OPEN]: void;
        [GoddessFashionEvent.SMELT]: void;
        [GoddessFashionEvent.STALL]: void;
        [GoddessFashionEvent.UPDATED]: void;
        /** 原单或重放成功的请求号，只有发起该单的窗口响应。 */
        [GoddessFashionEvent.SETTLED]: string;
    }
}
