# 客户端代码入口

Creator 预览打开 [MainScene.scene](../scenes/MainScene.scene)，由 [MainApp](game/app/MainApp.ts) 启动账号连接、资源准备、模块装配和页面流程。

| 目录 | 职责 |
| --- | --- |
| `kernel` | `core` 提供日志、时钟和通用工具，`framework` 管理事件、资源与 UI，`network` 提供通用连接和会话契约，`config` 提供通用配置加载和存储。 |
| `game` | `app` 装配启动、登录、页面和模块生命周期。`config` 保存项目配置和资源定义，`protocol` 保存玩法消息与编解码。 |
| `features` | 按玩法保存 Model、Controller、界面、公开契约和显示工具。`account` 管理认证会话，`home` 和 `city` 负责主城，`hero`、`bag` 与 `battle` 各自管理本玩法数据。 |

`kernel` 只依赖同层代码和外部库。`features` 通过 `game/config` 和 `game/protocol` 使用项目契约，跨模块装配由 `game/app` 负责。[依赖方向](../../../docs/architecture.md#跨项目可复用内核边界)

业务事件以 `GlobalEvent.instance.on(BagEvent.BagUpdate, this, this.refreshFromModel)` 订阅。BaseView 在关闭、绑定失败和销毁时解除显示期订阅，模块服务随应用会话管理。具体玩家入口和当前开放范围见[开发交接](../../../docs/handoff.md#从哪里改)与[开发进度](../../../docs/development-progress.md#当前可用范围)。
