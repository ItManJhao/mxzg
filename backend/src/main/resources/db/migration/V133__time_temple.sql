-- 时光神殿回执随角色保留。材料已消耗、源英雄后续被培养或删除时仍可重放。
CREATE TABLE game_time_temple_request (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    request_fingerprint CHAR(64) NOT NULL,
    receipt_json TEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_time_temple_request_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);
