/** 庇护所页面从 Model 读取状态，首次确认的操作另外交付一次性表现。 */
import type { ShelterActionReceipt } from "../data/ShelterData";

export const ShelterEvent = {
    Updated: "shelter.updated",
    Settled: "shelter.settled",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [ShelterEvent.Updated]: void;
        [ShelterEvent.Settled]: ShelterActionReceipt;
    }
}
