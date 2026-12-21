-- 英雄移除时连同天赋删除。冻结回执归角色，英雄不在名册时仍可重放。
ALTER TABLE game_hero ADD CONSTRAINT uq_hero_role_id UNIQUE (role_id, id);

CREATE TABLE game_hero_talent (
    role_id VARCHAR(36) NOT NULL,
    hero_id VARCHAR(36) NOT NULL,
    slot INT NOT NULL,
    skill_type INT NOT NULL,
    level INT NOT NULL,
    PRIMARY KEY (role_id, hero_id, slot),
    CONSTRAINT fk_talent_hero FOREIGN KEY (role_id, hero_id) REFERENCES game_hero(role_id, id) ON DELETE CASCADE,
    CONSTRAINT ck_talent_slot CHECK (slot BETWEEN 1 AND 2),
    CONSTRAINT ck_talent_level CHECK (level BETWEEN 0 AND 3),
    CONSTRAINT ck_talent_skill CHECK (
        CASE WHEN level = 0 AND skill_type = 0 THEN 1
             WHEN level > 0 AND skill_type BETWEEN 150010001 AND 150490001 AND MOD(skill_type, 10000) = 1 THEN 1
             ELSE 0 END = 1)
);

CREATE TABLE game_hero_talent_receipt (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    receipt_id VARCHAR(36) NOT NULL UNIQUE,
    operation VARCHAR(16) NOT NULL,
    hero_id VARCHAR(36) NOT NULL,
    slot INT NOT NULL,
    skill_type INT NOT NULL,
    asset_revision BIGINT NOT NULL,
    payload_json TEXT NOT NULL,
    payload_hash CHAR(64) NOT NULL,
    created_at_seconds BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_talent_receipt_role FOREIGN KEY (role_id) REFERENCES game_role(id),
    CONSTRAINT ck_talent_receipt_slot CHECK (slot BETWEEN 1 AND 2),
    CONSTRAINT ck_talent_receipt_revision CHECK (asset_revision > 0),
    CONSTRAINT ck_talent_receipt_op CHECK (
        CASE WHEN operation = 'LEARN' AND skill_type > 0 THEN 1
             WHEN operation = 'UPGRADE' AND skill_type = 0 THEN 1
             WHEN operation = 'FORGET' AND skill_type = 0 THEN 1 ELSE 0 END = 1)
);

-- 刷新改变货架版本，购买仅改变格位限购状态。免费次数独立于自然日付费计数。
CREATE TABLE game_talent_shop (
    role_id VARCHAR(36) PRIMARY KEY,
    shelf_version BIGINT NOT NULL,
    free_refresh_count INT NOT NULL,
    next_free_refresh_at_seconds BIGINT NOT NULL,
    paid_refresh_day DATE NOT NULL,
    paid_refresh_used INT NOT NULL,
    CONSTRAINT fk_talent_shop_role FOREIGN KEY (role_id) REFERENCES game_role(id),
    CONSTRAINT ck_talent_shop_version CHECK (shelf_version > 0),
    CONSTRAINT ck_talent_shop_free CHECK (free_refresh_count BETWEEN 0 AND 3),
    CONSTRAINT ck_talent_shop_next CHECK (next_free_refresh_at_seconds >= 0),
    CONSTRAINT ck_talent_shop_paid CHECK (paid_refresh_used BETWEEN 0 AND 20)
);

CREATE TABLE game_talent_shop_slot (
    role_id VARCHAR(36) NOT NULL,
    slot_index INT NOT NULL,
    config_id INT NOT NULL,
    purchased BOOLEAN NOT NULL,
    PRIMARY KEY (role_id, slot_index),
    CONSTRAINT uq_talent_shop_config UNIQUE (role_id, config_id),
    CONSTRAINT fk_talent_shop_slot FOREIGN KEY (role_id) REFERENCES game_talent_shop(role_id),
    CONSTRAINT ck_talent_shop_slot CHECK (slot_index BETWEEN 1 AND 6),
    CONSTRAINT ck_talent_shop_config CHECK (config_id BETWEEN 1 AND 98)
);

CREATE TABLE game_talent_shop_receipt (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    receipt_id VARCHAR(36) NOT NULL UNIQUE,
    operation VARCHAR(16) NOT NULL,
    expected_shelf_version BIGINT NOT NULL,
    slot_index INT NOT NULL,
    asset_revision BIGINT NOT NULL,
    payload_json TEXT NOT NULL,
    payload_hash CHAR(64) NOT NULL,
    created_at_seconds BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_talent_shop_receipt FOREIGN KEY (role_id) REFERENCES game_talent_shop(role_id),
    CONSTRAINT ck_talent_shop_receipt_version CHECK (expected_shelf_version > 0 AND asset_revision >= 0),
    CONSTRAINT ck_talent_shop_receipt_op CHECK (
        CASE WHEN operation = 'REFRESH' AND slot_index = 0 THEN 1
             WHEN operation = 'BUY' AND slot_index BETWEEN 1 AND 6 THEN 1 ELSE 0 END = 1)
);
