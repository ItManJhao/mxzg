/** 统一回收体验权益。调用方持有角色锁，临界秒仍有效，下一秒才清理并提交快照。 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.time.GameClock;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class HeroFashionExpiry {
    private final HeroFashionRepository repository;
    private final HeroMainPowerService powers;
    private final RoleRepository roles;
    private final AssetSyncService sync;
    private final GameClock clock;

    HeroFashionExpiry(HeroFashionRepository repository, HeroMainPowerService powers,
                      RoleRepository roles, AssetSyncService sync, GameClock clock) {
        this.repository = repository;
        this.powers = powers;
        this.roles = roles;
        this.sync = sync;
        this.clock = clock;
    }

    /** 逐角色独立事务，抢锁期间转永久或已清理的记录不会被过时扫描误回收。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void settleDue(String role) {
        roles.lock(role);
        settle(role, clock.epochSeconds());
    }

    /** 过期降战力只更新当前投影，不重记历史峰值或发布获得英雄事件。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void settle(String role, long now) {
        if (repository.expire(role, now)) {
            roles.projectCurrentMainPower(role, powers.readCurrentForRole(role));
            sync.changed(role);
        }
    }
}
