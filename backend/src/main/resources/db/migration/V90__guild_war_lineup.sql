-- 三路布阵使用当轮本方对阵行串行写入，revision 同时保护阵容编辑与排序。
ALTER TABLE game_guild_war_entry ADD COLUMN lineup_revision BIGINT NOT NULL DEFAULT 0 CHECK (lineup_revision >= 0);

CREATE TABLE game_guild_war_lineup (
    group_id VARCHAR(32) NOT NULL,
    start_at BIGINT NOT NULL,
    guild_id VARCHAR(36) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    road INT NOT NULL CHECK (road BETWEEN 1 AND 3),
    road_sort INT NOT NULL CHECK (road_sort > 0),
    nickname VARCHAR(64) NOT NULL,
    role_level INT NOT NULL CHECK (role_level > 0),
    avatar_id INT NOT NULL CHECK (avatar_id >= 0),
    frame_id INT NOT NULL CHECK (frame_id >= 0),
    template_id INT NOT NULL CHECK (template_id > 0),
    hero_level INT NOT NULL CHECK (hero_level >= 80),
    hero_star INT NOT NULL CHECK (hero_star > 0),
    power BIGINT NOT NULL CHECK (power >= 0),
    formation_id INT NOT NULL CHECK (formation_id > 0),
    slots_json LONGTEXT NOT NULL,
    battle_json LONGTEXT NOT NULL,
    battle_hash CHAR(64) NOT NULL,
    PRIMARY KEY (group_id, start_at, guild_id, role_id),
    CONSTRAINT fk_guild_war_lineup_member FOREIGN KEY (group_id, start_at, guild_id, role_id)
        REFERENCES game_guild_war_member(group_id, start_at, guild_id, role_id)
);
CREATE INDEX idx_guild_war_lineup_road ON game_guild_war_lineup(group_id, start_at, guild_id, road, road_sort);
CREATE INDEX idx_guild_war_lineup_preset ON game_guild_war_lineup(role_id, start_at);

-- 成功回执按登录角色与请求 ID 保存。重复请求返回当时提交的版本。
CREATE TABLE game_guild_war_lineup_receipt (
    role_id VARCHAR(36) NOT NULL,
    request_id CHAR(36) NOT NULL,
    command_hash CHAR(64) NOT NULL,
    result_revision BIGINT NOT NULL CHECK (result_revision > 0),
    PRIMARY KEY (role_id, request_id)
);
