-- 下单冻结报价。请求标识和渠道引用按原始 UTF-8 字节判等，避免排序规则改变幂等边界。
CREATE TABLE payment_order (
    order_id VARCHAR(36) PRIMARY KEY,
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    client_request_id VARBINARY(128) NOT NULL,
    request_digest CHAR(64) NOT NULL,
    product_id VARCHAR(64) NOT NULL,
    category VARCHAR(48) NOT NULL,
    catalog_version VARCHAR(64) NOT NULL,
    channel_scope VARCHAR(32) NOT NULL,
    channel_sku VARCHAR(128) NOT NULL,
    currency CHAR(3) NOT NULL,
    price_minor BIGINT NOT NULL,
    base_diamonds BIGINT NOT NULL,
    first_bonus_diamonds BIGINT NOT NULL,
    recharge_credit BIGINT NOT NULL,
    status VARCHAR(12) NOT NULL,
    provider_payment_ref VARBINARY(128),
    sandbox_token VARCHAR(43),
    receipt_id VARCHAR(36),
    actual_base_diamonds BIGINT,
    actual_bonus_diamonds BIGINT,
    actual_total_recharge BIGINT,
    asset_revision BIGINT,
    created_at BIGINT NOT NULL,
    paid_at BIGINT,
    fulfilled_at BIGINT,
    updated_at BIGINT NOT NULL,
    CONSTRAINT uq_payment_request UNIQUE (server_id, role_id, client_request_id),
    CONSTRAINT uq_payment_provider_ref UNIQUE (channel_scope, provider_payment_ref),
    CONSTRAINT uq_payment_receipt UNIQUE (receipt_id),
    CONSTRAINT ck_payment_quote CHECK (price_minor > 0 AND base_diamonds > 0
        AND first_bonus_diamonds >= 0 AND recharge_credit >= 0),
    CONSTRAINT ck_payment_status CHECK (
        (status IN ('PENDING', 'FAILED', 'CANCELLED') AND provider_payment_ref IS NULL AND paid_at IS NULL)
        OR (status IN ('PAID', 'FULFILLED') AND provider_payment_ref IS NOT NULL AND paid_at IS NOT NULL)
    ),
    CONSTRAINT ck_payment_receipt CHECK (
        (status = 'FULFILLED' AND receipt_id IS NOT NULL AND fulfilled_at IS NOT NULL
            AND actual_base_diamonds IS NOT NULL AND actual_base_diamonds > 0
            AND actual_bonus_diamonds IS NOT NULL AND actual_bonus_diamonds >= 0
            AND actual_total_recharge IS NOT NULL AND actual_total_recharge >= 0
            AND asset_revision IS NOT NULL AND asset_revision > 0)
        OR (status <> 'FULFILLED' AND receipt_id IS NULL AND fulfilled_at IS NULL
            AND actual_base_diamonds IS NULL AND actual_bonus_diamonds IS NULL
            AND actual_total_recharge IS NULL AND asset_revision IS NULL)
    )
);
CREATE INDEX idx_payment_role_status ON payment_order(server_id, role_id, status, created_at, order_id);
CREATE INDEX idx_payment_role_created ON payment_order(server_id, role_id, created_at, order_id);

-- 同角色同档位的首购标记由最先提交的发货事务持有。
CREATE TABLE payment_product_history (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    product_id VARCHAR(64) NOT NULL,
    fulfilled_count BIGINT NOT NULL CHECK (fulfilled_count > 0),
    first_bonus_order_id VARCHAR(36),
    last_fulfilled_at BIGINT NOT NULL,
    PRIMARY KEY (server_id, role_id, product_id)
);
