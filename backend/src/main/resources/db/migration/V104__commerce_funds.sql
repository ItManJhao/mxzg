-- 基金现金报价不走普通钻石首购。D0 在基金权益与到账事务内发放。
ALTER TABLE payment_order DROP CONSTRAINT ck_payment_quote;
ALTER TABLE payment_order ADD CONSTRAINT ck_payment_quote CHECK (
    price_minor > 0 AND recharge_credit >= 0 AND first_bonus_diamonds >= 0
    AND (
        (category = 'FUND' AND base_diamonds = 0 AND first_bonus_diamonds = 0)
        OR (category = 'PRIVILEGE_GIFT' AND base_diamonds >= 0 AND first_bonus_diamonds = 0)
        OR (category NOT IN ('FUND', 'PRIVILEGE_GIFT') AND base_diamonds > 0)
    )
);
ALTER TABLE payment_order DROP CONSTRAINT ck_payment_receipt;
ALTER TABLE payment_order ADD CONSTRAINT ck_payment_receipt CHECK (
    (status = 'FULFILLED' AND receipt_id IS NOT NULL AND fulfilled_at IS NOT NULL
        AND actual_base_diamonds IS NOT NULL AND actual_bonus_diamonds IS NOT NULL AND actual_bonus_diamonds >= 0
        AND (
            (category = 'FUND' AND actual_base_diamonds = 0 AND actual_bonus_diamonds = 0)
            OR (category = 'PRIVILEGE_GIFT' AND actual_base_diamonds >= 0 AND actual_bonus_diamonds = 0)
            OR (category NOT IN ('FUND', 'PRIVILEGE_GIFT') AND actual_base_diamonds > 0)
        )
        AND actual_total_recharge IS NOT NULL AND actual_total_recharge >= 0
        AND asset_revision IS NOT NULL AND asset_revision > 0)
    OR (status <> 'FULFILLED' AND receipt_id IS NULL AND fulfilled_at IS NULL
        AND actual_base_diamonds IS NULL AND actual_bonus_diamonds IS NULL
        AND actual_total_recharge IS NULL AND asset_revision IS NULL)
);
ALTER TABLE payment_order ADD CONSTRAINT uq_fund_order_product UNIQUE (order_id, server_id, role_id, product_id);

-- 成长限购槽终身保留。失败或取消的订单解除预留，到账订单永久占用。
CREATE TABLE game_fund_growth_purchase (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    product_id VARCHAR(64) NOT NULL DEFAULT 'growth_fund',
    pending_order_id VARCHAR(36) UNIQUE,
    purchase_order_id VARCHAR(36) UNIQUE,
    purchased_at BIGINT,
    PRIMARY KEY (server_id, role_id),
    CONSTRAINT ck_fund_growth_product CHECK (product_id = 'growth_fund'),
    CONSTRAINT ck_fund_growth_purchase CHECK (
        (pending_order_id IS NOT NULL AND purchase_order_id IS NULL AND purchased_at IS NULL)
        OR (pending_order_id IS NULL AND purchase_order_id IS NOT NULL AND purchased_at IS NOT NULL)
    ),
    CONSTRAINT fk_fund_growth_role FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id),
    CONSTRAINT fk_fund_growth_pending FOREIGN KEY (pending_order_id, server_id, role_id, product_id)
        REFERENCES payment_order(order_id, server_id, role_id, product_id),
    CONSTRAINT fk_fund_growth_paid FOREIGN KEY (purchase_order_id, server_id, role_id, product_id)
        REFERENCES payment_order(order_id, server_id, role_id, product_id)
);

-- 月度基金两档共享开放周期和最晚结算截止时间。购窗独立冻结。
CREATE TABLE game_fund_cycle (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    cycle_id BIGINT NOT NULL CHECK (cycle_id > 0),
    window_starts_at BIGINT NOT NULL CHECK (window_starts_at > 0),
    window_ends_at BIGINT NOT NULL,
    settles_at BIGINT,
    PRIMARY KEY (server_id, role_id, cycle_id),
    CONSTRAINT ck_fund_cycle_window CHECK (window_ends_at > window_starts_at
        AND (settles_at IS NULL OR settles_at > window_starts_at)),
    CONSTRAINT fk_fund_cycle_role FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id)
);

