-- 历史纯文本邮件继续使用原字段，模板信同时保留原文供回退。
ALTER TABLE game_mail ADD COLUMN title_lang_id INT NULL;
ALTER TABLE game_mail ADD COLUMN content_lang_id INT NULL;
ALTER TABLE game_mail ADD COLUMN template_params_json TEXT NULL;

-- 开发备号请求在角色锁内同时保存两封信和持久回执。
CREATE TABLE game_gm_template_mail (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    template_mail_id VARCHAR(36) NOT NULL,
    legacy_mail_id VARCHAR(36) NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_gm_template_mail_role FOREIGN KEY (role_id) REFERENCES game_role(id)
);
