/** 保存同一角色的服务端盘面、幸运档和四叶草商店。货币余额由背包及账号快照持有。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { BlessingPoolReceipt, BlessingPoolState, BlessingShopState, BlessingState } from "./data/BlessingPoolData";

export class BlessingPoolModel extends BaseModel {
    public static readonly instance = new BlessingPoolModel();

    private poolState: BlessingState | null = null;
    private shopState: BlessingShopState | null = null;

    public get state(): BlessingState | null {
        return this.poolState;
    }

    public get shop(): BlessingShopState | null {
        return this.shopState;
    }

    public pool(poolType: number): BlessingPoolState | undefined {
        return this.poolState?.pools.find(pool => pool.poolType === poolType);
    }

    /** 已开放的任一池可免费换盘，或本轮有尚未领取的达标奖励时点亮入口。 */
    public hasAttention(nowSeconds: number | null): boolean {
        return this.poolState?.pools.some(pool =>
            pool.nextFreeAt === 0 || (nowSeconds !== null && nowSeconds >= pool.nextFreeAt)
            || pool.luckyRewards.some(reward => pool.luckyValue >= reward.threshold
                && !pool.claimedLuckyIds.includes(reward.rewardId))) ?? false;
    }

    /** 记录一次查询返回的开放池及最新盘面。 */
    public replacePools(state: BlessingState): void {
        this.poolState = state;
        this.incrementVersion();
    }

    /** 写回当前操作的池，保留另一池的盘面和幸运档。 */
    public replacePool({ roleId, pool }: BlessingPoolReceipt): void {
        const current = this.pool(pool.poolType);
        if (!current || pool.poolVersion < current.poolVersion) {
            return;
        }
        const pools = this.poolState!.pools.map(previous => previous.poolType === pool.poolType ? pool : previous);
        this.replacePools({ roleId, pools });
    }

    /** 记录当前货架。同版本可收到买入后的限购变化，低版本不能覆盖新货架。 */
    public replaceShop(state: BlessingShopState): void {
        if (this.shopState && state.shelfVersion < this.shopState.shelfVersion) {
            return;
        }
        this.shopState = state;
        this.incrementVersion();
    }

    /** 退出旧角色时清理池和商店。 */
    protected onReset(): void {
        this.poolState = null;
        this.shopState = null;
    }
}