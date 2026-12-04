-- 角色终身达标按档登记，逐日领取和请求回执各用非空业务键。
CREATE TABLE first_recharge_tier_progress (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    tier_id SMALLINT NOT NULL,
    qualified_on DATE NOT NULL,
    qualified_order_id VARCHAR(36),
    qualification_source VARCHAR(24) NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (server_id, role_id, tier_id),
    CONSTRAINT ck_first_recharge_progress_tier CHECK (tier_id BETWEEN 1 AND 2),
    CONSTRAINT ck_first_recharge_progress_source CHECK (
        (qualification_source IN ('ORDER_FULFILLMENT', 'ORDER_BACKFILL') AND qualified_order_id IS NOT NULL)
        OR (qualification_source = 'FALLBACK_TODAY' AND qualified_order_id IS NULL)
    )
);

-- 回执请求键按原始字节比较，同一角色跨档复用请求也由唯一键拒绝。
CREATE TABLE first_recharge_claim_receipt (
    receipt_id VARCHAR(36) PRIMARY KEY,
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    tier_id SMALLINT NOT NULL,
    client_request_id VARBINARY(128) NOT NULL,
    claimed_days VARCHAR(16) NOT NULL,
    asset_revision BIGINT NOT NULL,
    reward_payload TEXT NOT NULL,
    claimed_at BIGINT NOT NULL,
    CONSTRAINT uq_first_recharge_request UNIQUE (server_id, role_id, client_request_id),
    CONSTRAINT uq_first_recharge_receipt_owner UNIQUE (server_id, role_id, tier_id, receipt_id),
    CONSTRAINT fk_first_recharge_receipt_tier FOREIGN KEY (server_id, role_id, tier_id)
        REFERENCES first_recharge_tier_progress(server_id, role_id, tier_id),
    CONSTRAINT ck_first_recharge_receipt_revision CHECK (asset_revision > 0)
);

-- 每个日奖只登记一次，并只能关联本服本角色同档的回执。
CREATE TABLE first_recharge_claim (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    tier_id SMALLINT NOT NULL,
    reward_day SMALLINT NOT NULL,
    receipt_id VARCHAR(36) NOT NULL,
    claimed_at BIGINT NOT NULL,
    PRIMARY KEY (server_id, role_id, tier_id, reward_day),
    CONSTRAINT fk_first_recharge_claim_receipt FOREIGN KEY (server_id, role_id, tier_id, receipt_id)
        REFERENCES first_recharge_claim_receipt(server_id, role_id, tier_id, receipt_id),
    CONSTRAINT ck_first_recharge_claim_day CHECK (reward_day BETWEEN 1 AND 3)
);
