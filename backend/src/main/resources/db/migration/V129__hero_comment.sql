-- 评论按服和英雄模板分池。写入先取角色锁，再锁池，池内序号永不复用。
CREATE TABLE game_hero_comment_pool (
    server_id VARCHAR(32) NOT NULL,
    template_id INT NOT NULL,
    like_count BIGINT NOT NULL DEFAULT 0,
    next_seq BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (server_id, template_id)
);

-- 作者资料在发表时冻结。人工删除和满池淘汰都留痕，不回退已发次数。
CREATE TABLE game_hero_comment_entry (
    server_id VARCHAR(32) NOT NULL,
    template_id INT NOT NULL,
    comment_id VARCHAR(32) NOT NULL,
    author_role_id VARCHAR(36) NOT NULL,
    author_name VARCHAR(64) NOT NULL,
    author_avatar INT NOT NULL,
    author_level INT NOT NULL,
    content VARCHAR(100) NOT NULL,
    likes INT NOT NULL DEFAULT 0,
    dislikes INT NOT NULL DEFAULT 0,
    created_at BIGINT NOT NULL,
    deleted_at BIGINT,
    deleted_by VARCHAR(64),
    delete_reason VARCHAR(255),
    PRIMARY KEY (server_id, template_id, comment_id),
    CONSTRAINT fk_hero_comment_pool FOREIGN KEY (server_id, template_id)
        REFERENCES game_hero_comment_pool(server_id, template_id),
    CONSTRAINT fk_hero_comment_author FOREIGN KEY (author_role_id) REFERENCES game_role(id)
);
CREATE INDEX ix_hero_comment_visible ON game_hero_comment_entry
    (server_id, template_id, deleted_at, created_at, comment_id);

CREATE TABLE game_hero_comment_role_like (
    role_id VARCHAR(36) NOT NULL,
    template_id INT NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (role_id, template_id),
    CONSTRAINT fk_hero_comment_liker FOREIGN KEY (role_id) REFERENCES game_role(id)
);

CREATE TABLE game_hero_comment_role_vote (
    role_id VARCHAR(36) NOT NULL,
    server_id VARCHAR(32) NOT NULL,
    template_id INT NOT NULL,
    comment_id VARCHAR(32) NOT NULL,
    vote SMALLINT NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (role_id, server_id, template_id, comment_id),
    CONSTRAINT ck_hero_comment_vote CHECK (vote IN (1, 2)),
    CONSTRAINT fk_hero_comment_voter FOREIGN KEY (role_id) REFERENCES game_role(id),
    CONSTRAINT fk_hero_comment_vote_target FOREIGN KEY (server_id, template_id, comment_id)
        REFERENCES game_hero_comment_entry(server_id, template_id, comment_id)
);

CREATE TABLE game_hero_comment_role_quota (
    role_id VARCHAR(36) NOT NULL,
    template_id INT NOT NULL,
    post_count INT NOT NULL DEFAULT 0,
    last_post_ms BIGINT NOT NULL,
    PRIMARY KEY (role_id, template_id),
    CONSTRAINT fk_hero_comment_poster FOREIGN KEY (role_id) REFERENCES game_role(id)
);

-- 发评回执含完整 100 条多语言评论及作者快照，避免普通 TEXT 的字节上限。
CREATE TABLE game_hero_comment_request (
    role_id VARCHAR(36) NOT NULL,
    action VARCHAR(16) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    request_fingerprint CHAR(64) NOT NULL,
    receipt_json LONGTEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    PRIMARY KEY (role_id, action, request_id),
    CONSTRAINT fk_hero_comment_request FOREIGN KEY (role_id) REFERENCES game_role(id)
);
