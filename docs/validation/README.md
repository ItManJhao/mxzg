# 验收记录

从[当前开发进度](../development-progress.md)查阅各功能的验收结论。这里保留按批次记录的实际操作、环境、范围和结果。需要理解代码或日常操作时，从[项目文档入口](../../README.md)查找维护说明。

## 按批次查阅

- [11 月下旬玩法验收](development-history-20261130.md)包括公会战、世界 Boss、公会副本、女神、主城及副本玩法。梦境专项另有[301～600 层](dreamland-301-600-dependency-audit-20261126.md)和[601～1500 层](dreamland-601-1500-dependency-audit-20261126.md)的守军依赖与连战记录。
- [11 月 2 日](development-history-20261102.md)、[11 月 4 日](development-history-20261104.md)、[11 月 9 日](development-history-20261109.md)、[11 月 13 日](development-history-20261113.md)分别保留当时的进度。[早期总计划](restructuring-plan-history-20261113.md)记录当时的取舍。
- [名册与进化](hero-roster-history-20261104.md)、[主线与挂机](main-chapter-history-20261109.md)、[阵容](formation-20261030/README.md)、[列表](super-scroll-20261030/README.md)保留对应专题的样本与操作。
- [11 月战斗实现与验收笔记](battle-implementation-notes-202611.md)按阵型属性、技能结算与动作表现保留当时的样本和验证条件。
- 背包早期验收分为[基础 MVC](bag-mvc-20261030/README.md)、[库存事件](bag-events-20261030/README.md)、[标准模块](bag-standard-20261030/README.md)，退役调用见[旧链清理](module-cleanup-20261031/README.md)。

## 保留哪些材料

- 追查技术选型时看[原项目架构核查](architecture-review-20261102.md)，追查当时的加载问题看[资源加载审查](resource-loading-review-20261110.md)。两份材料保留当时的源码版本和判断。现行做法见[项目架构](../architecture.md)和[分段加载](../staged-resource-loading.md)。

- 保留正在被检查脚本读取的配置和资源基线。`battle-chapter10-20` 专项读取[第 9 关机器报告](main-chapter-dependencies-20261117-stage9.json)，用其原敌方及技能配置核对第 10～20 关的实现。
- 早期英雄、阵容与战斗规则的源码核查、旧协议和实测截图集中在[英雄与主线阵容历史核查](hero-lineup-history.md)。现行的英雄培养与协议入口见[英雄维护契约](../hero-lineup-contract.md)。
- 保留当前使用的[第 20 关机器报告](main-chapter-dependencies-20261117-stage20.json)和[可读汇总](main-chapter-dependencies-20261117-stage20.txt)，以及能证明特定结果的历史实测记录、截图、配置哈希和独立故障证据。
- 新增验收记录时，优先留下结果、实际输入、复验方法和少量关键截图。重复内容只留一份。中间尝试和可以重跑的日志留在本机临时目录。

## 历史关卡报告

初扫、接通第 4 关、接通第 5 关的三份完整 JSON 保存在 Git 提交 `66d337d58a4b84bad26a8f817007dd7f7c6c4222`。下列可读汇总继续留在当前目录。较早验收 JSON 中记录的原文件路径、命令和 SHA256 对应当时保存的版本。

| 批次 | 可读汇总 | Git 中的原 JSON |
| --- | --- | --- |
| 首次扫描 | [汇总](main-chapter-dependencies-20261117.txt) | `main-chapter-dependencies-20261117.json` |
| 第 4 关 | [汇总](main-chapter-dependencies-20261117-stage4.txt) | `main-chapter-dependencies-20261117-stage4.json` |
| 第 5 关 | [汇总](main-chapter-dependencies-20261117-stage5.txt) | `main-chapter-dependencies-20261117-stage5.json` |

需要读取原文件时，在仓库根目录执行以下命令。其他批次替换文件名即可。

```powershell
git show 66d337d58a4b84bad26a8f817007dd7f7c6c4222:docs/validation/main-chapter-dependencies-20261117-stage4.json
```

2026-11-18 清理了这 3 份大 JSON、11 张黑屏、重复或中间截图、2 份空日志和 3 份字节完全相同的重复日志，共 19 份。重复日志的引用已指向保留副本，其他历史验收记录仍分别记录各自的范围。
