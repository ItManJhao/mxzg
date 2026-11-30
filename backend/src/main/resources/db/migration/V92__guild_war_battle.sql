-- 主攻方标识一场真实配对；每分钟推进、战报及结算状态在同一事务保存。
CREATE TABLE game_guild_war_battle (
    group_id VARCHAR(32) NOT NULL,
    start_at BIGINT NOT NULL,
    main_guild_id VARCHAR(36) NOT NULL,
    target_guild_id VARCHAR(36) NOT NULL,
    next_at BIGINT NULL,
    settled_at BIGINT NULL,
    winner_guild_id VARCHAR(36) NULL,
    PRIMARY KEY (group_id, start_at, main_guild_id),
    CONSTRAINT fk_guild_war_battle_main FOREIGN KEY (group_id, start_at, main_guild_id)
        REFERENCES game_guild_war_entry(group_id, start_at, guild_id),
    CONSTRAINT fk_guild_war_battle_target FOREIGN KEY (group_id, start_at, target_guild_id)
        REFERENCES game_guild_war_entry(group_id, start_at, guild_id),
    CONSTRAINT ck_guild_war_battle_settlement CHECK (
        (next_at IS NOT NULL AND settled_at IS NULL AND winner_guild_id IS NULL)
        OR (next_at IS NULL AND settled_at IS NOT NULL
        AND (winner_guild_id IS NULL OR winner_guild_id IN (main_guild_id,target_guild_id)))
    )
);
CREATE INDEX idx_guild_war_battle_target ON game_guild_war_battle(group_id, target_guild_id, start_at);

CREATE TABLE game_guild_war_battle_road (
    group_id VARCHAR(32) NOT NULL,
    start_at BIGINT NOT NULL,
    main_guild_id VARCHAR(36) NOT NULL,
    road INT NOT NULL CHECK (road BETWEEN 1 AND 3),
    result VARCHAR(10) NOT NULL CHECK (result IN ('MAIN','TARGET','BOTH_LOSE')),
    PRIMARY KEY (group_id, start_at, main_guild_id, road),
    CONSTRAINT fk_guild_war_battle_road FOREIGN KEY (group_id, start_at, main_guild_id)
        REFERENCES game_guild_war_battle(group_id, start_at, main_guild_id)
);

-- 已交手队伍的余血按站位保存，退场时刻用于窗口显示本分钟对战双方。
CREATE TABLE game_guild_war_battle_team (
    group_id VARCHAR(32) NOT NULL,
    start_at BIGINT NOT NULL,
    guild_id VARCHAR(36) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    hp_json LONGTEXT NOT NULL,
    defeated_at BIGINT NULL,
    PRIMARY KEY (group_id, start_at, guild_id, role_id),
    CONSTRAINT fk_guild_war_battle_team FOREIGN KEY (group_id, start_at, guild_id, role_id)
        REFERENCES game_guild_war_lineup(group_id, start_at, guild_id, role_id)
);

CREATE TABLE game_guild_war_duel (
    battle_id CHAR(36) NOT NULL PRIMARY KEY,
    group_id VARCHAR(32) NOT NULL,
    start_at BIGINT NOT NULL,
    main_guild_id VARCHAR(36) NOT NULL,
    road INT NOT NULL CHECK (road BETWEEN 1 AND 3),
    duel_order INT NOT NULL CHECK (duel_order > 0),
    fought_at BIGINT NOT NULL,
    attacker_role_id VARCHAR(36) NOT NULL,
    defender_role_id VARCHAR(36) NOT NULL,
    winner_guild_id VARCHAR(36) NOT NULL,
    sides_json LONGTEXT NOT NULL,
    replay MEDIUMBLOB NOT NULL,
    CONSTRAINT uq_guild_war_duel UNIQUE (group_id, start_at, main_guild_id, road, duel_order),
    CONSTRAINT fk_guild_war_duel FOREIGN KEY (group_id, start_at, main_guild_id)
        REFERENCES game_guild_war_battle(group_id, start_at, main_guild_id)
);
