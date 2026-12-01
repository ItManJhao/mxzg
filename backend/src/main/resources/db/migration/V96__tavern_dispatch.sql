-- 酒馆任务和当日刷新状态随角色持久化，结算以角色行锁串行。
CREATE TABLE game_tavern_board (
    role_id VARCHAR(36) NOT NULL PRIMARY KEY,
    reset_at BIGINT NOT NULL,
    refresh_count INT NOT NULL,
    refresh_history TEXT NOT NULL,
    daily_special_history TEXT NOT NULL,
    CONSTRAINT fk_tavern_board_role FOREIGN KEY (role_id) REFERENCES game_role(id)
);

CREATE TABLE game_tavern_dispatch (
    role_id VARCHAR(36) NOT NULL,
    task_id VARCHAR(36) NOT NULL,
    config_id INT NOT NULL,
    task_order INT NOT NULL,
    ends_at BIGINT NOT NULL,
    hero_ids TEXT NOT NULL,
    PRIMARY KEY (role_id, task_id),
    CONSTRAINT fk_tavern_dispatch_board FOREIGN KEY (role_id) REFERENCES game_tavern_board(role_id)
);

-- 成功派遣的任务星级与原回执同事务保存，契约只读实际接取的持久记录。
CREATE TABLE game_tavern_dispatch_receipt (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    operation VARCHAR(12) NOT NULL,
    task_id VARCHAR(36) NOT NULL,
    task_stars INT NOT NULL,
    arguments TEXT NOT NULL,
    settlement MEDIUMTEXT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_tavern_dispatch_receipt_board FOREIGN KEY (role_id) REFERENCES game_tavern_board(role_id)
);

CREATE INDEX ix_tavern_dispatch_receipt_stars ON game_tavern_dispatch_receipt(role_id, operation, task_stars);
