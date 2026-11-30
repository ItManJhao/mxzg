-- 羁绊女神按角色共享培养进度。女神持有由当前女神 VIP 档位推导。
CREATE TABLE game_goddess_training (
    role_id VARCHAR(36) NOT NULL PRIMARY KEY,
    version BIGINT NOT NULL,
    goddess_level INT NOT NULL,
    goddess_experience INT NOT NULL,
    skill_level INT NOT NULL,
    break_level INT NOT NULL,
    refine_level INT NOT NULL,
    CONSTRAINT fk_goddess_training_role FOREIGN KEY (role_id) REFERENCES game_role(id)
);

-- 成功请求与钱包、库存及上述进度同事务提交。
CREATE TABLE game_goddess_training_receipt (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    goddess_type INT NOT NULL,
    action_type VARCHAR(12) NOT NULL,
    previous_version BIGINT NOT NULL,
    asset_revision BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_goddess_training_receipt_role FOREIGN KEY (role_id) REFERENCES game_role(id)
);
