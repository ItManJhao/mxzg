-- 新交易引用既有持有记录，保留 V20 的历史行、期限字段与挂机读取约定。
ALTER TABLE game_role ADD CONSTRAINT uq_privilege_role_owner UNIQUE (server_id, id);
ALTER TABLE game_privilege_gift ADD CONSTRAINT uq_privilege_gift_owner UNIQUE (id, role_id, gift_id);
ALTER TABLE payment_order ADD CONSTRAINT uq_privilege_order_owner UNIQUE (order_id, server_id, role_id);

ALTER TABLE payment_order DROP CONSTRAINT ck_payment_quote;
ALTER TABLE payment_order ADD CONSTRAINT ck_payment_quote CHECK (
    price_minor > 0 AND recharge_credit >= 0 AND first_bonus_diamonds >= 0
    AND (base_diamonds > 0 OR (category = 'PRIVILEGE_GIFT' AND base_diamonds = 0))
    AND (category <> 'PRIVILEGE_GIFT' OR first_bonus_diamonds = 0)
);
ALTER TABLE payment_order DROP CONSTRAINT ck_payment_receipt;
ALTER TABLE payment_order ADD CONSTRAINT ck_payment_receipt CHECK (
    (status = 'FULFILLED' AND receipt_id IS NOT NULL AND fulfilled_at IS NOT NULL
        AND actual_base_diamonds IS NOT NULL
        AND (actual_base_diamonds > 0 OR (category = 'PRIVILEGE_GIFT' AND actual_base_diamonds = 0))
        AND actual_bonus_diamonds IS NOT NULL AND actual_bonus_diamonds >= 0
        AND (category <> 'PRIVILEGE_GIFT' OR actual_bonus_diamonds = 0)
        AND actual_total_recharge IS NOT NULL AND actual_total_recharge >= 0
        AND asset_revision IS NOT NULL AND asset_revision > 0)
    OR (status <> 'FULFILLED' AND receipt_id IS NULL AND fulfilled_at IS NULL
        AND actual_base_diamonds IS NULL AND actual_bonus_diamonds IS NULL
        AND actual_total_recharge IS NULL AND asset_revision IS NULL)
);

CREATE TABLE game_privilege_shop_slot (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    gift_id INT NOT NULL,
    gift_record_id VARCHAR(64),
    pending_order_id VARCHAR(36),
    PRIMARY KEY (server_id, role_id, gift_id),
    CONSTRAINT uq_privilege_slot_gift UNIQUE (gift_record_id),
    CONSTRAINT uq_privilege_slot_order UNIQUE (pending_order_id),
    CONSTRAINT fk_privilege_slot_role FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id),
    CONSTRAINT fk_privilege_slot_gift FOREIGN KEY (gift_record_id, role_id, gift_id)
        REFERENCES game_privilege_gift(id, role_id, gift_id),
    CONSTRAINT fk_privilege_slot_order FOREIGN KEY (pending_order_id, server_id, role_id)
        REFERENCES payment_order(order_id, server_id, role_id),
    CONSTRAINT ck_privilege_slot_gift CHECK (CASE
        WHEN gift_id = 100200 THEN 1 WHEN gift_id = 100210 THEN 1 WHEN gift_id = 100610 THEN 1
        WHEN gift_id = 100700 THEN 1 WHEN gift_id = 100800 THEN 1 ELSE 0 END = 1),
    CONSTRAINT ck_privilege_slot_reference CHECK (
        (gift_record_id IS NOT NULL OR pending_order_id IS NOT NULL)
        AND (CASE WHEN pending_order_id IS NULL THEN 1 WHEN gift_id = 100200 THEN 1
            WHEN gift_id = 100210 THEN 1 WHEN gift_id = 100610 THEN 1 ELSE 0 END = 1)
    )
);

CREATE TABLE game_privilege_diamond_receipt (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    request_digest CHAR(64) NOT NULL,
    gift_id INT NOT NULL,
    receipt_id VARCHAR(36) NOT NULL UNIQUE,
    diamond_cost BIGINT NOT NULL CHECK (diamond_cost > 0),
    asset_revision BIGINT NOT NULL CHECK (asset_revision > 0),
    reward_payload TEXT NOT NULL,
    reward_hash CHAR(64) NOT NULL,
    PRIMARY KEY (server_id, role_id, request_id),
    CONSTRAINT fk_privilege_diamond_slot FOREIGN KEY (server_id, role_id, gift_id)
        REFERENCES game_privilege_shop_slot(server_id, role_id, gift_id),
    CONSTRAINT ck_privilege_diamond_gift CHECK (CASE WHEN gift_id = 100700 THEN 1
        WHEN gift_id = 100800 THEN 1 ELSE 0 END = 1)
);

CREATE TABLE game_god_equipment_privilege_cycle (
    gift_record_id VARCHAR(64) PRIMARY KEY,
    claimed_days INT NOT NULL DEFAULT 0,
    mailed_days INT NOT NULL DEFAULT 0,
    last_claim_day BIGINT,
    settled_through_day BIGINT,
    pending_settlement BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT fk_god_privilege_cycle_gift FOREIGN KEY (gift_record_id) REFERENCES game_privilege_gift(id),
    CONSTRAINT ck_god_privilege_cycle_days CHECK (claimed_days >= 0 AND mailed_days >= 0 AND claimed_days + mailed_days <= 7)
);

CREATE TABLE game_god_equipment_privilege_claim (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    gift_record_id VARCHAR(64) NOT NULL,
    gift_id INT NOT NULL DEFAULT 100210 CHECK (gift_id = 100210),
    claim_day BIGINT NOT NULL,
    receipt_id VARCHAR(36) NOT NULL UNIQUE,
    asset_revision BIGINT NOT NULL CHECK (asset_revision > 0),
    reward_payload TEXT NOT NULL,
    reward_hash CHAR(64) NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT uq_god_privilege_claim_day UNIQUE (gift_record_id, claim_day),
    CONSTRAINT fk_god_privilege_claim_role FOREIGN KEY (role_id) REFERENCES game_role(id),
    CONSTRAINT fk_god_privilege_claim_owner FOREIGN KEY (gift_record_id, role_id, gift_id)
        REFERENCES game_privilege_gift(id, role_id, gift_id),
    CONSTRAINT fk_god_privilege_claim_cycle FOREIGN KEY (gift_record_id)
        REFERENCES game_god_equipment_privilege_cycle(gift_record_id)
);

ALTER TABLE game_tavern_board ADD COLUMN advanced_privilege_guaranteed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE game_tavern_board ADD COLUMN luxury_privilege_guaranteed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE game_quick_battle_receipt ADD COLUMN max_diamond_cost BIGINT CHECK (max_diamond_cost >= 0);
