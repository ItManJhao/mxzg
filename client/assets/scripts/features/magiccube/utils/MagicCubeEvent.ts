/** 共鸣魔方的展示刷新、写单完成与黑市跳转。跳转由主城导航接管。 */
import type { ProtocolName } from "../../../game/protocol/Protocol";

export const MagicCubeEvent = {
    UPDATED: "magicCube.updated",
    SETTLED: "magicCube.settled",
    STALL: "magicCube.stall",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [MagicCubeEvent.UPDATED]: void;
        [MagicCubeEvent.SETTLED]: ProtocolName;
        [MagicCubeEvent.STALL]: void;
    }
}
