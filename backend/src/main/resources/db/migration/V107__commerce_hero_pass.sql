-- 英雄战令现金订单使用独立即得奖品，沿用统一验单、持久发货回执和累充金额。
ALTER TABLE payment_order DROP CONSTRAINT ck_payment_quote;
ALTER TABLE payment_order ADD CONSTRAINT ck_payment_quote CHECK (
    price_minor > 0 AND recharge_credit >= 0 AND first_bonus_diamonds >= 0
    AND (
        (category IN ('FUND', 'LIMITED_PACK', 'TRIGGER_GIFT', 'HERO_PASS')
            AND base_diamonds = 0 AND first_bonus_diamonds = 0)
        OR (category = 'PRIVILEGE_GIFT' AND base_diamonds >= 0 AND first_bonus_diamonds = 0)
        OR (category NOT IN ('FUND', 'LIMITED_PACK', 'TRIGGER_GIFT', 'HERO_PASS', 'PRIVILEGE_GIFT')
            AND base_diamonds > 0)
    )
    AND (category NOT IN ('LIMITED_PACK', 'TRIGGER_GIFT') OR recharge_credit = price_minor)
    AND (category <> 'HERO_PASS' OR (product_id = 'hero_pass_premium' AND currency = 'CNY'
        AND price_minor = 19800 AND recharge_credit = 19800))
);
ALTER TABLE payment_order DROP CONSTRAINT ck_payment_receipt;
ALTER TABLE payment_order ADD CONSTRAINT ck_payment_receipt CHECK (
    (status = 'FULFILLED' AND receipt_id IS NOT NULL AND fulfilled_at IS NOT NULL
        AND actual_base_diamonds IS NOT NULL AND actual_bonus_diamonds IS NOT NULL AND actual_bonus_diamonds >= 0
        AND (
            (category IN ('FUND', 'LIMITED_PACK', 'TRIGGER_GIFT', 'HERO_PASS')
                AND actual_base_diamonds = 0 AND actual_bonus_diamonds = 0)
            OR (category = 'PRIVILEGE_GIFT' AND actual_base_diamonds >= 0 AND actual_bonus_diamonds = 0)
            OR (category NOT IN ('FUND', 'LIMITED_PACK', 'TRIGGER_GIFT', 'HERO_PASS', 'PRIVILEGE_GIFT')
                AND actual_base_diamonds > 0)
        )
        AND actual_total_recharge IS NOT NULL AND actual_total_recharge >= 0
        AND asset_revision IS NOT NULL AND asset_revision > 0)
    OR (status <> 'FULFILLED' AND receipt_id IS NULL AND fulfilled_at IS NULL
        AND actual_base_diamonds IS NULL AND actual_bonus_diamonds IS NULL
        AND actual_total_recharge IS NULL AND asset_revision IS NULL)
);

-- 订单冻结原赛季与进阶奖品。只在该季尚有效时释放失败的挂单槽，已付款永久占用原季槽。
CREATE TABLE game_commerce_hero_pass_purchase (
    order_id VARCHAR(36) NOT NULL PRIMARY KEY,
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    product_id VARCHAR(64) NOT NULL CHECK (product_id = 'hero_pass_premium'),
    season_id BIGINT NOT NULL CHECK (season_id > 0),
    active_season_id BIGINT,
    season_start_ms BIGINT NOT NULL CHECK (season_start_ms > 0),
    season_end_ms BIGINT NOT NULL,
    rules_version VARCHAR(64) NOT NULL,
    entitlement_json LONGTEXT NOT NULL,
    entitlement_hash CHAR(64) NOT NULL,
    CONSTRAINT ck_hero_pass_purchase_window CHECK (season_end_ms > season_start_ms),
    CONSTRAINT ck_hero_pass_purchase_slot CHECK (active_season_id IS NULL OR active_season_id = season_id),
    CONSTRAINT uq_hero_pass_purchase_slot UNIQUE (server_id, role_id, active_season_id),
    CONSTRAINT fk_hero_pass_purchase_order FOREIGN KEY (order_id, server_id, role_id, product_id)
        REFERENCES payment_order(order_id, server_id, role_id, product_id)
);


-- 活动 XP 与同自然日进阶福利锚点都归原赛季。新赛季使用独立主键，不继承历史权益。
CREATE TABLE game_commerce_hero_pass_state (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    season_id BIGINT NOT NULL CHECK (season_id > 0),
    xp INT NOT NULL CHECK (xp BETWEEN 0 AND 40000),
    premium_enabled BOOLEAN NOT NULL,
    premium_daily_on DATE,
    CONSTRAINT ck_hero_pass_bonus_requires_premium CHECK (premium_enabled OR premium_daily_on IS NULL),
    FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id),
    PRIMARY KEY (server_id, role_id, season_id)
);

-- 日、周、整季使用各自可重放的周期键，过期行仅作历史，不参与领取。
CREATE TABLE game_commerce_hero_pass_task (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    season_id BIGINT NOT NULL CHECK (season_id > 0),
    period_key VARCHAR(16) NOT NULL,
    task_id INT NOT NULL CHECK (task_id > 0),
    progress BIGINT NOT NULL CHECK (progress > 0),
    claimed BOOLEAN NOT NULL,
    FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id),
    PRIMARY KEY (server_id, role_id, season_id, period_key, task_id)
);

CREATE TABLE game_commerce_hero_pass_reward (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    season_id BIGINT NOT NULL CHECK (season_id > 0),
    tier_level INT NOT NULL CHECK (tier_level BETWEEN 1 AND 40),
    track VARCHAR(8) NOT NULL CHECK (track IN ('FREE', 'PREMIUM')),
    FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id),
    PRIMARY KEY (server_id, role_id, season_id, tier_level, track)
);

-- 幂等键跨自然日和赛季保留。旧请求只能重放完全相同的原成交结果。
CREATE TABLE game_commerce_hero_pass_receipt (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    command_key VARCHAR(96) NOT NULL,
    receipt_json LONGTEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id),
    PRIMARY KEY (server_id, role_id, request_id)
);