CREATE TABLE game_fund_month_purchase (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    cycle_id BIGINT NOT NULL,
    product_id VARCHAR(64) NOT NULL,
    pending_order_id VARCHAR(36) UNIQUE,
    purchase_order_id VARCHAR(36) UNIQUE,
    purchased_on DATE,
    claimed_days INT NOT NULL DEFAULT 0 CHECK (claimed_days BETWEEN 0 AND 30),
    pending_settlement BOOLEAN NOT NULL DEFAULT FALSE,
    settled_at BIGINT,
    settlement_mail_id VARCHAR(36) UNIQUE,
    PRIMARY KEY (server_id, role_id, cycle_id, product_id),
    CONSTRAINT ck_fund_month_product CHECK (product_id IN ('month_fund_21', 'month_fund_22')),
    CONSTRAINT ck_fund_month_purchase CHECK (
        (pending_order_id IS NOT NULL AND purchase_order_id IS NULL AND purchased_on IS NULL
            AND claimed_days = 0 AND pending_settlement = FALSE AND settled_at IS NULL AND settlement_mail_id IS NULL)
        OR (pending_order_id IS NULL AND purchase_order_id IS NOT NULL AND purchased_on IS NOT NULL
            AND (settled_at IS NULL OR pending_settlement = FALSE)
            AND (settlement_mail_id IS NULL OR settled_at IS NOT NULL))
    ),
    CONSTRAINT fk_fund_month_cycle FOREIGN KEY (server_id, role_id, cycle_id)
        REFERENCES game_fund_cycle(server_id, role_id, cycle_id),
    CONSTRAINT fk_fund_month_pending FOREIGN KEY (pending_order_id, server_id, role_id, product_id)
        REFERENCES payment_order(order_id, server_id, role_id, product_id),
    CONSTRAINT fk_fund_month_paid FOREIGN KEY (purchase_order_id, server_id, role_id, product_id)
        REFERENCES payment_order(order_id, server_id, role_id, product_id)
);

-- 领取账本同时冻结回执。成长档位唯一，月度日档聚合记录每次已发区间的终点。
CREATE TABLE game_fund_claim (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    product_id VARCHAR(64) NOT NULL,
    purchase_order_id VARCHAR(36) NOT NULL,
    growth_tier_id INT,
    cycle_id BIGINT,
    days_through INT,
    receipt_id VARCHAR(36) NOT NULL UNIQUE,
    asset_revision BIGINT NOT NULL CHECK (asset_revision > 0),
    reward_payload LONGTEXT NOT NULL,
    reward_hash CHAR(64) NOT NULL,
    PRIMARY KEY (server_id, role_id, request_id),
    CONSTRAINT uq_fund_growth_claim UNIQUE (server_id, role_id, growth_tier_id),
    CONSTRAINT uq_fund_month_claim UNIQUE (server_id, role_id, cycle_id, product_id, days_through),
    CONSTRAINT ck_fund_claim CHECK (
        (product_id = 'growth_fund' AND growth_tier_id IS NOT NULL AND growth_tier_id BETWEEN 1 AND 18
            AND cycle_id IS NULL AND days_through IS NULL)
        OR (product_id IN ('month_fund_21', 'month_fund_22') AND growth_tier_id IS NULL AND cycle_id IS NOT NULL
            AND days_through IS NOT NULL AND days_through BETWEEN 1 AND 30)
    ),
    CONSTRAINT fk_fund_claim_cycle FOREIGN KEY (server_id, role_id, cycle_id)
        REFERENCES game_fund_cycle(server_id, role_id, cycle_id),
    CONSTRAINT fk_fund_claim_order FOREIGN KEY (purchase_order_id, server_id, role_id, product_id)
        REFERENCES payment_order(order_id, server_id, role_id, product_id)
);

-- 英雄自选秘笈请求绑定角色与原始使用回执。重复请求不再消耗道具。
CREATE TABLE game_bag_choice_receipt (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    receipt_id VARCHAR(36) NOT NULL UNIQUE,
    payload_json LONGTEXT NOT NULL,
    payload_hash CHAR(64) NOT NULL,
    PRIMARY KEY (server_id, role_id, request_id),
    CONSTRAINT fk_bag_choice_role FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id)
);
