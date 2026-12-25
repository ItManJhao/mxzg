-- V112 两类战报保留已有快照和非负约束，楼层上界放宽至原表末层。
ALTER TABLE game_tower_self_report DROP CONSTRAINT ck_tower_self_report;
ALTER TABLE game_tower_self_report ADD CONSTRAINT ck_tower_self_report
    CHECK (floor BETWEEN 1 AND 1300 AND combat_power >= 0 AND cleared_at_seconds >= 0);

ALTER TABLE game_tower_lowest_report DROP CONSTRAINT ck_tower_lowest_report;
ALTER TABLE game_tower_lowest_report ADD CONSTRAINT ck_tower_lowest_report
    CHECK (floor BETWEEN 1 AND 1300 AND combat_power >= 0 AND cleared_at_seconds >= 0);
