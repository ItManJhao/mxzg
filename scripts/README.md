# 开发机脚本入口

本机在 `hao` 工作树开发。玩法迭代使用本机后端与 Creator 预览，同事需要联调后端改动时再更新 Hao 个人服。脚本按自身位置定位工程，可从资源管理器直接启动。[开发机工作流](../docs/local-remake-workflow.md)

## 日常开发与验证

| 操作 | 入口 | 使用范围 |
| --- | --- | --- |
| 启动或复用本机后端 | [start-remake-backend.bat](start-remake-backend.bat) | 默认监听 `127.0.0.1:18080`，使用日常开发库 |
| 查询状态、重新编译启动、停服 | [status-remake-backend.bat](status-remake-backend.bat)、[restart-remake-backend.bat](restart-remake-backend.bat)、[stop-remake-backend.bat](stop-remake-backend.bat) | 脚本核对端口与进程归属，保留角色数据 |
| 使用独立角色复验 | [start-socket-preview.ps1](start-socket-preview.ps1) | 执行客户端登录与背包联调检查，随后启动随机回环端口的内存 H2 测试宿主 |
| 按需构建、运行本机 H5 | [build-remake-h5.bat](build-remake-h5.bat)、[start-remake-h5.bat](start-remake-h5.bat) | 用于明确需要 H5 产物的测试 |

Creator 预览地址为 `http://localhost:7456/`。场景的 `socketUrl` 决定从哪台服务器读取选服目录。仓库默认地址是 `ws://127.0.0.1:18080/api/v1/game/socket`。本机联调共享目录可用 `wss://192.168.0.38:18082/api/v1/game/socket`，提交玩法改动时将这个地址覆盖留在工作区。[MainScene.scene](../client/assets/scenes/MainScene.scene)

## Hao 个人开发服

个人服 ID 为 `dev-hao`。同事打开打包机的 `https://192.168.0.38:18082/index.html`，选择「Hao 个人开发服」后，浏览器直连开发机 `192.168.0.33:18083`，角色保存在开发机的独立 H2。若前端或协议也有改动，应使用与该后端匹配的 Creator 预览或 H5。选择「共享验收服」则使用打包机已部署的前后端和数据库。[内网选服与区服登记](../docs/intranet-build-handoff.md#在游戏里选择共享服或个人服)

| 操作 | 入口 | 结果 |
| --- | --- | --- |
| 编译当前工作树并更新个人服 | [update-dev-hao.cmd](update-dev-hao.cmd) | 桌面「MXZG 一键编译并启动个人服」使用此入口。编译包含已保存的未提交修改，成功后备份旧库与 JAR，再替换和启动 |
| 启动上次已部署的个人服 | [start-dev-hao.cmd](start-dev-hao.cmd) | 运行本机独立 JAR，带内网 GM 开关 |
| 查询、停止个人服 | [status-dev-hao.cmd](status-dev-hao.cmd)、[stop-dev-hao.cmd](stop-dev-hao.cmd) | 查询 PID、WSS 地址或停止本机 `dev-hao` 实例 |
| 仅编译候选 JAR | [Manage-DevHao.ps1](Manage-DevHao.ps1) 加 `-Action BuildOnly` | 输出到 `backend/.local/dev-hao-build/`，正在运行的个人服使用已部署的版本 |

共享验收服由打包机读取 `origin/main` 后构建部署。内网构建台位于打包机 `192.168.0.38:18084`。共享服与个人服各自管理数据，专项清档见[清档工具说明](server-reset/README.md)。

## 开发机与打包机的文件清单

下列路径相对于开发机仓库根目录。它们的用途决定了哪些文件可以重新生成。

| 开发机本地路径 | 内容与维护方式 |
| --- | --- |
| `backend/.local/game.mv.db`、`backend/.local/idle-activity.yml` | 日常开发角色和活动配置。备份 H2 前先停止对应实例 |
| `backend/.local/lan-personal/dev-hao/` | 个人服的已部署 JAR、H2、证书、口令、日志和更新前的备份 |
| `backend/.tools/`、`backend/target/` | 离线 JDK、Maven 与依赖，以及日常后端的运行类路径。使用中的服务依赖这些文件 |
| `client/temp/dev-hao-handoff/mxzg-phone-wifi-ca.cer`、`client/local/mxzg-lan/shared-lan-ca.cer` | 开发机与打包机各自的公开 CA，导入前核对指纹 |
| `backend/.local/dev-hao-build/` | 可重新编译的个人服候选包，结束相关构建后可清理 |
| `client/temp/phone-wifi-h5/`、`client/temp/build-console/` | 早期本机手机联调和构建台的库、证书、任务记录及镜像。仍需启动旧手机测试包时使用 [start-phone-h5.cmd](start-phone-h5.cmd)。保留需要的存档、证书与任务记录再处理旧目录 |
| `client/temp/dev-hao-run/` | 早期个人服快照。源码归档和快照的 `backend/target/` 可重建。快照中的 `backend/.local/` 可能有旧库与证书，`.tools/` 可能含指向现用 Maven 仓库的目录联接，归档时单独核对 |
