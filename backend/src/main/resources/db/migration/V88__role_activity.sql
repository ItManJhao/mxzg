ALTER TABLE game_role ADD COLUMN last_active_at_seconds BIGINT NOT NULL DEFAULT 0;
ALTER TABLE game_role ADD CONSTRAINT ck_role_last_active CHECK (last_active_at_seconds >= 0);
UPDATE game_role SET last_active_at_seconds = last_login_at_seconds WHERE last_login_at_seconds > 0;
