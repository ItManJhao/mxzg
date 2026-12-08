/** 商业化沙盒确认窗的冻结报价。 */
import type { CommerceOrderData } from "./CommerceData";

export interface CommerceSandboxArgs {
    readonly order: CommerceOrderData;
}
