/** 充值页面只接收钱包模型或沙盒展示报价。 */
import type { AccountModel } from "../../account/AccountModel";
import type { CommerceOrderData } from "./CommerceData";

export interface RechargeShopArgs {
    readonly account: AccountModel;
}

export interface CommerceSandboxArgs {
    readonly order: CommerceOrderData;
}
