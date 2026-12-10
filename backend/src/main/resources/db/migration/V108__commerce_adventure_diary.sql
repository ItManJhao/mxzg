-- 区服活动轮次记录已领取的任务经验、真实现金实付分和期满补信进度。
CREATE TABLE game_commerce_diary_round (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    round_id INT NOT NULL CHECK (round_id BETWEEN 1 AND 8),
    xp INT NOT NULL CHECK (xp >= 0),
    accrued_minor BIGINT NOT NULL CHECK (accrued_minor >= 0),
    settled_at_ms BIGINT CHECK (settled_at_ms > 0),
    pending_settlement BOOLEAN NOT NULL,
    PRIMARY KEY (server_id, role_id, round_id),
    CONSTRAINT fk_diary_round_role FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id)
);

-- 每日任务保留历次完成和手领记录，旧日任务不再参与当前领取。
CREATE TABLE game_commerce_diary_task (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    round_id INT NOT NULL CHECK (round_id BETWEEN 1 AND 8),
    period_key VARCHAR(16) NOT NULL,
    task_id INT NOT NULL CHECK (task_id > 0),
    progress BIGINT NOT NULL CHECK (progress > 0),
    claimed BOOLEAN NOT NULL,
    PRIMARY KEY (server_id, role_id, round_id, period_key, task_id),
    CONSTRAINT fk_diary_task_role FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id)
);

-- 同档手领、补信和迟到付费补差共用唯一键。邮件删除后仍保留其投递标识。
CREATE TABLE game_commerce_diary_claim (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    round_id INT NOT NULL,
    reward_kind VARCHAR(8) NOT NULL CHECK (reward_kind IN ('LEVEL', 'RECHARGE')),
    tier_id INT NOT NULL CHECK (tier_id > 0),
    mail_id VARCHAR(36),
    PRIMARY KEY (server_id, role_id, round_id, reward_kind, tier_id),
    CONSTRAINT fk_diary_claim_round FOREIGN KEY (server_id, role_id, round_id)
        REFERENCES game_commerce_diary_round(server_id, role_id, round_id)
);

-- 冻结成功操作的原始回执，允许同一请求跨日、跨轮重放。
CREATE TABLE game_commerce_diary_receipt (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    command_key VARCHAR(96) NOT NULL,
    receipt_json LONGTEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    PRIMARY KEY (server_id, role_id, request_id),
    CONSTRAINT fk_diary_receipt_role FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id)
);
