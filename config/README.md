# config

策划表在 `gameconfig/*.xlsx`。这是工程内的源，本机路径 `G:\work\FsGame\Project\mxzg\config\gameconfig`。当前主城的三份特殊投影输入在 [client-maincity](client-maincity/README.md)，与部分 XLSX 的已知版本差异先保留当前状态，后续专项核对。

`tools/export_gameconfig.py --list` 列出当前导出的表及其读取依据。范围由 schema、源码、专项检查和规则投影共同决定。`--check-scope` 只读核对范围，`--all` 用于在 `client/assets` 之外归档全表。正常导出保留现有 meta 和 UUID。[配置与资源维护](../docs/config-pipeline.md)

`gameconfig/`、`client-maincity/` 和明确放行的生成/检查输入进 Git；其他本机配置仍忽略。`ip2region.db` 留在本机，不放进这个目录的版本库。
