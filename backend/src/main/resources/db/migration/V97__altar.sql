-- 角色货架初始版本为 1，版本仅在付费补货成功时递增。
CREATE TABLE game_altar_shop (
    role_id VARCHAR(36) PRIMARY KEY,
    shelf_version BIGINT NOT NULL CHECK (shelf_version >= 1),
    CONSTRAINT fk_altar_shop_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE
);

-- 每档成交份数从当前货架读，补货在同一事务内清零。
CREATE TABLE game_altar_shop_stock (
    role_id VARCHAR(36) NOT NULL,
    product_id INT NOT NULL CHECK (product_id > 0),
    bought INT NOT NULL CHECK (bought > 0),
    PRIMARY KEY (role_id, product_id),
    CONSTRAINT fk_altar_stock_shop FOREIGN KEY (role_id) REFERENCES game_altar_shop(role_id) ON DELETE CASCADE
);

-- 四种操作共享角色与请求键，同键只允许重放同一种原命令。
CREATE TABLE game_altar_receipt (
    role_id VARCHAR(36) NOT NULL,
    request_id VARCHAR(36) NOT NULL,
    operation VARCHAR(12) NOT NULL,
    arguments VARCHAR(400) NOT NULL,
    result_json LONGTEXT NOT NULL,
    result_hash CHAR(64) NOT NULL,
    PRIMARY KEY (role_id, request_id),
    CONSTRAINT fk_altar_receipt_role FOREIGN KEY (role_id) REFERENCES game_role(id) ON DELETE CASCADE,
    CONSTRAINT ck_altar_operation CHECK (operation IN ('SACRIFICE', 'REBORN', 'BUY', 'REFRESH'))
);
