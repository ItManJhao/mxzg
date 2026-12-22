/** 本服世界或公会历史实际发生裁剪，提交前通知录像仓储检查已失去分享引用的战报。 */
package com.funsgamex.mxzg.chat;

import java.util.List;

public record ChatSharesTrimmed(String serverId, List<String> replayIds) {
    /** 只传本次裁掉的战报候选，消费者还需在原事务复查其他引用。 */
    public ChatSharesTrimmed {
        replayIds = List.copyOf(replayIds);
    }
}
