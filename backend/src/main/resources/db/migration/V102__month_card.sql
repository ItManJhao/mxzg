-- 月卡累计从新到账订单起算，每个角色的每张卡依次建立独立周期。
CREATE TABLE commerce_month_card_cycle (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    card_type SMALLINT NOT NULL,
    cycle_no BIGINT NOT NULL,
    threshold_credit BIGINT NOT NULL,
    cycle_credit BIGINT NOT NULL DEFAULT 0,
    starts_on DATE,
    ends_on_exclusive DATE,
    duration_days INT NOT NULL DEFAULT 0,
    daily_diamonds BIGINT NOT NULL DEFAULT 0,
    activated_order_id VARCHAR(36),
    claimed_days INT NOT NULL DEFAULT 0,
    last_claim_on DATE,
    settled_at BIGINT,
    settlement_mail_id VARCHAR(36),
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL,
    PRIMARY KEY (server_id, role_id, card_type, cycle_no),
    CONSTRAINT uq_month_card_activation_order UNIQUE (card_type, activated_order_id),
    CONSTRAINT ck_month_card_card_type CHECK (card_type IN (1, 2)),
    CONSTRAINT ck_month_card_cycle_no CHECK (cycle_no >= 1),
    CONSTRAINT ck_month_card_credit CHECK (
        threshold_credit > 0 AND cycle_credit >= 0 AND cycle_credit <= threshold_credit
    ),
    CONSTRAINT ck_month_card_activation CHECK (
        (starts_on IS NULL AND ends_on_exclusive IS NULL AND activated_order_id IS NULL
            AND duration_days = 0 AND daily_diamonds = 0 AND cycle_credit < threshold_credit)
        OR (starts_on IS NOT NULL AND ends_on_exclusive IS NOT NULL AND activated_order_id IS NOT NULL
            AND ends_on_exclusive > starts_on AND duration_days > 0 AND daily_diamonds > 0
            AND cycle_credit = threshold_credit)
    ),
    CONSTRAINT ck_month_card_claimed_days CHECK (
        claimed_days >= 0 AND claimed_days <= duration_days
        AND ((claimed_days = 0 AND last_claim_on IS NULL)
            OR (claimed_days > 0 AND last_claim_on IS NOT NULL
                AND last_claim_on >= starts_on AND last_claim_on < ends_on_exclusive))
    ),
    CONSTRAINT ck_month_card_settlement CHECK (
        (settled_at IS NULL AND settlement_mail_id IS NULL)
        OR (settled_at IS NOT NULL AND starts_on IS NOT NULL
            AND ((claimed_days = duration_days AND settlement_mail_id IS NULL)
                OR (claimed_days < duration_days AND settlement_mail_id IS NOT NULL)))
    )
);

CREATE INDEX ix_month_card_pending_settlement ON commerce_month_card_cycle (server_id, role_id, settled_at);

-- 请求键跨卡跨周期复用时只允许重放原命令，同卡同期的自然日还各有唯一键。
CREATE TABLE commerce_month_card_claim_receipt (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    request_id VARBINARY(36) NOT NULL,
    request_digest CHAR(64) NOT NULL,
    card_type SMALLINT NOT NULL,
    cycle_no BIGINT NOT NULL,
    claim_on DATE NOT NULL,
    claimed_days_delta INT NOT NULL,
    diamonds_granted BIGINT NOT NULL,
    receipt_id VARCHAR(36) NOT NULL,
    asset_version BIGINT NOT NULL,
    rewards_json TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (server_id, role_id, request_id),
    CONSTRAINT uq_month_card_claim_date UNIQUE (server_id, role_id, card_type, cycle_no, claim_on),
    CONSTRAINT uq_month_card_receipt_id UNIQUE (receipt_id),
    CONSTRAINT fk_month_card_claim_cycle FOREIGN KEY (server_id, role_id, card_type, cycle_no)
        REFERENCES commerce_month_card_cycle (server_id, role_id, card_type, cycle_no),
    CONSTRAINT ck_month_card_claim_delta CHECK (claimed_days_delta > 0 AND diamonds_granted > 0),
    CONSTRAINT ck_month_card_asset_version CHECK (asset_version > 0)
);
