# 挂机活动控制维护

本文说明各区服开服时钟和挂机活动周期的维护方式。活动兑换与到期回收仍待接入，玩家领取由主线模块独立结算。11 月 13 日的控制初始化验证见历史记录。

## 修改入口

| 内容 | 位置与职责 |
|---|---|
| 可信启用配置 | [IdleActivityMaintenanceProperties](../backend/src/main/java/com/funsgamex/mxzg/campaign/IdleActivityMaintenanceProperties.java)：默认关闭，列出区服、真实开服时刻及可选044发布 |
| 启动与定时 | [IdleActivityMaintenance](../backend/src/main/java/com/funsgamex/mxzg/campaign/IdleActivityMaintenance.java)：Spring启动实际应用配置，默认每2秒只维护配置区服 |
| 非生产启动自举 | [IdleActivityBootstrap](../backend/src/main/java/com/funsgamex/mxzg/campaign/IdleActivityBootstrap.java)：缺少显式覆盖时，补齐本实例已启用区服的初始数据 |
| 唯一控制写入 | [IdleActivityMaintenanceService](../backend/src/main/java/com/funsgamex/mxzg/campaign/IdleActivityMaintenanceService.java)：区服锁、初始化、发布与单步维护事务 |
| 首期和循环规则 | [IdleActivityControlRules](../backend/src/main/java/com/funsgamex/mxzg/campaign/IdleActivityControlRules.java)：上海零点、精确long秒运算、三种循环策略 |
| 044内容校验 | [IdleActivityPublicationUtils](../backend/src/main/java/com/funsgamex/mxzg/campaign/IdleActivityPublicationUtils.java)：规范兑换JSON、发布日筛选和内容摘要 |
| 策划生成 | [export_idle_rules.py](../tools/export_idle_rules.py)：默认检查两份投影，`--write`更新；不手改生成JSON |
| 收益读取 | [IdleActivityService](../backend/src/main/java/com/funsgamex/mxzg/campaign/IdleActivityService.java)：只读快照，不承担初始化、换期或发奖 |

不新增HTTP管理接口或玩家消息。可信配置由服务维护者提供，不从客户端接收时间、发布版本或兑换内容。

## 显式配置

持续维护由 `mxzg.idle-activity-maintenance.enabled` 开启，默认关闭。2026-11-17 核对本机 local-1/2 的开服字段和控制均为空，按负责人确认使用当日上海零点初始化，044 明确未发布。已确认的资料保存在忽略提交的本机配置中，只适用于对应区服。

在忽略提交的`backend/.local/idle-activity.yml`保存明确配置，例如：

```yaml
mxzg:
  idle-activity-maintenance:
    enabled: true
    interval-millis: 2000
    servers:
      - id: local-1
        opened-at: ${MXZG_LOCAL1_OPENED_AT}
```

`MXZG_LOCAL1_OPENED_AT`必须是负责人确认的真实时间，带明确偏移，例如`2026-11-13T00:00:00+08:00`这种格式；示例日期不是日常服已确认日期。没有时区、缺日期、重复区服或非正检查间隔均拒绝。区服必须已在`game_server`存在。

`dev.ps1 run`在该文件存在且没有显式`SPRING_CONFIG_ADDITIONAL_LOCATION`时自动载入；文件缺失不创建，现有外部配置优先，退出后恢复终端环境。也可以在`backend`目录明确指定：

```powershell
$env:SPRING_CONFIG_ADDITIONAL_LOCATION = 'file:./.local/idle-activity.yml'
.\dev.ps1 run
```

显式路径缺少文件时 Spring 启动失败。相同开服时刻重启保持已有周期，显式配置与持久开服时刻冲突时拒绝启动。

## 非生产启动自举

未启用显式维护且没有选定外部 `idle-activity.yml` 时，非生产服务默认在启动时初始化本实例已启用的区服。个人服先登记自己的区服，再初始化该区服。区服事务优先保留已有开服时刻，只在缺失时使用当前区服时区的自然日零点，默认时区为 `Asia/Shanghai`。016、034 和 044 只插入缺失行，新增 044 处于未发布状态。读取挂机输入时仍要求持久控制完整。

启动时通过 Spring 选择的外部 `idle-activity.yml` 优先，即使文件为空或只列出部分区服。启动器引用可选文件但实际文件缺失时，可继续自举。设置 `MXZG_IDLE_ACTIVITY_BOOTSTRAP_ENABLED=false` 可关闭补齐，`production` 始终排除自举。世界等级由已提交角色生成，真实空服的初始等级为 1。

## 044发布

用户已确认：同时保存并校验非空兑换配置，仅开放控制维护。需要发布时，在对应区服下增加`activity44`；省略它不撤销已有发布，也不会每次启动重置为未发布。

