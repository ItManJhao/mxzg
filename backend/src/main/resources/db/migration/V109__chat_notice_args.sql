-- 同一公告的参数按模板占位顺序保存，裁剪消息时同步清理。
-- 历史公告无参数行，继续读取原正文。
CREATE TABLE game_chat_notice_arg (
    message_id BIGINT NOT NULL,
    arg_index INT NOT NULL,
    arg_value VARCHAR(384) NOT NULL,
    PRIMARY KEY (message_id, arg_index),
    CONSTRAINT fk_chat_notice_arg_message FOREIGN KEY (message_id) REFERENCES game_chat_message(id) ON DELETE CASCADE
);
