-- 皮肤按角色持有，外观按英雄实例穿戴。清理体验权益时不改写历史冻结数据。
CREATE TABLE game_hero_fashion (
    role_id VARCHAR(36) NOT NULL,
    fashion_id INT NOT NULL,
    template_id INT NOT NULL,
    level INT NOT NULL,
    end_time_seconds BIGINT NOT NULL,
    PRIMARY KEY (role_id, fashion_id),
    CONSTRAINT fk_hero_fashion_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_hero_fashion_state CHECK (fashion_id > 0 AND template_id > 0 AND level BETWEEN 0 AND 10
        AND end_time_seconds >= 0 AND (end_time_seconds = 0 OR level = 0))
);

CREATE INDEX idx_hero_fashion_expiry ON game_hero_fashion(end_time_seconds, role_id);
ALTER TABLE game_hero ADD COLUMN fashion_id INT NOT NULL DEFAULT 0;
ALTER TABLE game_hero ADD CONSTRAINT ck_hero_fashion_id CHECK (fashion_id >= 0);

-- 已支付时保留同一行，未支付的预占随取消或失败释放。
CREATE TABLE game_hero_fashion_purchase (
    role_id VARCHAR(36) NOT NULL,
    fashion_id INT NOT NULL,
    order_id VARCHAR(36) NOT NULL UNIQUE,
    fulfilled_at BIGINT,
    PRIMARY KEY (role_id, fashion_id),
    CONSTRAINT fk_fashion_purchase_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);

CREATE TABLE game_hero_fashion_request (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    request_fingerprint CHAR(64) NOT NULL,
    receipt_json TEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_hero_fashion_request_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);

-- 沿用 V112 分摊位限购主键，仅增加皮肤摊。
ALTER TABLE game_black_market_purchase DROP CONSTRAINT ck_black_market_shop;
ALTER TABLE game_black_market_purchase ADD CONSTRAINT ck_black_market_shop
    CHECK (CASE shop_type WHEN 100800 THEN 1 WHEN 101000 THEN 1 WHEN 101500 THEN 1 ELSE 0 END = 1);
