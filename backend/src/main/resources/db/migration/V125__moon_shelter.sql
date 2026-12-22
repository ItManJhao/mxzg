-- 月神庇护所。区服共用时间窗，角色进度在角色锁内独立换轮，专属道具数量永久保留。
CREATE TABLE game_shelter_round (
    server_id VARCHAR(32) PRIMARY KEY,
    round_id BIGINT NOT NULL,
    started_at_seconds BIGINT NOT NULL,
    ends_at_seconds BIGINT NOT NULL,
    CONSTRAINT ck_shelter_period CHECK (
        CASE WHEN round_id = started_at_seconds AND round_id > 0
             AND ends_at_seconds = started_at_seconds + 172800 THEN 1 ELSE 0 END = 1)
);

CREATE TABLE game_shelter_progress (
    role_id VARCHAR(36) PRIMARY KEY,
    server_id VARCHAR(32) NOT NULL,
    max_cleared_floor INT NOT NULL,
    max_cleared_at_seconds BIGINT NOT NULL,
    current_round_id BIGINT NOT NULL,
    start_floor INT NOT NULL,
    current_floor INT NOT NULL,
    revision BIGINT NOT NULL,
    win_times INT NOT NULL,
    team_locked BOOLEAN NOT NULL,
    team_json LONGTEXT NOT NULL,
    bosses_json LONGTEXT NOT NULL,
    grids_json TEXT NOT NULL,
    misses_json TEXT NOT NULL,
    buffs_json TEXT NOT NULL,
    shop_json LONGTEXT NOT NULL,
    claimed_json TEXT NOT NULL,
    earnings_json TEXT NOT NULL,
    CONSTRAINT fk_shelter_role FOREIGN KEY (server_id, role_id) REFERENCES game_role(server_id, id),
    CONSTRAINT fk_shelter_server FOREIGN KEY (server_id) REFERENCES game_shelter_round(server_id),
    CONSTRAINT ck_shelter_best CHECK (
        CASE WHEN max_cleared_floor = 0 AND max_cleared_at_seconds = 0 THEN 1
             WHEN max_cleared_floor BETWEEN 1 AND 200 AND max_cleared_at_seconds > 0 THEN 1 ELSE 0 END = 1),
    CONSTRAINT ck_shelter_floor CHECK (
        CASE WHEN start_floor BETWEEN 1 AND 200 AND current_floor BETWEEN start_floor AND 200
             AND current_round_id > 0 AND revision > 0 AND win_times BETWEEN 0 AND 1000 THEN 1 ELSE 0 END = 1)
);
CREATE INDEX ix_shelter_rank ON game_shelter_progress
    (server_id, max_cleared_floor DESC, max_cleared_at_seconds, role_id);

CREATE TABLE game_shelter_inventory (
    role_id VARCHAR(36) NOT NULL,
    item_id INT NOT NULL,
    quantity BIGINT NOT NULL,
    used_round_id BIGINT NOT NULL,
    used_in_round INT NOT NULL,
    PRIMARY KEY (role_id, item_id),
    CONSTRAINT fk_shelter_inventory FOREIGN KEY (role_id) REFERENCES game_shelter_progress(role_id),
    CONSTRAINT ck_shelter_stock CHECK (
        CASE WHEN item_id BETWEEN 901601 AND 901604 AND quantity BETWEEN 0 AND 9007199254740991
             AND used_round_id > 0 AND used_in_round >= 0 THEN 1 ELSE 0 END = 1),
    CONSTRAINT ck_shelter_dose CHECK (
        CASE WHEN item_id BETWEEN 901602 AND 901603 THEN CASE WHEN used_in_round <= 5 THEN 1 ELSE 0 END
             ELSE 1 END = 1)
);

-- 命令与冻结回执均留到换轮后，原战报以 Protobuf 二进制单独保存。
CREATE TABLE game_shelter_receipt (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    receipt_id VARCHAR(36) NOT NULL UNIQUE,
    operation VARCHAR(24) NOT NULL,
    command_hash CHAR(64) NOT NULL,
    payload_json LONGTEXT NOT NULL,
    payload_hash CHAR(64) NOT NULL,
    report_bytes MEDIUMBLOB,
    created_at_seconds BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_shelter_receipt FOREIGN KEY (role_id) REFERENCES game_shelter_progress(role_id),
    CONSTRAINT ck_shelter_receipt_time CHECK (created_at_seconds > 0)
);
