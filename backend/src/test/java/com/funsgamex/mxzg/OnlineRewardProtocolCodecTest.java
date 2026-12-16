/** 在线奖励的双向二进制契约，使用业务回执、生成的 oneof 和可选 TS 实帧核验。 */
package com.funsgamex.mxzg;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.onlinereward.OnlineRewardService;
import com.funsgamex.mxzg.protocol.GameProtocol;
import com.funsgamex.mxzg.reward.RewardGrantResult;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.spirit.SpiritInventoryService;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class OnlineRewardProtocolCodecTest {
    private static final String ROLE = "online-reward-role";
    private static final String QUERY_ID = "70000000-3333-4333-8333-333333333319";
    private static final String CLAIM_ID = "70000000-3333-4333-8333-333333333320";
    private static final String STATUS = "onlineReward.status";
    private static final String CLAIM = "onlineReward.claim";
    private static final String CHANGED = "onlineReward.changed";

    @Test
    void queryAndClaimUseDistinctPayloadsAndRejectForgedPush() throws Exception {
        var query = request(STATUS, QUERY_ID, Map.of());
        var claim = request(CLAIM, CLAIM_ID, Map.of("requestId", CLAIM_ID, "tierId", 100100, "track", 2));
        assertTrue(GameProtocol.Frame.parseFrom(query).hasEmpty());
        assertEquals(320, GameProtocol.Frame.parseFrom(claim).getPayloadCase().getNumber());
        assertEquals(2, GameProtocolCodec.decode(claim).path("body").path("track").asInt());
        assertThrows(IllegalArgumentException.class, () -> request(CHANGED, QUERY_ID, Map.of()));
        var wrong = GameProtocol.Frame.parseFrom(claim).toBuilder().setName(STATUS).build();
        assertThrows(IllegalArgumentException.class, () -> GameProtocolCodec.decode(wrong.toByteArray()));

        String dir = System.getenv("MXZG_ONLINE_REWARD_WIRE");
        if (dir != null) {
            assertEquals(GameProtocolCodec.decode(query),
                    GameProtocolCodec.decode(Files.readAllBytes(Path.of(dir, STATUS + ".request.pb"))));
            assertEquals(GameProtocolCodec.decode(claim),
                    GameProtocolCodec.decode(Files.readAllBytes(Path.of(dir, CLAIM + ".request.pb"))));
            System.out.println("PASS TS -> Java onlineReward.status, onlineReward.claim");
        }
    }

    @Test
    void statusMonthCardPushAndClaimReceiptRoundTripWithRealRewardDetails() throws Exception {
        var status = response(STATUS, QUERY_ID, state(false, false));
        var changed = GameProtocolCodec.encode(Map.of("version", 1, "kind", "event", "name", CHANGED,
                "body", state(true, false)));
        var actual = new RewardGrantResult(ROLE,
                List.of(new RewardGrantResult.Outcome(900002, 50, 50, 0, RewardGrantResult.Reduction.NONE)),
                new RoleRepository.CurrencyCredit(0, 50, 0, 100), List.of(), List.of(), List.of(), List.of(),
                List.of(), new SpiritInventoryService.State(1, List.of()), List.of());
        var claim = response(CLAIM, CLAIM_ID, new OnlineRewardService.ClaimReceipt(
                CLAIM_ID, ROLE, 100100, 2, 4_294_967_298L, actual, false, state(true, true)));
        assertEquals(319, GameProtocol.Frame.parseFrom(status).getPayloadCase().getNumber());
        assertEquals(319, GameProtocol.Frame.parseFrom(changed).getPayloadCase().getNumber());
        assertEquals(321, GameProtocol.Frame.parseFrom(claim).getPayloadCase().getNumber());
        assertFalse(GameProtocolCodec.decode(status).path("body").path("hasActiveMonthCard").asBoolean());
        assertTrue(GameProtocolCodec.decode(changed).path("body").path("hasActiveMonthCard").asBoolean());
        var receipt = GameProtocolCodec.decode(claim).path("body");
        assertEquals(4_294_967_298L, receipt.path("assetRevision").asLong());
        assertEquals(ROLE, receipt.path("state").path("roleId").asString());
        assertTrue(receipt.path("state").path("tiers").get(0).path("doubleClaimed").asBoolean());
        assertEquals(100, receipt.path("actual").path("wallet").path("diamondsAfter").asLong());

        String dir = System.getenv("MXZG_ONLINE_REWARD_WIRE");
        if (dir != null) {
            Files.write(Path.of(dir, STATUS + ".pb"), status);
            Files.write(Path.of(dir, CLAIM + ".pb"), claim);
            Files.write(Path.of(dir, CHANGED + ".pb"), changed);
        }
    }

    private static OnlineRewardService.State state(boolean active, boolean doubleClaimed) {
        var tier = new OnlineRewardService.TierState(100100, 60, 60, 900002, 50, true, true, doubleClaimed);
        return new OnlineRewardService.State(ROLE, 1_797_264_000L, 61L, false, active, List.of(tier));
    }

    private static byte[] request(String name, String id, Object body) {
        return GameProtocolCodec.encode(Map.of("version", 1, "kind", "request", "name", name, "id", id, "body", body));
    }

    private static byte[] response(String name, String id, Object body) {
        return GameProtocolCodec.encode(Map.of("version", 1, "kind", "response", "name", name, "id", id, "ok", true,
                "body", body));
    }
}
