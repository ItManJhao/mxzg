/**
 * 主线 WebSocket 请求入口，处理战斗、挂机、通关奖励与快速战斗，服务负责事务校验与发奖。
 */
package com.funsgamex.mxzg.campaign;

import com.funsgamex.mxzg.hero.HeroBattleReplayProtocolUtils;
import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationAmount;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

@Component
public final class CampaignSocketHandler implements GameMessageHandler {
    private static final Set<String> PROTOCOLS = Set.of(
            "chapter.challenge", "chapter.claim", "chapter.replay",
            "chapter.idle.encounter", "chapter.idle.claim", "chapter.idle.claim.status",
            "chapter.milestone.claim", "chapter.milestone.claim.status",
            "chapter.firstreward.claim", "chapter.firstreward.claim.status",
            "chapter.quick-battle.info", "chapter.quick-battle.claim");

    private final MainChapterService chapters;
    private final MainChapterIdleBattleService idleBattles;
    private final MainChapterIdleClaimService idleClaims;
    private final MainChapterMilestoneService milestones;
    private final MainChapterFirstRewardService firstRewards;
    private final MainChapterQuickBattleService quickBattles;

    /** 注入本模块的事务及查询入口。 */
    public CampaignSocketHandler(MainChapterService chapters, MainChapterIdleBattleService idleBattles,
            MainChapterIdleClaimService idleClaims, MainChapterMilestoneService milestones,
            MainChapterFirstRewardService firstRewards, MainChapterQuickBattleService quickBattles) {
        this.chapters = chapters;
        this.idleBattles = idleBattles;
        this.idleClaims = idleClaims;
        this.milestones = milestones;
        this.firstRewards = firstRewards;
        this.quickBattles = quickBattles;
    }

    @Override
    public Set<String> protocols() {
        return PROTOCOLS;
    }

    /** 按已登记协议处理当前鉴权角色的请求。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        return switch (protocol) {
            case "chapter.challenge", "chapter.claim", "chapter.replay" -> chapter(context, body, protocol);
            case "chapter.idle.encounter" -> idleEncounter(context, body);
            case "chapter.idle.claim", "chapter.idle.claim.status" -> idleClaim(context, body, protocol);
            case "chapter.milestone.claim", "chapter.milestone.claim.status" -> milestone(context, body, protocol);
            case "chapter.firstreward.claim", "chapter.firstreward.claim.status" ->
                    firstReward(context, body, protocol.equals("chapter.firstreward.claim"));
            case "chapter.quick-battle.info", "chapter.quick-battle.claim" -> quickBattle(context, body, protocol);
            default -> throw rejected("UNKNOWN_MESSAGE");
        };
    }

    /** 保留主线及挂机演出原有的回包编码拒绝原因。 */
    @Override
    public RuntimeException responseRejected(String protocol, IllegalArgumentException error) {
        return switch (protocol) {
            case "chapter.challenge", "chapter.claim", "chapter.replay", "chapter.idle.encounter" ->
                    rejected("CHAPTER_UNAVAILABLE");
            default -> error;
        };
    }

    /** 主线命令只接收幂等键或战报ID；业务拒绝保留连接，损坏数据仍由统一异常边界拒绝。 */
    private Object chapter(GameSocketContext context, JsonNode body, String name) {
        boolean challenge = name.equals("chapter.challenge");
        String key = challenge ? "requestId" : "battleId";
        fields(body, Set.of(key));
        String id = text(body, key, UUID_PATTERN);
        try {
            if (name.equals("chapter.replay")) {
                var result = chapters.replay(context.token(), id);
                return Map.of("battleId", result.id(), "mission", result.details().mission(),
                    "pending", result.details().pending(), "replay", GameProtocolCodec.tree(result.replay()));
            } else {
                var receipt = challenge ? chapters.challenge(context.token(), id) : chapters.claim(context.token(), id);
                var response = new LinkedHashMap<String, Object>();
                response.put("action", receipt.action().name());
                response.put("battleId", receipt.battleId());
                response.put("state", receipt.state());
                response.put("rewards", receipt.rewards());
                if (receipt.experience() != null) {
                    response.put("experience", receipt.experience());
                }
                if (receipt.actual() != null) {
                    response.put("actual", receipt.actual());
                }
                return response;
            }
        } catch (IllegalArgumentException error) {
            throw rejected("CHAPTER_UNAVAILABLE");
        }
    }

