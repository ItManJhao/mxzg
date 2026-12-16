-- 在线段与领奖进度按角色永久保存。断开或毕业后不保留半段会话。
CREATE TABLE game_online_reward (
    role_id VARCHAR(36) PRIMARY KEY,
    accumulated_seconds BIGINT NOT NULL CHECK (accumulated_seconds >= 0),
    active_session_id VARCHAR(64),
    session_started_at BIGINT,
    last_trusted_at BIGINT,
    completed BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at BIGINT NOT NULL,
    CONSTRAINT fk_online_reward_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_online_segment CHECK (CASE
        WHEN active_session_id IS NULL AND session_started_at IS NULL AND last_trusted_at IS NULL THEN 1
        WHEN active_session_id IS NOT NULL AND completed = FALSE AND session_started_at IS NOT NULL
            AND last_trusted_at IS NOT NULL AND session_started_at <= last_trusted_at THEN 1
        ELSE 0 END = 1)
);

CREATE TABLE game_online_reward_claim (
    role_id VARCHAR(36) NOT NULL,
    tier_id INT NOT NULL CHECK (tier_id > 0),
    track INT NOT NULL CHECK (track BETWEEN 1 AND 2),
    source VARCHAR(12) NOT NULL,
    claimed_at BIGINT NOT NULL,
    PRIMARY KEY (role_id, tier_id, track),
    CONSTRAINT fk_online_claim_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_online_source CHECK (CASE source WHEN 'DIRECT' THEN 1
        WHEN 'FINAL_MAIL' THEN track - 1 ELSE 0 END = 1)
);

CREATE TABLE game_online_reward_receipt (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    tier_id INT NOT NULL,
    track INT NOT NULL,
    asset_revision BIGINT NOT NULL CHECK (asset_revision >= 0),
    bonus_mail_queued BOOLEAN NOT NULL,
    rewards_json LONGTEXT NOT NULL,
    rewards_hash CHAR(64) NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_online_receipt_claim FOREIGN KEY (role_id, tier_id, track)
        REFERENCES game_online_reward_claim(role_id, tier_id, track) ON DELETE CASCADE
);

-- 三档未领取的钻石合并冻结。邮件写入与待办结清由同一独立事务提交。
CREATE TABLE game_online_reward_mail_outbox (
    role_id VARCHAR(36) PRIMARY KEY,
    diamonds INT NOT NULL CHECK (diamonds > 0),
    created_at BIGINT NOT NULL,
    mail_id VARCHAR(36),
    CONSTRAINT fk_online_mail_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);
CREATE INDEX ix_online_mail_pending ON game_online_reward_mail_outbox(mail_id, created_at);
