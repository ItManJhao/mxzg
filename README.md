# mxzg 游戏开发仓库

本机在 `hao` 开发玩法，使用 Cocos Creator 3.8.8、TypeScript 和 Java 21 / Spring Boot。界面与交互对照正式服，数值和规则对照原项目。客户端和服务端共用一份 WebSocket + Protobuf 契约。[仓库约定](AGENTS.md) · [技术架构](docs/architecture.md)

## 回到玩法开发

公会副本已接入原表 220 位首领。公会世界 Boss 已接入每日挑战、掠夺、双榜和结算邮件。下一批推进公会战。[当前进度](docs/development-progress.md#当前可用范围) · [项目总计划](docs/restructuring-plan.md#公会扩展)

1. 在本机运行 `git status -sb` 核对开发分支和已有修改。用[开发交接](docs/handoff.md#从哪里改)定位玩家入口、控制器和服务端用例。
2. 日常启动[本机后端](scripts/start-remake-backend.bat)，由负责人在 Creator 打开 [Remake.scene](client/assets/scenes/Remake.scene) 并预览。核对选服目标后登录。验证扣费、发奖、多人争抢和重连时，使用带独立角色的[隔离预览](docs/local-remake-workflow.md#隔离角色验证)。
3. 按改动运行[专项检查](docs/handoff.md#常用检查)。需要同事联调时可提供本机个人服。负责人确认合入 `main` 后，由独立打包机读取 `origin/main` 构建共享验收版。正式发布由负责人另行确认进入 `online`。[本机和内网的分工](docs/local-remake-workflow.md#环境与数据) · [内网验收交接](docs/intranet-build-handoff.md)

## 仓库目录

| 目录 | 开发时从哪里找 |
| --- | --- |
| [client](client/) | `assets/scripts/features/<模块>` 放页面、Model 和 Controller，`assets/bundles/module/<模块>` 放专用 Prefab 和资源，共用素材在 `assets/bundles/resources`。 |
| [backend](backend/README.md) | Java 玩法代码在 `src/main/java/com/funsgamex/mxzg`，数据库迁移在 `src/main/resources/db/migration`，隔离回归在 `src/test`。 |
| [protocol](protocol/game.proto)、[config](config/README.md) | 联网改动先查 `game.proto`，数值改动先查策划源和生成范围。[配置维护](docs/config-pipeline.md) |
| [tools](tools/)、[client/tools](client/tools/) | 配置导出、协议生成、资源审计和客户端专项检查。 |
| [scripts](scripts/README.md) | 本机后端与个人服的编译、启停和状态查询。 |
| [docs](docs/README.md) | 玩法进度、计划、架构和专题。按批次留存的证据在 [docs/validation](docs/validation/README.md)。 |

旧项目工作目录为 `G:/work/FsGame/Demo/mj/program`，用于查原客户端、服务端和策划依据。新版开发工作目录为 `G:/work/FsGame/Project/mxzg`。
