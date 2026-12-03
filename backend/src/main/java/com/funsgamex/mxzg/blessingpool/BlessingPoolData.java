/**
 * 祈福窗口、四叶草货架及成功回执的服务端数据。资产余额由统一快照交付。
 */
package com.funsgamex.mxzg.blessingpool;

import com.funsgamex.mxzg.reward.RewardFeedbackService.Notice;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.util.List;

public final class BlessingPoolData {
    private BlessingPoolData() {}

    /** 角色当前已开放的转盘，普通池在前。 */
    public record State(String roleId, List<PoolState> pools) {}

    /** 免费可用时 nextFreeAt 为 0，否则为游戏时钟 Unix 秒。 */
    public record PoolState(int poolType, long poolVersion, long nextFreeAt, long luckyValue,
                            List<Integer> claimedLuckyIds, List<SlotState> slots, List<LuckyReward> luckyRewards) {}

    /** 一格已抽定的奖品，位置从 1 开始，gainLimit 为 0 表示不限次。 */
    public record SlotState(int slotIndex, int rowIdx, int itemId, long quantity, int weight, int gainLimit,
                            int drawnCount, boolean rare) {
        boolean available() {
            return gainLimit == 0 || drawnCount < gainLimit;
        }

        SlotState hit() {
            return new SlotState(slotIndex, rowIdx, itemId, quantity, weight, gainLimit, drawnCount + 1, rare);
        }
    }

    /** 单池累计幸运值对应的可领档位。 */
    public record LuckyReward(int rewardId, long threshold, List<Reward> items) {}

    /** 抽奖回执的停轮位置和抽数仅在实际抽奖时存在。 */
    public record PoolReceipt(String roleId, String requestId, long assetRevision, PoolState pool,
                              Integer firstHitSlot, Integer drawCount, Notice rewardNotice) implements IReceipt {}

    /** 四叶草商店当前货架，nextRefreshAt 为次日上海零点的 Unix 秒。 */
    public record ShopState(String roleId, long shelfVersion, long nextRefreshAt, int currencyItemId,
                            long refreshCost, List<ProductState> products) {}

    /** 冻结的单架商品报价及已购份数。 */
    public record ProductState(int productId, int itemId, long quantity, long price, int bought, int limit) {}

    /** 成交会附带真实到账通知，单纯换架没有奖励。 */
    public record ShopReceipt(String roleId, String requestId, long assetRevision, ShopState state,
                              Notice rewardNotice) implements IReceipt {}

    /** 仓库恢复所有祈福写请求时共同校验的身份和资产版本。 */
    interface IReceipt {
        String roleId();

        String requestId();

        long assetRevision();

        Notice rewardNotice();
    }
}
