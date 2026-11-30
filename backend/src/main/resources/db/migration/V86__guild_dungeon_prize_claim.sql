-- TRUE 表示有效资格，NULL 保留旧库里可能存在的重复登记供审计。
ALTER TABLE game_guild_dungeon_prize ADD COLUMN claim_owner BOOLEAN NULL;

-- 优先保留已经送达的资格。旧库有多个未送达资格时，保留最早参与对应的那条。
UPDATE game_guild_dungeon_prize SET claim_owner=TRUE WHERE id IN (
    SELECT existing.prize_id
    FROM (
        SELECT prize.id AS prize_id,
               ROW_NUMBER() OVER (PARTITION BY prize.role_id, prize.boss_id, prize.prize_type
                                  ORDER BY prize.sent DESC, attempt.fought_at, attempt.state_version, prize.id) AS claim_order
        FROM game_guild_dungeon_prize prize
        JOIN game_guild_dungeon_attempt attempt ON attempt.role_id=prize.role_id
            AND attempt.request_id=prize.source_request_id
    ) existing
    WHERE existing.claim_order=1
);

-- 新事务只登记 TRUE，同一角色跨公会也只能取得一次同关同类奖励。
CREATE UNIQUE INDEX idx_guild_dungeon_prize_claim
    ON game_guild_dungeon_prize(role_id, boss_id, prize_type, claim_owner);
