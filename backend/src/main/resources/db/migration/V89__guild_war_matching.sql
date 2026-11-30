-- 公会战按区组和上海活动日锁住匹配。对阵资料与参赛名单在同一事务中冻结。
CREATE TABLE game_guild_war_round (
    group_id VARCHAR(32) NOT NULL,
    start_at BIGINT NOT NULL CHECK (start_at > 0),
    matched_at BIGINT NULL,
    PRIMARY KEY (group_id, start_at),
    CONSTRAINT ck_guild_war_round_matched_at CHECK (matched_at >= start_at)
);

CREATE TABLE game_guild_war_entry (
    group_id VARCHAR(32) NOT NULL,
    start_at BIGINT NOT NULL,
    guild_id VARCHAR(36) NOT NULL,
    guild_name VARCHAR(64) NOT NULL,
    server_id VARCHAR(32) NOT NULL,
    badge_id INT NOT NULL CHECK (badge_id BETWEEN 0 AND 43),
    power BIGINT NOT NULL CHECK (power >= 0),
    active_members INT NOT NULL CHECK (active_members >= 0),
    match_status VARCHAR(8) NOT NULL,
    opponent_guild_id VARCHAR(36) NULL,
    main_attacker BOOLEAN NOT NULL,
    PRIMARY KEY (group_id, start_at, guild_id),
    CONSTRAINT fk_guild_war_entry_round FOREIGN KEY (group_id, start_at)
        REFERENCES game_guild_war_round(group_id, start_at),
    CONSTRAINT ck_guild_war_entry_status CHECK (
        (match_status = 'MATCHED' AND opponent_guild_id IS NOT NULL AND opponent_guild_id <> guild_id)
        OR (match_status IN ('BYE', 'INACTIVE') AND opponent_guild_id IS NULL AND main_attacker = FALSE)
    )
);
CREATE INDEX idx_guild_war_history ON game_guild_war_entry(guild_id, start_at, opponent_guild_id);

CREATE TABLE game_guild_war_member (
    group_id VARCHAR(32) NOT NULL,
    start_at BIGINT NOT NULL,
    guild_id VARCHAR(36) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    PRIMARY KEY (group_id, start_at, guild_id, role_id),
    CONSTRAINT uq_guild_war_member_round UNIQUE (group_id, start_at, role_id),
    CONSTRAINT fk_guild_war_member_entry FOREIGN KEY (group_id, start_at, guild_id)
        REFERENCES game_guild_war_entry(group_id, start_at, guild_id)
);
