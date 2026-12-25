-- 觉醒随英雄实例删除，组合只保存一种顺序。重试回执归角色，独立于英雄生命周期。
CREATE TABLE game_hero_awaken (
    hero_id VARCHAR(36) PRIMARY KEY,
    role_id VARCHAR(36) NOT NULL,
    base_index INT NOT NULL,
    special_index_1 INT NOT NULL,
    special_index_2 INT NOT NULL,
    updated_at BIGINT NOT NULL,
    CONSTRAINT fk_awaken_hero FOREIGN KEY (hero_id) REFERENCES game_hero(id) ON DELETE CASCADE,
    CONSTRAINT fk_awaken_role FOREIGN KEY (role_id) REFERENCES game_role(id),
    CONSTRAINT fk_awaken_owner FOREIGN KEY (role_id, hero_id) REFERENCES game_hero(role_id, id) ON DELETE CASCADE,
    CONSTRAINT ck_awaken_indices CHECK (base_index BETWEEN 0 AND 3
        AND special_index_1 BETWEEN 0 AND 9 AND special_index_2 BETWEEN 0 AND 9
        AND special_index_1 < special_index_2)
);

CREATE TABLE game_hero_awaken_request (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    hero_id VARCHAR(36) NOT NULL,
    request_fingerprint CHAR(64) NOT NULL,
    receipt_json TEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_awaken_request_role FOREIGN KEY (role_id) REFERENCES game_role(id)
);
