-- 世界首领按可信区服分组及活动日独立结算，行锁串行同组积分变化。
CREATE TABLE game_guild_world_boss_round (
    group_id VARCHAR(32) NOT NULL,
    start_at BIGINT NOT NULL,
    settlement_at BIGINT NOT NULL,
    boss_id INT NOT NULL CHECK (boss_id > 0),
    settled BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (group_id, start_at)
);
CREATE INDEX idx_guild_world_boss_round_due ON game_guild_world_boss_round(settled, settlement_at);

-- 世界首领阵容独立于主线及公会副本，消耗英雄由复合外键清除旧站位。
CREATE TABLE game_guild_world_boss_formation (
    role_id VARCHAR(36) PRIMARY KEY,
    version BIGINT NOT NULL CHECK (version > 0),
    formation_id INT NOT NULL CHECK (formation_id > 0),
    CONSTRAINT fk_world_boss_formation_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);
CREATE TABLE game_guild_world_boss_slot (
    role_id VARCHAR(36) NOT NULL,
    position INT NOT NULL CHECK (position BETWEEN 1 AND 8),
    hero_id VARCHAR(36) NOT NULL,
    PRIMARY KEY (role_id, position),
    UNIQUE (role_id, hero_id),
    CONSTRAINT fk_world_boss_slot_formation FOREIGN KEY (role_id)
        REFERENCES game_guild_world_boss_formation(role_id) ON DELETE CASCADE,
    CONSTRAINT fk_world_boss_slot_hero FOREIGN KEY (hero_id, role_id)
        REFERENCES game_hero(id, role_id) ON DELETE CASCADE
);
CREATE TABLE game_guild_world_boss_formation_save (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    receipt_json TEXT NOT NULL,
    receipt_hash VARCHAR(64) NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_world_boss_formation_save FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);

-- 个人次数保留到本轮结束，实际参与的名次及防守快照在离会时失效。
CREATE TABLE game_guild_world_boss_member (
    group_id VARCHAR(32) NOT NULL,
    start_at BIGINT NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    guild_id VARCHAR(36) NOT NULL,
    guild_name VARCHAR(64) NOT NULL,
    server_id VARCHAR(32) NOT NULL,
    nickname VARCHAR(64) NOT NULL,
    role_level INT NOT NULL,
    avatar_id INT NOT NULL,
    frame_id INT NOT NULL,
    power INT NOT NULL,
    points BIGINT NOT NULL CHECK (points >= 0),
    point_at BIGINT NOT NULL,
    damage BIGINT NOT NULL CHECK (damage >= 0),
    challenge_count INT NOT NULL,
    challenge_at BIGINT NOT NULL,
    plunder_count INT NOT NULL,
    plunder_at BIGINT NOT NULL,
    active BOOLEAN NOT NULL,
    has_new_record BOOLEAN NOT NULL,
    defense_json MEDIUMTEXT NULL,
    defense_hash VARCHAR(64) NULL,
    PRIMARY KEY (group_id, start_at, role_id),
    CONSTRAINT fk_world_boss_member_round FOREIGN KEY (group_id, start_at)
        REFERENCES game_guild_world_boss_round(group_id, start_at) ON DELETE CASCADE,
    CONSTRAINT fk_world_boss_member_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);
CREATE INDEX idx_world_boss_roles ON game_guild_world_boss_member(group_id, start_at, active, points, point_at);

-- 只有本次查看掠夺页时确认的角色才可成为目标。
CREATE TABLE game_guild_world_boss_opponent (
    group_id VARCHAR(32) NOT NULL,
    start_at BIGINT NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    target_id VARCHAR(36) NOT NULL,
    PRIMARY KEY (group_id, start_at, role_id, target_id),
    CONSTRAINT fk_world_boss_opponent_round FOREIGN KEY (group_id, start_at)
        REFERENCES game_guild_world_boss_round(group_id, start_at) ON DELETE CASCADE
);

-- 原请求、公开的双方资料和真实战报同事务持久化，支持断线重试及双方历史回放。
CREATE TABLE game_guild_world_boss_battle (
    battle_no BIGINT AUTO_INCREMENT PRIMARY KEY,
    battle_id VARCHAR(36) NOT NULL UNIQUE,
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    target_id VARCHAR(36) NULL,
    group_id VARCHAR(32) NOT NULL,
    start_at BIGINT NOT NULL,
    fought_at BIGINT NOT NULL,
    receipt_json MEDIUMTEXT NOT NULL,
    receipt_hash VARCHAR(64) NOT NULL,
    replay LONGBLOB NOT NULL,
    UNIQUE (role_id, request_id),
    CONSTRAINT fk_world_boss_battle_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);
CREATE INDEX idx_world_boss_battle_actor ON game_guild_world_boss_battle(group_id, start_at, role_id, fought_at);
CREATE INDEX idx_world_boss_battle_target ON game_guild_world_boss_battle(group_id, start_at, target_id, fought_at);

-- 分组结算和两类邮件资格同次提交，投递失败可单独补发。
CREATE TABLE game_guild_world_boss_prize (
    id VARCHAR(36) PRIMARY KEY,
    group_id VARCHAR(32) NOT NULL,
    start_at BIGINT NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    kind VARCHAR(12) NOT NULL,
    rank_no INT NOT NULL CHECK (rank_no > 0),
    rewards_json TEXT NOT NULL,
    rewards_hash VARCHAR(64) NOT NULL,
    sent BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (group_id, start_at, role_id, kind),
    CONSTRAINT fk_world_boss_prize_round FOREIGN KEY (group_id, start_at)
        REFERENCES game_guild_world_boss_round(group_id, start_at) ON DELETE CASCADE
);
CREATE INDEX idx_world_boss_prize_pending ON game_guild_world_boss_prize(sent, id);
