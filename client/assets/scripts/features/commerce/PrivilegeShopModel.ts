/** 保存当前角色完整特权目录；排序仅用于展示，购买与红点分别读取服务端标志。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { PrivilegeShopItemData, PrivilegeShopState } from "./data/PrivilegeShopData";

export class PrivilegeShopModel extends BaseModel {
    public static readonly instance = new PrivilegeShopModel();

    private state: PrivilegeShopState | null = null;
    private orderedItems: readonly PrivilegeShopItemData[] = [];

    public get snapshot(): PrivilegeShopState | null {
        return this.state;
    }

    public get items(): readonly PrivilegeShopItemData[] {
        return this.orderedItems;
    }

    public get hasClaimableReward(): boolean {
        return this.state?.hasClaimableReward === true;
    }

    /** 以服务端 rank 排序，优先展示可购买或可领取商品。 */
    public replace(state: PrivilegeShopState): void {
        this.state = state;
        this.orderedItems = state.items.slice().sort((left, right) =>
            this.displayOrder(left) - this.displayOrder(right) || left.rank - right.rank || left.giftId - right.giftId);
        this.incrementVersion();
    }

    /** 锁级商品仍可预览，已拥有及不可购买的商品归到列表末尾。 */
    private displayOrder(item: PrivilegeShopItemData): number {
        if (item.canBuy || item.claimable) {
            return 0;
        }
        return item.levelMet ? 2 : 1;
    }

    protected onReset(): void {
        this.state = null;
        this.orderedItems = [];
    }
}
