/** 会话消息名由传输和项目协议目录共用。 */
export const SessionProtocol = {
    SERVERS_LIST: "servers.list",
    SESSION_LOGIN: "session.login",
    SESSION_AUTHENTICATE: "session.authenticate",
    SESSION_HEARTBEAT: "session.heartbeat",
    SESSION_KICKED: "session.kicked",
    STATE_CHANGED: "state.changed",
} as const;
