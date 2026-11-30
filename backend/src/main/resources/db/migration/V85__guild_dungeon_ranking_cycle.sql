-- 末关每次击杀重新开始一轮伤害榜。历史战斗仍用于复验、当日次数以及持久幂等。
ALTER TABLE game_guild_dungeon_state ADD COLUMN ranking_reset_version BIGINT NOT NULL DEFAULT 0;
