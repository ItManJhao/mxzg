/** 由真人竞技场和世界首领掠夺结算在原事务内调用。重试走各自原回执，不重新入列。 */
package com.funsgamex.mxzg.video;

import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.video.VideoSummary.Participant;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(propagation = Propagation.MANDATORY)
public class VideoRecorder {
    private final VideoRepository videos;

    VideoRecorder(VideoRepository videos) {
        this.videos = videos;
    }

    /** 真人竞技场使用双方结算时的角色资料。 */
    public void arena(RoleProfile attacker, RoleProfile defender, BattleReplay report, boolean won, long now) {
        append(attacker.serverId(), VideoRules.ARENA, Participant.from(attacker), Participant.from(defender), report, won, now);
    }

    /** 掠夺用原战斗的冻结守方资料，归到主动方本服，不重新查询守方当前阵容。 */
    public void plunder(String server, Participant attacker, Participant defender, BattleReplay report,
                        boolean won, long now) {
        append(server, VideoRules.PLUNDER, attacker, defender, report, won, now);
    }

    /** 同服入列串行化。先写个人，再决定是否入公共榜，倒序仅看最近两条公共录像。 */
    private void append(String server, int type, Participant attacker, Participant defender, BattleReplay report,
                        boolean won, long now) {
        if (!VideoRules.ENABLED.contains(type)) {
            throw new IllegalArgumentException("录像来源未开放");
        }
        videos.lock(server);
        var summary = new VideoSummary(null, UUID.randomUUID().toString(), type, report.getScenario(),
                attacker, defender, won, now);
        videos.saveReplay(server, summary, report);
        videos.addEntry(attacker.roleId(), VideoRules.HISTORY, summary.replayId(), now);
        if (type != VideoRules.ARENA || !videos.recentPair(server, attacker.roleId(), defender.roleId())) {
            videos.publish(server, summary);
        }
    }
}
