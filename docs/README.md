# 文档索引

本页是仓库 Markdown 的入口。先用[项目总计划](restructuring-plan.md)选范围，查[开发进度](development-progress.md)确认当前行为，再用[开发交接](handoff.md)定位代码。启动、选服和隔离数据操作见[开发机工作流](local-remake-workflow.md)，共享验收版见[内网交接](intranet-build-handoff.md)。

## 项目与运行

| 主题 | 文档 |
| --- | --- |
| 仓库入口与约定 | [项目 README](../README.md)、[仓库约定](../AGENTS.md)、[领域词汇](../GLOSSARY.md)、[产品要求](product-requirements.md) |
| 当前范围和操作入口 | [项目总计划](restructuring-plan.md)、[开发进度](development-progress.md)、[开发交接](handoff.md) |
| 开发机、调试和共享验收 | [开发机工作流](local-remake-workflow.md)、[GM 与技能演示](gm-development.md)、[内网构建台](intranet-build-handoff.md)、[开发脚本](../scripts/README.md)、[区服重置](../scripts/server-reset/README.md) |
| 客户端、后端、配置目录 | [场景](../client/assets/scenes/README.md)、[客户端分层](../client/assets/scripts/README.md)、[客户端配置](../client/assets/scripts/game/config/README.md)、[后端](../backend/README.md)、[策划配置](../config/README.md)、[主城源配置](../config/client-maincity/README.md) |

## 架构和契约

| 主题 | 文档 |
| --- | --- |
| 应用、内核和开发边界 | [项目架构](architecture.md)、[开发约定](development-conventions.md) |
| 架构决策 | [游戏会话与协议](adr/0001-game-session-and-protocol.md)、[资产快照与版本](adr/0002-versioned-asset-snapshots.md)、[玩法会话生命周期](adr/0003-feature-session-lifecycle.md) |
| 网络与状态 | [网络契约](network-contract.md)、[断线恢复](reconnect-recovery.md)、[角色数据](role-data-contract.md) |
| 界面、国际化与奖励 | [通用 UI](common-ui-components.md)、[虚拟列表](super-scroll-authoring.md)、[Prefab 与弹窗](prefab-layout.md)、[奖励反馈](reward-feedback.md)、[多语言](localization-plan.md) |
| 配置和分段加载 | [配置生成](config-pipeline.md)、[分段资源加载](staged-resource-loading.md) |

## 按玩法查阅

| 主题 | 文档 |
| --- | --- |
| 背包与物品资源 | [MVC、库存事件、资源和自动图集](bag-mvc-maintenance.md) |
| 英雄和主线布阵 | [名册、快照、实例与布阵维护](hero-lineup-contract.md) |
| 主线和战斗 | [播放控制、统计和里程碑](battle-controls.md)、[战斗布局](battle-prefab-layout.md)、[待复验问题](battle-known-issues.md) |
| 挂机 | [领取、输入冻结和原版宝箱](main-chapter-idle-settlement.md)、[收益规则](idle-reward-rules.md)、[活动控制](idle-activity-maintenance.md) |
| 公会 | [成员、科技、副本、世界 Boss 与公会战](guild-membership.md) |
| 其他玩法协议 | [聊天](network-contract.md#聊天频道)、[排行](network-contract.md#主城排行榜)、[邮件与好友](network-contract.md#邮件与好友)、[每日与成就](network-contract.md#每日任务与成就)、[黑市](network-contract.md#黑市)、[铁匠铺](network-contract.md#铁匠铺)、[副本](network-contract.md#日常副本)、[竞技场](network-contract.md#竞技场)、[VIP](network-contract.md#vip-契约任务) |

## 验证与历史

- [自动化基线](validation/README.md)只存放现行测试读取的正式资源和动作基线。截图、日志、一次性报告和诊断快照留在忽略目录。
- [开服规则研究](research/day60-open-server.md)供历史配置核对。当前实现进度和排期分别以开发进度及总计划为准。
