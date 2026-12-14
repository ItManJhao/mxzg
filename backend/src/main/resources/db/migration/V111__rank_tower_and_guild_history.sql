-- 仅记录迁移后的真实达层时刻，旧记录保留 NULL。
ALTER TABLE game_tower ADD COLUMN highest_cleared_at_seconds BIGINT NULL;
ALTER TABLE game_tower ADD CONSTRAINT ck_tower_highest_cleared_at CHECK (
    highest_cleared_at_seconds IS NULL OR highest_cleared_at_seconds >= 0
);
CREATE INDEX ix_tower_highest_cleared ON game_tower(highest_cleared);

-- 历史仅保存多语种展示所需的语义参数，序号由公会行锁串行分配。
CREATE TABLE game_guild_history (
    guild_id VARCHAR(36) NOT NULL,
    seq BIGINT NOT NULL,
    event_kind VARCHAR(32) NOT NULL,
    occurred_at_seconds BIGINT NOT NULL,
    actor_name VARCHAR(64) NOT NULL,
    actor_position SMALLINT NOT NULL,
    target_name VARCHAR(64) NULL,
    reference_id INT NULL,
    PRIMARY KEY (guild_id, seq),
    CONSTRAINT fk_guild_history_guild FOREIGN KEY (guild_id) REFERENCES game_guild(id) ON DELETE CASCADE,
    CONSTRAINT ck_guild_history_seq CHECK (seq >= 1),
    -- 按字节比较事件码，加末尾标记保留末尾空格和填充字节的区分。
    CONSTRAINT ck_guild_history_kind CHECK (CAST(CONCAT(event_kind, '.') AS BINARY(33)) IN (
        CAST('APPROVE_JOIN.' AS BINARY(33)), CAST('LEAVE.' AS BINARY(33)),
        CAST('PROMOTE_DEPUTY.' AS BINARY(33)), CAST('DEMOTE_DEPUTY.' AS BINARY(33)),
        CAST('DUNGEON_KILL.' AS BINARY(33)), CAST('DONATE.' AS BINARY(33))
    )),
    CONSTRAINT ck_guild_history_time CHECK (occurred_at_seconds >= 0),
    CONSTRAINT ck_guild_history_actor_position CHECK (actor_position BETWEEN 0 AND 2),
    CONSTRAINT ck_guild_history_reference CHECK (reference_id IS NULL OR reference_id > 0)
);
