-- 两域保存永久进度与达成快照。仅共享扫荡次数按上海日期重置。
CREATE TABLE game_hades_role (
    role_id VARCHAR(36) NOT NULL PRIMARY KEY,
    domain1_floor INT NOT NULL DEFAULT 0,
    domain1_reached_at BIGINT NOT NULL DEFAULT 0,
    domain1_power BIGINT NOT NULL DEFAULT 0,
    domain2_floor INT NOT NULL DEFAULT 0,
    domain2_reached_at BIGINT NOT NULL DEFAULT 0,
    domain2_power BIGINT NOT NULL DEFAULT 0,
    sweep_count INT NOT NULL DEFAULT 0,
    reset_day DATE NOT NULL,
    CONSTRAINT fk_hades_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_hades_domain1 CHECK (CASE WHEN domain1_floor BETWEEN 0 AND 12
        AND domain1_reached_at >= 0 AND domain1_power >= 0 THEN 1 ELSE 0 END = 1),
    CONSTRAINT ck_hades_domain2 CHECK (CASE WHEN domain2_floor BETWEEN 0 AND 12
        AND domain2_reached_at >= 0 AND domain2_power >= 0 THEN 1 ELSE 0 END = 1),
    CONSTRAINT ck_hades_sweeps CHECK (CASE WHEN sweep_count BETWEEN 0 AND 6 THEN 1 ELSE 0 END = 1)
);
CREATE INDEX idx_hades_rank1 ON game_hades_role(domain1_floor DESC, domain1_reached_at, domain1_power DESC, role_id);
CREATE INDEX idx_hades_rank2 ON game_hades_role(domain2_floor DESC, domain2_reached_at, domain2_power DESC, role_id);

-- 挑战失败仍冻结战报，扫荡没有战报。
CREATE TABLE game_hades_request (
    role_id VARCHAR(36) NOT NULL,
    action VARCHAR(16) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    request_fingerprint CHAR(64) NOT NULL,
    asset_revision BIGINT NOT NULL,
    receipt_json TEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    report_bytes MEDIUMBLOB,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (role_id, action, request_id),
    CONSTRAINT fk_hades_request FOREIGN KEY (role_id) REFERENCES game_hades_role(role_id) ON DELETE CASCADE,
    CONSTRAINT ck_hades_receipt CHECK (CASE WHEN action='CHALLENGE' AND report_bytes IS NOT NULL THEN 1
        WHEN action='SWEEP' AND report_bytes IS NULL THEN 1 ELSE 0 END = 1)
);
