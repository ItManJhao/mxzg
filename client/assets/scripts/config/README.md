# 配置源码入口

游戏代码通过 `GameConfig` 查询已经安装的共享配置。`GConfig` 定义生成后的表类型和地址。修改字段、导出范围和资源准入时，从生成输入改起。[配置生成与资源维护](../../../../docs/config-pipeline.md)

| 工作 | 维护入口 |
| --- | --- |
| 改启动加载顺序 | 应用层的 [LoadingPlan](../app/remake/LoadingPlan.ts) 安排登录前的启动表与进入主城前的配置包。[RemakeConfigUtils](../app/remake/RemakeConfigUtils.ts) 装配 Creator 读取器并准备配置包。 |
| 查策划数据或格式化展示值 | [GameConfig](GameConfig.ts) 校验、安装并提供只读查询，[ConfigTextUtils](ConfigTextUtils.ts) 处理已经核对的顺序占位符。 |
| 判定主城入口 | [CityNavigationUtils](CityNavigationUtils.ts) 读取入口条件和系统门槛供地图、底栏及导航查询，[EntryGateUtils](EntryGateUtils.ts) 判断等级与开服日。 |
| 核对资源与动作 | [PrefabCatalog](PrefabCatalog.ts) 维护资源身份，[PrefabPlanUtils](PrefabPlanUtils.ts) 提供准入查询；修改清单后重新生成。[BattleTimingUtils](BattleTimingUtils.ts) 提供战斗动画基础时序。 |