    /** 返回当前挂机普攻演出，不进入主线结算服务。 */
    private Object idleEncounter(GameSocketContext context, JsonNode body) {
        fields(body, Set.of());
        try {
            var result = idleBattles.encounter(context.token());
            return Map.of("stage", result.stage(), "assetRevision", result.assetRevision(),
                    "lineupVersion", result.lineupVersion(),
                    "replay", GameProtocolCodec.tree(HeroBattleReplayProtocolUtils.encode(result.replay())));
        } catch (IllegalArgumentException error) {
            throw rejected("CHAPTER_UNAVAILABLE");
        }
    }

    /**
     * 挂机命令仅接收业务请求键和显式安全消费版本，角色和收益由锁内事务决定。
     * status只读指定回执；数据库锁超时明确返回忙，其他存储故障交统一异常边界，不伪装成未提交。
     */
    private Object idleClaim(GameSocketContext context, JsonNode body, String name) {
        boolean claim = name.equals("chapter.idle.claim");
        fields(body, claim ? Set.of("requestId", "expectedOperationVersion") : Set.of("requestId"));
        String requestId = text(body, "requestId", UUID_PATTERN);
        long expectedVersion = 0;
        if (claim) {
            var version = body.path("expectedOperationVersion");
            if (!version.isIntegralNumber() || !version.canConvertToLong()
                    || version.asLong() <= 0 || version.asLong() > 9_007_199_254_740_991L) {
                throw rejected("IDLE_INVALID");
            }
            expectedVersion = version.asLong();
        }
        try {
            Object result = claim
                ? idleClaims.claim(context.token(), requestId, expectedVersion)
                : idleClaims.status(context.token(), requestId);
            return result;
        } catch (PessimisticLockingFailureException
                | QueryTimeoutException error) {
            throw new SocketRejectedException("IDLE_BUSY", "角色数据正忙，请稍后重试", true);
        }
    }

    /** 里程碑只接收原配置正ID；业务拒绝保留连接，锁忙明确可重试且不伪装为未发奖。 */
    private Object milestone(GameSocketContext context, JsonNode body, String name) {
        fields(body, Set.of("rewardId"));
        var id = body.path("rewardId");
        if (!id.isIntegralNumber() || !id.canConvertToInt() || id.asInt() <= 0) {
            throw new SocketRejectedException("MILESTONE_INVALID", "通关奖励编号无效", false);
        }
        try {
            Object result = name.equals("chapter.milestone.claim")
                    ? milestones.claim(context.token(), id.asInt()) : milestones.status(context.token(), id.asInt());
            return result;
        } catch (MainChapterMilestoneService.Rejected error) {
            throw new SocketRejectedException(error.code(), error.getMessage(), false);
        } catch (PessimisticLockingFailureException
                | QueryTimeoutException error) {
            throw new SocketRejectedException("MILESTONE_BUSY", "角色数据正忙，请稍后重试", true);
        }
    }

    /** 只接收绝对关卡号，发奖资格及配置由服务端事务判定。 */
    private Object firstReward(GameSocketContext context, JsonNode body, boolean claim) {
        fields(body, Set.of("chapter"));
        try {
            int chapter = body.path("chapter").asInt();
            Object result = claim ? firstRewards.claim(context.token(), chapter) : firstRewards.status(context.token(), chapter);
            return result;
        } catch (MainChapterFirstRewardService.Rejected error) {
            throw new SocketRejectedException(error.code(), error.getMessage(), false);
        } catch (PessimisticLockingFailureException
                | QueryTimeoutException error) {
            throw new SocketRejectedException("FIRST_REWARD_BUSY", "角色数据正忙，请稍后重试", true);
        }
    }

    /** 查询当前角色报价，或提交一次报价凭据并回送冻结的实际发奖结果。 */
    private Object quickBattle(GameSocketContext context, JsonNode body, String name) {
        try {
            if (name.equals("chapter.quick-battle.info")) {
                fields(body, Set.of());
                return quickBattles.info(context.roleId());
            }
            fields(body, Set.of("requestId", "resetAt", "usedCount", "maxDiamondCost"));
            String requestId = text(body, "requestId", UUID_PATTERN);
            long resetAt = operationAmount(body, "resetAt", "QUICK_BATTLE_REQUEST_INVALID");
            var used = body.path("usedCount");
            if (!used.isIntegralNumber() || !used.canConvertToInt() || used.asInt() < 0) {
                throw rejected("QUICK_BATTLE_REQUEST_INVALID");
            }
            Long maxDiamondCost = body.has("maxDiamondCost")
                    ? operationAmount(body, "maxDiamondCost", "QUICK_BATTLE_REQUEST_INVALID") : null;
            return quickBattles.claim(context.roleId(), requestId, resetAt, used.asInt(), maxDiamondCost);
        } catch (MainChapterQuickBattleService.Rejected error) {
            throw new SocketRejectedException(error.code(), error.getMessage(), false);
        }
    }
}
