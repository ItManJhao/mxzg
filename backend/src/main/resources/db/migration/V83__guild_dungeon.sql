-- 公会行锁串行处理首领及余血，版本随每场成功挑战递增。
CREATE TABLE game_guild_dungeon_state (
    guild_id VARCHAR(36) PRIMARY KEY,
    boss_id INT NOT NULL CHECK (boss_id > 0),
    hp BIGINT NOT NULL CHECK (hp > 0),
    version BIGINT NOT NULL CHECK (version > 0),
    CONSTRAINT fk_guild_dungeon_state FOREIGN KEY (guild_id) REFERENCES game_guild(id) ON DELETE CASCADE
);

-- 独立阵容与其历史保存回执随角色持久化。消耗英雄会移除其站位。
CREATE TABLE game_guild_dungeon_formation (
    role_id VARCHAR(36) PRIMARY KEY,
    version BIGINT NOT NULL CHECK (version > 0),
    formation_id INT NOT NULL CHECK (formation_id > 0),
    CONSTRAINT fk_guild_dungeon_formation_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);

CREATE TABLE game_guild_dungeon_formation_slot (
    role_id VARCHAR(36) NOT NULL,
    position INT NOT NULL CHECK (position BETWEEN 1 AND 8),
    hero_id VARCHAR(36) NOT NULL,
    PRIMARY KEY (role_id, position),
    UNIQUE (role_id, hero_id),
    CONSTRAINT fk_guild_dungeon_formation_slot FOREIGN KEY (role_id)
        REFERENCES game_guild_dungeon_formation(role_id) ON DELETE CASCADE,
    CONSTRAINT fk_guild_dungeon_formation_hero FOREIGN KEY (hero_id, role_id)
        REFERENCES game_hero(id, role_id) ON DELETE CASCADE
);

CREATE TABLE game_guild_dungeon_formation_save (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    receipt_json TEXT NOT NULL,
    receipt_hash VARCHAR(64) NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_guild_dungeon_formation_save FOREIGN KEY (role_id)
        REFERENCES game_role(id) ON DELETE CASCADE
);

-- 挑战次数按角色与上海次日零点统计。回执、伤害和战报同次入库。
CREATE TABLE game_guild_dungeon_attempt (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    guild_id VARCHAR(36) NOT NULL,
    boss_id INT NOT NULL,
    state_version BIGINT NOT NULL,
    reset_at BIGINT NOT NULL,
    fought_at BIGINT NOT NULL,
    damage BIGINT NOT NULL,
    receipt_json TEXT NOT NULL,
    receipt_hash VARCHAR(64) NOT NULL,
    replay LONGBLOB NOT NULL,
    PRIMARY KEY (role_id, request_id),
    UNIQUE (guild_id, state_version),
    CONSTRAINT fk_guild_dungeon_attempt FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);
CREATE INDEX idx_guild_dungeon_attempt_day ON game_guild_dungeon_attempt(role_id, reset_at);
CREATE INDEX idx_guild_dungeon_attempt_boss ON game_guild_dungeon_attempt(guild_id, boss_id, state_version);

-- 击杀判定与待发邮件一起提交，成功送达后按角色、首领和奖励种类去重。
CREATE TABLE game_guild_dungeon_prize (
    id VARCHAR(36) PRIMARY KEY,
    guild_id VARCHAR(36) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    source_request_id VARCHAR(36) NOT NULL,
    boss_id INT NOT NULL,
    prize_type VARCHAR(12) NOT NULL,
    rank_no INT NOT NULL,
    sent BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (guild_id, role_id, boss_id, prize_type),
    CONSTRAINT fk_guild_dungeon_prize_attempt FOREIGN KEY (role_id, source_request_id)
        REFERENCES game_guild_dungeon_attempt(role_id, request_id) ON DELETE CASCADE
);
CREATE INDEX idx_guild_dungeon_prize_recipient ON game_guild_dungeon_prize(role_id, boss_id, prize_type, sent);
CREATE INDEX idx_guild_dungeon_prize_pending ON game_guild_dungeon_prize(sent, id);
