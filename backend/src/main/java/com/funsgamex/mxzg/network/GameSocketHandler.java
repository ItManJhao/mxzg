/** 二进制 WebSocket 会话内核：维护连接、认证、角色锁、路由与快照交付。 */
package com.funsgamex.mxzg.network;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.network.GameSocketPresence.Phase;
import com.funsgamex.mxzg.server.ServerCatalog;
import com.funsgamex.mxzg.time.GameClock;
import java.io.IOException;
import java.util.Arrays;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Profile;
import org.springframework.context.event.EventListener;
import org.springframework.dao.DataAccessException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.TransactionException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.SubProtocolCapable;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.BinaryWebSocketHandler;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

@Component
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@Profile("local & !production")
@ConditionalOnProperty(name = "mxzg.websocket.enabled", havingValue = "true")
public class GameSocketHandler extends BinaryWebSocketHandler implements SubProtocolCapable, GameSocketPushGateway {
    private static final Logger LOG = LoggerFactory.getLogger(GameSocketHandler.class);
    private static final long ROLE_ACTIVITY_SAMPLE_SECONDS = 300;
    private static final long SESSION_SAMPLE_SECONDS = 30;
    private static final int FRAME_LIMIT = GameProtocolCodec.FRAME_LIMIT;
    private static final int SNAPSHOT_PRIORITY = 0;
    private static final Set<String> SESSION_PROTOCOLS = Set.of(
        "servers.list", "session.login", "session.authenticate", "session.heartbeat");

    private final SessionService sessions;
    private final GameSocketPresence presence;
    private final DevelopmentLoginService login;
    private final ServerCatalog servers;
    private final GameClock clock;
    private final Map<String, GameMessageHandler> routes;
    private final Map<String, GameMessageHandler> fallbackRoutes;
    private final ConcurrentMap<String, Connection> connections = new ConcurrentHashMap<>();
    private final ConcurrentMap<String, Connection> online = new ConcurrentHashMap<>();
    private final Semaphore capacity = new Semaphore(128);
    private final ReentrantLock[] roleLocks = new ReentrantLock[64];
    private final ThreadLocal<RoleNotificationQueue> roleNotifications = new ThreadLocal<>();

    private static final class Connection {
        final WebSocketSession socket;
        final ReentrantLock lock = new ReentrantLock();
        final Set<String> acceptedEvents = ConcurrentHashMap.newKeySet();
        final long opened = System.nanoTime();
        volatile long lastActivity = opened;
        /** 本连接最后尝试持久采样的游戏 Unix 秒，心跳限频与重试共享。 */
        volatile long lastPresenceSampleSeconds;
        long lastSessionSampleSeconds;
        long rateWindow = opened;
        int rateCount;
        volatile String role;
        /** 从认证快照取得的区服，用于限制区服广播范围。 */
        String serverId;
        String token;
        /** 鉴权完成后可向其他角色公开在线状态；连接关闭另行核验。 */
        volatile boolean ready;

        /** 包装发送通道，限制并发发送缓冲；连接标识使用底层会话随机标识。 */
        Connection(WebSocketSession socket) {
            this.socket = new ConcurrentWebSocketSessionDecorator(socket, 5000, 262144);
        }
    }

    /** 接入认证与快照端口，启动时拒绝重复的协议注册。 */
    public GameSocketHandler(SessionService sessions, GameSocketPresence presence, DevelopmentLoginService login,
            ServerCatalog servers, GameClock clock, List<GameMessageHandler> handlers) {
        this.sessions = sessions;
        this.presence = presence;
        this.login = login;
        this.servers = servers;
        this.clock = clock;

        var protocols = new LinkedHashMap<String, GameMessageHandler>();
        var prefixes = new LinkedHashMap<String, GameMessageHandler>();
        for (GameMessageHandler handler : handlers) {
            for (String protocol : handler.protocols()) {
                if (SESSION_PROTOCOLS.contains(protocol) || protocols.putIfAbsent(protocol, handler) != null) {
                    throw new IllegalStateException("重复登记长连接协议：" + protocol);
                }
            }
            String prefix = handler.fallbackProtocolPrefix();
            if (!prefix.isEmpty()) {
                if (prefixes.keySet().stream().anyMatch(other -> prefix.startsWith(other) || other.startsWith(prefix))) {
                    throw new IllegalStateException("重叠的长连接协议前缀：" + prefix);
                }
                prefixes.put(prefix, handler);
            }
        }
        routes = Map.copyOf(protocols);
        fallbackRoutes = Map.copyOf(prefixes);
        Arrays.setAll(roleLocks, index -> new ReentrantLock());
    }

