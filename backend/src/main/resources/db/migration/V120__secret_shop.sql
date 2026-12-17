-- 秘境商城永久不限购。每笔成功交易冻结原报价、实际到账与资产版本，供同角色重试。
CREATE TABLE game_secret_shop_receipt (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    product_id INT NOT NULL,
    purchase_count INT NOT NULL,
    cost_item_id INT NOT NULL,
    cost_quantity BIGINT NOT NULL,
    asset_revision BIGINT NOT NULL,
    receipt_id VARCHAR(36) NOT NULL UNIQUE,
    payload_json TEXT NOT NULL,
    payload_hash VARCHAR(64) NOT NULL,
    created_at_seconds BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_secret_shop_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_secret_shop_count CHECK (purchase_count >= 1),
    CONSTRAINT ck_secret_shop_cost CHECK (cost_quantity >= 1)
);
