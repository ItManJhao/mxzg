/** 录像列表与回放共用的结算时摘要。分享只授予本次查看权限，不暴露原条目入口。 */
package com.funsgamex.mxzg.video;

import com.funsgamex.mxzg.role.RoleProfile;

public record VideoSummary(String entryId, String replayId, int videoType, String scenario,
                           Participant attacker, Participant defender, boolean won, long createdAtSeconds) {
    /** 战力由原玩法提供，缺失时不以零代替。 */
    public record Participant(String roleId, String name, int level, int avatarId, int borderId, Integer power) {
        static Participant from(RoleProfile role) {
            return new Participant(role.id(), role.nickname(), role.level(), role.basics().headId(),
                    role.basics().borderId(), role.power());
        }
    }
}
