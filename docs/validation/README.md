# 自动化检查基线目录

本目录仅保留供 `client/tools/` 与 `tools/` 自动化检查脚本直接读取的 37 份历史资源/动作基线 JSON 文件（用于 `current-resource-scope`、`common-atlas`、`ui-static`、`battle-*-actions` 等回归检查）。

## 维护铁律

- **禁止新增临时文件**：严禁再向本目录或 `docs/images/` 提交截图、控制台日志、一次性验收 JSON 或日期流水账。
- **历史追溯方式**：早期分批验收截图、日志与阶段历史快照已于 2026-12-01 清理出工作树，如需查考可通过 Git 历史检出。
- **验收记录口径**：现行可玩范围与已知缺口统一维护在[当前项目进度](../development-progress.md)与[战斗待复验问题](../battle-known-issues.md)。
