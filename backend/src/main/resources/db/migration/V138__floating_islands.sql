-- 浮空岛以区服和上海自然日区分场次，保留已结场次和当时的发奖依据。
CREATE TABLE game_floating_session (
    server_id VARCHAR(32) NOT NULL,
    session_day DATE NOT NULL,
    total_damage BIGINT NOT NULL DEFAULT 0,
    settled_at BIGINT,
    PRIMARY KEY (server_id, session_day),
    CONSTRAINT fk_floating_session_server FOREIGN KEY (server_id) REFERENCES game_server(id),
    CONSTRAINT ck_floating_session CHECK (CASE WHEN total_damage >= 0
        AND (settled_at IS NULL OR settled_at > 0) THEN 1 ELSE 0 END = 1)
);
CREATE INDEX ix_floating_due ON game_floating_session(server_id, settled_at, session_day);

-- 已用次数包括免费、付费两部分。买次不占名次，正伤害同分按先达到者优先。
CREATE TABLE game_floating_role (
    server_id VARCHAR(32) NOT NULL,
    session_day DATE NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    total_damage BIGINT NOT NULL DEFAULT 0,
    best_damage BIGINT NOT NULL DEFAULT 0,
    last_damage_at BIGINT NOT NULL DEFAULT 0,
    used_count INT NOT NULL DEFAULT 0,
    bought_count INT NOT NULL DEFAULT 0,
    PRIMARY KEY (server_id, session_day, role_id),
    CONSTRAINT fk_floating_role_session FOREIGN KEY (server_id, session_day)
        REFERENCES game_floating_session(server_id, session_day),
    CONSTRAINT fk_floating_role_owner FOREIGN KEY (server_id, role_id)
        REFERENCES game_role(server_id, id) ON DELETE CASCADE,
    CONSTRAINT ck_floating_damage CHECK (CASE WHEN best_damage BETWEEN 0 AND total_damage
        AND last_damage_at >= 0 THEN 1 ELSE 0 END = 1),
    CONSTRAINT ck_floating_attempts CHECK (CASE WHEN bought_count BETWEEN 0 AND 10
        AND used_count BETWEEN 0 AND 3 + bought_count THEN 1 ELSE 0 END = 1)
);
CREATE INDEX ix_floating_rank ON game_floating_role(server_id, session_day, total_damage DESC, last_damage_at, role_id);

-- 同角色同动作的请求号跨场次唯一。战报独立保存原始字节及摘要，禁止购次伪带战报。
CREATE TABLE game_floating_request (
    role_id VARCHAR(36) NOT NULL,
    action VARCHAR(16) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    request_fingerprint CHAR(64) NOT NULL,
    asset_revision BIGINT NOT NULL,
    receipt_json TEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    report_bytes MEDIUMBLOB,
    report_hash CHAR(64),
    created_at BIGINT NOT NULL,
    PRIMARY KEY (role_id, action, request_id),
    CONSTRAINT fk_floating_request_owner FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_floating_receipt CHECK (CASE
        WHEN action = 'CHALLENGE' AND report_bytes IS NOT NULL AND report_hash IS NOT NULL THEN 1
        WHEN action = 'BUY_COUNT' AND report_bytes IS NULL AND report_hash IS NULL THEN 1 ELSE 0 END = 1)
);

-- 名次和最高达标档分别冻结，引用场内参战行，避免区服结算时因外键反向锁定角色资产行。
CREATE TABLE game_floating_prize (
    server_id VARCHAR(32) NOT NULL,
    session_day DATE NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    prize_kind VARCHAR(16) NOT NULL,
    title VARCHAR(96) NOT NULL,
    body VARCHAR(512) NOT NULL,
    template_param VARCHAR(20) NOT NULL,
    awards_json TEXT NOT NULL,
    awards_hash CHAR(64) NOT NULL,
    mail_id VARCHAR(36),
    retry_at BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (server_id, session_day, role_id, prize_kind),
    CONSTRAINT fk_floating_prize_participant FOREIGN KEY (server_id, session_day, role_id)
        REFERENCES game_floating_role(server_id, session_day, role_id) ON DELETE CASCADE,
    -- H2 2.4 常量 IN 在建表连接关闭后仍会调用旧连接比较器，分支逐项判断避免重启投递失败。
    CONSTRAINT ck_floating_prize CHECK (CASE
        WHEN prize_kind = 'RANK' AND retry_at >= 0 THEN 1
        WHEN prize_kind = 'DAMAGE' AND retry_at >= 0 THEN 1 ELSE 0 END = 1)
);
CREATE INDEX ix_floating_prize_due ON game_floating_prize(mail_id, retry_at, session_day);
