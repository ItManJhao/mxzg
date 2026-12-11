# 开发交接

在 `hao` 上先核对工作区并阅读[仓库约定](../AGENTS.md)。当前开放范围及优先级归[开发进度](development-progress.md)和[项目总计划](restructuring-plan.md)。

## 从哪里改

找到按钮所在的 View，跟进 Controller 的请求方法，再按协议名查服务端处理。返回链从 `onNotify` 到 Model 再到界面事件。跨模块依赖由[应用装配](../client/assets/scripts/game/app/ApplicationModules.ts)维护。

| 操作 | 入口 |
| --- | --- |
| 登录、选服、换号 | [AccountController](../client/assets/scripts/features/account/AccountController.ts)、[ServerSelectionController](../client/assets/scripts/features/account/ServerSelectionController.ts)、[GlobalSocket](../client/assets/scripts/kernel/network/GlobalSocket.ts) |
| 资产快照、连接恢复 | [AssetStateBinding](../client/assets/scripts/game/app/AssetStateBinding.ts)、[AccountOperations](../client/assets/scripts/features/account/AccountOperations.ts)、[断线恢复](reconnect-recovery.md) |
| 主城路由、预载与页面回收 | [HomeFeatureNavigation](../client/assets/scripts/game/app/HomeFeatureNavigation.ts)、[LoadingPlan](../client/assets/scripts/game/app/LoadingPlan.ts)、[GlobalUI](../client/assets/scripts/kernel/framework/ui/GlobalUI.ts)、[PrefabLoader](../client/assets/scripts/kernel/framework/assets/PrefabLoader.ts) |
| 社交、排行与任务 | 从主城路由进入各 Controller，再查[聊天](network-contract.md#聊天频道)、[排行](network-contract.md#主城排行榜)、[邮件与好友](network-contract.md#邮件与好友)、[每日与成就](network-contract.md#每日任务与成就) |
| 商店、锻造和派遣 | 从主城路由进入页面，再查[市场](network-contract.md#普通市场)、[黑市](network-contract.md#黑市)、[铁匠铺](network-contract.md#铁匠铺)、[酒馆](network-contract.md#酒馆派遣) |

### 玩法与资产

| 操作 | 入口 |
| --- | --- |
| 背包开箱、碎片合成、库存 | [BagController](../client/assets/scripts/features/bag/BagController.ts)、[背包与库存契约](bag-mvc-maintenance.md) |
| 英雄召唤、详情、升星、布阵 | [HeroRosterController](../client/assets/scripts/features/hero/HeroRosterController.ts)、[FormationController](../client/assets/scripts/features/hero/FormationController.ts)、[英雄与阵容](hero-lineup-contract.md) |
| 主线挑战、播放和领取 | [MainChapterController](../client/assets/scripts/features/battle/MainChapterController.ts)、[IdleClaimBinding](../client/assets/scripts/features/battle/IdleClaimBinding.ts)、[战斗与里程碑](battle-controls.md)、[挂机领取](main-chapter-idle-settlement.md) |
| 副本大厅和挑战 | [DungeonHallView](../client/assets/scripts/features/dungeon/ui/DungeonHallView.ts)、[DailyDungeonController](../client/assets/scripts/features/dungeon/DailyDungeonController.ts)、[TowerController](../client/assets/scripts/features/tower/TowerController.ts)、[ArenaController](../client/assets/scripts/features/arena/ArenaController.ts) |
| 公会成员、科技与活动 | [GuildView](../client/assets/scripts/features/guild/ui/GuildView.ts)、[公会玩法入口](guild-membership.md) |
| VIP、商业化和奖励 | [VipController](../client/assets/scripts/features/vip/VipController.ts)、[PromotionShell](../client/assets/scripts/features/commerce/ui/PromotionShell.ts)、[RewardBinding](../client/assets/scripts/features/reward/RewardBinding.ts) |
| GM 与战报演示 | [GmController](../client/assets/scripts/features/gm/GmController.ts)、[BattlePreviewController](../client/assets/scripts/features/battle/BattlePreviewController.ts)、[技能演示目录](gm-development.md#技能演示的自动目录) |

## 本机运行与独立验证

按[开发机工作流](local-remake-workflow.md)启动后端和预览。执行扣费、发奖、并发或重连操作时用独立测试角色和隔离库，结束时仅清理本次启动的宿主。修改服务端后检查进程及端口。修改运行态前端后通知负责人刷新资源并重新预览。共享版按[内网构建台流程](intranet-build-handoff.md)验收。

## V2 验收交接

交付记录实际版本、区服、角色、可复验入口及实测结果。海外化核对四语切换、重登、模板邮件、历史邮件原文和附件实际领取，新功能重点验简中及日语。商业化在隔离角色上验证扣费、发货、补单和重登，目标端视觉与交互由负责人验收。[多语言验收](localization-plan.md#交付与验收)

## 常用检查

| 范围 | 命令 |
| --- | --- |
| 客户端完整检查 | `node client/tools/check-project.mjs` |
| 客户端专项 | `node client/tools/check-project.mjs --suite <名称>`，用 `--help` 查名称。Python 解释器可用 `MXZG_PYTHON` 指定。 |
| Creator 类型 | Creator 3.8.8 自带 `tsc --noEmit -p client/tsconfig.json`，客户端专项 TS 配置为 `client/tools/tsconfig.remake.json`。 |
| 协议和生成物 | `node tools/generate_game_protocol.cjs --check`，配置漂移检查名见[配置维护](config-pipeline.md)。 |
| 后端专项 | 在 `backend` 使用 Java 21 和 Maven Wrapper，例 `.\mvnw.cmd -Dtest=MailServiceTest test`。 |
| 关卡诊断快照 | `node tools/audit_main_chapter_dependencies.cjs --write --snapshot=20261117-stage9`，快照写在 `client/temp/validation/`。 |
| 文档 | `node client/tools/check-project.mjs --suite docs`。 |

临时产物和截图放忽略目录。[自动化验证基线](validation/README.md)只维护现行测试的输入。
