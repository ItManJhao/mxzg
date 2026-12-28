-- 角色首次开放圣龙时建行。四槽保持物理位置，解锁数由等级表唯一决定。
CREATE TABLE game_dragon (
    role_id VARCHAR(36) PRIMARY KEY,
    level_index INT NOT NULL DEFAULT 1,
    room_level INT NOT NULL DEFAULT 1,
    relic_1 INT NOT NULL DEFAULT 0,
    relic_2 INT NOT NULL DEFAULT 0,
    relic_3 INT NOT NULL DEFAULT 0,
    relic_4 INT NOT NULL DEFAULT 0,
    pity_1 INT NOT NULL DEFAULT 0,
    pity_2 INT NOT NULL DEFAULT 0,
    pity_3 INT NOT NULL DEFAULT 0,
    shop_day BIGINT NOT NULL DEFAULT 0,
    shop_count INT NOT NULL DEFAULT 0,
    CONSTRAINT fk_dragon_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_dragon_levels CHECK (level_index BETWEEN 1 AND 217 AND room_level BETWEEN 1 AND 6),
    CONSTRAINT ck_dragon_shop CHECK (shop_day >= 0 AND shop_count BETWEEN 0 AND 12),
    CONSTRAINT ck_dragon_pity CHECK (pity_1 BETWEEN 0 AND 129 AND pity_2 BETWEEN 0 AND 39 AND pity_3 BETWEEN 0 AND 9),
    CONSTRAINT ck_dragon_relic_1 CHECK (CASE WHEN relic_1=0 THEN 1
        WHEN level_index >= 1 AND relic_1 BETWEEN 2011001 AND 2015015 AND MOD(relic_1,1000) BETWEEN 1 AND 15 THEN 1 ELSE 0 END = 1),
    CONSTRAINT ck_dragon_relic_2 CHECK (CASE WHEN relic_2=0 THEN 1
        WHEN level_index >= 11 AND relic_2 BETWEEN 2011001 AND 2015015 AND MOD(relic_2,1000) BETWEEN 1 AND 15 THEN 1 ELSE 0 END = 1),
    CONSTRAINT ck_dragon_relic_3 CHECK (CASE WHEN relic_3=0 THEN 1
        WHEN level_index >= 32 AND relic_3 BETWEEN 2011001 AND 2015015 AND MOD(relic_3,1000) BETWEEN 1 AND 15 THEN 1 ELSE 0 END = 1),
    CONSTRAINT ck_dragon_relic_4 CHECK (CASE WHEN relic_4=0 THEN 1
        WHEN level_index >= 63 AND relic_4 BETWEEN 2011001 AND 2015015 AND MOD(relic_4,1000) BETWEEN 1 AND 15 THEN 1 ELSE 0 END = 1),
    CONSTRAINT ck_dragon_kinds CHECK (
        CASE WHEN relic_2=0 THEN 1 WHEN MOD(relic_2,1000) <> MOD(relic_1,1000) THEN 1 ELSE 0 END = 1 AND
        CASE WHEN relic_3=0 THEN 1 WHEN MOD(relic_3,1000) <> MOD(relic_1,1000)
            AND MOD(relic_3,1000) <> MOD(relic_2,1000) THEN 1 ELSE 0 END = 1 AND
        CASE WHEN relic_4=0 THEN 1 WHEN MOD(relic_4,1000) <> MOD(relic_1,1000)
            AND MOD(relic_4,1000) <> MOD(relic_2,1000) AND MOD(relic_4,1000) <> MOD(relic_3,1000) THEN 1 ELSE 0 END = 1)
);

-- 只存活动槽。结转点数包含已使用的加速包，计时按服务器秒值惰性推算。
CREATE TABLE game_dragon_identify (
    role_id VARCHAR(36) NOT NULL,
    slot_no INT NOT NULL,
    remains_id INT NOT NULL,
    started_at_seconds BIGINT NOT NULL,
    speed_points INT NOT NULL,
    PRIMARY KEY (role_id, slot_no),
    CONSTRAINT fk_dragon_identify FOREIGN KEY (role_id) REFERENCES game_dragon(role_id) ON DELETE CASCADE,
    CONSTRAINT ck_dragon_identify CHECK (slot_no BETWEEN 1 AND 2 AND remains_id BETWEEN 902021 AND 902023
        AND started_at_seconds >= 0 AND speed_points BETWEEN 0 AND 2400000)
);

CREATE TABLE game_dragon_collection (
    role_id VARCHAR(36) NOT NULL,
    relic_id INT NOT NULL,
    PRIMARY KEY (role_id, relic_id),
    CONSTRAINT fk_dragon_collection FOREIGN KEY (role_id) REFERENCES game_dragon(role_id) ON DELETE CASCADE,
    CONSTRAINT ck_dragon_collection CHECK (relic_id BETWEEN 2011001 AND 2015015 AND MOD(relic_id,1000) BETWEEN 1 AND 15)
);

-- 所有写操作共享请求键，指纹包含操作名及规范化实参，不依赖之后的日期或资格重放。
CREATE TABLE game_dragon_request (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    request_fingerprint CHAR(64) NOT NULL,
    receipt_json TEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_dragon_request FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);

-- 鉴定特权使用现有现金预占和周期持有记录。钻购白名单与旧神装周期约束保持不变。
ALTER TABLE game_privilege_shop_slot DROP CONSTRAINT ck_privilege_slot_gift;
ALTER TABLE game_privilege_shop_slot DROP CONSTRAINT ck_privilege_slot_reference;
ALTER TABLE game_privilege_shop_slot ADD CONSTRAINT ck_privilege_slot_gift CHECK (CASE
    WHEN gift_id = 100200 THEN 1 WHEN gift_id = 100900 THEN 1 WHEN gift_id = 100210 THEN 1
    WHEN gift_id = 100610 THEN 1 WHEN gift_id = 100700 THEN 1 WHEN gift_id = 100800 THEN 1 ELSE 0 END = 1);
ALTER TABLE game_privilege_shop_slot ADD CONSTRAINT ck_privilege_slot_reference CHECK (
    (gift_record_id IS NOT NULL OR pending_order_id IS NOT NULL)
    AND (CASE WHEN pending_order_id IS NULL THEN 1 WHEN gift_id = 100200 THEN 1 WHEN gift_id = 100900 THEN 1
        WHEN gift_id = 100210 THEN 1 WHEN gift_id = 100610 THEN 1 ELSE 0 END = 1)
);
