-- 沿用 V94 角色共享培养版本，历史回执均为单次操作。
ALTER TABLE game_goddess_training ADD COLUMN soul_count INT NOT NULL DEFAULT 0;
ALTER TABLE game_goddess_training ADD COLUMN wash_level INT NOT NULL DEFAULT 0;
ALTER TABLE game_goddess_training ADD COLUMN reset_count INT NOT NULL DEFAULT 0;
ALTER TABLE game_goddess_training ADD CONSTRAINT ck_goddess_soul_count CHECK (soul_count >= 0);
ALTER TABLE game_goddess_training ADD CONSTRAINT ck_goddess_wash_level CHECK (wash_level >= 0);
ALTER TABLE game_goddess_training ADD CONSTRAINT ck_goddess_reset_count CHECK (reset_count >= 0);

ALTER TABLE game_goddess_training_receipt ADD COLUMN action_quantity INT NOT NULL DEFAULT 1;
ALTER TABLE game_goddess_training_receipt ADD COLUMN reward_payload TEXT;
ALTER TABLE game_goddess_training_receipt ADD CONSTRAINT ck_goddess_action_quantity CHECK (action_quantity >= 1);
