# 项目架构与职责

从一项玩家操作入手，先定位所属玩法的 View 和 Controller，再追到账号通道、服务端事务与状态持有者。开放范围和已知缺口见[开发进度](development-progress.md)，名词见[业务术语](../GLOSSARY.md)。

## 启动与身份

`MainScene.scene → MainApp → AccountComposition / ApplicationModules / ApplicationPages`。场景负责启动与退出，账号装配创建 Model、连接和认证入口，模块装配给玩法注入依赖，页面装配把登录页和主城接到对应宿主。恢复登录后，玩家确认进入才打开主城。前后台、切号和关页是不同的生命周期。[Creator 场景](../client/assets/scenes/MainScene.scene) · [启动脚本](../client/assets/scripts/game/app/MainApp.ts) · [账号装配](../client/assets/scripts/game/app/AccountComposition.ts) · [模块装配](../client/assets/scripts/game/app/ApplicationModules.ts) · [页面装配](../client/assets/scripts/game/app/ApplicationPages.ts)

| 生命周期 | 所有者与处理方式 |
| --- | --- |
| 连接重建 | GlobalSocket 使旧连接上的请求失效，AccountController 核对认证请求所属身份。恢复同一角色时由鉴权首包校准当前状态。 |
| 切换角色或退出 | 应用关闭旧角色页面、取消在途开窗并重置玩法会话。AssetStateBinding 将身份与资产版本一起管理。 |
| 关窗或切页 | BaseView 释放当前显示期的订阅和资源。玩法 Controller 继续接收当前角色的回包。 |
| 场景销毁 | MainApp 释放应用装配、页面、开发入口和连接订阅。再次启动场景时重新登记。 |

[账号恢复时序](reconnect-recovery.md) · [分段加载与释放](staged-resource-loading.md)

新增随账号启动的玩法时，在 [FeatureSessions](../client/assets/scripts/game/app/FeatureSessions.ts) 登记 Controller 的依赖和初始化。换号重置、场景销毁沿同一份登记执行。公会科技、聊天和邮件的启动、清理顺序不同，分组方法保留这一约定。[生命周期决策](adr/0003-feature-session-lifecycle.md) · [启动与清理顺序回归](../client/tools/startup-check.ts)

## 按模块查找当前代码

| 要改的行为 | 首选入口 | 依赖与数据归属 |
| --- | --- | --- |
| 跨模块装配、导航和加载时机 | `client/assets/scripts/game/app` | 连接具体玩法、页面宿主、资源加载器和运行环境。 |
| 玩法操作、进度与展示 | `features/<模块>` 下的 Controller、Model、ui、data 和 utils | 页面读 Model，把操作交给 Controller。玩法专属弹窗和资源在对应模块 Bundle。 |
| 协议收发和设备诊断 | `kernel/network`、`game/protocol`、`protocol/game.proto` | GlobalSocket 关联请求与响应，项目的 ProtocolRouter 交付已登记消息。字段号及线上的枚举取值由协议决定。 |
| 配置查表 | `game/config/ProjectConfigStore.ts`、`game/config/GlobalConfig.ts` | ProjectConfigStore 把本项目生成的 GlobalConfig 表定义交给通用 GlobalConfigStore。启动流程下载和安装配置，玩法按需查询同一份已准备的表。 |
| 页面、资源所有权与事件 | `kernel/framework/ui`、`kernel/framework/assets`、GlobalEvent | 框架负责显示、监听、作用域与释放。账号与玩法负责业务数据。 |
| 日志、服务器时钟与设备偏好 | `kernel/core` | 时钟校准用于计算剩余时间。设备偏好保留本机用户选择，玩法解锁仍由对应玩法判定。 |
| 服务端规则和持久化 | `backend/src/main/java/com/funsgamex/mxzg` 下的玩法包及 network | Java 21、Spring Boot、显式 SQL/JDBC 和版本化迁移。在线连接记录和角色资产分开维护。 |

进入具体功能可从[背包](bag-mvc-maintenance.md)、[英雄与布阵](hero-lineup-contract.md)、[公会](guild-membership.md)或[各玩法协议](network-contract.md)追到源码。

两条边界可以直接沿调用点检查：

- 主城读取建筑开放条件时使用 [CityNavigationUtils](../client/assets/scripts/game/config/CityNavigationUtils.ts)。决定何时下载、安装配置的是应用装配层的 [MainConfigUtils](../client/assets/scripts/game/app/MainConfigUtils.ts)。
- 聊天频道的线上编号归 [Protocol](../client/assets/scripts/game/protocol/Protocol.ts)。英雄普通升级的请求及成长回执类型归 [HeroGrowthData](../client/assets/scripts/features/hero/data/HeroGrowthData.ts)，请求动作与回执是否对应由 [HeroLevelController](../client/assets/scripts/features/hero/HeroLevelController.ts) 判断。基础层和玩法层的反向导入由[项目审计](../tools/project_audit.py)检查。

## 一次资产操作

以穿戴背包装备为例。装备选择页用同一角色的背包与英雄名册计算可选项。确认后，HeroEquipmentController 通过 AccountOperations 发送认证请求。服务端校验材料与槽位，在事务内处理库存、穿戴状态和资产版本。[装备操作](../client/assets/scripts/features/hero/HeroEquipmentController.ts) · [认证通道](../client/assets/scripts/features/account/AccountOperations.ts)

