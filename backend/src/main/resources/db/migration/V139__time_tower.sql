-- 上海周一是赛季键。关季锁与挑战落账共享同一行，冻结之后不允许再追加旧周成绩。
CREATE TABLE game_time_tower_season (
    server_id VARCHAR(32) NOT NULL,
    season_week DATE NOT NULL,
    settled_at BIGINT,
    PRIMARY KEY (server_id, season_week),
    CONSTRAINT fk_time_tower_server FOREIGN KEY (server_id) REFERENCES game_server(id),
    CONSTRAINT ck_time_tower_settled CHECK (CASE WHEN settled_at IS NULL THEN 1
        WHEN settled_at > 0 THEN 1 ELSE 0 END = 1)
);
CREATE INDEX ix_time_tower_due ON game_time_tower_season(server_id, settled_at, season_week);

-- 层数、到达时间、战力、评分永久保留。失败次数仅属 fail_day，周通关数仅属 season_week。
CREATE TABLE game_time_tower_role (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    current_layer INT NOT NULL DEFAULT 0,
    max_layer INT NOT NULL DEFAULT 0,
    reached_at BIGINT NOT NULL DEFAULT 0,
    best_power BIGINT NOT NULL DEFAULT 0,
    fail_count INT NOT NULL DEFAULT 0,
    fail_day DATE NOT NULL,
    season_week DATE NOT NULL,
    week_pass INT NOT NULL DEFAULT 0,
    marks_json TEXT NOT NULL,
    last_win_login_at BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (server_id, role_id),
    CONSTRAINT fk_time_tower_role FOREIGN KEY (server_id, role_id)
        REFERENCES game_role(server_id, id) ON DELETE CASCADE,
    CONSTRAINT ck_time_tower_progress CHECK (CASE WHEN current_layer BETWEEN 0 AND max_layer
        AND max_layer <= 1000 AND reached_at >= 0 AND best_power >= 0 AND last_win_login_at >= 0
        AND fail_count BETWEEN 0 AND 3 AND week_pass BETWEEN 0 AND current_layer THEN 1 ELSE 0 END = 1)
);
CREATE INDEX ix_time_tower_rank ON game_time_tower_role(server_id, current_layer DESC, reached_at, best_power DESC, role_id);

-- 跨周重放原单，同时校验回执与原始二进制战报。
CREATE TABLE game_time_tower_request (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    request_fingerprint CHAR(64) NOT NULL,
    asset_revision BIGINT NOT NULL,
    receipt_json TEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    report_bytes MEDIUMBLOB NOT NULL,
    report_hash CHAR(64) NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_time_tower_request FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);

-- 冻结仅依赖赛季，无反向角色锁。一人每周至多一封，排名奖和参与奖互斥。
CREATE TABLE game_time_tower_prize (
    server_id VARCHAR(32) NOT NULL,
    season_week DATE NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    prize_kind VARCHAR(16) NOT NULL,
    rank_value INT NOT NULL,
    title VARCHAR(96) NOT NULL,
    body VARCHAR(512) NOT NULL,
    awards_json TEXT NOT NULL,
    awards_hash CHAR(64) NOT NULL,
    mail_id VARCHAR(36),
    retry_at BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (server_id, season_week, role_id),
    CONSTRAINT fk_time_tower_prize FOREIGN KEY (server_id, season_week)
        REFERENCES game_time_tower_season(server_id, season_week),
    CONSTRAINT ck_time_tower_prize CHECK (CASE
        WHEN prize_kind = 'RANK' AND rank_value BETWEEN 1 AND 1000 AND retry_at >= 0 THEN 1
        WHEN prize_kind = 'JOIN' AND rank_value > 1000 AND retry_at >= 0 THEN 1 ELSE 0 END = 1)
);
CREATE INDEX ix_time_tower_retry ON game_time_tower_prize(mail_id, retry_at, season_week);
