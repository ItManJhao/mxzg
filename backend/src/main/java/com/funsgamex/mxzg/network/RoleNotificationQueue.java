/** 单次角色请求的延迟事件队列：优先级决定交付顺序，同级保持录入顺序。 */
package com.funsgamex.mxzg.network;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeMap;

final class RoleNotificationQueue {
    record Key(String roleId, String protocol) {}

    private final TreeMap<Integer, List<Runnable>> notifications = new TreeMap<>();
    private final Set<Key> coalesced = new HashSet<>();

    /** 需要去重的事件保留同一角色与协议最早录入的通知。 */
    void add(int priority, Key key, Runnable notification) {
        if (key == null || coalesced.add(key)) {
            notifications.computeIfAbsent(priority, ignored -> new ArrayList<>()).add(notification);
        }
    }

    /** 角色锁释放且当前队列摘除后统一交付。 */
    void flush() {
        notifications.values().forEach(group -> group.forEach(Runnable::run));
    }
}
