-- 同服同模板仅记一次完整峰值，不保留角色、英雄实例或账号信息。
CREATE TABLE game_hero_advice_benchmark (
    server_id VARCHAR(32) NOT NULL,
    template_id INT NOT NULL CHECK (template_id > 0),
    total_score BIGINT NOT NULL CHECK (total_score >= 0),
    level_score BIGINT NOT NULL CHECK (level_score >= 0),
    equip_score BIGINT NOT NULL CHECK (equip_score >= 0),
    star_score BIGINT NOT NULL CHECK (star_score >= 0),
    grade_score BIGINT NOT NULL CHECK (grade_score >= 0),
    goddess_score BIGINT NOT NULL CHECK (goddess_score >= 0),
    guild_tech_score BIGINT NOT NULL CHECK (guild_tech_score >= 0),
    spirit_score BIGINT NOT NULL CHECK (spirit_score >= 0),
    updated_at BIGINT NOT NULL CHECK (updated_at >= 0),
    PRIMARY KEY (server_id, template_id),
    CONSTRAINT ck_hero_advice_total CHECK (total_score = level_score + equip_score + star_score
        + grade_score + goddess_score + guild_tech_score + spirit_score)
);
