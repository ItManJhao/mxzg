-- 成长礼包按角色终身限购。至尊月卡额外奖励独立按区服自然日记账，不参与月卡补信。
CREATE TABLE game_growth_gift_purchase (
    role_id VARCHAR(36) NOT NULL,
    tier_id INT NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    receipt_id VARCHAR(36) NOT NULL UNIQUE,
    cost_diamonds BIGINT NOT NULL,
    asset_revision BIGINT NOT NULL,
    purchased_at_seconds BIGINT NOT NULL,
    PRIMARY KEY (role_id, tier_id),
    CONSTRAINT fk_growth_gift_purchase_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_growth_gift_purchase_tier CHECK (tier_id >= 1 AND tier_id <= 19),
    CONSTRAINT ck_growth_gift_purchase_cost CHECK (cost_diamonds >= 1)
);

CREATE TABLE game_growth_gift_daily_claim (
    role_id VARCHAR(36) NOT NULL,
    claim_date VARCHAR(10) NOT NULL,
    tier_id INT NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    receipt_id VARCHAR(36) NOT NULL UNIQUE,
    asset_revision BIGINT NOT NULL,
    claimed_at_seconds BIGINT NOT NULL,
    PRIMARY KEY (role_id, claim_date),
    CONSTRAINT fk_growth_gift_daily_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_growth_gift_daily_tier CHECK (tier_id >= 0 AND tier_id <= 19)
);

-- 两种写操作共用请求编号空间。跨日重放只使用首次结算的日期、档位、版本和实际奖励。
CREATE TABLE game_growth_gift_receipt (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    action_type VARCHAR(16) NOT NULL,
    tier_id INT NOT NULL,
    claim_date VARCHAR(10),
    receipt_id VARCHAR(36) NOT NULL UNIQUE,
    asset_revision BIGINT NOT NULL,
    payload_json TEXT NOT NULL,
    payload_hash VARCHAR(64) NOT NULL,
    created_at_seconds BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_growth_gift_receipt_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_growth_gift_receipt_action CHECK (CASE
        WHEN action_type = 'BUY' AND tier_id BETWEEN 1 AND 19 AND claim_date IS NULL THEN 1
        WHEN action_type = 'DAILY_CLAIM' AND tier_id BETWEEN 0 AND 19
            AND claim_date IS NOT NULL AND CHAR_LENGTH(claim_date) = 10 THEN 1
        ELSE 0 END = 1)
);
