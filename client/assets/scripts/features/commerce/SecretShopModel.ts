/** 秘境商城控制器提交当前角色的完整货架，页面按服务端顺序读取。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { SecretShopState } from "./data/SecretShopData";

export class SecretShopModel extends BaseModel {
    public static readonly instance = new SecretShopModel();

    private snapshot: SecretShopState | null = null;

    public get state(): SecretShopState | null {
        return this.snapshot;
    }

    /** 查询与购买共用同一个货架快照。 */
    public replace(state: SecretShopState): void {
        this.snapshot = state;
        this.incrementVersion();
    }

    /** 切换角色后清空上一角色的货架。 */
    protected onReset(): void {
        this.snapshot = null;
    }
}
