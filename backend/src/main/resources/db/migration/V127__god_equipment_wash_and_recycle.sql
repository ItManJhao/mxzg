-- 神装持有一份可替换的洗炼候选。生效词条仍由原表提供，既有装备初始无锁、无候选。
ALTER TABLE game_god_equipment ADD COLUMN wash_num INT NOT NULL DEFAULT 0;
ALTER TABLE game_god_equipment ADD COLUMN candidate_revision INT NOT NULL DEFAULT 0;
ALTER TABLE game_god_equipment_modifier ADD COLUMN locked BOOLEAN NOT NULL DEFAULT FALSE;

-- 以实例为生命周期边界，回收和铁匠铺升星删除旧件时自动清候选。
CREATE TABLE game_god_equipment_wash_candidate (
    instance_id VARCHAR(36) NOT NULL,
    position INT NOT NULL,
    modifier_type INT NOT NULL,
    modifier_level INT NOT NULL,
    locked BOOLEAN NOT NULL,
    PRIMARY KEY (instance_id, position),
    CONSTRAINT fk_god_equipment_candidate FOREIGN KEY (instance_id)
        REFERENCES game_god_equipment(id) ON DELETE CASCADE
);

-- 回执与角色关联，不随装备回收失效。保留首次请求指纹和原始结果以供断线重放。
CREATE TABLE game_god_equipment_improve_request (
    role_id VARCHAR(36) NOT NULL,
    action VARCHAR(16) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    request_fingerprint CHAR(64) NOT NULL,
    asset_revision BIGINT NOT NULL,
    receipt_json TEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    PRIMARY KEY (role_id, action, request_id),
    CONSTRAINT fk_god_equipment_improve_role FOREIGN KEY (role_id) REFERENCES game_role(id)
);
