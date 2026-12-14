-- V111 及以前仅道具摊位写限购。切换主键时保留角色外键所需索引，按货架和期次查询。
ALTER TABLE game_black_market_purchase ADD COLUMN shop_type INT NOT NULL DEFAULT 100800;
ALTER TABLE game_black_market_purchase ALTER COLUMN shop_type DROP DEFAULT;
CREATE INDEX idx_black_market_period ON game_black_market_purchase (role_id, shop_type, reset_at);
ALTER TABLE game_black_market_purchase DROP PRIMARY KEY;
ALTER TABLE game_black_market_purchase ADD PRIMARY KEY (role_id, shop_type, product_id);
-- H2 2.4 将同列 OR 优化为 IN，关闭迁移连接后可能误拒合法值。CASE 使校验独立于该连接。
ALTER TABLE game_black_market_purchase ADD CONSTRAINT ck_black_market_shop
    CHECK (CASE shop_type WHEN 100800 THEN 1 WHEN 101000 THEN 1 ELSE 0 END = 1);

-- 仅保存迁移后真实挑战胜利的冻结快照。本人跨层覆盖，区服最低战力按层独立更新。
CREATE TABLE game_tower_self_report (
    role_id VARCHAR(36) NOT NULL,
    floor INT NOT NULL,
    report_id VARCHAR(36) NOT NULL,
    role_name VARCHAR(64) NOT NULL,
    avatar_id INT NOT NULL,
    avatar_frame_id INT NOT NULL,
    role_level INT NOT NULL,
    combat_power BIGINT NOT NULL,
    cleared_at_seconds BIGINT NOT NULL,
    formation_id INT NOT NULL,
    heroes_json TEXT NOT NULL,
    replay_blob MEDIUMBLOB NOT NULL,
    PRIMARY KEY (role_id),
    CONSTRAINT fk_tower_self_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_tower_self_report CHECK (floor BETWEEN 1 AND 70 AND combat_power >= 0 AND cleared_at_seconds >= 0)
);

CREATE TABLE game_tower_lowest_report (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    floor INT NOT NULL,
    report_id VARCHAR(36) NOT NULL,
    role_name VARCHAR(64) NOT NULL,
    avatar_id INT NOT NULL,
    avatar_frame_id INT NOT NULL,
    role_level INT NOT NULL,
    combat_power BIGINT NOT NULL,
    cleared_at_seconds BIGINT NOT NULL,
    formation_id INT NOT NULL,
    heroes_json TEXT NOT NULL,
    replay_blob MEDIUMBLOB NOT NULL,
    PRIMARY KEY (server_id, floor),
    CONSTRAINT ck_tower_lowest_report CHECK (floor BETWEEN 1 AND 70 AND combat_power >= 0 AND cleared_at_seconds >= 0)
);
