/**
 * 英雄名册在角色锁内通过业务校验后、真正写入前发布的变更。
 * 订阅者可以先读取未变更的名册，再按本次结果累计。后续写入失败时随来源事务回滚。
 */
package com.funsgamex.mxzg.hero;

public sealed interface HeroRosterChange {
    String roleId();

    /** 获得、升星及先知确认均取结果星级，升星独有的合成计数仍走原战令事实。 */
    record Acquired(String roleId, int star, int quantity) implements HeroRosterChange {}

    /** 批量升级仅对实际跨过的各等级门槛计一次。 */
    record Leveled(String roleId, int fromLevel, int toLevel) implements HeroRosterChange {}
}