    /** 声明唯一二进制子协议；不协商旧 JSON 或自动回退。 */
    @Override public List<String> getSubProtocols() { return List.of(GameProtocolCodec.SUBPROTOCOL); }

    /** 限制总连接与入站消息大小；URL 不接受任何查询参数，防止凭证进入访问日志。 */
    @Override public void afterConnectionEstablished(WebSocketSession session) throws IOException {
        if (!GameProtocolCodec.SUBPROTOCOL.equals(session.getAcceptedProtocol()) || session.getUri() == null || session.getUri().getRawQuery() != null || !capacity.tryAcquire()) {
            session.close(CloseStatus.POLICY_VIOLATION); return;
        }
        session.setTextMessageSizeLimit(FRAME_LIMIT);
        session.setBinaryMessageSizeLimit(FRAME_LIMIT);
        connections.put(session.getId(), new Connection(session));
    }

    /** 解析受限信封，匿名目录可列出个人实例；已登录业务按本机角色串行调度。 */
    @Override protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message) {
        Connection connection = connections.get(session.getId());
        if (connection == null) return;
        if (!awaitLock(connection.lock)) { close(connection, CloseStatus.POLICY_VIOLATION); return; }
        JsonNode request = null;
        boolean authenticated = false;
        try {
            long now = System.nanoTime();
            if (message.getPayloadLength() > FRAME_LIMIT
                || timedOut(connection, now)) {
                close(connection, CloseStatus.POLICY_VIOLATION); return;
            }
            if (now - connection.rateWindow >= TimeUnit.SECONDS.toNanos(1)) {
                connection.rateWindow = now; connection.rateCount = 0;
            }
            if (++connection.rateCount > 32) { close(connection, CloseStatus.POLICY_VIOLATION); return; }
            byte[] bytes = new byte[message.getPayloadLength()]; message.getPayload().get(bytes);
            request = GameProtocolCodec.decode(bytes);
            validateEnvelope(request);
            String name = request.path("name").asString();
            if (connection.role == null) {
                switch(name) {
                    case "servers.list" -> {
                        fields(request.path("body"), Set.of());
                        respond(connection, request, Map.of("items", servers.published()));
                    }
                    case "session.login", "session.authenticate" -> {
                        authenticate(connection, request);
                        authenticated = connection.ready;
                    }
                    default -> throw rejected("UNAUTHENTICATED");
                }
            } else {
                handleAuthenticated(connection, request, name);
            }
            connection.lastActivity = now;
        } catch (ResponseStatusException error) {
            String code = error.getStatusCode().value() == 401 ? "UNAUTHENTICATED" : error.getReason();
            fail(connection, request, code == null ? "REQUEST_REJECTED" : code);
            if (connection.role == null || "UNAUTHENTICATED".equals(code) || "SESSION_REPLACED".equals(code)) {
                close(connection, CloseStatus.POLICY_VIOLATION);
            }
        } catch (IllegalArgumentException | com.google.protobuf.InvalidProtocolBufferException error) {
            fail(connection, request, "INVALID_MESSAGE"); close(connection, CloseStatus.BAD_DATA);
        } catch (Exception error) {
            if (error instanceof SocketRejection rejection) {
                fail(connection, request, rejection.code(), error.getMessage(), rejection.retryable());
                return;
            }
            logUnexpectedFailure(request, error);
            // 未知结果由客户端恢复同步。
            fail(connection, request, "INTERNAL_ERROR"); close(connection, CloseStatus.SERVER_ERROR);
        } finally { connection.lock.unlock(); }
        if (authenticated) {
            presence.authenticated(connection.role, connection.serverId);
        }
    }

    /** 仅记录已登记的协议名及根因的类名和栈帧，避免异常消息带出请求数据。 */
    private void logUnexpectedFailure(JsonNode request, Exception error) {
        try {
            String name = request == null ? "" : request.path("name").asString("");
            String protocol = SESSION_PROTOCOLS.contains(name) || routes.containsKey(name) ? name : "unknown";
            var seen = Collections.newSetFromMap(new IdentityHashMap<Throwable, Boolean>());
            Throwable root = error;
            seen.add(root);
            for (Throwable cause = root.getCause(); cause != null && seen.add(cause); cause = root.getCause()) {
                root = cause;
            }
            LOG.error("长连接请求异常 name={}, exception={}, stack={}",
                protocol, root.getClass().getName(), Arrays.toString(root.getStackTrace()));
        } catch (RuntimeException ignored) {
            // 日志故障不能影响错误回包和连接关闭。
        }
    }

    /** 首帧登录或恢复接管角色，核对区服后记录已鉴权活动。 */
    private void authenticate(Connection connection, JsonNode request) throws IOException {
        JsonNode body = request.path("body");
        SessionService.IssuedSession issued=null;
        String accessToken;
        if(request.path("name").asString().equals("session.login")) {
            fields(body,Set.of("account","serverId","clientInstanceId"));
            text(body,"clientInstanceId",UUID_PATTERN);
            var result=login.login(text(body,"account","[a-z0-9_-]{3,32}"),text(body,"serverId","[a-z0-9_-]{1,32}"));
            issued=result.session(); accessToken=issued.accessToken();
        } else {
            fields(body, Set.of("accessToken", "clientInstanceId"));
            accessToken = text(body, "accessToken", "[A-Za-z0-9_-]{43}");
        }
        text(body, "clientInstanceId", UUID_PATTERN);
        String token = "Bearer " + accessToken;
        String role = sessions.requireRole(token);
        if (issued == null) {
            servers.requireResumableRole(role);
        }
        ReentrantLock roleLock = roleLock(role);
        if (!awaitLock(roleLock)) throw rejected("BUSY");
        try {
            presence.claim(token);
            connection.token = token; connection.role = role;
            Connection previous = online.put(role, connection);
            if (connections.get(connection.socket.getId()) != connection || !connection.socket.isOpen()) {
                online.remove(role, connection);
                // 关闭可能发生在数据库接管期间；仍须清理已经撤销凭证的旧连接。
                if (previous != null) close(previous, CloseStatus.POLICY_VIOLATION);
                return;
            }
            if (previous != null && previous != connection) {
                try { send(previous, Map.of("version", 1, "kind", "event", "name", "session.kicked",
                    "connectionId", previous.socket.getId(), "body", Map.of("code", "SESSION_REPLACED"))); }
                catch (IOException | RuntimeException ignored) { /* 旧通道可能已断开，不阻止新连接完成接管。 */ }
                finally { close(previous, CloseStatus.POLICY_VIOLATION); }
            }
            var accepted=new LinkedHashMap<String,Object>();
            accepted.put("connectionId",connection.socket.getId()); accepted.put("roleId",role); accepted.put("serverTimeMs",clock.millis());
            var initial = presence.readSocketSnapshot(token);
            connection.serverId = initial.serverId();
            accepted.put("initial", initial.body());
            if(issued!=null) accepted.put("session",issued);
            long now = clock.epochSeconds();
            recordPresence(connection, now, true);
            try {
                recordSession(connection, Phase.OPEN, now);
                respond(connection, request, accepted);
                connection.ready = true;
            } finally {
                // 接管期间通道也可能关闭，补齐早于 ready 的下线回调。
                if (!connection.ready || online.get(role) != connection) {
                    recordSession(connection, Phase.INTERRUPTED, now);
                }
            }
        } finally { roleLock.unlock(); }
    }

    /** 在角色锁内执行当前请求，完成回包并解锁后再按原交付顺序发送延迟通知。 */
    private void handleAuthenticated(Connection connection, JsonNode request, String name) throws IOException {
        ReentrantLock lock = roleLock(connection.role);
        if (!awaitLock(lock)) {
            throw rejected("BUSY");
        }
        RoleNotificationQueue notifications = null;
        try {
            if (online.get(connection.role) != connection) {
                throw rejected("SESSION_REPLACED");
            }
            if (!connection.role.equals(sessions.requireRole(connection.token))) {
                throw rejected("UNAUTHENTICATED");
            }
            if (!connection.socket.getId().equals(request.path("connectionId").asString(""))) {
                throw rejected("SESSION_REPLACED");
            }

            JsonNode body = request.path("body");
            recordSession(connection, Phase.ACTIVE, clock.epochSeconds());
            if (name.equals("session.heartbeat")) {
                fields(body, Set.of());
                long serverTimeMs = clock.millis();
                recordPresence(connection, TimeUnit.MILLISECONDS.toSeconds(serverTimeMs), false);
                respond(connection, request, Map.of("serverTimeMs", serverTimeMs));
                return;
            }

            GameMessageHandler handler = routes.get(name);
            if (handler == null) {
                handler = fallbackRoutes.entrySet().stream()
                    .filter(entry -> name.startsWith(entry.getKey()))
                    .map(Map.Entry::getValue).findFirst().orElse(null);
            }
            if (handler == null) {
                fields(body, Set.of());
                throw rejected("UNKNOWN_MESSAGE");
            }
            if (handler.deferRoleNotifications(name)) {
                notifications = new RoleNotificationQueue();
                roleNotifications.set(notifications);
            }
            var context = new GameSocketContext(connection.token, connection.role, connection.serverId,
                connection.socket.getId(), request.path("id").asString(), this, this::afterRoleUnlock);
            try {
                Object response = handler.handle(context, name, body);
                try {
                    respond(connection, request, response);
                } catch (IllegalArgumentException error) {
                    throw handler.responseRejected(name, error);
                }
            } catch (SocketRejectedException error) {
                fail(connection, request, error.code(), error.getMessage(), error.retryable());
            }
        } finally {
            lock.unlock();
            if (notifications != null) {
                roleNotifications.remove();
                notifications.flush();
            }
        }
    }

    /** 资产变更只交付现行连接，跨角色请求将快照收集到角色锁外。 */
    @EventListener
    public void assetsChanged(AssetSyncService.Changed event) {
        String roleId = event.roleId();
        deliver(SNAPSHOT_PRIORITY, new RoleNotificationQueue.Key(roleId, "state.changed"), () -> {
            ReentrantLock lock = roleLock(roleId);
            lock.lock();
            try {
                Connection connection = online.get(roleId);
                if (connection != null && connection.ready) {
                    try {
                        sendEvent(connection, "state.changed", presence.readSocketSnapshot(connection.token).body());
                    } catch (Exception error) {
                        close(connection, CloseStatus.SERVER_ERROR);
                    }
                }
            } finally {
                lock.unlock();
            }
        });
    }

    @Override
    public void pushRole(String roleId, String protocol, Object body, int priority, boolean coalesce) {
        var key = coalesce ? new RoleNotificationQueue.Key(roleId, protocol) : null;
        deliver(priority, key, () -> {
            ReentrantLock lock = roleLock(roleId);
            lock.lock();
            try {
                Connection connection = online.get(roleId);
                if (connection != null && connection.ready && connection.socket.isOpen()) {
                    sendEventOrClose(connection, protocol, body);
                }
            } finally {
                lock.unlock();
            }
        });
    }

    /** 将收尾交给同一请求的锁外队列，在已登记通知后执行。 */
    private void afterRoleUnlock(Runnable action) {
        var queue = roleNotifications.get();
        if (queue == null) {
            throw new IllegalStateException("当前处理器未启用延迟交付");
        }
        queue.add(Integer.MAX_VALUE, null, action);
    }

    private void deliver(int priority, RoleNotificationQueue.Key key, Runnable notification) {
        RoleNotificationQueue notifications = roleNotifications.get();
        if (notifications == null) {
            notification.run();
        } else {
            notifications.add(priority, key, notification);
        }
    }

    @Override
    public void pushAuthenticatedRole(String roleId, String protocol, Object body) {
        pushAuthenticatedRole(roleId, protocol, body, false);
    }

    @Override
    public void acceptAuthenticatedEvent(String roleId, String connectionId, String protocol) {
        Connection connection = online.get(roleId);
        if (connection != null && connection.ready && connection.socket.getId().equals(connectionId)) {
            connection.acceptedEvents.add(protocol);
        }
    }

    @Override
    public void pushAcceptedRoleEvent(String roleId, String protocol, Object body) {
        pushAuthenticatedRole(roleId, protocol, body, true);
    }

    private void pushAuthenticatedRole(String roleId, String protocol, Object body, boolean requireAcceptance) {
        ReentrantLock lock = roleLock(roleId);
        lock.lock();
        try {
            Connection connection = online.get(roleId);
            if (connection == null || !connection.ready
                    || connections.get(connection.socket.getId()) != connection || !connection.socket.isOpen()) {
                return;
            }
            if (requireAcceptance && !connection.acceptedEvents.contains(protocol)) {
                return;
            }
            try {
                if (!roleId.equals(connection.role) || !roleId.equals(sessions.requireRole(connection.token))) {
                    close(connection, CloseStatus.POLICY_VIOLATION);
                    return;
                }
                sendEvent(connection, protocol, body);
            } catch (Exception error) {
                close(connection, CloseStatus.SERVER_ERROR);
            }
        } finally {
            lock.unlock();
        }
    }

    @Override
    public void broadcast(Set<String> roleIds, Set<String> serverIds, String protocol, Object body) {
        if (serverIds.isEmpty()) {
            roleIds.forEach(roleId -> broadcastToConnection(online.get(roleId), protocol, body));
            return;
        }
        online.values().forEach(connection -> {
            if (connection.serverId != null && (serverIds.contains(connection.serverId)
                    || roleIds.contains(connection.role))) {
                broadcastToConnection(connection, protocol, body);
            }
        });
    }

    /** 广播不获取角色锁，发送前核对当前在线映射。 */
    private void broadcastToConnection(Connection connection, String protocol, Object body) {
        if (connection != null && connection.ready && online.get(connection.role) == connection
                && connection.socket.isOpen()) {
            sendEventOrClose(connection, protocol, body);
        }
    }

    private void sendEventOrClose(Connection connection, String protocol, Object body) {
        try {
            sendEvent(connection, protocol, body);
        } catch (IOException | RuntimeException error) {
            close(connection, CloseStatus.SERVER_ERROR);
        }
    }

    private void sendEvent(Connection connection, String protocol, Object body) throws IOException {
        send(connection, Map.of("version", 1, "kind", "event", "name", protocol,
            "connectionId", connection.socket.getId(), "body", body));
    }

    @Override
    public Set<String> onlineRoleIds() {
        long now = System.nanoTime();
        return online.entrySet().stream().filter(entry -> {
            var connection = entry.getValue();
            return connection.ready && connection.socket.isOpen() && !timedOut(connection, now);
        }).map(Map.Entry::getKey).collect(Collectors.toUnmodifiableSet());
    }

    /** 验证统一信封及关联标识；协议名分段使用小写开头的驼峰或连字符，按登记的全名分派。 */
    private static void validateEnvelope(JsonNode request) {
        fields(request, Set.of("version", "kind", "name", "id", "body", "connectionId"));
        if (!request.path("version").isIntegralNumber() || !request.path("version").asString().equals("1")) throw rejected("UNSUPPORTED_VERSION");
        if (!request.path("kind").isString() || !request.path("kind").asString().equals("request")) throw rejected("INVALID_MESSAGE");
        text(request, "id", UUID_PATTERN);
        text(request, "name", "[a-z][a-zA-Z]*(?:-[a-z]+)?(?:\\.[a-z][a-zA-Z]*(?:-[a-z]+)?){1,3}");
        if (!request.path("body").isObject()) throw rejected("INVALID_MESSAGE");
    }

    /** 最多等待两秒，让首包发送后的收尾与接管串行完成；超时仍明确拒绝，不无限排队。 */
    private static boolean awaitLock(ReentrantLock lock) {
        try { return lock.tryLock(2, TimeUnit.SECONDS); }
        catch (InterruptedException interrupted) { Thread.currentThread().interrupt(); return false; }
    }

    /** 固定散列锁允许角色间并行；碰撞有界等待，超时返回 BUSY，不影响数据归属。 */
    private ReentrantLock roleLock(String role) { return roleLocks[Math.floorMod(role.hashCode(), roleLocks.length)]; }

    /** 返回带原请求标识的成功信封，业务结果仅在事务服务返回后发送。 */
    private void respond(Connection connection, JsonNode request, Object body) throws IOException {
        send(connection, Map.of("version", 1, "kind", "response", "name", request.path("name").asString(),
            "id", request.path("id").asString(), "connectionId", connection.socket.getId(), "ok", true, "body", body));
    }

    /** 有效请求才回关联错误，无法安全关联的畸形数据直接关闭，不回显原始内容。 */
    private void fail(Connection connection, JsonNode request, String code) {
        fail(connection, request, code, code, code.equals("BUSY"));
    }

    /** 返回领域明确给出的失败原因及可重试标记；仅发送已知消息，不回显原请求或存储异常。 */
    private void fail(Connection connection, JsonNode request, String code, String message, boolean retryable) {
        if (request == null || !request.path("id").isString() || !request.path("id").asString().matches(UUID_PATTERN)
                || !request.path("name").isString() || request.path("name").asString().length() > 64) {
            return;
        }
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("version", 1);
        response.put("kind", "response");
        response.put("name", request.path("name").asString());
        response.put("id", request.path("id").asString());
        response.put("connectionId", connection.socket.getId());
        response.put("ok", false);
        response.put("body", null);
        response.put("error", Map.of("code", code, "message", message, "retryable", retryable));
        try {
            send(connection, response);
        } catch (Exception ignored) {
            close(connection, CloseStatus.SERVER_ERROR);
        }
    }

    /** 限制输出帧，发送失败不重做业务，由恢复同步确认状态。 */
    private void send(Connection connection, Object value) throws IOException {
        byte[] payload = GameProtocolCodec.encode(value);
        connection.socket.sendMessage(new BinaryMessage(payload));
    }

    /** 鉴权前五秒，鉴权后六十秒没有有效请求即超时；使用单调时钟避免系统时间调整。 */
    private boolean timedOut(Connection connection, long now) {
        return now - (connection.role == null ? connection.opened : connection.lastActivity)
            > TimeUnit.SECONDS.toNanos(connection.role == null ? 5 : 60);
    }

    /** 定时回收未鉴权及无响应连接；不等待正在处理的连接锁。 */
    @Scheduled(fixedDelay = 1000)
    public void expireConnections() {
        for (Connection connection : connections.values()) {
            if (timedOut(connection, System.nanoTime()) && connection.lock.tryLock()) {
                try { if (timedOut(connection, System.nanoTime())) close(connection, CloseStatus.POLICY_VIOLATION); }
                finally { connection.lock.unlock(); }
            }
        }
    }

    /** 传输错误仅结束该连接，不撤销可用于正常重连的令牌。 */
    @Override public void handleTransportError(WebSocketSession session, Throwable exception) {
        Connection connection = connections.get(session.getId());
        if (connection != null) close(connection, CloseStatus.SERVER_ERROR);
    }

    /** 释放容量和自身在线映射，仅仍拥有在线映射的已鉴权连接记录下线。 */
    @Override public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        Connection connection = connections.remove(session.getId());
        if (connection != null) {
            capacity.release();
            if (connection.role != null) {
                boolean current = online.remove(connection.role, connection);
                if (connection.ready) {
                    long now = clock.epochSeconds();
                    boolean normal = !current || status.getCode() == 1000 || status.getCode() == 1001;
                    recordSession(connection, normal ? Phase.CLOSED : Phase.INTERRUPTED, now);
                    if (current) {
                        recordPresence(connection, now, true);
                    }
                }
            }
        }
    }

    /** 仅已鉴权请求参与采样。接管失败不可带病上线，断开和采样失败不妨碍通道清理。 */
    private void recordSession(Connection connection, Phase phase, long now) {
        if (phase == Phase.ACTIVE && now - connection.lastSessionSampleSeconds < SESSION_SAMPLE_SECONDS) {
            return;
        }
        try {
            presence.recordSession(new GameSocketPresence.Session(connection.role, connection.socket.getId(), phase, now));
            connection.lastSessionSampleSeconds = now;
        } catch (DataAccessException | TransactionException error) {
            if (phase == Phase.OPEN) {
                throw error;
            }
            LOG.warn("连接状态采样失败，阶段 {}，原因 {}", phase, error.getClass().getSimpleName());
        }
    }

    /**
     * 记录该连接活动，鉴权与下线立即写入，心跳只在采样间隔到期时写入。
     * 活动采样失败不会将已鉴权连接变成未登录，下一次采样仍可补记。
     * @param connection 已获得角色身份的当前连接
     * @param nowSeconds 来自游戏时钟的 Unix 秒
     * @param immediate 鉴权和下线为真，心跳受采样间隔限制
     */
    private void recordPresence(Connection connection, long nowSeconds, boolean immediate) {
        if (!immediate && nowSeconds - connection.lastPresenceSampleSeconds < ROLE_ACTIVITY_SAMPLE_SECONDS) {
            return;
        }
        connection.lastPresenceSampleSeconds = Math.max(connection.lastPresenceSampleSeconds, nowSeconds);
        try {
            presence.recordActivity(connection.role, nowSeconds);
        } catch (DataAccessException | TransactionException failure) {
            LOG.warn("角色在线活动采样失败，等待下次采样：{}", failure.getClass().getSimpleName());
        }
    }

    /** 主动关闭与异步关闭回调共用幂等清理，确保容量只释放一次。 */
    private void close(Connection connection, CloseStatus status) {
        afterConnectionClosed(connection.socket, status);
        try { connection.socket.close(status); } catch (IOException ignored) { /* 状态已清理，无需复用失效通道。 */ }
    }
}
