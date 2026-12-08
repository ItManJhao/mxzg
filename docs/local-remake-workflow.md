# 开发机工作流

日常在本机 `hao` 工作树改客户端、协议、配置与服务端，用 Creator 预览和隔离角色验证。本机也可运行 Hao 个人服，供同事联调当前代码。内网共享构建与发布由独立打包机承担。[开发交接](handoff.md) · [脚本入口](../scripts/README.md) · [打包机交接](intranet-build-handoff.md)

## 环境与数据

| 用途 | 运行的代码和连接 | 数据归属 |
| --- | --- | --- |
| 日常开发 | 本机 Creator 预览 `localhost:7456`，仓库场景默认连接 `127.0.0.1:18080` 的后端 | 本仓库 `backend/.local/game.mv.db`，启停沿用原角色 |
| 隔离验证 | 当前代码，测试宿主只监听本机随机端口，使用宿主输出的预览链接 | 默认内存 H2。需要验证目标数据库时单独创建 MySQL 测试实例 |
| 个人服联调 | Hao 开发机可将本机工作树编译为个人服 JAR，区服 ID 为 `dev-hao`。从内网 H5 选中个人服后，浏览器直接连接该开发机 | `backend/.local/lan-personal/dev-hao/` 中的独立 H2、证书、已部署 JAR 与备份 |
| 共享验收 | 打包机按负责人确认的 `origin/main` 构建客户端与后端。游戏 H5 在打包机 18082，构建台在 18084 | 打包机维护共享测试库、发布产物和任务记录 |

协议或客户端有改动时，使用匹配版本的前后端。Creator 从场景的 `socketUrl` 取得选服目录。该值指向内网时，在页面选「Hao 个人开发服」可验证个人服后端，选「共享验收服」使用共享版本。提交游戏改动时，保留本机场景地址覆盖在工作区。个人服地址、启停脚本和共享目录登记见[本机脚本](../scripts/README.md)和[内网选服](intranet-build-handoff.md#在游戏里选择共享服或个人服)。

## 日常入口

1. 在本机仓库运行 `git status -sb`，确认 `hao` 跟踪 `origin/hao` 并识别已有改动。
2. 双击 [start-remake-backend.bat](../scripts/start-remake-backend.bat) 启动或复用本机后端。修改 Java 后用 [restart-remake-backend.bat](../scripts/restart-remake-backend.bat) 重新编译并启动。[status-remake-backend.bat](../scripts/status-remake-backend.bat) 可核对服务归属。
3. 打开 [client](../client/) 和 [MainScene.scene](../client/assets/scenes/MainScene.scene)。需要画面复验时通知负责人刷新资源并点「预览」，从实际玩家入口验证。
4. 结束时用 [stop-remake-backend.bat](../scripts/stop-remake-backend.bat) 停止该项目的日常后端。个人服有单独的启停脚本。

本机挂机优先使用 `backend/.local/idle-activity.yml` 中的开服资料与活动控制。启动时没有外部覆盖时，可自动补齐当前实例的缺失区服数据。排查领取时先核对实际目标库和服务配置，再查[活动维护](idle-activity-maintenance.md)与[挂机领取规则](main-chapter-idle-settlement.md)。

## 隔离角色验证

从仓库根运行下面的脚本。它先执行客户端与服务器的联调测试，通过后才启动内存 H2 并打印本次预览地址。[测试宿主](../scripts/start-socket-preview.ps1)

```powershell
.\scripts\start-socket-preview.ps1
```

使用输出中同时带 `mxzgTestApi` 和 `mxzgTestRun` 的完整地址。客户端核对本次实例身份后，使用独立会话存储，经 WebSocket 登录。验证一次扣费或发奖时，同时核对余额、物品、回执和重连结果。公会共享状态用同一隔离实例的两个角色验证。测试结束后停止本次宿主，内存数据随进程结束释放。[后端验证](../backend/README.md#独立-creator-预览) · [断线恢复](reconnect-recovery.md)

### 独立 MySQL

需验证 MySQL 锁、迁移或重启持久化时，在 `backend` 目录运行 `.\test-mysql.ps1 -MysqlHome '<MySQL 8.4 Windows ZIP 解压目录>'`。脚本创建回环实例、独立库和受限账号。需要联动 Creator 时追加 `-Preview`，按当次输出的链接和停止方式操作。历史验收和重跑条件见[后端说明](../backend/README.md#验证)。

## 技能演示与专项检查

Creator 项目扩展为 F9 技能台提供本机只读战报资源。样本来自后端测试输出，位置在 `backend/target`。重生成样本和查看独立战报的步骤见 [GM 技能演示](gm-development.md#技能演示的自动目录)。客户端从仓库根运行 `node client/tools/check-project.mjs --help` 查看专项。服务端、协议、文档和类型检查见[常用检查](handoff.md#常用检查)。

## 构建如何隔离

需要本机独立 H5 产物时，用 [build-remake-h5.bat](../scripts/build-remake-h5.bat) 在 `client/temp/remake-h5-project` 的隔离工程构建，输出到 `client/build/remake-h5`。构建使用 Creator 3.8.8、Node、项目依赖及 Python，环境覆盖参数为 `MXZG_CREATOR_PATH` 和 `MXZG_PYTHON`。固定场景和构建参数见[构建配置](../client/tools/remake-h5.build.json)，校验和产物身份见[集中构建说明](staged-resource-loading.md#集中构建)。

[start-remake-h5.bat](../scripts/start-remake-h5.bat) 使用 PATH 中的 Python 在 `127.0.0.1:18081` 提供静态包。默认远程 Bundle 地址为本机 7460，可在仓库根另开终端运行 `node client/tools/serve-remote-bundles.cjs client/build/remake-h5 7460`。前端使用已构建的文件，资源或脚本修改后需要新产物。共享验收版由内网构建台发布，按其前后端实际部署的提交号复验。[内网构建流程](intranet-build-handoff.md#从开发机发布内网验收版)

## 本机文件如何处理

玩法源码、Prefab 与配套 `.meta`、策划源、迁移、协议、生成工具和长期验收记录随 Git 管理。本机 H2、活动配置、证书和备份保存在各实例的运行目录。离线 JDK、Maven 与依赖在 `backend/.tools`，Creator 在开发期间使用 `client/library` 和 `client/temp`。清理时按文件用途确认，特别留意旧手机测试服和个人服快照也可能保存数据库、证书或指向主工具链的目录联接。具体位置见[脚本与运行文件清单](../scripts/README.md)。
