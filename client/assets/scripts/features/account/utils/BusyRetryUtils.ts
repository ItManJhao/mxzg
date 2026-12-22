/** 认证通道满载时短暂退让。聊天同步与录像馆调用，原请求体和请求号不变，调用者决定是否仍需发送。 */
import type { GameFrame } from "../../../game/protocol/GameProtocolCodecUtils";
import type { AuthenticatedGameProtocol } from "../../../game/protocol/Protocol";
import { SocketFailure } from "../../../kernel/network/GlobalSocket";
import type { AccountOperations } from "../AccountOperations";

export class BusyRetryUtils {
    private constructor() {}

    /** 重连会同时触发多个模块读取。只重试明确的 BUSY，退会、关页及换号使过期的读请求失效。 */
    public static deliver(operations: Pick<AccountOperations, "deliver">, name: AuthenticatedGameProtocol,
        body: object, current: () => boolean, received: (frame: GameFrame) => void,
        failed: (error: unknown) => void, finished?: () => void): void {
        const send = (attempt: number) => {
            if (!current()) {
                finished?.();
                return;
            }
            let retry = false;
            const finish = () => {
                if (retry && current()) {
                    setTimeout(() => send(attempt + 1), 350 * (attempt + 1));
                } else {
                    finished?.();
                }
            };
            void operations.deliver(name, body, frame => {
                if (current()) {
                    received(frame);
                }
            }, error => {
                if (current()) {
                    retry = error instanceof SocketFailure && error.code === "BUSY" && attempt < 3;
                    if (!retry) {
                        failed(error);
                    }
                }
            }).then(finish, finish);
        };
        send(0);
    }
}
