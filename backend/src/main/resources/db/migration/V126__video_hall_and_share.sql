-- 录像馆每服串行维护榜头和引用。战报与原玩法私有历史分别授权，引用均通过外键保护。
CREATE TABLE game_video_lock (
    server_id VARCHAR(32) PRIMARY KEY
);

CREATE TABLE game_video_replay (
    replay_id VARCHAR(36) PRIMARY KEY,
    server_id VARCHAR(32) NOT NULL,
    video_type INT NOT NULL,
    scenario VARCHAR(128) NOT NULL,
    attacker_id VARCHAR(36) NOT NULL,
    defender_id VARCHAR(36) NOT NULL,
    attacker_json TEXT NOT NULL,
    defender_json TEXT NOT NULL,
    won BOOLEAN NOT NULL,
    replay_bytes MEDIUMBLOB NOT NULL,
    replay_hash CHAR(64) NOT NULL,
    created_at_seconds BIGINT NOT NULL,
    CONSTRAINT fk_video_replay_server FOREIGN KEY (server_id) REFERENCES game_video_lock(server_id),
    CONSTRAINT ck_video_replay_type CHECK (CASE WHEN video_type BETWEEN 1 AND 5 THEN 1 ELSE 0 END = 1),
    UNIQUE (server_id, video_type, replay_id)
);

-- 同秒以入列顺序排序。对外只发随机 entry_id，避免把战报主键当作读取凭据。
CREATE TABLE game_video_hall (
    seq_no BIGINT AUTO_INCREMENT PRIMARY KEY,
    entry_id VARCHAR(36) NOT NULL UNIQUE,
    server_id VARCHAR(32) NOT NULL,
    video_type INT NOT NULL,
    replay_id VARCHAR(36) NOT NULL UNIQUE,
    created_at_seconds BIGINT NOT NULL,
    CONSTRAINT fk_video_hall_source FOREIGN KEY (server_id, video_type, replay_id)
        REFERENCES game_video_replay(server_id, video_type, replay_id)
);
CREATE INDEX ix_video_hall_tail ON game_video_hall(server_id, video_type, seq_no);

CREATE TABLE game_video_role_entry (
    seq_no BIGINT AUTO_INCREMENT PRIMARY KEY,
    entry_id VARCHAR(36) NOT NULL UNIQUE,
    role_id VARCHAR(36) NOT NULL,
    kind INT NOT NULL,
    replay_id VARCHAR(36) NOT NULL,
    created_at_seconds BIGINT NOT NULL,
    UNIQUE (role_id, kind, replay_id),
    CONSTRAINT fk_video_entry_role FOREIGN KEY (role_id) REFERENCES game_role(id),
    CONSTRAINT fk_video_entry_source FOREIGN KEY (replay_id) REFERENCES game_video_replay(replay_id),
    CONSTRAINT ck_video_entry_kind CHECK (CASE WHEN kind IN (1, 2) THEN 1 ELSE 0 END = 1)
);
CREATE INDEX ix_video_entry_tail ON game_video_role_entry(role_id, kind, seq_no);
CREATE INDEX ix_video_entry_source ON game_video_role_entry(replay_id);

-- 一条消息至多一份卡片。历史裁尾同时释放战报引用或英雄镜像，不影响旧消息与公告。
CREATE TABLE game_chat_share (
    share_id VARCHAR(36) PRIMARY KEY,
    share_type VARCHAR(8) NOT NULL,
    server_id VARCHAR(32) NOT NULL,
    channel INT NOT NULL,
    scope_id VARCHAR(73) NOT NULL,
    sender_role_id VARCHAR(36) NOT NULL,
    chat_message_id BIGINT NOT NULL UNIQUE,
    replay_id VARCHAR(36),
    summary_json TEXT NOT NULL,
    hero_snapshot_json LONGTEXT,
    created_at_seconds BIGINT NOT NULL,
    CONSTRAINT fk_chat_share_message FOREIGN KEY (chat_message_id) REFERENCES game_chat_message(id) ON DELETE CASCADE,
    CONSTRAINT fk_chat_share_role FOREIGN KEY (sender_role_id) REFERENCES game_role(id),
    CONSTRAINT fk_chat_share_video FOREIGN KEY (replay_id) REFERENCES game_video_replay(replay_id),
    CONSTRAINT ck_chat_share_scope CHECK (CASE WHEN (channel = 2 AND scope_id = server_id)
        OR (channel = 3 AND scope_id <> '') THEN 1 ELSE 0 END = 1),
    CONSTRAINT ck_chat_share_content CHECK (CASE
        WHEN share_type = 'VIDEO' AND replay_id IS NOT NULL AND hero_snapshot_json IS NULL THEN 1
        WHEN share_type = 'HERO' AND replay_id IS NULL AND hero_snapshot_json IS NOT NULL THEN 1
        ELSE 0 END = 1)
);
CREATE INDEX ix_chat_share_video ON game_chat_share(replay_id);

-- 回执独立于短期列表与聊天历史，裁尾后重试仍返回第一次的结果，冷却也不随裁尾消失。
CREATE TABLE game_video_share_receipt (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    action VARCHAR(24) NOT NULL,
    chat_message_id BIGINT UNIQUE,
    channel INT,
    scope_id VARCHAR(73),
    request_hash CHAR(64) NOT NULL,
    receipt_json TEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    created_at_seconds BIGINT NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_video_receipt_role FOREIGN KEY (role_id) REFERENCES game_role(id)
);
CREATE INDEX ix_video_share_cooldown ON game_video_share_receipt(role_id, action, created_at_seconds);
