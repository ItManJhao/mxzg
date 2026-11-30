-- 结算时冻结奖励窗口和全会邮件。与对阵结果使用同一事务，同一区组同一方仅登记一次。
CREATE TABLE game_guild_war_reward_round (
    group_id VARCHAR(32) NOT NULL,
    start_at BIGINT NOT NULL,
    guild_id VARCHAR(36) NOT NULL,
    outcome INT NOT NULL CHECK (outcome IN (1, 2)),
    settled_at BIGINT NOT NULL,
    expires_at BIGINT NOT NULL,
    box_count INT NOT NULL CHECK (box_count >= 0),
    mail_title VARCHAR(96) NOT NULL,
    mail_content VARCHAR(8192) NOT NULL,
    mail_items_json TEXT NOT NULL,
    mail_items_hash CHAR(64) NOT NULL,
    PRIMARY KEY (group_id, start_at, guild_id),
    CONSTRAINT fk_guild_war_reward_entry FOREIGN KEY (group_id, start_at, guild_id)
        REFERENCES game_guild_war_entry(group_id, start_at, guild_id),
    CONSTRAINT ck_guild_war_reward_window CHECK (settled_at >= start_at AND expires_at > settled_at)
);
CREATE INDEX idx_guild_war_reward_active ON game_guild_war_reward_round(guild_id, expires_at, start_at);

-- 战场参与资格来自本轮正式布阵；邮件资格来自实际结算时的会籍，两者分别冻结。
CREATE TABLE game_guild_war_reward_recipient (
    group_id VARCHAR(32) NOT NULL,
    start_at BIGINT NOT NULL,
    guild_id VARCHAR(36) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    chest_eligible BOOLEAN NOT NULL,
    mail_required BOOLEAN NOT NULL,
    mail_id VARCHAR(36),
    retry_at BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (group_id, start_at, guild_id, role_id),
    CONSTRAINT fk_guild_war_reward_recipient FOREIGN KEY (group_id, start_at, guild_id)
        REFERENCES game_guild_war_reward_round(group_id, start_at, guild_id)
);
CREATE INDEX idx_guild_war_reward_mail ON game_guild_war_reward_recipient(mail_required, mail_id, retry_at);

-- 号位全公会唯一，个人每轮最多一次。持久化抽取项和统一发奖反馈，重发不重新抽取。
CREATE TABLE game_guild_war_reward_claim (
    group_id VARCHAR(32) NOT NULL,
    start_at BIGINT NOT NULL,
    guild_id VARCHAR(36) NOT NULL,
    box_position INT NOT NULL CHECK (box_position > 0),
    role_id VARCHAR(36) NOT NULL,
    nickname VARCHAR(64) NOT NULL,
    item_id INT NOT NULL CHECK (item_id > 0),
    quantity BIGINT NOT NULL CHECK (quantity > 0),
    request_id CHAR(36) NOT NULL,
    notice_json LONGTEXT NOT NULL,
    notice_hash CHAR(64) NOT NULL,
    PRIMARY KEY (group_id, start_at, guild_id, box_position),
    CONSTRAINT uq_guild_war_reward_role UNIQUE (group_id, start_at, guild_id, role_id),
    CONSTRAINT uq_guild_war_reward_request UNIQUE (role_id, request_id),
    CONSTRAINT fk_guild_war_reward_claim_recipient FOREIGN KEY (group_id, start_at, guild_id, role_id)
        REFERENCES game_guild_war_reward_recipient(group_id, start_at, guild_id, role_id)
);
