# 项目架构与职责

从一项玩家操作入手，先定位所属玩法的 View 和 Controller，再追到账号通道、服务端事务与状态持有者。开放范围和已知缺口见[开发进度](development-progress.md)，名词见[业务术语](../GLOSSARY.md)。

## 启动与身份

`Remake.scene → RemakeApp → AccountComposition / ApplicationModules / ApplicationPages`。场景负责启动与退出，账号装配创建 Model、连接和认证入口，模块装配给玩法注入依赖，页面装配把登录页和主城接到对应宿主。恢复登录后，玩家确认进入才打开主城。前后台、切号和关页是不同的生命周期。[场景入口](../client/assets/scripts/app/remake/RemakeApp.ts) · [账号装配](../client/assets/scripts/app/remake/AccountComposition.ts) · [模块装配](../client/assets/scripts/app/remake/ApplicationModules.ts) · [页面装配](../client/assets/scripts/app/remake/ApplicationPages.ts)

| 生命周期 | 所有者与处理方式 |
| --- | --- |
| 连接重建 | GameSocketClient 使旧连接上的请求失效，AccountController 核对认证请求所属身份。恢复同一角色时由鉴权首包校准当前状态。 |
| 切换角色或退出 | 应用关闭旧角色页面、取消在途开窗并重置玩法会话。AssetStateBinding 将身份与资产版本一起管理。 |
| 关窗或切页 | BaseView 释放当前显示期的订阅和资源。玩法 Controller 继续接收当前角色的回包。 |
| 场景销毁 | RemakeApp 释放应用装配、页面、开发入口和连接订阅。再次启动场景时重新登记。 |

[账号恢复时序](reconnect-recovery.md) · [分段加载与释放](staged-resource-loading.md)

新增随账号启动的玩法时，在 [FeatureSessions](../client/assets/scripts/app/remake/FeatureSessions.ts) 登记 Controller 的依赖和初始化。换号重置、场景销毁沿同一份登记执行。公会科技、聊天和邮件的启动、清理顺序不同，分组方法保留这一约定。[生命周期决策](adr/0003-feature-session-lifecycle.md) · [启动与清理顺序回归](../client/tools/startup-check.ts)

## 按模块查找当前代码

| 要改的行为 | 首选入口 | 依赖与数据归属 |
| --- | --- | --- |
| 跨模块装配、导航和加载时机 | `client/assets/scripts/app/remake` | 连接具体玩法、页面宿主、资源加载器和运行环境。 |
| 玩法操作、进度与展示 | `features/<模块>` 下的 Controller、Model、ui、data 和 utils | 页面读 Model，把操作交给 Controller。玩法专属弹窗和资源在对应模块 Bundle。 |
| 协议收发和设备诊断 | `platform`、`protocol/game.proto` | GameSocketClient 关联请求与响应，ProtocolRouter 交付已登记消息。字段号及线上的枚举取值由协议决定。 |
| 配置查表 | `config/GameConfig`、`config/GConfig` | 全应用共用配置仓库和主键索引。配置的下载和安装发生在启动流程，玩法按需查询已准备的表。 |
| 页面、资源所有权与事件 | `framework/ui`、`framework/assets`、EventDispatcher | 框架负责显示、监听、作用域与释放。账号与玩法负责业务数据。 |
| 日志、服务器时钟与设备偏好 | `core` | 时钟校准用于计算剩余时间。设备偏好保留本机用户选择，玩法解锁仍由对应玩法判定。 |
| 服务端规则和持久化 | `backend/src/main/java/com/funsgamex/mxzg` 下的玩法包及 network | Java 21、Spring Boot、显式 SQL/JDBC 和版本化迁移。在线连接记录和角色资产分开维护。 |

进入具体功能可从[背包](bag-mvc-maintenance.md)、[英雄与布阵](hero-lineup-contract.md)、[公会](guild-membership.md)或[各玩法协议](network-contract.md)追到源码。

两条边界可以直接沿调用点检查：

- 主城读取建筑开放条件时使用 [CityNavigationUtils](../client/assets/scripts/config/CityNavigationUtils.ts)。决定何时下载、安装配置的是应用装配层的 [RemakeConfigUtils](../client/assets/scripts/app/remake/RemakeConfigUtils.ts)。
- 聊天频道的线上编号归 [Protocol](../client/assets/scripts/platform/Protocol.ts)。英雄成长回执的字段校验归 [HeroGrowthProtocolUtils](../client/assets/scripts/platform/HeroGrowthProtocolUtils.ts)，请求动作与回执是否对应由 [HeroLevelController](../client/assets/scripts/features/hero/HeroLevelController.ts) 判断。基础层和玩法层的反向导入由[项目审计](../tools/project_audit.py)检查。

## 一次资产操作

以穿戴背包装备为例。装备选择页用同一角色的背包与英雄名册计算可选项。确认后，HeroEquipmentController 通过 AccountOperations 发送认证请求。服务端校验材料与槽位，在事务内处理库存、穿戴状态和资产版本。[装备操作](../client/assets/scripts/features/hero/HeroEquipmentController.ts) · [认证通道](../client/assets/scripts/features/account/AccountOperations.ts)

