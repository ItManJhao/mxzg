-- 原区分榜的固定锁行。升星事务先锁角色，再依次争取元素榜、全系榜。
CREATE TABLE game_hero_palace_board (
    origin_server_id VARCHAR(32) NOT NULL,
    palace_type INT NOT NULL,
    PRIMARY KEY (origin_server_id, palace_type),
    CONSTRAINT ck_palace_board_type CHECK (palace_type BETWEEN 1 AND 6)
);

-- 仅新达成事件写入，不从无时间戳的旧升星回执推测名次。
CREATE TABLE game_hero_palace_rank (
    origin_server_id VARCHAR(32) NOT NULL,
    palace_type INT NOT NULL,
    rank_no INT NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    PRIMARY KEY (origin_server_id, palace_type, rank_no),
    UNIQUE (origin_server_id, palace_type, role_id),
    CONSTRAINT fk_palace_rank_board FOREIGN KEY (origin_server_id, palace_type)
        REFERENCES game_hero_palace_board(origin_server_id, palace_type),
    CONSTRAINT fk_palace_rank_owner FOREIGN KEY (origin_server_id, role_id) REFERENCES game_role(server_id, id),
    CONSTRAINT ck_palace_rank_type CHECK (palace_type BETWEEN 1 AND 6),
    CONSTRAINT ck_palace_rank_no CHECK (rank_no BETWEEN 1 AND 3)
);

CREATE TABLE game_hero_palace_claim (
    role_id VARCHAR(36) NOT NULL,
    palace_type INT NOT NULL,
    origin_server_id VARCHAR(32) NOT NULL,
    PRIMARY KEY (role_id, palace_type),
    CONSTRAINT fk_palace_claim_rank FOREIGN KEY (origin_server_id, palace_type, role_id)
        REFERENCES game_hero_palace_rank(origin_server_id, palace_type, role_id)
);

-- 不把被浏览原区计入唯一键。合服后同榜仍然每天只能膜拜一次。
CREATE TABLE game_hero_palace_worship (
    role_id VARCHAR(36) NOT NULL,
    worship_date DATE NOT NULL,
    palace_type INT NOT NULL,
    PRIMARY KEY (role_id, worship_date, palace_type),
    CONSTRAINT fk_palace_worship_role FOREIGN KEY (role_id) REFERENCES game_role(id),
    CONSTRAINT ck_palace_worship_type CHECK (palace_type BETWEEN 1 AND 6)
);

CREATE TABLE game_hero_palace_receipt (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    receipt_id VARCHAR(36) NOT NULL UNIQUE,
    operation VARCHAR(12) NOT NULL,
    origin_server_id VARCHAR(32) NOT NULL,
    palace_type INT NOT NULL,
    asset_revision BIGINT NOT NULL,
    payload_json TEXT NOT NULL,
    payload_hash CHAR(64) NOT NULL,
    created_at_seconds BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_palace_receipt_role FOREIGN KEY (role_id) REFERENCES game_role(id),
    CONSTRAINT ck_palace_receipt_type CHECK (palace_type BETWEEN 1 AND 6),
    CONSTRAINT ck_palace_receipt_action CHECK (
        CASE operation WHEN 'CLAIM' THEN 1 WHEN 'WORSHIP' THEN 1 ELSE 0 END = 1),
    CONSTRAINT ck_palace_receipt_revision CHECK (asset_revision > 0)
);
