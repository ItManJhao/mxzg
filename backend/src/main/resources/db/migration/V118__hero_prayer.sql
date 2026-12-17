-- 祈愿只计实付，不赠钻。保留原类型的报价和履约约束，兼容 H2 与 MySQL。
ALTER TABLE payment_order DROP CONSTRAINT ck_payment_quote;
ALTER TABLE payment_order ADD CONSTRAINT ck_payment_quote CHECK (
    price_minor > 0 AND recharge_credit >= 0 AND first_bonus_diamonds >= 0
    AND CASE
        WHEN category = 'HERO_PRAYER' THEN CASE WHEN product_id = 'hero_prayer_30d' AND currency = 'CNY'
            AND price_minor = 3000 AND recharge_credit = 3000
            AND base_diamonds = 0 AND first_bonus_diamonds = 0 THEN 1 ELSE 0 END
        WHEN category = 'HERO_PASS' THEN CASE WHEN product_id = 'hero_pass_premium' AND currency = 'CNY'
            AND price_minor = 19800 AND recharge_credit = 19800
            AND base_diamonds = 0 AND first_bonus_diamonds = 0 THEN 1 ELSE 0 END
        WHEN category = 'PRIVILEGE_GIFT' THEN CASE WHEN base_diamonds >= 0 AND first_bonus_diamonds = 0 THEN 1 ELSE 0 END
        WHEN category = 'FUND' THEN CASE WHEN base_diamonds = 0 AND first_bonus_diamonds = 0 THEN 1 ELSE 0 END
        WHEN category = 'LIMITED_PACK' THEN CASE WHEN base_diamonds = 0 AND first_bonus_diamonds = 0
            AND recharge_credit = price_minor THEN 1 ELSE 0 END
        WHEN category = 'TRIGGER_GIFT' THEN CASE WHEN base_diamonds = 0 AND first_bonus_diamonds = 0
            AND recharge_credit = price_minor THEN 1 ELSE 0 END
        WHEN base_diamonds > 0 THEN 1 ELSE 0 END = 1
);
ALTER TABLE payment_order DROP CONSTRAINT ck_payment_receipt;
ALTER TABLE payment_order ADD CONSTRAINT ck_payment_receipt CHECK (
    CASE WHEN status = 'FULFILLED' THEN
        CASE WHEN receipt_id IS NOT NULL AND fulfilled_at IS NOT NULL
            AND actual_base_diamonds IS NOT NULL AND actual_bonus_diamonds IS NOT NULL
            AND actual_bonus_diamonds >= 0 AND actual_total_recharge IS NOT NULL AND actual_total_recharge >= 0
            AND asset_revision IS NOT NULL AND asset_revision > 0
            AND actual_base_diamonds >= 0
            AND CASE category
                WHEN 'FUND' THEN GREATEST(actual_base_diamonds, actual_bonus_diamonds)
                WHEN 'LIMITED_PACK' THEN GREATEST(actual_base_diamonds, actual_bonus_diamonds)
                WHEN 'TRIGGER_GIFT' THEN GREATEST(actual_base_diamonds, actual_bonus_diamonds)
                WHEN 'HERO_PASS' THEN GREATEST(actual_base_diamonds, actual_bonus_diamonds)
                WHEN 'HERO_PRAYER' THEN GREATEST(actual_base_diamonds, actual_bonus_diamonds)
                WHEN 'PRIVILEGE_GIFT' THEN actual_bonus_diamonds
                ELSE CASE WHEN actual_base_diamonds > 0 THEN 0 ELSE 1 END END = 0
            THEN 1 ELSE 0 END
        WHEN receipt_id IS NULL AND fulfilled_at IS NULL AND actual_base_diamonds IS NULL
            AND actual_bonus_diamonds IS NULL AND actual_total_recharge IS NULL AND asset_revision IS NULL THEN 1
        ELSE 0 END = 1
);

CREATE TABLE game_hero_prayer (
    role_id VARCHAR(36) PRIMARY KEY,
    ends_at_seconds BIGINT NOT NULL DEFAULT 0 CHECK (ends_at_seconds >= 0),
    source_order_id VARCHAR(64) UNIQUE,
    pending_order_id VARCHAR(64),
    updated_at BIGINT NOT NULL,
    CONSTRAINT fk_prayer_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);

CREATE TABLE game_hero_prayer_receipt (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    receipt_id VARCHAR(36) NOT NULL UNIQUE,
    element INT NOT NULL CHECK (element BETWEEN 1 AND 3),
    asset_revision BIGINT NOT NULL CHECK (asset_revision >= 0),
    payload_json LONGTEXT NOT NULL,
    payload_hash CHAR(64) NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_prayer_receipt_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);