1. 服务端 GameSocketHandler 验证请求并交给对应业务。AssetSyncService 在角色资产事务内登记变更，提交后触发通知。[游戏连接处理](../backend/src/main/java/com/funsgamex/mxzg/network/GameSocketHandler.java) · [资产同步](../backend/src/main/java/com/funsgamex/mxzg/network/AssetSyncService.java)
2. 登录、鉴权或 `state.changed` 带回完整快照。AssetStateBinding 先核对信封、角色、背包、英雄和挂机阵容关系，再比较角色身份和持久版本。重复推送丢弃，同版本鉴权首包可用于恢复。[资产快照交付](../client/assets/scripts/app/remake/AssetStateBinding.ts)
3. 模块在同一批通知内更新各自的 Model。背包拥有待穿装备，英雄名册拥有已穿槽位，两份状态就绪后页面才收到本批变更。业务回执另行交付本次请求结果。[背包事件](bag-inventory-events.md) · [奖励展示](reward-feedback.md)

协议设计的取舍见[统一游戏会话](adr/0001-game-session-and-protocol.md)和[完整资产快照](adr/0002-versioned-asset-snapshots.md)。字段、断线重试和幂等要求以[通信契约](network-contract.md)为准。

## framework/ui 人工阅读入口

页面类通过 `@UIRegistry.view` 声明 Prefab、层级和缓存方式。UIManager 处理打开意图、模态层、取消与页面回收。页面在显示期绑定事件，列表通过 SuperScroll + SuperContent 接收数据。固定布局、点击区域、间距和挂点由 Prefab 保存。[页面生命周期与排版](prefab-layout.md) · [滚动列表](super-scroll-authoring.md)

PrefabLoader 维护模板缓存，页面实例由 UIManager 管理。图片、字体和骨骼资源通过作用域持有，替换图片、关闭页面和销毁节点时各自释放拥有权。模型提交后的合并刷新与图片异步加载属于两种独立的时序。[资源所有权与加载计划](staged-resource-loading.md) · [开发写法](development-conventions.md)

## 全局反馈与开发入口

简短操作结果进入 UIManager.toast，三个槽同时播放，满槽后排队。奖励详情使用服务端确认的实际回执。预览 F8 输出设备环境、资源与生命周期计数，F9 打开开发 GM 菜单。GM 对当前测试角色的写入仍经过认证协议和服务端开关。[奖励反馈](reward-feedback.md) · [开发 GM](gm-development.md)

## 战报显示依赖与冻结统计

服务端战斗规则决定出手顺序、伤害、治疗与结果。客户端按战报驱动演出，统计和重播使用该场冻结的数据。历史验收对应当时的机制、配置与样本。扩展前从问题表确认仍需覆盖的技能和表现。[战斗统计](battle-statistics.md) · [战斗控制](battle-controls.md) · [战报布局](battle-prefab-layout.md) · [待复验问题](battle-known-issues.md)

## 配置、资源与静态布局

脚本在 `features/<模块>`，页面及专用素材放在 `bundles/module/<模块>`，共用素材包在 `bundles/resources`。这两个父目录用于组织工程，运行时由各子 Bundle 的声明和包内地址定位资源。移动已有文件必须保留 meta，以维护脚本绑定和 UUID 引用。

登录阶段准备启动表，进入主城前校验并安装共享配置包，主城显示后继续后台预载。当前计划、Bundle 内容与生成命令分别见[分段加载](staged-resource-loading.md)、[配置管线](config-pipeline.md)和[资源布局](prefab-layout.md)。

## 跨项目可复用内核边界

工程按“**删除具体玩法与资源模块即可复用到新项目**”为长期演进目标，严格区分三层职责：

| 分层 | 目标归属 | 复用红线（严禁越界） |
| --- | --- | --- |
| **可复用内核层** | 客户端 `core/`、`framework/`、通用通信传输、通用配置加载引擎；服务端连接会话、鉴权、资产同步框架、通用错误与时钟基础 | **零业务污染**：不得出现具体游戏名/日志前缀、具体玩法协议常量、业务图片路径拼接、特定页面 ID，不得反向依赖 `config/`、`features/`、`app/`。项目专属行为一律通过配置或回调接口注入。 |
| **项目应用装配层** | 客户端 `app/remake/`、项目配置表定义、项目协议目录、共享物品/角色入口；服务端应用装配与消息分发注册 | 负责将内核与本项目玩法拼接在一起：注入路径规则、偏好键、推送路由、模块启停顺序与页面宿主。复用至新项目时按需替换本层。 |
| **可插拔玩法与资源层** | 客户端 `features/<玩法>`、`bundles/module/<玩法>`；服务端各玩法包、对应迁移脚本与规则表 | 玩法内部自洽，通过通用接口与内核/应用层交互。服务端新增或整理协议分发时优先按模块注册处理器，避免所有玩法无限堆入单个分发类。 |

架构改造按阶段渐进推进（先提纯 `core`/`framework`/通信层，再收敛 `BaseView`/`BaseController` 样板、削减前端协议二次校验与拆解后端巨石分发器，最后整理 `config`/`account`/物品通用边界），每阶段均需保持既有测试全绿。
