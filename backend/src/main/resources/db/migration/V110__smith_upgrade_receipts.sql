-- 保留精灵实例的未穿戴及能力约束，只开放已核实的六阶模板。
ALTER TABLE game_spirit DROP CONSTRAINT ck_spirit_instance_item;
ALTER TABLE game_spirit ADD CONSTRAINT ck_spirit_instance_item CHECK (item_id BETWEEN 2000001 AND 2000006);

-- 共用角色请求编号空间，原指纹及原成交回执随扣料与产物一起提交。
CREATE TABLE game_smith_upgrade_request (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    operation VARCHAR(24) NOT NULL,
    request_fingerprint CHAR(64) NOT NULL,
    asset_revision BIGINT NOT NULL CHECK (asset_revision >= 0),
    receipt_json TEXT NOT NULL,
    PRIMARY KEY (role_id,request_id),
    CONSTRAINT fk_smith_upgrade_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_smith_upgrade_operation CHECK (operation IN ('SPIRIT_COMBINE','GOD_EQUIP_UPGRADE'))
);
