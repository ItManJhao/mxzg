/** 14 星觉醒选属性入口。角色锁串行处理首免、改选报价、战力重算和资产版本。 */
package com.funsgamex.mxzg.hero;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.hero.HeroProfile.Awaken;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class HeroAwakenService {
    static final String INVALID = "HERO_AWAKEN_INVALID";
    public record Receipt(String requestId, String heroId, Awaken awaken, long costDiamonds,
                          long assetRevision, String roleId) {}

    private final SessionService sessions;
    private final RoleRepository roles;
    private final HeroRepository heroes;
    private final HeroOccupancy occupancy;
    private final HeroAwakenRepository awaken;
    private final RewardReceiptPayloads payloads;
    private final HeroMainPowerService powers;
    private final AssetSyncService sync;
    private final GameClock clock;

    HeroAwakenService(SessionService sessions, RoleRepository roles, HeroRepository heroes, HeroOccupancy occupancy,
                      HeroAwakenRepository awaken, RewardReceiptPayloads payloads, HeroMainPowerService powers,
                      AssetSyncService sync, GameClock clock) {
        this.sessions = sessions;
        this.roles = roles;
        this.heroes = heroes;
        this.occupancy = occupancy;
        this.awaken = awaken;
        this.payloads = payloads;
        this.powers = powers;
        this.sync = sync;
        this.clock = clock;
    }

    /** 特殊属性换序视作同组。缺省报价和显式首免报价分别计算指纹，重放优先于当前资格与价格。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt select(String token, String requestId, String heroId, int baseIndex, List<Integer> indices,
                          Long expectedCostDiamonds) {
        if (!RewardReceiptPayloads.validId(requestId) || !RewardReceiptPayloads.validId(heroId)
                || indices == null || indices.stream().anyMatch(java.util.Objects::isNull)) {
            throw rejected(INVALID);
        }
        String role = sessions.requireRole(token);
        roles.lock(role);
        if (!role.equals(sessions.requireRole(token))) {
            throw rejected("UNAUTHENTICATED");
        }
        var choice = new Awaken(baseIndex, indices.stream().sorted().toList());
        // 只拼接已限定格式的 UUID 与整数，保留空报价；非法下标交给领域校验。
        var fingerprint = payloads.freeze(heroId + "|" + baseIndex + "|" + choice.specialIndices()
                + "|" + expectedCostDiamonds).hash();
        var previous = awaken.replay(role, requestId, fingerprint);
        if (previous != null) {
            return previous;
        }
        var hero = heroes.find(role, heroId).orElseThrow(() -> rejected("HERO_NOT_FOUND"));
        if (hero.star() < 14 || !HeroAwakenRules.supports(hero.templateId())) {
            throw rejected("HERO_AWAKEN_LOCKED");
        }
        validate(choice);
        if (choice.equals(hero.awaken())) {
            throw rejected("HERO_AWAKEN_UNCHANGED");
        }
        long cost = hero.awaken() == null ? 0 : HeroAwakenRules.costDiamonds();
        if (expectedCostDiamonds != null && cost != expectedCostDiamonds) {
            throw rejected("HERO_AWAKEN_COST_CHANGED");
        }
        occupancy.requireMutable(role, heroId);
        if (cost > 0 && !roles.debitDiamonds(role, cost)) {
            throw rejected("INSUFFICIENT_DIAMONDS");
        }
        long now = clock.epochSeconds();
        awaken.select(role, hero, choice, now);
        powers.observe(role);
        sync.changed(role);
        var receipt = new Receipt(requestId, heroId, choice, cost, roles.revision(role), role);
        awaken.record(receipt, fingerprint, now);
        return receipt;
    }

    /** 下标从零开始，要求两个特殊项互异。 */
    private static void validate(Awaken choice) {
        var special = choice.specialIndices();
        if (choice.baseIndex() < 0 || choice.baseIndex() > 3 || special.size() != 2
                || special.getFirst() < 0 || special.getLast() > 9 || special.getFirst().equals(special.getLast())) {
            throw rejected(INVALID);
        }
    }
}
