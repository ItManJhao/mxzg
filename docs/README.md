# 文档索引

本机开始一个玩法时，先看[项目总计划](restructuring-plan.md)选定范围，在[开发进度](development-progress.md)核对已接通的行为，再按[开发交接](handoff.md)定位代码。启动本机后端、选择个人服或准备隔离库见[开发机工作流](local-remake-workflow.md)。进入共享验收阶段再看[内网交接](intranet-build-handoff.md)。

## 文档归属

| 需要确认的事实 | 维护入口 |
| --- | --- |
| 架构约束、跨项目内核边界与前端简洁铁律 | [仓库总约束](../AGENTS.md)、[项目架构](architecture.md#跨项目可复用内核边界)、[前端简洁与防护分工](development-conventions.md#前端简洁与防护分工) |
| 名词如何使用、决策为何成立 | [业务术语](../GLOSSARY.md)、[游戏会话与协议](adr/0001-game-session-and-protocol.md)、[资产快照与版本](adr/0002-versioned-asset-snapshots.md)、[玩法会话生命周期](adr/0003-feature-session-lifecycle.md) |
| 当前可以玩什么、下一批做什么 | [开发进度](development-progress.md)记录已开放范围与缺口，[总计划](restructuring-plan.md)维护优先级和验收目标 |
| 从哪个文件改、如何运行 | [代码交接](handoff.md)、[开发机工作流](local-remake-workflow.md)、[内网构建台交接](intranet-build-handoff.md) |
| 自动化资源/动作检查基线 | [自动化检查基线](validation/README.md)（仅存放测试脚本读取的基线 JSON；历史截图与流水账已归档至 Git 历史） |

## 按任务查阅

| 要改的地方 | 说明 |
|---|---|
| 产品与技术边界 | [产品要求与已确认决定](product-requirements.md)、[模块职责与生命周期](architecture.md)、[开发约定](development-conventions.md) |
| 客户端工程目录 | [场景与启动](../client/assets/scenes/README.md)、[脚本分层](../client/assets/scripts/README.md)、[客户端配置读取](../client/assets/scripts/game/config/README.md) |
| V2 海外发行与商业化 | [多语言架构](localization-plan.md)、[方案 A 商业化排期](restructuring-plan.md#v2-商业化方案-a)、[V2 验收交接](handoff.md#v2-验收交接) |
| 通信、状态和恢复 | [网络契约](network-contract.md)、[断线恢复](reconnect-recovery.md)、[角色](role-data-contract.md) |
| 背包与资产 | [背包 MVC](bag-mvc-maintenance.md)、[库存事件](bag-inventory-events.md)、[英雄数据与实例](hero-data-contract.md) |
| 英雄养成、装备和布阵 | [当前操作与协议](hero-lineup-contract.md#当前代码与开放范围)、[神装四件套战斗效果](hero-lineup-contract.md#神装四件套战斗效果)、[阵容编辑](formation-ui-authoring.md) |
| 主城、社交与任务 | [聊天频道](network-contract.md#聊天频道)、[排行榜与点赞](network-contract.md#主城排行榜)、[邮件与好友](network-contract.md#邮件与好友)、[每日与成就](network-contract.md#每日任务与成就)、[酒馆派遣](network-contract.md#酒馆派遣) |
| 商店与合成 | [普通市场](network-contract.md#普通市场)、[黑市与每日任务](network-contract.md#黑市)、[铁匠铺](network-contract.md#铁匠铺)、[竞技场及其商店](network-contract.md#竞技场)、[公会商店与捐献](network-contract.md#公会成员与申请) |
| 界面、弹窗与列表 | [通用 UI 组件与陈列验收](common-ui-components.md)、[Prefab 与弹窗](prefab-layout.md)、[虚拟列表](super-scroll-authoring.md)、[全局反馈](architecture.md#全局反馈与开发入口) |
| 主线和战斗 | [里程碑](main-chapter-milestone.md)、[播放控制](battle-controls.md)、[战斗布局](battle-prefab-layout.md)、[统计](battle-statistics.md)、[待复验问题](battle-known-issues.md) |
| 挂机与奖励 | [领取事务](main-chapter-idle-settlement.md)、[挂机加成输入](idle-reward-input-contract.md)、[宝箱还原核查](idle-chest-audit.md)、[收益规则](idle-reward-rules.md)、[活动控制](idle-activity-maintenance.md)、[通用奖励与确认](reward-feedback.md) |
| 公会 | [建会、成员与大厅](guild-membership.md)、[商店与捐献](network-contract.md#公会成员与申请)、[科技升级与战斗加成](network-contract.md#公会科技)、[公会副本](guild-membership.md#公会副本)、[世界 Boss](guild-membership.md#公会世界-boss)、[公会战](guild-membership.md#公会战) |
| 副本大厅与竞技场 | [五类日常副本](network-contract.md#日常副本)、[幻境之塔](network-contract.md#幻境之塔)、[永恒梦境](network-contract.md#永恒梦境)、[勇者试炼](network-contract.md#勇者试炼)、[彩虹圣殿](network-contract.md#彩虹圣殿)、[竞技场](network-contract.md#竞技场) |
| VIP 等级与领奖 | [契约任务、累计条件与回包](network-contract.md#vip-契约任务) |
| 配置、资源和构建 | [配置生成](config-pipeline.md)、[加载与缓存](staged-resource-loading.md)、[自动图集](bag-auto-atlas.md)、[背包资源归属](bag-resource-inventory.md) |
| 内网打包机 | [Windows 打包机交接与发布流程](intranet-build-handoff.md) |
| 本机运行、GM和技能台 | [本机启停与独立验证](local-remake-workflow.md)、[GM维护](gm-development.md) |

## 记录怎样维护

优先级变化时更新项目总计划。功能接通后，在开发进度中写明验证过的操作、环境和已知缺口，并将协议或实现细节更新到对应专题。资产来源、Prefab 审查和检查输入保留在工具读取的路径。

**不再往 `docs/images/` 或 `docs/validation/` 写入验收截图、日志或一次性 JSON 报告**，历史证据均可在 Git 提交记录中查考。[自动化基线说明](validation/README.md)

[开服规则研究](day60-open-server.md) 继续作为历史配置核对依据。
