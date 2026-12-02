# 英雄名册与实例

英雄名册归属当前区服的当前角色。同一英雄模板可以有多个持有实例。持久实例编号始终以字符串传输，阵容的站位、锁定和穿戴关系都指向具体实例。进化图鉴另按模板记录历史最高星级，遣散或消耗实例后仍可查已有图鉴进度。[快照类型](../client/assets/scripts/features/hero/data/HeroSnapshotData.ts)、[快照校验](../client/assets/scripts/features/hero/utils/HeroSnapshotUtils.ts)

## 快照归属

| 数据 | 实际写入与读取 |
| --- | --- |
| 持有英雄、状态和容量 | 登录、恢复及资产变动共用完整快照。应用校验角色归属与持久版本，英雄控制器提交只读名册。尚未同步容量时页面显示未同步状态。 |
| 主线阵容 | 已保存阵容随名册提交。编辑中的站位由布阵页持有，保存回执与服务端状态版本由布阵控制器跟进。 |
| 背包与装备 | 待穿普通装备由背包提供。英雄已穿的槽位、神装和圣器的实例关系随英雄状态更新。 |
| 召唤及图鉴 | 模块从同一快照读取召唤资格、冷却和图鉴进度；奖励弹窗展示本次所得，玩家重新登录后仍从快照恢复名册。 |

从[应用层资产提交](../client/assets/scripts/app/remake/AssetStateBinding.ts)、[英雄控制器](../client/assets/scripts/features/hero/HeroRosterController.ts)、[名册 Model](../client/assets/scripts/features/hero/HeroRosterModel.ts)可以跟到状态校验、提交和视图刷新。玩法操作与当前范围见[英雄养成与阵容](hero-lineup-contract.md)，传输格式见[通信契约](network-contract.md)。

## 原项目依据

旧客户端的分页名册和各恢复批次在原始核查记录。复验时按本次代码和环境重新执行专项。早期对容量、穿戴、进化和布阵的结论均对应其记录日期。
