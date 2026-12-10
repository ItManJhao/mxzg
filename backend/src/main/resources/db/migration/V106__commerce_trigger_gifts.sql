-- 限时触发礼包的实际钻石来自冻结的奖品，与充值档的基础钻和首购赠钻分开。
ALTER TABLE payment_order DROP CONSTRAINT ck_payment_quote;
ALTER TABLE payment_order ADD CONSTRAINT ck_payment_quote CHECK (
    price_minor > 0 AND recharge_credit >= 0 AND first_bonus_diamonds >= 0
    AND (
        (category IN ('FUND', 'LIMITED_PACK', 'TRIGGER_GIFT') AND base_diamonds = 0 AND first_bonus_diamonds = 0)
        OR (category = 'PRIVILEGE_GIFT' AND base_diamonds >= 0 AND first_bonus_diamonds = 0)
        OR (category NOT IN ('FUND', 'LIMITED_PACK', 'TRIGGER_GIFT', 'PRIVILEGE_GIFT') AND base_diamonds > 0)
    )
    AND (category NOT IN ('LIMITED_PACK', 'TRIGGER_GIFT') OR recharge_credit = price_minor)
);
ALTER TABLE payment_order DROP CONSTRAINT ck_payment_receipt;
ALTER TABLE payment_order ADD CONSTRAINT ck_payment_receipt CHECK (
    (status = 'FULFILLED' AND receipt_id IS NOT NULL AND fulfilled_at IS NOT NULL
        AND actual_base_diamonds IS NOT NULL AND actual_bonus_diamonds IS NOT NULL AND actual_bonus_diamonds >= 0
        AND (
            (category IN ('FUND', 'LIMITED_PACK', 'TRIGGER_GIFT')
                AND actual_base_diamonds = 0 AND actual_bonus_diamonds = 0)
            OR (category = 'PRIVILEGE_GIFT' AND actual_base_diamonds >= 0 AND actual_bonus_diamonds = 0)
            OR (category NOT IN ('FUND', 'LIMITED_PACK', 'TRIGGER_GIFT', 'PRIVILEGE_GIFT') AND actual_base_diamonds > 0)
        )
        AND actual_total_recharge IS NOT NULL AND actual_total_recharge >= 0
        AND asset_revision IS NOT NULL AND asset_revision > 0)
    OR (status <> 'FULFILLED' AND receipt_id IS NULL AND fulfilled_at IS NULL
        AND actual_base_diamonds IS NULL AND actual_bonus_diamonds IS NULL
        AND actual_total_recharge IS NULL AND asset_revision IS NULL)
);

-- 角色和商品只有一条当前货架；换代后旧订单继续使用自己的冻结窗口。
CREATE TABLE game_commerce_trigger_offer (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    product_id VARCHAR(64) NOT NULL,
    offer_id VARCHAR(36) NOT NULL UNIQUE,
    generation BIGINT NOT NULL CHECK (generation > 0),
    triggered_at_ms BIGINT NOT NULL CHECK (triggered_at_ms > 0),
    expires_at_ms BIGINT NOT NULL,
    available_count INT NOT NULL CHECK (available_count BETWEEN 0 AND 99),
    daily_purchased_on DATE,
    daily_purchased_count INT NOT NULL DEFAULT 0 CHECK (daily_purchased_count BETWEEN 0 AND 99),
    lifetime_purchased_count BIGINT NOT NULL DEFAULT 0 CHECK (lifetime_purchased_count >= 0),
    rules_version VARCHAR(64) NOT NULL,
    PRIMARY KEY (server_id, role_id, product_id),
    CONSTRAINT ck_trigger_offer_window CHECK (expires_at_ms > triggered_at_ms),
    CONSTRAINT fk_trigger_offer_role FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id)
);

CREATE TABLE game_commerce_trigger_fact (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    product_id VARCHAR(64) NOT NULL,
    source VARCHAR(24) NOT NULL,
    source_event_id VARCHAR(80) NOT NULL,
    PRIMARY KEY (server_id, role_id, product_id, source, source_event_id),
    CONSTRAINT fk_trigger_fact_role FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id)
);

-- 活跃槽留到明确的渠道终态；过期的报价不再展示，但期内实付的迟到回调仍有原配额。
CREATE TABLE game_commerce_trigger_reservation (
    order_id VARCHAR(36) NOT NULL PRIMARY KEY,
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    product_id VARCHAR(64) NOT NULL,
    offer_id VARCHAR(36) NOT NULL,
    generation BIGINT NOT NULL CHECK (generation > 0),
    triggered_at_ms BIGINT NOT NULL,
    created_at_ms BIGINT NOT NULL,
    expires_at_ms BIGINT NOT NULL,
    rules_version VARCHAR(64) NOT NULL,
    reward_payload LONGTEXT NOT NULL,
    reward_hash CHAR(64) NOT NULL,
    active_slot BOOLEAN NOT NULL DEFAULT TRUE,
    paid_on DATE,
    fulfilled_at_ms BIGINT,
    CONSTRAINT ck_trigger_reservation_window CHECK (triggered_at_ms <= created_at_ms AND created_at_ms < expires_at_ms),
    CONSTRAINT ck_trigger_reservation_terminal CHECK (
        fulfilled_at_ms IS NULL OR (active_slot = FALSE AND paid_on IS NOT NULL)),
    CONSTRAINT fk_trigger_reservation_order FOREIGN KEY (order_id, server_id, role_id, product_id)
        REFERENCES payment_order(order_id, server_id, role_id, product_id)
);
CREATE INDEX idx_trigger_reservation_day ON game_commerce_trigger_reservation(server_id, role_id, product_id, paid_on);
