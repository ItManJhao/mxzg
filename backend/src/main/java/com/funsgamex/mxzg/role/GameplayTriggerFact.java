/** 玩法已发生的持久事实；在源操作事务内发布，订阅者提交失败会一同回滚。 */
package com.funsgamex.mxzg.role;

/**
 * sourceEventId 取持久实例、绝对等级或主线关卡身份；同一角色的同一事实重放时保持不变。
 * 新获得和首通只填写 newValue，成长跃迁同时携带操作前后的绝对值。
 */
public record GameplayTriggerFact(String roleId, Source source, String sourceEventId, int oldValue, int newValue) {
    public enum Source { HERO_ACQUIRED, HERO_STAR_UP, ROLE_LEVEL_UP, MAIN_FIRST_WIN }
}
