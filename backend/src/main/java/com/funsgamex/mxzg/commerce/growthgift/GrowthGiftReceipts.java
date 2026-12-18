/** 成长礼包共用幂等账本。回放仅核对首次结算结果，不按新配置、当前月卡或今日日期重算。 */
package com.funsgamex.mxzg.commerce.growthgift;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.commerce.growthgift.GrowthGiftService.BuyReceipt;
import com.funsgamex.mxzg.commerce.growthgift.GrowthGiftService.DailyClaimReceipt;
import com.funsgamex.mxzg.commerce.growthgift.GrowthGiftService.Receipt;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.util.Objects;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;

@Component
final class GrowthGiftReceipts {
    private static final Logger LOG = LoggerFactory.getLogger(GrowthGiftReceipts.class);
    private static final String BUY = "BUY";
    private static final String DAILY = "DAILY_CLAIM";
    private final JdbcTemplate jdbc;
    private final RewardReceiptPayloads payloads;

    GrowthGiftReceipts(JdbcTemplate jdbc, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.payloads = payloads;
    }

    /** 钻购与日奖共用请求键，动作或钻购档位不同均按冲突拒绝。 */
    BuyReceipt replayBuy(String roleId, String requestId, int tierId) {
        return replay(roleId, requestId, BUY, tierId, BuyReceipt.class);
    }

    /** 日奖请求不包含档位与日期，两者取自领取时的冻结回执。 */
    DailyClaimReceipt replayDaily(String roleId, String requestId) {
        return replay(roleId, requestId, DAILY, null, DailyClaimReceipt.class);
    }

    private <T extends Receipt> T replay(String roleId, String requestId, String action, Integer tier, Class<T> type) {
        return jdbc.query("""
                SELECT action_type, tier_id, claim_date, receipt_id, asset_revision, payload_json, payload_hash
                FROM game_growth_gift_receipt WHERE role_id=? AND request_id=?
                """, row -> {
            if (!row.next()) {
                return null;
            }
            int tierId = row.getInt("tier_id");
            if (!action.equals(row.getString("action_type")) || tier != null && tier != tierId) {
                throw rejected("GROWTH_GIFT_REQUEST_CONFLICT");
            }
            T saved;
            try {
                saved = payloads.read(row.getString("payload_json"), row.getString("payload_hash"), type);
            } catch (IllegalStateException | JacksonException error) {
                throw conflict(requestId, "回执摘要或内容损坏");
            }
            if (saved == null || saved.actual() == null || saved.state() == null
                    || !roleId.equals(saved.roleId()) || !requestId.equals(saved.requestId())
                    || !row.getString("receipt_id").equals(saved.receiptId())
                    || row.getLong("asset_revision") != saved.assetRevision() || tierId != saved.tierId()
                    || !roleId.equals(saved.state().roleId()) || !roleId.equals(saved.actual().roleId())) {
                throw conflict(requestId, "回执与账本不一致");
            }
            var tiers = saved.state().tiers();
            if (tiers == null || tiers.size() != 19 || tiers.stream().anyMatch(Objects::isNull)) {
                throw conflict(requestId, "回执档位列表不完整");
            }
            if (saved instanceof DailyClaimReceipt daily) {
                if (daily.claimDate() == null || !daily.claimDate().equals(row.getString("claim_date")) || !daily.state().dailyClaimed()
                        || daily.state().currentTierId() != tierId || !daily.state().supremeCardActive()) {
                    throw conflict(requestId, "日奖回执与领取记录不一致");
                }
            } else if (tiers.stream().noneMatch(item -> item.tierId() == tierId && item.purchased())) {
                throw conflict(requestId, "回执缺少已购档位");
            }
            return saved;
        }, roleId, requestId);
    }

    private static RuntimeException conflict(String requestId, String reason) {
        LOG.error("成长礼包{}，请求编号 {}", reason, requestId);
        return rejected("GROWTH_GIFT_REQUEST_CONFLICT");
    }

    /** 由持有角色锁的业务事务在扣发、状态都已确定后写入。 */
    void save(Receipt receipt, long now) {
        var frozen = payloads.freeze(receipt);
        String date = receipt instanceof DailyClaimReceipt daily ? daily.claimDate() : null;
        jdbc.update("""
                INSERT INTO game_growth_gift_receipt
                    (role_id, request_id, action_type, tier_id, claim_date, receipt_id, asset_revision,
                     payload_json, payload_hash, created_at_seconds)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, receipt.roleId(), receipt.requestId(), date == null ? BUY : DAILY, receipt.tierId(),
                date, receipt.receiptId(), receipt.assetRevision(), frozen.json(), frozen.hash(), now);
    }
}
