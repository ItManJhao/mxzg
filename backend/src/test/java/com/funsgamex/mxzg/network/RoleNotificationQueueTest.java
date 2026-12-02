/** 验证单次请求延迟通知的交付顺序和去重边界。 */
package com.funsgamex.mxzg.network;

import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RoleNotificationQueueTest {
    @Test
    void flushesByPriorityAndKeepsFirstScopedNotification() {
        var queue = new RoleNotificationQueue();
        var sent = new ArrayList<String>();
        var page = new RoleNotificationQueue.Key("role-1", "page.changed");

        queue.add(20, null, () -> sent.add("detail-1"));
        queue.add(10, page, () -> sent.add("page-1"));
        queue.add(10, page, () -> sent.add("duplicate"));
        queue.add(20, null, () -> sent.add("detail-2"));
        queue.add(10, new RoleNotificationQueue.Key("role-2", "page.changed"), () -> sent.add("page-2"));
        queue.add(0, new RoleNotificationQueue.Key("role-1", "state.changed"), () -> sent.add("snapshot"));

        assertTrue(sent.isEmpty());
        queue.flush();
        assertEquals(List.of("snapshot", "page-1", "page-2", "detail-1", "detail-2"), sent);
    }
}
