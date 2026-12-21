-- 星盘进度归属角色。峰值含持久主阵助战位，重置只清空已点节点。
CREATE TABLE game_hero_astrolabe (
    role_id VARCHAR(36) PRIMARY KEY,
    max_star INT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT fk_astrolabe_role FOREIGN KEY (role_id) REFERENCES game_role(id),
    CONSTRAINT ck_astrolabe_star CHECK (max_star >= 0)
);

CREATE TABLE game_hero_astrolabe_element (
    role_id VARCHAR(36) NOT NULL,
    element INT NOT NULL,
    PRIMARY KEY (role_id, element),
    CONSTRAINT fk_astrolabe_element FOREIGN KEY (role_id) REFERENCES game_hero_astrolabe(role_id),
    CONSTRAINT ck_astrolabe_element CHECK (element BETWEEN 1 AND 5)
);

CREATE TABLE game_hero_astrolabe_node (
    role_id VARCHAR(36) NOT NULL,
    node_index INT NOT NULL,
    skill_id INT NOT NULL,
    PRIMARY KEY (role_id, node_index),
    CONSTRAINT fk_astrolabe_node FOREIGN KEY (role_id) REFERENCES game_hero_astrolabe(role_id),
    CONSTRAINT ck_astrolabe_node CHECK (node_index BETWEEN 1 AND 30),
    CONSTRAINT ck_astrolabe_skill CHECK (skill_id BETWEEN 0 AND 15)
);

CREATE TABLE game_hero_astrolabe_receipt (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    receipt_id VARCHAR(36) NOT NULL UNIQUE,
    operation VARCHAR(16) NOT NULL,
    drawn_element INT NOT NULL,
    node_index INT NOT NULL,
    skill_id INT NOT NULL,
    asset_revision BIGINT NOT NULL,
    payload_json TEXT NOT NULL,
    payload_hash CHAR(64) NOT NULL,
    created_at_seconds BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_astrolabe_receipt FOREIGN KEY (role_id) REFERENCES game_hero_astrolabe(role_id),
    CONSTRAINT ck_astrolabe_revision CHECK (asset_revision > 0),
    CONSTRAINT ck_astrolabe_operation CHECK (
        CASE operation WHEN 'DRAW_ELEMENT' THEN 1 WHEN 'ACTIVATE' THEN 1
            WHEN 'LIGHT' THEN 1 WHEN 'RESET' THEN 1 ELSE 0 END = 1),
    CONSTRAINT ck_astrolabe_drawn CHECK (
        drawn_element BETWEEN CASE WHEN operation='DRAW_ELEMENT' THEN 1 ELSE 0 END
                          AND CASE WHEN operation='DRAW_ELEMENT' THEN 5 ELSE 0 END),
    CONSTRAINT ck_astrolabe_target CHECK (
        node_index BETWEEN CASE WHEN operation='LIGHT' THEN 1 ELSE 0 END
                       AND CASE WHEN operation='LIGHT' THEN 30 ELSE 0 END
        AND skill_id BETWEEN 0 AND CASE WHEN operation='LIGHT' THEN 15 ELSE 0 END)
);
