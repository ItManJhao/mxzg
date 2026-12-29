-- 角色首次操作才建立魔方，未建档等价于免费一槽。供奉榜与生效等级由真实名册派生。
CREATE TABLE game_magic_cube (
    role_id VARCHAR(36) NOT NULL,
    open_slots INT NOT NULL DEFAULT 1,
    PRIMARY KEY (role_id),
    CONSTRAINT fk_magic_cube_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_magic_cube_open_slots CHECK (open_slots BETWEEN 1 AND 30)
);

-- 空槽允许同时有多条 NULL，非空英雄只能占据同角色的一格。时间戳使用秒。
CREATE TABLE game_magic_cube_slot (
    role_id VARCHAR(36) NOT NULL,
    slot_index INT NOT NULL,
    hero_id VARCHAR(36),
    cooldown_until_seconds BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (role_id, slot_index),
    CONSTRAINT uq_magic_cube_slot_hero UNIQUE (role_id, hero_id),
    CONSTRAINT fk_magic_cube_slot_owner FOREIGN KEY (role_id) REFERENCES game_magic_cube(role_id) ON DELETE CASCADE,
    CONSTRAINT ck_magic_cube_slot_index CHECK (slot_index BETWEEN 1 AND 30),
    CONSTRAINT ck_magic_cube_slot_cooldown CHECK (cooldown_until_seconds >= 0
        AND CASE WHEN hero_id IS NULL THEN 1 WHEN cooldown_until_seconds = 0 THEN 1 ELSE 0 END = 1)
);

-- 四个写操作共用请求号域，回执冻结当时榜单、冷却和资产版本。
CREATE TABLE game_magic_cube_request (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    request_fingerprint CHAR(64) NOT NULL,
    receipt_json TEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_magic_cube_request_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);
