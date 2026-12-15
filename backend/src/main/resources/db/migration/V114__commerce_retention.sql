-- 以角色行为首锁。自然日用 DATE 保存，不依赖数据库连接时区。
CREATE TABLE game_retention_progress (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    revision BIGINT NOT NULL CHECK (revision > 0),
    server_date DATE NOT NULL,
    login_days INT NOT NULL CHECK (login_days BETWEEN 0 AND 7),
    last_login_date DATE,
    signed_days INT NOT NULL CHECK (signed_days BETWEEN 0 AND 31),
    signed_today INT NOT NULL CHECK (signed_today BETWEEN 0 AND 2),
    role_level INT NOT NULL CHECK (role_level > 0),
    opening_month BOOLEAN NOT NULL,
    paid_today BOOLEAN NOT NULL,
    PRIMARY KEY (server_id, role_id),
    CONSTRAINT fk_retention_progress_role FOREIGN KEY (server_id, role_id)
        REFERENCES game_role(server_id, id) ON DELETE CASCADE,
    CHECK (signed_today = 0 OR signed_days > 0),
    CHECK (signed_today < 2 OR paid_today = TRUE),
    CHECK (last_login_date IS NULL OR last_login_date <= server_date)
);

-- 两档共用实付来源，独立记轮次、达标日和当日累计分。
CREATE TABLE game_retention_recharge_track (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    track VARCHAR(4) NOT NULL,
    round_no INT NOT NULL CHECK (round_no >= 1),
    accrual_date DATE NOT NULL,
    accrual_minor BIGINT NOT NULL CHECK (accrual_minor BETWEEN 0 AND 9007199254740991),
    reached_days INT NOT NULL CHECK (reached_days BETWEEN 0 AND 15),
    last_reached_date DATE,
    PRIMARY KEY (server_id, role_id, track),
    CONSTRAINT fk_retention_track_role FOREIGN KEY (server_id, role_id)
        REFERENCES game_role(server_id, id) ON DELETE CASCADE,
    CHECK (CASE track WHEN 'LOW' THEN 1 WHEN 'HIGH' THEN 1 ELSE 0 END = 1),
    CHECK (CASE WHEN reached_days = 0 AND last_reached_date IS NULL THEN 1
                WHEN reached_days > 0 AND last_reached_date <= accrual_date THEN 1 ELSE 0 END = 1)
);

-- 邮件删除不删除权利记录。旧轮切换前先将未领付费奖励冻结为待寄。
CREATE TABLE game_retention_entitlement (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    kind VARCHAR(24) NOT NULL,
    period_key VARCHAR(32) NOT NULL,
    tier_index INT NOT NULL,
    slot VARCHAR(7) NOT NULL,
    earned_date DATE NOT NULL,
    state VARCHAR(16) NOT NULL,
    reward_json LONGTEXT NOT NULL,
    reward_hash CHAR(64) NOT NULL,
    mail_key VARCHAR(36) UNIQUE,
    mail_id VARCHAR(36) UNIQUE,
    PRIMARY KEY (server_id, role_id, kind, period_key, tier_index, slot),
    CONSTRAINT fk_retention_entitlement_role FOREIGN KEY (server_id, role_id)
        REFERENCES game_role(server_id, id) ON DELETE CASCADE,
    CHECK (tier_index BETWEEN 1 AND CASE kind
        WHEN 'SEVEN_DAY_LOGIN' THEN 7 WHEN 'MONTHLY_SIGN_IN' THEN 31
        WHEN 'RECHARGE_DAYS_LOW' THEN 15 WHEN 'RECHARGE_DAYS_HIGH' THEN 15 ELSE 0 END),
    CHECK (slot = 'PRIMARY' OR (slot = 'BONUS' AND kind = 'MONTHLY_SIGN_IN')),
    CHECK (CASE state WHEN 'AVAILABLE' THEN 1 WHEN 'CLAIMED' THEN 1
                      WHEN 'MAIL_PENDING' THEN 1 WHEN 'MAIL_SENT' THEN 1 ELSE 0 END = 1),
    CHECK (CASE WHEN kind = 'RECHARGE_DAYS_LOW' OR kind = 'RECHARGE_DAYS_HIGH'
                THEN CASE WHEN mail_key IS NOT NULL THEN 1 ELSE 0 END
                WHEN state = 'CLAIMED' AND mail_key IS NULL THEN 1 ELSE 0 END = 1),
    CHECK ((state = 'MAIL_SENT' AND mail_id IS NOT NULL) OR
           (state <> 'MAIL_SENT' AND mail_id IS NULL))
);
CREATE INDEX idx_retention_pending ON game_retention_entitlement(server_id, role_id, state, earned_date);

-- 成功回执先于过期判断读取，跨月、跨轮均可原样重放。
CREATE TABLE game_retention_request (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    command_key VARCHAR(96) NOT NULL,
    receipt_json LONGTEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    PRIMARY KEY (server_id, role_id, request_id),
    CONSTRAINT fk_retention_request_role FOREIGN KEY (server_id, role_id)
        REFERENCES game_role(server_id, id) ON DELETE CASCADE
);
