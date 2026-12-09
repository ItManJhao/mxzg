-- 现金礼包的钻石只来自冻结的奖励列表，零基础钻和零首充赠钻按类别严格限制。
ALTER TABLE payment_order DROP CONSTRAINT ck_payment_quote;
ALTER TABLE payment_order ADD CONSTRAINT ck_payment_quote CHECK (
    price_minor > 0 AND recharge_credit >= 0 AND first_bonus_diamonds >= 0
    AND (
        (category IN ('FUND', 'LIMITED_PACK') AND base_diamonds = 0 AND first_bonus_diamonds = 0)
        OR (category = 'PRIVILEGE_GIFT' AND base_diamonds >= 0 AND first_bonus_diamonds = 0)
        OR (category NOT IN ('FUND', 'LIMITED_PACK', 'PRIVILEGE_GIFT') AND base_diamonds > 0)
    )
    AND (category <> 'LIMITED_PACK' OR recharge_credit = price_minor)
);
ALTER TABLE payment_order DROP CONSTRAINT ck_payment_receipt;
ALTER TABLE payment_order ADD CONSTRAINT ck_payment_receipt CHECK (
    (status = 'FULFILLED' AND receipt_id IS NOT NULL AND fulfilled_at IS NOT NULL
        AND actual_base_diamonds IS NOT NULL AND actual_bonus_diamonds IS NOT NULL AND actual_bonus_diamonds >= 0
        AND (
            (category IN ('FUND', 'LIMITED_PACK') AND actual_base_diamonds = 0 AND actual_bonus_diamonds = 0)
            OR (category = 'PRIVILEGE_GIFT' AND actual_base_diamonds >= 0 AND actual_bonus_diamonds = 0)
            OR (category NOT IN ('FUND', 'LIMITED_PACK', 'PRIVILEGE_GIFT') AND actual_base_diamonds > 0)
        )
        AND actual_total_recharge IS NOT NULL AND actual_total_recharge >= 0
        AND asset_revision IS NOT NULL AND asset_revision > 0)
    OR (status <> 'FULFILLED' AND receipt_id IS NULL AND fulfilled_at IS NULL
        AND actual_base_diamonds IS NULL AND actual_bonus_diamonds IS NULL
        AND actual_total_recharge IS NULL AND asset_revision IS NULL)
);

ALTER TABLE payment_order ADD COLUMN reward_notice_json LONGTEXT;
ALTER TABLE payment_order ADD COLUMN reward_notice_hash CHAR(64);
ALTER TABLE payment_order ADD CONSTRAINT ck_payment_reward_notice CHECK (
    (reward_notice_json IS NULL AND reward_notice_hash IS NULL)
    OR (status = 'FULFILLED' AND reward_notice_json IS NOT NULL AND reward_notice_hash IS NOT NULL)
);

-- 周期限购槽同时冻结原订单的奖励和规则。历史待付槽归属旧期，允许期内已付款的迟到回调。
CREATE TABLE game_commerce_pack_purchase (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    period_type VARCHAR(8) NOT NULL,
    period_key DATE NOT NULL,
    product_id VARCHAR(64) NOT NULL,
    order_id VARCHAR(36) NOT NULL,
    period_start_ms BIGINT NOT NULL CHECK (period_start_ms >= 0),
    period_end_ms BIGINT NOT NULL,
    turn_index INT NOT NULL CHECK (turn_index > 0),
    rules_version VARCHAR(64) NOT NULL,
    reward_payload LONGTEXT NOT NULL,
    reward_hash CHAR(64) NOT NULL,
    fulfilled_at_ms BIGINT,
    expired_at_ms BIGINT,
    active_slot BOOLEAN DEFAULT TRUE,
    PRIMARY KEY (order_id),
    CONSTRAINT uq_commerce_pack_active UNIQUE (server_id, role_id, period_type, period_key, product_id, active_slot),
    CONSTRAINT ck_commerce_pack_active CHECK (
        (fulfilled_at_ms IS NULL AND expired_at_ms IS NULL AND active_slot IS NOT NULL AND active_slot = TRUE)
        OR (active_slot IS NULL AND (fulfilled_at_ms IS NOT NULL OR expired_at_ms IS NOT NULL))
    ),
    CONSTRAINT ck_commerce_pack_period CHECK (period_type IN ('DAILY', 'WEEKLY', 'MONTHLY')
        AND period_end_ms > period_start_ms AND (expired_at_ms IS NULL OR expired_at_ms = period_end_ms)),
    CONSTRAINT fk_commerce_pack_order FOREIGN KEY (order_id, server_id, role_id, product_id)
        REFERENCES payment_order(order_id, server_id, role_id, product_id)
);

CREATE INDEX idx_commerce_pack_expiry ON game_commerce_pack_purchase(server_id, role_id, active_slot, period_end_ms);

-- 日首充按已验真的付款当地日记账；角色等级只影响查询和领取。
CREATE TABLE game_commerce_daily_progress (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    paid_on DATE NOT NULL,
    accrued_minor BIGINT NOT NULL CHECK (accrued_minor BETWEEN 1 AND 9007199254740991),
    PRIMARY KEY (server_id, role_id, paid_on),
    CONSTRAINT fk_commerce_daily_progress_role FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id)
);

-- tier_id 为 0 时表示独立的每日免费礼盒。其他档位只允许在当日各领取一次。
CREATE TABLE game_commerce_daily_claim (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    period_key DATE NOT NULL,
    tier_id INT NOT NULL CHECK (tier_id BETWEEN 0 AND 3),
    receipt_id VARCHAR(36) NOT NULL UNIQUE,
    payload_json LONGTEXT NOT NULL,
    payload_hash CHAR(64) NOT NULL,
    PRIMARY KEY (server_id, role_id, request_id),
    CONSTRAINT uq_commerce_daily_tier UNIQUE (server_id, role_id, period_key, tier_id),
    CONSTRAINT fk_commerce_daily_claim_role FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id)
);

-- 随机箱请求只有一份持久回执，原角色重试不再扣箱或重新随机。
CREATE TABLE game_bag_random_box_receipt (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    receipt_id VARCHAR(36) NOT NULL UNIQUE,
    payload_json LONGTEXT NOT NULL,
    payload_hash CHAR(64) NOT NULL,
    PRIMARY KEY (server_id, role_id, request_id),
    CONSTRAINT fk_bag_random_box_role FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id)
);
