-- 羁绊幻化仅持久化穿戴、激活和已领奖事实。未建档按未穿戴读取，老号任务从原业务记录派生。
CREATE TABLE game_goddess_fashion (
    role_id VARCHAR(36) PRIMARY KEY,
    equipped_type INT NOT NULL DEFAULT 0,
    CONSTRAINT fk_goddess_fashion_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_goddess_fashion_equip CHECK (CASE WHEN equipped_type BETWEEN 0 AND 3 THEN 1 ELSE 0 END = 1)
);

CREATE TABLE game_goddess_fashion_unlock (
    role_id VARCHAR(36) NOT NULL,
    fashion_type INT NOT NULL,
    PRIMARY KEY (role_id, fashion_type),
    CONSTRAINT fk_goddess_fashion_unlock_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_goddess_fashion_unlock CHECK (CASE WHEN fashion_type BETWEEN 1 AND 3 THEN 1 ELSE 0 END = 1)
);

CREATE TABLE game_goddess_fashion_task (
    role_id VARCHAR(36) NOT NULL,
    task_id INT NOT NULL,
    PRIMARY KEY (role_id, task_id),
    CONSTRAINT fk_goddess_fashion_task_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_goddess_fashion_task CHECK (CASE WHEN task_id IN (100100,100200,100300,100400) THEN 1 ELSE 0 END = 1)
);

-- 四种操作共用请求号域，重试核对参数指纹和冻结回执原文。
CREATE TABLE game_goddess_fashion_request (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    request_fingerprint CHAR(64) NOT NULL,
    receipt_json TEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_goddess_fashion_request_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);
