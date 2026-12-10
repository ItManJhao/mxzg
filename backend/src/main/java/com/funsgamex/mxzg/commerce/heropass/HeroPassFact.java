/** 英雄战令的权威玩法事实，由真实写操作在同一事务内发布。 */
package com.funsgamex.mxzg.commerce.heropass;

/** target 保存原配置条件，amount 保存计数增量；试炼通关例外保存实际达到的关号。 */
public record HeroPassFact(String roleId, HeroPassRules.Kind kind, int target, long amount, long occurredAtSeconds) {
    /** 业务没有单独采样时间时，在同一事务中使用战令时钟。 */
    public HeroPassFact(String roleId, HeroPassRules.Kind kind, int target, long amount) {
        this(roleId, kind, target, amount, 0);
    }

    /** 无条件计数的玩法事实，amount 为本次实际增加的数量。 */
    public HeroPassFact(String roleId, HeroPassRules.Kind kind, long amount) {
        this(roleId, kind, 0, amount);
    }
}
