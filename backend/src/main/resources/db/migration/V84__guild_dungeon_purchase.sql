-- 每日公会副本购买额度以角色和上海次日零点隔离，扣钻事务保存可重读的原始回执。
CREATE TABLE game_guild_dungeon_purchase (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    reset_at BIGINT NOT NULL CHECK (reset_at > 0),
    purchase_no INT NOT NULL CHECK (purchase_no > 0),
    receipt_json TEXT NOT NULL,
    receipt_hash VARCHAR(64) NOT NULL,
    PRIMARY KEY (role_id, request_id),
    UNIQUE (role_id, reset_at, purchase_no),
    CONSTRAINT fk_guild_dungeon_purchase_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);
