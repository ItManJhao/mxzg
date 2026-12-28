/** 圣龙入口。角色锁内二次鉴权、重放、懒初始化和资产提交，离线计时只使用服务端时钟。 */
package com.funsgamex.mxzg.dragon;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.hero.HeroBattleDragon;
import com.funsgamex.mxzg.hero.HeroMainPowerService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.privilege.PrivilegeGiftService;
import com.funsgamex.mxzg.reward.*;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import com.funsgamex.mxzg.world.WorldLevelService;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class DragonService {
    public record State(String roleId, long assetRevision, boolean open, long serverTimeSeconds, int levelIndex,
                        int relicUnlock, int roomLevel, int roomSpeed, List<Integer> relicIds, List<DragonData.Slot> slots,
                        List<Integer> pity, List<Integer> collection, boolean secondSlotActive, long privilegeEndsAtSeconds,
                        int shopPurchased, int shopLimit, int shopPrice, long shopResetAtSeconds, long totalRecharge, int power) {}
    public record Receipt(String roleId, String requestId, String receiptId, String operation, long assetRevision,
                          State state, long costDiamonds, List<Reward> rewards) {}

    private record Timing(long now, long day, long reset, long recharge, boolean active, long end) {}
    private static final ZoneId SHANGHAI = ZoneId.of("Asia/Shanghai");
    private final SessionService sessions;
    private final RoleRepository roles;
    private final WorldLevelService worlds;
    private final PrivilegeGiftService gifts;
    private final DragonRepository dragons;
    private final DragonRelics relics;
    private final DragonIdentify identify;
    private final HeroMainPowerService powers;
    private final AssetSyncService sync;
    private final GameClock clock;
    private final RewardReceiptPayloads payloads;
    private final RewardGrantService grants;
    private final RewardFeedbackService feedback;

    DragonService(SessionService sessions, RoleRepository roles, WorldLevelService worlds, PrivilegeGiftService gifts,
                  DragonRepository dragons, DragonRelics relics, DragonIdentify identify, HeroMainPowerService powers,
                  AssetSyncService sync, GameClock clock, RewardReceiptPayloads payloads, RewardGrantService grants,
                  RewardFeedbackService feedback) {
        this.sessions = sessions;
        this.roles = roles;
        this.worlds = worlds;
        this.gifts = gifts;
        this.dragons = dragons;
        this.relics = relics;
        this.identify = identify;
        this.powers = powers;
        this.sync = sync;
        this.clock = clock;
        this.payloads = payloads;
        this.grants = grants;
        this.feedback = feedback;
    }

    /** 低等级角色不建行，首次开启后立即同步独立圣龙贡献的战力。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public State status(String token) {
        var role = lock(token);
        boolean unlocked = open(role);
        var time = timing(role);
        var data = unlocked ? dragons.load(role, time.day()) : new DragonData(role);
        if (unlocked && !data.exists) {
            dragons.save(data, time.day());
            powers.observe(role);
            sync.changed(role);
        }
        return state(data, time, unlocked);
    }

    /** 十种操作共用请求空间。原回执不重新判定特权、库存或限购日，也不二次广播。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt write(String token, String requestId, DragonCommand command) {
        if (!RewardReceiptPayloads.validId(requestId) || command == null) {
            throw rejected("DRAGON_INVALID");
        }
        String role = lock(token);
        String fingerprint = payloads.freeze(List.of(command.operation(), command)).hash();
        var previous = dragons.replay(role, requestId, fingerprint);
        if (previous != null) {
            return previous;
        }
        if (!open(role)) {
            throw rejected("DRAGON_LOCKED");
        }
        var time = timing(role);
        var data = dragons.load(role, time.day());
        switch (command) {
            case DragonCommand.Buy buy -> relics.buy(data, buy.count());
            case DragonCommand.Level level -> relics.level(data, level.expectedLevelIndex());
            case DragonCommand.Room room -> identify.upgrade(data, room, time.now(), time.recharge());
            case DragonCommand.Start start -> identify.start(data, start, time.now(), time.active());
            case DragonCommand.Speed speed -> identify.speed(data, speed, time.now());
            case DragonCommand.Finish finish -> identify.finish(data, time.now(), ThreadLocalRandom.current());
            case DragonCommand.Equip equip -> relics.equip(data, equip);
            case DragonCommand.Swap swap -> relics.swap(data, swap.relicIds());
            case DragonCommand.Upgrade upgrade -> relics.upgrade(data, upgrade);
            case DragonCommand.Dismantle dismantle -> relics.dismantle(data, dismantle);
        }
        dragons.save(data, time.day());
        var rewards = data.rewards.entrySet().stream().map(e -> new Reward(e.getKey(), e.getValue())).toList();
        var actual = rewards.isEmpty() ? null : grants.grant(role, rewards, new RewardGrantService.Context(time.now(), 0),
                ThreadLocalRandom.current());
        if (actual != null && actual.items().stream().anyMatch(item -> item.ignored() != 0)) {
            throw rejected("DRAGON_REWARD_LIMIT");
        }
        if (!data.exists || data.powerChanged) {
            powers.observe(role);
        }
        sync.changed(role);
        var state = state(data, time, true);
        var receipt = new Receipt(role, requestId, UUID.randomUUID().toString(), command.operation(),
                state.assetRevision(), state, data.costDiamonds, rewards);
        dragons.record(receipt, fingerprint, time.now());
        if (actual != null) {
            feedback.publish(receipt.receiptId(), role, receipt.assetRevision(), RewardFeedbackService.Mode.POPUP,
                    actual, requestId);
        }
        return receipt;
    }

    private String lock(String token) {
        var role = sessions.requireRole(token);
        roles.lock(role);
        if (!role.equals(sessions.requireRole(token))) {
            throw rejected("UNAUTHENTICATED");
        }
        return role;
    }

    private boolean open(String role) {
        var profile = roles.findById(role).orElseThrow();
        return profile.level() >= 85 && worlds.current(profile.serverId()).level() >= 1;
    }

    /** 同一锁内只取一次秒值，所有时间边界共用该时刻。 */
    private Timing timing(String role) {
        long now = clock.epochSeconds();
        var start = Instant.ofEpochSecond(now).atZone(SHANGHAI).toLocalDate().atStartOfDay(SHANGHAI);
        var gift = gifts.held(role).stream().filter(g -> g.giftId() == 100900 && g.activeAt(now)).findFirst();
        return new Timing(now, start.toEpochSecond(), start.plusDays(1).toEpochSecond(), dragons.recharge(role),
                gift.isPresent(), gift.map(PrivilegeGiftService.Gift::endsAtSeconds).orElse(0L));
    }

    private State state(DragonData data, Timing time, boolean open) {
        var shop = DragonRules.shop();
        return new State(data.role, roles.revision(data.role), open, time.now(), open ? data.level : 0,
                open ? DragonRules.level(data.level).relicUnlock() : 0, open ? data.room : 0,
                open ? DragonRules.room(data.room).speed() : 0, List.copyOf(data.relics), List.copyOf(data.slots.values()),
                List.copyOf(data.pity), List.copyOf(data.collection), time.active(), time.end(), data.purchased,
                shop.limit(), shop.price(), time.reset(), time.recharge(),
                open ? powers.dragonPower(HeroBattleDragon.fromRelics(data.level, data.relics)) : 0);
    }
}
