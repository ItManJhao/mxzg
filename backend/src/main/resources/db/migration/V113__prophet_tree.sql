-- 角色行锁串行化抽取、待确认及回执。首抽资格只由 total_draws 推导。
CREATE TABLE game_prophet_state (
    role_id VARCHAR(36) PRIMARY KEY,
    revision BIGINT NOT NULL,
    total_draws BIGINT NOT NULL,
    miss_fire INT NOT NULL,
    miss_water INT NOT NULL,
    miss_wood INT NOT NULL,
    miss_light_dark INT NOT NULL,
    CONSTRAINT fk_prophet_state_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_prophet_state CHECK (revision >= total_draws AND total_draws >= 0 AND
        miss_fire >= 0 AND miss_water >= 0 AND miss_wood >= 0 AND miss_light_dark >= 0)
);

CREATE TABLE game_prophet_swap_pending (
    role_id VARCHAR(36) PRIMARY KEY,
    begin_request_id VARCHAR(36) NOT NULL,
    source_instance_id VARCHAR(36) NOT NULL,
    source_template_id INT NOT NULL,
    source_star INT NOT NULL,
    target_template_id INT NOT NULL,
    paid_count INT NOT NULL,
    created_at_seconds BIGINT NOT NULL,
    CONSTRAINT fk_prophet_pending_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT fk_prophet_pending_source FOREIGN KEY (source_instance_id, role_id) REFERENCES game_hero(id, role_id),
    CONSTRAINT ck_prophet_pending CHECK (source_template_id > 0 AND target_template_id > 0
        AND source_template_id <> target_template_id AND source_star BETWEEN 4 AND 5
        AND paid_count > 0 AND created_at_seconds >= 0)
);

CREATE TABLE game_prophet_request (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    operation VARCHAR(16) NOT NULL,
    arguments_key VARCHAR(128) NOT NULL,
    receipt_json TEXT NOT NULL,
    receipt_hash CHAR(64) NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_prophet_request_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);

-- 旧版本只保存任务 ID 和进度。冻结迁移时已有记录的赛季/轮次，其余新周期按原版先知目标结算。
CREATE TABLE game_commerce_legacy_summon (
    server_id VARCHAR(32) NOT NULL,
    role_id VARCHAR(36) NOT NULL,
    activity_id INT NOT NULL,
    cycle_id BIGINT NOT NULL,
    PRIMARY KEY (server_id, role_id, activity_id, cycle_id),
    CONSTRAINT fk_legacy_summon_role FOREIGN KEY (server_id, role_id)
        REFERENCES game_role(server_id, id) ON DELETE CASCADE
);

INSERT INTO game_commerce_legacy_summon (server_id, role_id, activity_id, cycle_id)
SELECT server_id, role_id, 53, season_id FROM game_commerce_hero_pass_state
UNION SELECT server_id, role_id, 53, season_id FROM game_commerce_hero_pass_task
UNION SELECT server_id, role_id, 53, season_id FROM game_commerce_hero_pass_purchase
UNION SELECT server_id, role_id, 53, season_id FROM game_commerce_hero_pass_reward
UNION SELECT server_id, role_id, 29, round_id FROM game_commerce_diary_round
UNION SELECT server_id, role_id, 29, round_id FROM game_commerce_diary_task;
