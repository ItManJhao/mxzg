# 0001　游戏会话共用 WebSocket 与 Protobuf 契约

独立新版需要在登录、切服和重连时关联请求、回执与服务端主动通知。项目采用一条游戏 WebSocket 会话和一份 Protobuf 契约，客户端与服务端从同一来源生成协议类型。选服与开发身份交换也经过这条协议通道。资源下载独立使用文件服务。[协议源文件](../../protocol/game.proto) · [通信契约](../network-contract.md)

模块通过认证操作入口发包。连接负责关联请求，账号负责判定响应能否交付给当前身份。增加玩法时沿用这两个判定位置。这个选择要求两端一起验证协议演进，换来了统一的恢复路径，也避免了两种业务传输分别维护认证与错误语义。[认证操作](../../client/assets/scripts/features/account/AccountOperations.ts) · [恢复流程](../reconnect-recovery.md)
