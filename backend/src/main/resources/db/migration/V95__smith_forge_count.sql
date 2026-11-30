-- 一键合成回执保留实际逐档数量。旧一键回执只记录净产物，无法反推已用的中间件。
ALTER TABLE game_smith_request ADD COLUMN actual_forge_count BIGINT;