```yaml
        activity44:
          version: 1
          start-at: ${MXZG_ACTIVITY44_START_AT}
          end-at: ${MXZG_ACTIVITY44_END_AT}
          clear-at: ${MXZG_ACTIVITY44_CLEAR_AT}
          limit-days: 0
          exchanges:
            - idx: 1
              item: '[{"item_type":900001,"item_num":2}]'
              cost: '[{"item_type":901702,"item_num":1}]'
              limit: 5
              mark-icon: 0
              show-mark: 0
```

这里的数量只是格式样例，不是已确认的正式活动数值。实际时间与兑换内容由真实运营配置给出，不以测试夹具发布日常活动。

- `version`是每服044单调递增的发布意图版本。同版本同内容重放不重置开始标记；同版本异内容和旧版本拒绝。新版本内容完全相同只确认新版本，不把它当新一期。
- `start <= end <= clear`，允许相等。旧活动仍处于`[start,clear]`时，新开始时间不能后移；同开始时间修改内容仍是同一期，不能把控制`revision`当作新期次。
- 每项保存旧`idx/item/cost/limit/mark_icon/show_mark`六字段。`item`必须是非空物品数组文本，`cost=[]`可明确表示无成本；数量必须显式存在且非负，0项保留，不当缺失或删掉。可选`chance`缺省0，原值保留但不在发布时抽样。重复兑换键、坏JSON、未知物品字段和越界数值拒绝。
- 规范化只统一JSON键序、空白及缺省chance，不合并或重排列表。发布摘要不含`version`，不依赖全局JSON缩进选项。
- 当前只做旧结构与数值完整性校验，不校验美术存在性，也不恢复兑换资格、次数、物品消耗或发奖。

## 首期和周期边界

| 活动 | 当前真实控制依据 |
|---|---|
| 016 | 开服第1天，记录7天、清理期2天、间隔0，循环类型0、最大轮次1 |
| 034 | 开服第9999天，记录7天、清理期0、间隔0，循环类型0、最大轮次1；最大轮次来自`promotionpve`，不是掉落表 |
| 044 | 运营发布，无策划循环参数；控制轮次可为0 |

首期开始是开服当天上海零点加`(open_server_day-1)×86400`，轮次身份时间等于首期开始。周期字段用long精确运算，034远期时间不得复制旧int的2038溢出。

每次维护只在`now > next_start_seconds`时推进一轮，不一次跳到当前期。循环0到最大轮停止，1复用末轮，2回第一轮。新一轮以先前持久的next为开始，不用新配置或当前时钟重算旧调度点；新轮掉落配置缺失使整服本次事务回滚。当前真实0/1轮配置结束后不会自动开启第二轮。

044发布将next设为start；严格到`now > start`时才令`turnsTime=start`并清空next。空next表示开始标记已消费，不是“资产已清理”。记录期起止秒仍均包含；clear不延长掉落记录期。

两种开服日算法分别保留：挂机资格是上海零点差的ceil，零点整秒仍属于前一天；044发布筛选是两个上海零点的实际秒差除86400向0截断、取绝对值再加1。后者不是带符号日期差，开始早于开服不自动拒绝；默认兑换配置只覆盖1至99999，超出时拒绝发布。历史夏令时按实际秒差计算，不替换为纯日历天数差。

当前016/034的星期限制均0。旧非零星期分支存在周日处理疑点，新初始化遇到非0会明确失败，未擅自修复或忽略限制。

## 数据与事务

V22只增加持久调度点及044发布元数据，不给旧记录猜next，也不默认填开服时间。已有已发布循环记录缺少冻结next会拒绝，须核对其真实来源；普通读取仍将空/缺控制与明确未发布分开。

每服先锁`game_server`，再按16/34/44顺序维护控制。`configure`把同服初始化和可选发布合并为一个事务；发布失败不留半份初始化。不同区服各自提交；启动先检查整份配置格式，数据库冲突仍按服报错，不承诺跨服原子提交。

控制revision表示控制变化，publication_version表示运营配置意图，turns/turnsTime表示旧期次身份，三者不互相替代。只读Input与纯计算保留冻结快照，之后维护不会修改已经返回的对象。

活动周期维护只更新区服控制。宝箱发奖和资产版本由领取事务处理，角色创建后即开始计时。领取默认开启，可通过 `MXZG_MAIN_CHAPTER_IDLE_CLAIM_ENABLED=false` 关闭。[挂机领取与持久回执](main-chapter-idle-settlement.md)

普通快速战斗在角色 20 级开放，英雄详情已支持普通升级和装备穿脱。三者各由所属玩法处理资格、消耗和资产同步。[主线快速战斗](network-contract.md#主线快速战斗) · [英雄培养](hero-lineup-contract.md#当前代码与开放范围) · [普通装备穿脱](hero-lineup-contract.md#普通装备穿脱)
