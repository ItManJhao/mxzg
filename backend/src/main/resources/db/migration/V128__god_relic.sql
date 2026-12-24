-- 诸神遗迹日次按上海日期保存，updated_at 仅在累计星数增加时更新，用于同分先达优先。
CREATE TABLE game_god_relic_role (
    role_id VARCHAR(36) NOT NULL PRIMARY KEY,
    max_chapter INT NOT NULL DEFAULT 1,
    max_level INT NOT NULL DEFAULT 0,
    sum_star INT NOT NULL DEFAULT 0,
    challenge_count INT NOT NULL DEFAULT 2,
    buy_count INT NOT NULL DEFAULT 0,
    reset_day DATE NOT NULL,
    updated_at BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT fk_god_relic_owner FOREIGN KEY (role_id) REFERENCES game_role(id)
);

CREATE TABLE game_god_relic_level (
    role_id VARCHAR(36) NOT NULL,
    chapter INT NOT NULL,
    level INT NOT NULL,
    best_targets_json VARCHAR(64) NOT NULL,
    best_star_count INT NOT NULL,
    PRIMARY KEY (role_id, chapter, level),
    CONSTRAINT fk_god_relic_level_owner FOREIGN KEY (role_id) REFERENCES game_god_relic_role(role_id)
);

CREATE TABLE game_god_relic_star_reward (
    role_id VARCHAR(36) NOT NULL,
    reward_id INT NOT NULL,
    claimed_at BIGINT NOT NULL,
    PRIMARY KEY (role_id, reward_id),
    CONSTRAINT fk_god_relic_reward_owner FOREIGN KEY (role_id) REFERENCES game_god_relic_role(role_id)
);

-- 截止原请求的进度、发奖明细与战报原文同事务冻结，战报作为 Protobuf 二进制单独存储。
CREATE TABLE game_god_relic_request (
    role_id VARCHAR(36) NOT NULL,
    action VARCHAR(24) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    request_fingerprint CHAR(64) NOT NULL,
    asset_revision BIGINT NOT NULL,
    receipt_json TEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    report_bytes MEDIUMBLOB,
    PRIMARY KEY (role_id, action, request_id),
    CONSTRAINT fk_god_relic_request_owner FOREIGN KEY (role_id) REFERENCES game_god_relic_role(role_id)
);
