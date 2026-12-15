-- 每版每轮仅存一份规则，后续发版仍可按旧版继续计数和结算。
CREATE TABLE game_seven_target_rules (
    rules_version VARCHAR(96) NOT NULL,
    round_id INT NOT NULL CHECK (round_id BETWEEN 1 AND 8),
    rules_json LONGTEXT NOT NULL,
    rules_hash CHAR(64) NOT NULL,
    PRIMARY KEY (rules_version, round_id)
);

-- 018 以角色行锁串行化。历史轮次保留，休整期不创建新轮、不补信。
CREATE TABLE game_seven_target_round (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    round_id INT NOT NULL CHECK (round_id BETWEEN 1 AND 8),
    rules_version VARCHAR(96) NOT NULL,
    initialized BOOLEAN NOT NULL,
    revision BIGINT NOT NULL CHECK (revision > 0),
    paid_minor BIGINT NOT NULL CHECK (paid_minor BETWEEN 0 AND 9007199254740991),
    current_day INT NOT NULL CHECK (current_day BETWEEN 1 AND 7),
    unlocked BOOLEAN NOT NULL,
    PRIMARY KEY (server_id, role_id, round_id),
    CONSTRAINT fk_seven_target_frozen_rules FOREIGN KEY (rules_version, round_id)
        REFERENCES game_seven_target_rules(rules_version, round_id),
    CONSTRAINT fk_seven_target_round_role FOREIGN KEY (server_id, role_id)
        REFERENCES game_role(server_id, id) ON DELETE CASCADE
);

-- 无进度且未领取的项不占行。已领任务数即积分，不另存可漂移的分数字段。
CREATE TABLE game_seven_target_task (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    round_id INT NOT NULL,
    task_id INT NOT NULL CHECK (task_id BETWEEN 1 AND 952),
    progress BIGINT NOT NULL CHECK (progress BETWEEN 0 AND 9007199254740991),
    claimed BOOLEAN NOT NULL,
    PRIMARY KEY (server_id, role_id, round_id, task_id),
    CONSTRAINT fk_seven_target_task_round FOREIGN KEY (server_id, role_id, round_id)
        REFERENCES game_seven_target_round(server_id, role_id, round_id) ON DELETE CASCADE,
    CHECK (task_id BETWEEN (round_id - 1) * 119 + 1 AND round_id * 119)
);

CREATE TABLE game_seven_target_box (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    round_id INT NOT NULL,
    box_id INT NOT NULL CHECK (box_id > 0),
    PRIMARY KEY (server_id, role_id, round_id, box_id),
    CONSTRAINT fk_seven_target_box_round FOREIGN KEY (server_id, role_id, round_id)
        REFERENCES game_seven_target_round(server_id, role_id, round_id) ON DELETE CASCADE
);

-- request_id 跨轮唯一，重放使用原始结算时的完整回执和摘要。
CREATE TABLE game_seven_target_request (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    request_id CHAR(36) NOT NULL,
    command_key VARCHAR(160) NOT NULL,
    receipt_json LONGTEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    PRIMARY KEY (server_id, role_id, request_id),
    CONSTRAINT fk_seven_target_request_role FOREIGN KEY (server_id, role_id)
        REFERENCES game_role(server_id, id) ON DELETE CASCADE
);
