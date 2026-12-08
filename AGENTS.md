# 项目开发约束

这些约定适用于本仓库内的开发、重构和验收。修改前先看当前分支、工作区和对应模块的调用方。架构入口见[项目架构](docs/architecture.md)，当前可玩的内容见[开发进度](docs/development-progress.md)，开发次序见[项目总计划](docs/restructuring-plan.md)。

## 开发机、内网与发布

- 本机在 `hao` 开发，跟踪 `origin/hao`。保留负责人和其他开发 Chat 的未提交内容。
- 本机负责 Creator 预览与隔离角色验证。需要预览时通知负责人刷新资源并点「预览」。日常后端、Hao 个人服与共享验收服各用独立数据库。真实发奖验证使用独立测试库。[开发机工作流](docs/local-remake-workflow.md#环境与数据)
- 内网构建台读取 `origin/main`。负责人决定何时将验收版本合入 `main`、何时将验收通过的版本推进 `online`。提交、推送、合并、部署按当次授权执行。

## 产品与对照来源

- 新版独立运行。旧玩法、内容、规则、数值、界面、交互和表现以 1:1 还原为目标。旧客户端兼容和旧玩家迁移在项目范围之外。单列已确认的简体中文与平台差异。
- 优先读取 `G:/work/FsGame/Demo/mj/program` 工作目录中的客户端、服务端、公共库及协议。日服参考在 `G:/work/FsGame/Project/mxzg-h5-jp`。界面及交互用负责人提供的会话核对，源码、配置与实际效果冲突时记录证据并交负责人确认。[9004 对照入口](https://meltia-jp-staging.funsgamex.com/jp/9004/index.html)
- 游爱源码仅作命名、方法拆分、MVC 阅读顺序和注释参考。9377 工具的采用范围见[开发约定](docs/development-conventions.md)。产品规则、协议和数值取自 MXZG。
- 阶段实现、历史验证和当前开放范围分别记录。主线扩展按连续关卡在隔离服验证挑战、结算和奖励，在 Creator 抽验新增动作、地图切换和关键领奖。技能以旧源码、配置与资源为依据，非阻塞表现差异进入[战斗待复验问题](docs/battle-known-issues.md)，上线前复验。
- 挂机领取默认开启，仍依赖可信开服时间与活动配置。非 production 可为未配置的新测试区服补齐可信输入，已有开服时间与活动发布状态由维护入口管理。local-1/2 的开服时间回退与活动 044 的确认只适用于已指定的本机环境。[挂机活动维护](docs/idle-activity-maintenance.md)
- 开发 GM 只准备当前登录测试角色的数据，沿用服务端环境开关、持久回执与提交后推送。非 production 默认开启，可用 `MXZG_GM_ENABLED=false` 关闭，production 不装配 GM 服务。数据准备与玩法开放分别验收。[GM 开发说明](docs/gm-development.md)

## 代码、资源与目录

- 以背包为轻量 MVC 样板。Model 持有模块状态，Controller 处理请求、回执和 Model 更新，View 管理展示、草稿和显示期交互。应用装配跨模块协作。
- **跨项目可复用内核边界**：`client/assets/scripts` 直属目录固定为 `kernel`、`game` 和 `features`。`kernel` 只依赖同层代码和外部库，通用日志、页面框架、通信和配置加载与具体游戏解耦。禁止在内核硬编码游戏名或前缀、具体玩法协议名、业务资源路径或特定页面 ID。项目配置和协议归 `game/config` 与 `game/protocol`，玩法可读取这两处。`game/app` 负责装配并注入项目专属能力，`features` 禁止导入 `game/app`。导入边界无例外。[可复用内核边界](docs/architecture.md#跨项目可复用内核边界)
- `features/<模块>` 使用小写模块名。模块根目录只放 Model、Controller 和有独立生命周期的入口。每个模块固定设 `data/`、`ui/`、`utils/` 三个直属子目录。空目录用 `.gitkeep` 占位，目录均保留 Creator `.meta`。`data/` 放公开类型、数据定义、交互契约和模块静态常量表，`ui/` 放 View、Cell，`utils/` 放事件定义和无状态展示计算。类名和手写 TS 文件名使用 PascalCase。
- 约定方法或能力的行为接口以 `I` 开头。纯数据与状态类型用有业务含义的名称，按职责使用 `Data`、`State`、`Args`、`Receipt` 等后缀。仅当前文件使用的类型可以紧邻调用处。
- 业务事件常量与 `GlobalEvent` 类型增补集中在所属模块的 `utils/*Event.ts`，框架事件的类型增补归 `kernel/framework/`。`features/` 和 `game/app/` 的 `this.emit`、`this.onEvent` 与 `GlobalEvent.instance.emit/on/once/off` 引用事件常量。目录和事件约定由[项目审计](tools/project_audit.py)检查。
- 业务窗口与专用资源归 `bundles/module/<模块>`。common 收跨模块控件，login 收登录、选服与首次入场资源，个人资料和设置归 role。`bundles/resources` 收共享素材包。两个父目录为普通目录。移动脚本、资源及目录时保留原 meta/UUID、人工编辑和包内加载地址，同步动态引用、生成输入及资源索引。
- 静态布局和样式写入 Prefab。新增或修改节点使用有业务含义的英文名称，调整名称时检查绑定、路径和动画轨道。业务列表采用 SuperScroll + SuperContent，Prefab 保存遮罩、格子、方向及间距，View 用 setData 提交数据。[列表维护](docs/super-scroll-authoring.md)
- 无状态工具优先命名 XxxUtils/XxxHelper，公开入口用 public static，内部辅助用 private static，私有构造防止实例化。有会话、缓存、请求或订阅的对象保留实例。删除或迁移前检查静态导入、动态路径、配置、工具、UUID 与真实调用方。
- 手写代码沿用所在文件格式，新建 TS/Java 默认四空格。方法间留空行，控制分支加大括号，多步副作用展开。限制编辑范围，保留生成文件、Prefab、Scene 和 meta 的原格式。

## 注释、简洁性与错误处理

- **前后端防护分工（前端简洁铁律）**：数值校验、权限、防重、幂等与并发安全由服务端权威兜底；前端代码以**人可读、人可控、简洁明了**为优先。前端仅保留信封/会话隔离、资产版本快照、换号清理与关窗取消监听等架构底线；**禁止**在前端为自家 Protobuf 回包手写逐字段范围/类型二次校验，**禁止**在 TS 类型明确的业务代码中使用无意义的 `Object.freeze`、冗余 `typeof`/`Number.isSafeInteger`/`Array.isArray` 判型，**禁止**在各 View/Controller 间复制粘贴大段 `bindClick`/`fitPanel`/`inFlight`/`pending` 样板（统一收口至基类或公共工具）。[前端简洁与防护分工](docs/development-conventions.md#前端简洁与防护分工)
- 新增手写源码有简体中文文件头，说明职责、调用入口及重要状态的归属。实际修改的既有文件若缺文件头，一并补齐。保留 shebang、必要许可证等首行位置。
- 公开入口、生命周期方法、核心业务方法及有复杂规则的私有方法写简明中文注释，说明用途与关键副作用；复杂函数注明单位、失败和并发边界。简单直白的 getter、显而易见的一行赋值和常规字段无需堆砌复述代码的注释。注释与实现同步，TODO 说明具体缺口。第三方、生成文件和不支持注释的资源除外。
- 使用 GlobalLog 的职责层、来源与严重级别。颜色集中管理。可恢复展示错误记录原因、返回明确状态，配置类重复异常按来源、错误码和配置键限频。协议信封非法、跨角色和资产版本异常应拒绝；日志输出故障不得改变业务结果，凭证脱敏，心跳默认静默。[日志约定](docs/development-conventions.md#日志分层颜色和失败处理)
- 玩家操作反馈走 GlobalUI.toast。三个场景提示槽可同时显示，满槽排队，同文案不合并。已由框架反馈的错误避免重复提示。发奖详情以真实回执为准。

## 协议、身份与状态

- 游戏业务走 WebSocket 子协议 `mxzg.protobuf.v2`。先改 `protocol/game.proto` 再生成 TS/Java，验证漂移与互通。禁止手改生成协议、复用字段号或增加 JSON/Base64、业务 HTTP 回退。[协议决策](docs/adr/0001-game-session-and-protocol.md)
- Protocol 登记真实消息。Controller 通过公共认证通道发送操作，初始化时登记回包与推送，在 onNotify 分派并提交唯一 Model；默认信任经 Protobuf 解码的自家服务端业务字段，不重复手写字段合法性校验。View 不收网络回包，不修改资产。按[固定通信与状态模板](docs/bag-mvc-maintenance.md#固定通信与状态模板)核对会话隔离、断线恢复和清理。
- 登录和鉴权携带完整快照，资产事务内递增持久版本，提交后通知。AssetStateBinding 校验归属和版本后批量交付。禁止用连接 ID 或 UI 序号代替资产版本，禁止恢复重复查库存的旧链。背包开关页和切分类只读 Model。[快照决策](docs/adr/0002-versioned-asset-snapshots.md)
- itemId 是物品配置 ID，instanceId 是以字符串传输的持久实例 ID，禁止转 number。普通物品按配置堆叠，期限物品逐件独立。期限自然日按 Asia/Shanghai 计算。
- 阵容保存进度归 FormationController/FormationSaveModel，权威阵容归 HeroRosterModel，未保存草稿归 FormationView。会话交付由 GlobalSocket 与 AccountController 处理，身份变化由应用协调。关页只解除页面监听和表现任务。

## 交付验证

检查正常入口、重复操作、异步迟到、关窗和换号。涉及资产写入时验证服务端权威、持久化与幂等。整理文档检查现行说明与链接，**禁止向 `docs/images/` 或 `docs/validation/` 新增截图、过程日志或一次性验收 JSON**（历史基线文件仅服务既有自动化测试）；涉及资源时验证脚本与 Prefab 绑定。交付说明改动、实际运行的检查结果和待手工复验的内容。
