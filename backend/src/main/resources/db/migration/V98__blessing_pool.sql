-- 两池各自持久化盘面、免费冷却与幸运值，版本随当前池变化。
CREATE TABLE game_blessing_pool (
    role_id VARCHAR(36) NOT NULL,
    pool_type SMALLINT NOT NULL CHECK (pool_type BETWEEN 1 AND 2),
    board_json LONGTEXT NOT NULL,
    reset_day DATE NOT NULL,
    free_used BOOLEAN NOT NULL,
    next_free_at BIGINT NOT NULL CHECK (next_free_at >= 0),
    lucky_value BIGINT NOT NULL CHECK (lucky_value >= 0),
    claimed_lucky_json LONGTEXT NOT NULL,
    pool_version BIGINT NOT NULL CHECK (pool_version >= 1),
    PRIMARY KEY (role_id, pool_type),
    CONSTRAINT fk_blessing_pool_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);

-- 独立商店 100200 的货架版本和上海自然日。
CREATE TABLE game_blessing_shop (
    role_id VARCHAR(36) PRIMARY KEY,
    shelf_version BIGINT NOT NULL CHECK (shelf_version >= 1),
    reset_day DATE NOT NULL,
    CONSTRAINT fk_blessing_shop_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);

-- 报价随八格货架冻结，换架时原报价和成交量一起撤下。
CREATE TABLE game_blessing_shop_stock (
    role_id VARCHAR(36) NOT NULL,
    slot_index SMALLINT NOT NULL CHECK (slot_index BETWEEN 1 AND 8),
    product_id INT NOT NULL CHECK (product_id > 0),
    item_id INT NOT NULL CHECK (item_id > 0),
    quantity BIGINT NOT NULL CHECK (quantity > 0),
    price BIGINT NOT NULL CHECK (price > 0),
    bought SMALLINT NOT NULL CHECK (bought BETWEEN 0 AND 1),
    PRIMARY KEY (role_id, slot_index),
    CONSTRAINT uq_blessing_stock_product UNIQUE (role_id, product_id),
    CONSTRAINT fk_blessing_stock_shop FOREIGN KEY (role_id) REFERENCES game_blessing_shop(role_id) ON DELETE CASCADE
);

-- 池与商店在一个角色请求键空间内，冻结同一成功事务的参数和结果。
CREATE TABLE game_blessing_receipt (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    operation VARCHAR(12) NOT NULL,
    arguments VARCHAR(80) NOT NULL,
    asset_revision BIGINT NOT NULL CHECK (asset_revision >= 0),
    result_json LONGTEXT NOT NULL,
    result_hash CHAR(64) NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_blessing_receipt_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_blessing_receipt_operation
        CHECK (CASE operation
            WHEN 'REFRESH' THEN 1
            WHEN 'DRAW' THEN 1
            WHEN 'LUCKY_CLAIM' THEN 1
            WHEN 'SHOP_BUY' THEN 1
            WHEN 'SHOP_REFRESH' THEN 1
            ELSE 0
        END = 1)
);

-- 高级池原表可发放紫色单技能精灵，继续共用独立实例。
ALTER TABLE game_spirit DROP CONSTRAINT ck_spirit_instance_item;
ALTER TABLE game_spirit ADD CONSTRAINT ck_spirit_instance_item CHECK (item_id BETWEEN 2000002 AND 2000003);