1. 服务端 GameSocketHandler 验证请求并交给对应业务。AssetSyncService 在角色资产事务内登记变更，提交后触发通知。[游戏连接处理](../backend/src/main/java/com/funsgamex/mxzg/network/GameSocketHandler.java) · [资产同步](../backend/src/main/java/com/funsgamex/mxzg/network/AssetSyncService.java)
2. 登录、鉴权或 `state.changed` 带回完整快照。AssetStateBinding 先核对信封、角色、背包、英雄和挂机阵容关系，再比较角色身份和持久版本。重复推送丢弃，同版本鉴权首包可用于恢复。[资产快照交付](../client/assets/scripts/game/app/AssetStateBinding.ts)
3. 模块在同一批通知内更新各自的 Model。背包拥有待穿装备，英雄名册拥有已穿槽位，两份状态就绪后页面才收到本批变更。业务回执另行交付本次请求结果。[背包事件](bag-mvc-maintenance.md#四种库存事件) · [奖励展示](reward-feedback.md)

协议设计的取舍见[统一游戏会话](adr/0001-game-session-and-protocol.md)和[完整资产快照](adr/0002-versioned-asset-snapshots.md)。字段、断线重试和幂等要求以[通信契约](network-contract.md)为准。

## 页面与资源框架

页面类通过 `@UIRegistry.view` 声明 Prefab、层级和缓存方式。GlobalUI 处理打开意图、模态层、取消与页面回收。页面在显示期绑定事件，列表通过 SuperScroll + SuperContent 接收数据。固定布局、点击区域、间距和挂点由 Prefab 保存。[页面生命周期与排版](prefab-layout.md) · [滚动列表](super-scroll-authoring.md)

PrefabLoader 维护模板缓存，页面实例由 GlobalUI 管理。图片、字体和骨骼资源通过作用域持有，替换图片、关闭页面和销毁节点时各自释放拥有权。模型提交后的合并刷新与图片异步加载属于两种独立的时序。[资源所有权与加载计划](staged-resource-loading.md) · [开发写法](development-conventions.md)

## 全局反馈与开发入口

简短操作结果进入 GlobalUI.toast，三个槽同时播放，满槽后排队。奖励详情使用服务端确认的实际回执。预览 F8 输出设备环境、资源与生命周期计数，F9 打开开发 GM 菜单。GM 对当前测试角色的写入仍经过认证协议和服务端开关。[奖励反馈](reward-feedback.md) · [开发 GM](gm-development.md)

## 战报显示依赖与冻结统计

服务端战斗规则决定出手顺序、伤害、治疗与结果。客户端按战报驱动演出，统计和重播使用该场冻结的数据。历史验收对应当时的机制、配置与样本。扩展前从问题表确认仍需覆盖的技能和表现。[战斗统计](battle-controls.md#主线战斗统计) · [战斗控制](battle-controls.md) · [战报布局](battle-prefab-layout.md) · [待复验问题](battle-known-issues.md)

## 配置、资源与静态布局

资源归属、图集与多端分包见[资源管理规范](resource-management.md)。

脚本在 `features/<模块>`，页面及专用素材放在 `bundles/module/<模块>`，共用素材包在 `bundles/resources`。这两个父目录用于组织工程，运行时由各子 Bundle 的声明和包内地址定位资源。移动已有文件必须保留 meta，以维护脚本绑定和 UUID 引用。

登录阶段准备启动表，进入主城前校验并安装共享配置包，主城显示后继续后台预载。当前计划、Bundle 内容与生成命令分别见[分段加载](staged-resource-loading.md)、[配置管线](config-pipeline.md)和[资源布局](prefab-layout.md)。

## 跨项目可复用内核边界

客户端 `client/assets/scripts` 只有 `kernel`、`game`、`features` 三个直属目录。将内核复用于新项目时，由该项目提供配置、协议、资源规则和应用装配。

| 目录 | 代码归属 | 依赖方向 |
| --- | --- | --- |
| `kernel/` | `core` 放日志、时钟和通用工具，`framework` 放事件、界面与资源生命周期，`network` 放通用连接和会话契约，`config` 放通用配置加载和存储。 | 内核只依赖同层代码和外部库。游戏名、玩法协议、业务资源路径与页面 ID 由项目层提供。 |
| `game/` | `app` 负责启动、页面宿主、跨模块协作和会话装配，`config` 放项目表定义、资源地址规则和配置适配，`protocol` 放项目消息与编解码。 | 应用根据项目契约装配内核和玩法，注入路径规则、编解码和推送路由。 |
| `features/` | 玩法 Model、Controller、公开契约与界面。对应资源放在 `bundles/module/<模块>`。 | 玩法可使用内核、项目配置和协议，禁止导入 `game/app`。 |

内核对 `game` 和 `features` 的导入，以及玩法对 `game/app` 的导入均由[项目审计](../tools/project_audit.py)拒绝，边界没有豁免项。玩法协议的登记、配置定义与资源路径继续在项目层维护。服务端的通用会话与游戏规则分包，玩法处理器按模块注册，服务端协议仍由 `protocol/game.proto` 定义。
