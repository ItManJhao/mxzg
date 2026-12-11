# 自动化检查基线目录

本目录保留 37 份自动化测试读取的资源与动作基线，包含 JSON 与压缩 JSON。用例位置分别在 `client/tools/` 和 `tools/`。这些输入用于自动化回归，历史过程及人审验收资料通过 Git 历史追溯。

| 正式基线 | 用途 |
| --- | --- |
| [特效已审增量](effects-approved-delta-20261117.json.gz) | 原始 JSON 经固定时间戳 gzip 压缩。资源范围检查先解压再以原有断言验证 5,718 项增量及 12,841 项虚拟还原。 |
| [主线第 10～20 关依赖](chapter-stage10-20-dependencies-20261117.json) | 保留该用例读取的关卡与关联技能字段。关卡检查继续验证 11 关、12 模板、24 技能、旧覆盖与资源路径。 |

## 维护铁律

- `docs/validation/` 与 `docs/images/` 不收一次性 JSON、截图、控制台日志或日期流水。客户端临时报告位于 `client/temp/project-checks/`。主线依赖诊断使用 `--write --snapshot=<标签>` 把快照写入 `client/temp/validation/`。
- 变更测试基线前确认实际消费者和覆核口径。压缩输入对照解压后 SHA-256，字段或关卡裁剪逐项核对断言输入及覆盖。
- 当前可用范围与已知缺口集中在[项目进度](../development-progress.md)和[战斗待复验问题](../battle-known-issues.md)。
