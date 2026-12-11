# 新主线挂机累计与领取事务

创角即开始累计。客户端65秒可点，冒险点满额先确认，服务端从60秒起受理。服务端领取默认开启，可用 `MXZG_MAIN_CHAPTER_IDLE_CLAIM_ENABLED=false` 关闭。领取依赖可信开服时间与016、034、044三项活动控制。非生产启动可补齐本实例已启用区服的缺项，显式外部配置优先。生产区服由维护者提供可信数据。[活动控制](idle-activity-maintenance.md)

## 当前关卡目录、收益投影与开放范围

[export_idle_rules.py](../tools/export_idle_rules.py) 按 `chapterreward.reward_base/drop_group` 导出全局1～850关的基础收益、随机掉落与各难度，拒绝重复、断档和非法奖励。第21关使用自己的基础周期量，例如首项270，第20关为260。主线新挑战独立由 `mxzg.main-chapter.challenge-limit` 限制，默认连续开放1～550关，权威 `MainChapterState.challengeLimit` 缺失表示未同步。服务启动预检实际开放范围。缩小范围后，原待结算挑战和原回执仍可恢复。551～850的奖励与守军三字段映射待确认。[当前进度](development-progress.md)

角色尚未首胜时快照已有计时起点与VIP上限，收益关卡为0，速率与遇敌阵容为空。首胜后按当前最高已通关全局关卡投影基础速率及领取能力。只读快照使用服务器时钟和基础速率，领取在角色锁内读取完整输入。挂机遇敌战报供演出使用。挑战结算走 `chapter.claim`，独立里程碑使用配置键及V28回执。[主线里程碑](battle-controls.md#主线里程碑领取)

## 当前实现入口与开放边界

`MainChapterIdleStateRepository` 读取创角时间或已有累计。`MainChapterService` 在首次受理挑战或快速战斗时把起点写入唯一计时表，之后由 `MainChapterIdleClaimService` 在角色锁及 READ_COMMITTED 事务内消费。客户端从 GlobalClock 外推当前时长，在获得同步能力后通过 `IdleClaimBinding.begin` 打开或跳过冒险点确认，通过主线控制器提交一次。原累计和资产由状态推送或重连首包更新。[公共服务器时间](network-contract.md#公共服务器时间)

## 旧规则如何进入新事务

以下时间均为Unix秒；计算时间从服务器捕获一次，礼包、活动、VIP和实际发放共用这次时刻，不重复读取客户端时间。旧入口先后读两次时钟的微小差异不复制。

| 项目 | 当前事务语义及旧依据 |
|---|---|
| 时长 | `elapsed = frozenNow - startedAt`；负数作为状态/时钟异常拒绝，不能改成免费初始时长。`seconds = min(elapsed, 本次领取前VIP上限)` |
| 最低领取 | 服务端要求`seconds / frequency > 0`，当前frequency=60；0～59秒不改起点、不抽样、不存成功回执 |
| 基础奖励 | 使用`floor(seconds/60)`；成功后起点直接写`frozenNow`。例如119秒只结1次基础奖励，59秒不留待下次；超出VIP上限的时间也不保留 |
| 随机累计 | 将**截顶后的完整seconds**交给现有纯计算，包含基础奖励舍弃的尾数。例如119秒会累计119秒，不能只累计60秒 |
| 重置窗口 | 保存的是已结算秒数在43200秒窗口中的位置，不是现实世界每12小时定时清理，也不是可补发基础奖励的余数。刚好满窗先结旧窗，再清空该窗数量/未中计数 |
| 保底 | 按`item_group_type`保存原始掉落数量与连续未中次数，换关不清零。先检查类别上限，再保底/概率；一次数量允许越过上限，不能裁成上限后写回 |
| 收益关卡 | 在锁内按本次最高已通关关卡计算整段时间，不逐关分摊。挑战胜利已更新最高关，挑战奖励尚未领取不阻止使用新关卡 |
| 权益与等级 | 使用本次发奖前冻结的VIP、等级、世界、神职、礼包及三活动；本次经验升级不能反过来提高同次活动资格或重新计算收益 |
| 计算顺序 | 直接复用`IdleRewardUtils`：三活动016→034→044抽样，普通随机，神职；神职分项仍按基础→普通分窗→三活动，保留各自取整粒度 |

例如旧窗已累计43170秒，本次可领90秒：先对旧窗30秒按旧`round(30/60)`结算，再清计数，再算新窗60秒；最终窗口秒数60。不能先把90秒合并成一个随机片段，或只因真实时间跨了零点就清保底。

### 计时初始化与已有数据

新角色以 `game_role.created_at_seconds` 减配置的初始60秒作为累计起点。首次挑战前的登录、重登和状态推送均从该时间推得同一起点，展示无需写库。首次受理挑战时在角色锁内落库并登记资产版本。事务回滚后重试仍从创角时间起算。已有通关记录时必须读取既有累计，缺失即拒绝。

已有V17计时行保留原`started_at`，不能重新写成`now-60`或倒推未记录的首次挑战时间。未通过任何新领取事务的旧计时行，其新累计秒/计数初始化为0、空，操作版本从1开始：这是“新链未结算”的明确初值，不是旧玩家迁移或无活动兜底。缺行角色不能在领取请求中临时创建一份可领时长；有通关记录却无计时行时明确拒绝并排查。

历史角色若创角时间为 0 且没有任何累计记录，首胜前的快照省略时钟，首次受理挑战时以当时的服务器时间减配置的初始60秒作为起点。尚无累计记录时，正常运行拒绝未来创角时间，开发时钟覆盖保留原起点。已有时钟始终沿用原值，服务器时间若早于该值，领取返回 `IDLE_CLOCK_INVALID`。人工准备已通关的测试角色时，必须同时准备真实累计行。

## 持久状态与回执

V24维护唯一计时表与分类计数，V25维护成功回执。旧 `game_idle/game_idle_receipt/IdleService` 退役。

| 存储 | 当前字段和约束 | 所有者/更新条件 |
|---|---|---|
| `game_main_chapter_idle` | 原`role_id`主键、`started_at`；新增`operation_version`（持久正整数）、`drop_seconds`（0～43199）、schema_version/semantics_version及frequency_seconds/reset_seconds | 新主线挂机服务；成功消费或明确修正才递增operation_version，不因读快照、背包变化、选人或时间自然流逝递增 |
| `game_main_chapter_idle_counter` | `role_id + group_type`主键、`quantity`、`misses`，均非负；角色外键 | 同次纯候选返回后整组替换/删除，跟随计时行同事务提交；不能以关卡或掉落表ID代替旧类别键 |
| `game_main_chapter_idle_receipt` | `role_id + request_id`唯一；`receipt_id`唯一、请求格式版本/内容指纹、before/after操作版本、提交秒、提交资产revision、版本化结果与摘要 | 只保存成功提交的领取；角色与before操作版本再设唯一约束，防止不同request_id消费同一版本 |

`quantity`统计普通原始掉落，不含VIP/神职/活动加成；`misses`记录该类别连续未中。缺类别可表示尚未触发的0，但持久非法类别/负数不能当空；保留跨关类别，不能只加载当前关卡使用的类别后丢弃其他项。窗口格式或重置规则不兼容时停止新领取，不能用当前配置自动取模并清空计数。

选人仍归现有`game_main_chapter_idle_lineup`和阵容版本；遇敌战报不消耗累计状态。挑战结算、普通库存变化可能推进资产revision，但不推进挂机操作版本。技术修正若消费/改写累计状态，也必须增加操作版本并记录依据，不能让旧expected版本继续有效。

### 成功回执冻结什么

服务端存储版本化审计结果，不能把Java当前类的隐式序列化布局当永久格式：

- 请求名、请求格式、原`request_id`、`expected_operation_version`及规范内容指纹；指纹不含token、连接ID、Frame.id或客户端时间。
- 认证角色/区服、receipt_id、统一计算秒、旧起点、实际seconds、当时VIP上限、奖励关卡、操作版本前后及提交资产revision。
- 完整冻结Input和规则内容版本：世界实际采样值及时间、礼包原记录、三活动控制/期次/revision/适用原因/Drop，不能只存进程generation或配置文件名。
- 计算前后窗口/计数、普通分窗与三活动原始结果、各加成分项、最终理论奖励；继续保留既有Result的粒度。
- **真实发放结果**：酒馆截顶/满级忽略等处理原因、实际钱包/库存变化、独立实例ID与属性、经验前后和升级附赠。理论奖励、实际到账和升级附赠分开，不能据前端背包差值猜奖励。

历史重放直接读取并校验存储格式/摘要、归属和原请求指纹；不重读当前权益，不重新计算，不重新生成符文，不再次推进任何版本。存储损坏或未知格式明确拒绝。已提交V25回执验证原审计、摘要和关键列，按原规则版本重放。

成功回执无自动TTL。归档须保留可查询的原请求键、指纹、版本与可恢复结果。

## 协议与状态归属

[game.proto](../protocol/game.proto) 的 Frame 字段31～34依次承载领取请求、回执查询、历史领取回执和查询结果。

| 已实现消息 | 客户端可提交 | 服务端成功结果 |
|---|---|---|
| `chapter.idle.claim` | `request_id`、`expected_operation_version` | 冻结领取receipt：请求/回执ID、计算时刻/秒数/关卡、操作版本前后、提交资产revision、理论与实际奖励的必要展示数据及经验展示 |
| `chapter.idle.claim.status` | 指定`request_id` | `COMMITTED`及原receipt，或角色锁内确认的`NOT_FOUND`；只查指定业务操作，不查询库存或重新计算 |

角色来自认证上下文，不接收客户端角色、收益列表、关卡、时长、加成、随机种子或保底。操作版本须为显式存在的正整数；跟随当前int64安全整数校验，超过JS安全范围必须拒绝，不能静默舍入。持久实例ID仍以字符串传输。

`Frame.id` 关联网络往返，业务 `request_id` 由主线控制器为本次确认生成，服务端据此识别重复提交。`asset revision` 排序统一快照，`operation_version` 校验本次累计是否仍可消费。相同请求键携带不同内容会被拒绝。

通用 `RewardNotice` 保留可选的 `request_id=7` 作为请求关联。实时 `reward.granted` 与即时回包的实际量经同一奖励队列按 `receipt_id` 去重，资产版本达到要求且界面就绪后展示。

同一通知追加可选`role_upgrade=8`（RewardRoleUpgrade），运行时为`roleUpgrade:{beforeLevel,afterLevel}`，afterLevel须严格更高。摘要只从原actual.experience连续链的首尾等级提取并冻结，不读取最新角色等级或由升级赠钻反推。服务端及客户端校验安全整数、requested＝accepted＋ignored、等级不倒退、同级无升级赠钻、升级有实际接纳量，以及相邻前后等级/本级经验连续。原回执身份不变，通知和历史恢复的内容指纹均包括升级等级；不得为升级另建一笔反馈身份或队列。

现有`MainChapterIdleState`时间、rates、slots、lineup_version保留；已新增可选claim_state=9嵌套领取状态，包含格式版本、持久operation_version和明确的只读/允许请求模式。字段缺失、未知格式或默认0均不代表可领；当前request_mode为READ_ONLY/ENABLED。客户端对未知schema仅丢弃这项可选能力并限频记录，继续旧挂机演出。关闭服务端开关时保持 READ_ONLY。ENABLED 表示可尝试领取，完整权益在事务内读取。

只读快照不为计算“ready”而查询世界/礼包/三活动整套输入，避免未初始化活动阻断现有登录与挂机演出。只读rates也不升级为完整收益预报。客户端不需要窗口/保底的第二份权威副本。

Failure 分类包括 `IDLE_CLOSED`（新领取关闭）、`IDLE_VERSION_CONFLICT`（累计版本变化）、`IDLE_STATE_INVALID`（版本超出可消费范围）、`IDLE_CLOCK_INVALID`（时钟异常）、`IDLE_TOO_SOON`（未满周期）、`IDLE_NOT_AVAILABLE`（未首胜）、`IDLE_INPUT_UNAVAILABLE`（完整前置不可用）、`IDLE_REQUEST_CONFLICT`（同请求键异内容）、`IDLE_BUSY`（锁等待失败）。status与claim一样，在数据库事务内通过RoleRepository锁角色并重新鉴权，再查回执；不能只拿进程内锁或先查再锁。status不创建状态、不装配权益、不改revision。没有持久处理中记录时不虚构`PENDING`；锁超时返回BUSY，不能当成NOT_FOUND。`NOT_FOUND`只表示查询这一刻尚无已提交回执，不能证明原网络包以后不会到达。

### 最新状态与历史展示分开

`Snapshot`和`state.changed`已包含`main_chapter_idle`，继续复用。收到receipt只更新命令确认/历史展示，不能拿历史余额、旧起点、旧等级覆盖当前Model。统一快照仍经`AssetStateBinding`校验整包，再由模块Controller.onNotify提交唯一Model、最后通知View。

成功消耗挂机状态时，无论资产最终是否有正增量，都调用同事务`AssetSyncService.changed`一次；现实现同事务同角色去重递增统一revision。否则新的起点/operation_version会被GlobalSocket与AssetStateBinding的旧/同版过滤丢弃。回执重放/status查询不增加revision。

权威状态通过正常 `state.changed` 或重连鉴权首包提交。即时成功回包触发收取演出。通用奖励队列仍以 `assetRevision` 等待对应资产版本。

## 单次领取事务

新领取服务使用现有角色锁和同库事务，不把纯候选放入一个事务、资产放另一个事务。采用READ_COMMITTED，保持角色行锁作为本角色资产写入的串行边界。

1. 校验信封/请求形状，取得认证角色；锁`game_role`后重新鉴权，防止等锁期间会话撤销。按角色和request_id查询成功回执，核对指纹后直接返回；**这一步先于当前开关、权益可用性、expected版本和时长检查**，已提交结果不因当前活动失效或暂时关闭入口变成未领。
2. 仅对新请求检查入口开关、当前玩法资格、计时/累计格式及expected版本；不从缺行补免费起点，不因按钮禁用而省略后端校验。相同版本的两个不同请求只允许一个提交，后者明确版本冲突，不能悄悄按新起点再领。
3. 在锁内捕获一次`frozenNow`，从本次发奖前主线、角色及累计状态装配完整Input。先使用同次VIP上限截时并校验最低周期，再取得完整权益与适用结果；规则/输入无法确定整次拒绝，起点和计数不变。
4. 输入冻结后不再刷新权益。先预检**全部可能奖励**的类型、发放配置及支持能力，再调用现有纯装配一次；不能等概率抽到未支持类型才随机失败。候选生成后的倍乘/余额/合并数值仍须检查，失败回滚但不声称随机源倒退。符文等实例生成属于后续真实发放计划，需冻结其新增随机结果。
5. 在同一事务通过实际类型发放入口写钱包、角色经验/升级附赠、库存或实例；任何配置、容量、实例或SQL失败均回滚。禁止部分奖入账后跳过错误项，也不在提交后异步补发剩余奖。
6. 保存纯候选的窗口秒/计数，写`started_at=frozenNow`和`operation_version=before+1`，带旧版本条件更新必须恰好影响1行。调用AssetSync.changed（内部资产服务重复调用仍同角色去重），读出提交revision，保存完整实际结果和成功回执。回执写入或摘要校验失败同样回滚全部资产与状态。
7. 数据库提交成功后返回成功并发送统一状态通知。通知或回包缺失时，重连鉴权首包恢复已提交状态。后来快照的 revision 可以更高，历史回执保存提交时结果。

资产、累计和回执始终在同一原子提交内。客户端遇到未知结果时提示查看同步后的挂机状态。

### 与其他维护事务的锁关系

领取先锁角色，再读取主线、累计和资产记录；重复获得同一角色锁不另建并行事务。活动维护目前锁区服及控制，领取只读其一次完整已提交投影，不持有区服/控制写锁，不能增加“角色→区服”和“区服→角色”的反向等待。世界快照使用已提交采样，不是全服锁；V103 特权商城的权益写入也按角色锁串行，快战在同一次角色锁内按服务器时刻读取权益。

活动在读取后发布新revision，不追溯重算已冻结Input；这是一份已提交控制快照的领取，不承诺全服同一物理瞬间的跨表快照。回执保存确实使用的控制和世界信息，便于追溯。实例发放不能在角色锁内跨服务网络调用。

## 输入归属及冻结边界

以下是内部输入契约，实际类型见`IdleRewardInputService.Input`；MainChapterIdleClaimService 在原角色锁事务中冻结它并保存审计结果。客户端不提交加成、奖励数量或权威时钟。

| 输入 | 来源与所有者 | 当前冻结与校验 |
|---|---|---|
| 领取上下文 | 已认证角色、区服、请求标识及内容指纹 | 按角色/请求标识持久幂等；同标识异内容拒绝 |
| 计算时刻 | 服务端入口捕获一次Unix秒 | 本次Input与礼包/活动判断共用，不从客户端取值 |
| 主线与累计状态 | 当前主线所有者及V24挂机累计记录 | 角色锁内读取；实际挑战范围从权威主线快照取得，不能用说明页选中关卡；随机计数和操作版本随领取事务消费 |
| 基础配置 | 当前IdleRules投影 | 保留周期、基础资源、分类随机和保底；读取输入时不抽样 |
| 羁绊VIP | game_role.goddess_vip及goddessvip | 同次读取决定基础加成与最大秒数；正VIP缺配置拒绝 |
| 神职 | game_role.clergy_level及clergyprivilege | 0与未知等级分开；6/10累计条目独立返回，不能从900007库存反推等级 |
| 世界等级 | WorldLevelService的本区已提交快照及worldlevelgainexp | 未达等级门槛可明确不适用；达到门槛必须有可信快照。保留等级/采样及生成信息，不把进程代次当持久revision |
| 礼包 | PrivilegeGiftService的game_privilege_gift原始持有记录 | 保留字符串记录ID、重复配置、active及期限；endTime=0永久，否则now<=endTime有效，active不参与奖励过滤；读取不清理 |
| 三活动控制 | IdleActivityService的game_idle_activity_control和game_server.opened_at_seconds | 单次SELECT冻结16/34/44完整控制、期次及revision；缺区服、缺行、空表或非法字段均拒绝，不补“未发布” |
| 活动掉落规则 | 独立backend资源idle-activities.json | 保留等级门槛、轮次、原奖励、固定周期和明确概率；构造校验，不在输入查询中抽样 |
| 随机源 | 新领取由服务器提供，纯规则可注入 | 不来自客户端；成功回执重放不重新抽样 |

VIP最大时长已接入主线只读快照：0级21600秒、2级25200秒、13级64800秒。`IdleRules.roll`的原入口保留基础上限，重载接受同次权威VIP规则的最大秒数，已有18小时跨两次累计重置回归。羁绊养成写入有独立范围，领取读取现有持久VIP。

## 当前只读调用链

`IdleRewardInputService.current(roleId,nowSeconds)`在角色锁事务中读取角色上下文、一次世界快照、一次礼包持有快照和一次活动控制快照。Input冻结服务器秒、gifts、baseBonuses、clergyBonuses与ActivityInput；rulesVersion保留组合权益规则内容版本，新增idleRulesVersion单独保存普通挂机rules.data().version。IdleRewardUtils拒绝普通规则混版；查询不抽随机、不修改资产/计数/礼包或活动状态。

- `IdleRewardRules`保存system/goddessvip/worldlevelgainexp/clergyprivilege不可变规则。VIP0不追加；世界差按idx升序首个闭区间匹配，无区间明确不追加；神职合法0级与未知键分开。
- `WorldLevelService`在独立已提交只读事务中按本区前50名求平均，空服1，首次及后台每5分钟刷新已使用区服。成功提交后发布快照，失败使该区失效并保留重试入口。新回执已冻结实际输入，不只保存generation。
- `PrivilegeGiftService.held`只读全部原始持有记录；可信表零行才代表无持有，缺表/读取失败拒绝。`PrivilegeGiftRules`筛三个IDLE效果；先统一期限后适用配置，有效缺配置拒绝，过期未知配置可跳过。记录/条目各自取整，不混入BUY_GOLD，不按show_level排除已持有权益。
- `renewedEndTime`只计算有限期限覆盖与0天保留旧期限，不叠剩余、不套用期限物品减1秒。已落地的 V103 特权商城单独在 `PrivilegeShopService` 管理购买资格、订单和每日领取，通过 `PrivilegeShopRepository` 写入角色权益。挂机输入保持只读。
- 主线只读显示只调用maximumSeconds；不会为计时读取整套活动控制，基础rates和既有挂机演出保持独立。

## 活动只读输入与控制维护

V21将`game_server.opened_at_seconds`保留为NULL，并新增按server_id/activity_id唯一的`game_idle_activity_control`。**不seed控制行、不用迁移执行时间充当开服时间。** 每个区服必须有16、34、44三行明确状态；零行或缺一行代表未初始化，整次完整输入拒绝。显式publication_state=0才表示已确认未发布；它不等于旧活动status结算标记。

`IdleActivityService.current`一次联合查询读取区服开服时刻及完整三控制。已发布期必须包含start/end/clear秒、turns、turns_time、limit_days及持久revision；016/034轮次从1开始，044旧运营发布可保留0且掉落不使用该字段。未发布保留明确状态，不生成可计算期。`ActivityInput`冻结openedAt、确实使用的openDays及按016→034→044排列的entries，每项保留原Control、期次/revision、适用原因与适用时Drop。

适用判断依次排除未发布、记录期外、角色等级不足，再按负责人确认的Asia/Shanghai旧零点ceil算法计算一次开服日数，判断持久limit_days，最后精确选掉落行。记录期两端均含，clearTime不延长掉落记录期。016要求角色等级>1，034要求>10；044不增加角色等级门槛。适用时缺开服时刻或掉落轮次则整体拒绝，不回退零收益。

最低开服天数来自旧`PromotionControl.limitDays/limit_days`，由活动权威控制维护；不是`promotioncontrol.xlsx.open_server_day`，后者只在旧周期初始化时生成首期startTime。旧`BasePromotionService.getPromotionInfo/tryResetPromotion`会创建并按全局turns/turnsTime重置角色记录；新版当前只读投影控制轮次，不创建角色活动对象。当前初始化、发布和周期推进已归IdleActivityMaintenanceService；角色活动进度重置及清理副作用仍未接入，不由只读层承担。

`IdleActivityRules`保存纯掉落规则：016/034同轮次取最大idx行，044取最小idx行；固定次数和随机命中次数先相加，再倍乘原奖励列表。随机沿[0,1000000)抽样并用<=判断，显式0仍抽样且抽到0命中；实际随机周期60秒，源表“每5秒”仅保留差异记录。读取输入只查门槛和行，不调用drop。

`tools/export_idle_rules.py`默认检查和`--write`同时处理原idle-rules.json与独立idle-activities.json；活动定向读真实sheet及未标记gain_chance，不全局放开未标记列，不恢复客户端活动表。当前配置闭包见[配置管线](config-pipeline.md)。

### 区服控制维护

V21不预填开服时钟及三项控制，V22保存持久调度点与044可信发布版本、指纹和兑换配置。由 `IdleActivityMaintenanceService.initialize/configure/publish044/maintain` 先锁区服、再按16/34/44顺序更新。维护只变更区服控制，领取读取已提交投影。显式维护配置默认关闭，只作用于配置列出的区服。首次启动、循环0/1/2、严格 `now > next_start_seconds`、044同版幂等、有效期内开始不得后移、上海零点两类开服日算法及发布字段由[活动维护](idle-activity-maintenance.md#首期和周期边界)归口。

## 缺失与无加成必须分开

| 内部结果 | 当前示例 | 处理边界 |
|---|---|---|
| 可用 | 合法VIP0、神职等级、完整礼包表、完整活动控制及适用行 | 提供冻结输入；0必须是经验证的真实值 |
| 已确认不适用 | 明确未发布、记录期外、等级/开服天数不足、世界门槛未达、可信礼包表无持有 | 贡献0并保留原因；不用读取不适用活动的掉落行 |
| 无法确定 | 活动空表/缺行、适用时缺开服秒/轮次配置、缺表/读取失败、非法规则或世界快照不可用 | 整次完整输入拒绝；新领取事务回滚，不消耗起点、提交部分奖励或成功回执 |

自举或区服维护可建立缺项。领取始终要求持久开服资料与控制，主页维持基础速率和演出。

### 纯计算及随机口径

神职输入保留旧列表粒度：基础各项独立；普通随机在同一累计窗口先按物品合并，跨43200秒窗口仍分开；016/034/044分别保留整份倍乘后的奖励列表。之后拼接交神职逐分项ceil，不跨来源/跨窗口提前合并，也不把单次活动的每次掉落另拆为向上取整项。其他加成只以原基础资源为底数，各条独立截断，不连乘。

`IdleRewardUtils.calculate`已作为静态纯入口串联同一服务器随机源：先活动016→034→044，再普通随机，最后神职。抽样顺序与神职列表顺序分别保存；交给神职的原始列表依次是基础、普通分窗、三活动。活动使用Input已冻结的Drop静态计算入口，不查询current或重新选行；普通结果只使用baseRewards/dropRewards，不把已合并的roll.rewards重复加进总量。

Result冻结Input、关卡/本次秒数、计算前累计秒与counter副本、ordinary、按016/034/044排列的三份活动结果，以及outcome中的独立加成分项和最终总量。纯方法不读数据库/时钟、不提交资产；MainChapterIdleClaimService已在角色锁内校验原回执和操作版本后调用，再将真实发奖、累计消费及成功回执一起提交。候选本身仍不是到账证明。

首个抽样前统一校验完整三控制顺序、状态/期次/Drop的一致性、所有基础加成/神职条目、previous计数、时段及普通规则版本；还用冻结开服原值与同次秒核对日数，并拒绝明显矛盾的不适用原因。016/034具体等级资格仍归权威输入层，纯入口不认证或重查权益。可提前判定的非法输入不消费随机；晚期倍乘或合并溢出拒绝整份候选，previous保持不变，已消费的随机源不假装回滚。

随机消费沿各旧入口：普通lucky的0/百万概率短路不抽；权重沿旧Hutool的nextDouble乘总权重，单行也抽；数量上下界相同仍走nextInt(min,max+1)。活动0/百万及神职0/满概率仍按各自旧循环抽样，零秒不能整链提前返回而跳过已解锁神职的抽样。

## 真实发奖能力与边界

### 已实现的共享发奖与实际明细

`RewardGrantService` 接受服务端最终理论量、冻结服务器秒、酒馆上限及随机源。转交前按规则逐条取整，同ID理论量用精确加法合并。领取在抽样前按本关基础资源、当前掉落组的正式条目和适用活动行预检全部可能奖励。缺正权重表或权重溢出直接拒绝，支持类型以实际发奖配置和领域装配为准。

| 实际发放 | 规则与结果 |
| --- | --- |
| 金币/钻石900001/900002 | 持锁读取两余额，分别用精确加法校验后更新，任一溢出回滚两币种及版本 |
| 角色经验900003 | 使用 RoleExperienceService 与真实升级规则，记录前后经验、满级忽略和升级附赠钻石 |
| 英雄经验900101、普通装备与碎片 | 普通库存按配置堆叠，返回余额和原稳定记录ID，兼容 `stack:` 字符串 |
| 冒险点900401 | 本次最高已通关关卡冻结 `chapterreward.tavern_point_max`，例如前三关均11000。按剩余额度截取，超额时不倒扣，真实实际量及截顶原因入回执 |
| 精灵2000002 / type8 | 普通组1001的表10013可产生，由实例领域逐件生成记录，冻结实际UUID、能力和技能 |
| 期限 / type16、mode17 | 已配置的奖励走 TimedInventoryService，每件独立，期限按上海自然日 |
| 英雄 | 共享入口支持 type7 和已配置的定星英雄卡 type9。模板与真实新实例分开，沿[通用英雄发奖](battle-controls.md#共享英雄发奖和反馈) |
| 神装 | 共享入口支持指定道具910200 / type14，按实际抽中的模板汇总并生成独立实例 |

精灵、期限和英雄单笔各至多1000个实例，超限整单拒绝。普通物品及特殊类型分别校验，缺发奖路径时整单回滚。共享入口的持久幂等归外层业务。V25冻结挂机结果，逐关首通独立使用 `ChapterReceipt.actual=6`、基础 `rewards` 和升级 `bonuses`。历史结果使用写入口实际返回的 `requested/credited/ignored` 和原因，连同钱包前后、经验、稳定库存身份及各类实例持久保存，之后的资产变化或过期清理不能改写回执。

V26 `TavernPointService` 迁移已有900401记录的真实数量，合法0与超额均保留；仅无持久记录时按 `system.tavern_initial_item=2000` 初始化一次。GM、共享发奖和快照使用同一领域。初始化值不计入本次奖励。Snapshot 字段11的 `tavernPoints` 包含 `schemaVersion/adventureCount/limit`，未通关时上限取第一关。AccountModel 保存当前值，历史回执用于展示。达到 `adventureCount >= limit`、客户端等待门槛及 ENABLED 能力时先走通用确认。取消、点空白或换号清理确认。酒馆任务及扣点协议暂未开放。

### 嵌套事务与通知

AssetSyncService 通过 `TransactionSynchronization.suspend/resume` 隔离 REQUIRES_NEW 的去重集合，afterCompletion 只解除本事务的绑定。提交后的期限回收或阵容刷新可能另外推进资产版本。通知异常按角色隔离并记录，同事务其他角色仍获通知，日志异常不改变已提交结果。

### 精灵最小范围已实现

2000002真实生成、持久保存，资产快照同步到唯一 BagModel，背包显示只读实例详情。SpiritInventoryService 加入调用方事务并取得角色锁。普通 InventoryService 拒绝 type8 堆叠读写，GM 仅允许2000002走真实实例服务。发现既有错误堆叠时拒绝整包。

V23的game_spirit每件保存独立UUID、角色归属、能力/技能及未开放默认字段。Snapshot可选字段10的SpiritInventory显式schemaVersion=1，真实无持有返回空items；老协议缺字段在BagModel保留spiritSynced=false，不能冒充已同步空集合。初始化/推送/重连通过原AssetStateBinding、BagController提交唯一BagModel，不增加库存查询或发放请求。

同一角色单次grant至多1000只是内部技术批量保护，超限在抽样前拒绝，不截奖；不是持有容量。跨调用可以持有超过1000个合法实例。外层必须把返回的真实实例结果与业务回执同事务保存；本服务不独立提供操作幂等，重放不得再调用grant。

| 内容 | 当前实际依据及拟定边界 |
|---|---|
| 实例身份 | 持久字符串instanceId、角色归属、item/typeId、单abilityId、技能sort/skillId/level；同配置同属性的两件也独立，不能按itemId去重 |
| 旧新建默认值 | 未穿戴、位置0、经验0、洗练能力0、洗练技能空；保留事实不表示开放这些行为 |
| 容量 | 已核真实发放链无容量限制；分页大小不是容量，不另设本地格子上限或静默丢奖 |
| 随机顺序 | 每件先能力类型，再技能数量，再技能等级，最后技能ID；固定数量单项仍抽样，不因结果确定跳过随机 |
| 2000002技能 | 固定1技能；等级1/2权重8000/2000，各有49个不同技能ID；技能ID权重分别含1/3和1/5，不能均匀抽取。第二技能数组空，不扩大到高稀有双技能的重抽链 |
| 能力 | 4种类型均匀抽，稀有度2对应生命1476、攻击146、防御21、速度5；持久单能力ID，展示按稀有度＋能力ID读配置 |
| 配置闭包 | export_spirit_rules.py定向读三张精灵表及实际item/heroskill/language，保留未标记随机列；输出服务端spirit-rules.json和客户端spirit-display.json，默认检查、--write更新。统一export_gameconfig派生分支复用同一函数，不新增模块资源清单 |
| 幂等与同步 | 同事务插入实例并推进统一revision，读取/重连不重抽；独立实例集合经统一资产入口交唯一BagModel，不在页面维护另一份资产。V25冻结挂机实际结果，开发GM保留自身回执 |

旧源码存在描述符与展示类型不一致：真实Java生成/持久/回包始终只有一个能力，另一份proto及Lua描述符却写repeated；单个未packed整数在wire上兼容，但Lua转换保留数组，而RunesTipsCtr按标量查询，可能缺失基础属性展示。新版保持真实单 `abilityId`。旧实际画面仍待核对。

背包格隐藏精灵数量，详情按真实实例显示能力、精确技能名称、等级、全文和图标。[精灵详情绑定](bag-mvc-maintenance.md#物品装备与精灵资源归属)

## 断线、重启和换号恢复

1. 每次玩家确认提交一笔领取。客户端使用正常推送与重连鉴权同步。状态查询保留在服务端协议供原回执验证，前端不保存原单、补查或重发。
2. 状态推送先到就按快照更新累计、冒险点、钱包和库存。回包先到仍等统一快照交付资产。只丢领取回包时可能仍收到通用奖励通知。回包与通知都丢失时，普通重连或冷重登恢复真实到账，旧现场动画不补播。
3. 换号时由 `AccountController` 结束旧请求交付，应用清理确认窗和反馈。现场动画只交给发起时的页面显示期。

服务端按请求键返回已提交结果，并用操作版本保证同一份累计只消费一次。

## 旧版宝箱表现与配置

旧客户端相对 `client/cocos_mxzg/client/idle/src`。`layer/battle/BattlePanelLayer.lua:getBattleHarvestProgress/getBattleHarvestStatus` 计算从起点到服务器当前秒的累计，除最大时长后限制为0～100，再向下取整。整数百分比≤2、≤5、≤10和>10对应 `spine/res-block` 的 `normal-1` 到 `normal-4`，同档复用骨骼。计时以小时:分钟显示，累计严格大于 `battle_bubble_show_time=600` 秒才显示气泡。横向 `IdleProgress` 共用这一百分比。

`BattlePanelLayer.ccb` 的宝箱挂点包含 `menu.y=85`，640设计宽下相对面板中心的y为 `240+85-184.5=140.5`，`node_bubble` 无额外位置偏移。领取旧动作 `collect-N` 使用原档位，`normal-0` 的排队延迟1.5秒，2秒内普通刷新不覆盖收取动作。两段延迟均属于现场动画。旧 `BattleHandler.idleLineupAwardList/idleAwardReceive` 用3004读时钟、3005领宝箱，3002是挑战结算。旧 `BattlePanelLayer:onIdleReward` 检查 `idle_drop_frequency+5`，`goCoffeeCtr` 查 `tavern_point_max`，旧 `system.lua` 提供初始60秒、周期60秒与43200秒重置，`RoleVipService.getIdleMaxTime` 提供基础21600秒加VIP配置。旧5002与宝箱动画各自触发，新版按真实领取回包和通知处理。

挂机阵亡跟随旧 `BattleIdleLayer` 的 `HeroDead/HANG_HERO_DEAD` 与 `runResCollectAction`。每次8～12张图只从900001/900002/900003/900101中取，起点各轴偏移-49～50、缩放0.605～0.8，1秒到旧收集点(80,270)，缩放0.905～1秒至0.6。新版收集点(-240,85.5)由飞行显示类换算，正式挑战不触发，图标只演出。关页先标记行军显示释放再停止遇敌，避免把借出的英雄还给同帧销毁的槽。

面板中央章节图标沿旧 `btn_icon → onRewardInfo`。旧 `MissionRewardInfoCtr:updateScrollView` 分开显示首通奖励与挂机候选，后者按类型去重 `reward_base/reward_unique`。新版 `ChapterRewardInfoUtils` 投影原顺序下的全部850关，纵向关卡及横向产物用静态 Prefab 与 SuperScroll，物品说明复用只读 BagInfoView。候选清单表示关卡产物种类。

## 现场收取与通用反馈

主线控制器收到本次点击匹配的成功回包时发出 `main-chapter.idle-collection`，用回包的 `seconds/maxSeconds` 选择旧档位。通用队列独立等待 `assetRevision` 与界面就绪，按原 `receiptId` 合并即时回包与 `reward.granted`。新领取首次提交可发通用通知，读取或重放历史成功回执不发通知。

| 场景 | 当前行为 |
| --- | --- |
| 原主线页仍打开且就绪 | 播放收取，随后显示最新累计 |
| 成功消费但到账为零 | 可播放现场动画。实际物品或真实升级才弹通用反馈 |
| 原页已关、冷重登或回包缺失 | 权威快照恢复数据，旧现场动画不补播 |
| 战斗中、正在收取或节点未就绪 | 跳过本次现场画面，通用反馈仍独立交付 |
| 退出或换号 | 账号层终止旧结果交付，应用清理旧确认窗和反馈 |

真实升级用 RoleUpgradeView，其余获得用 RewardView；经验与升级附赠随原回执交付。开发入口 `previewIdleChest` 仅演示收取动画。[通用奖励与升级反馈](reward-feedback.md#升级信息与只读功能预告)

## 维护验证

[IdleClaimRecoveryPreview](../backend/src/test/java/com/funsgamex/mxzg/IdleClaimRecoveryPreview.java) 和 [idle-claim-live-review.cjs](../client/tools/idle-claim-live-review.cjs) 用回环地址、随机端口、独立 H2 和真实 WebSocket 重现正常领取、丢回包与通知、丢状态推送。

| 类别 | 必须验证 |
|---|---|
| 初始化/迁移 | 创角开始计时，挑战前重登可见同一起点，失败和首胜保留，既有 started_at 优先，未通关只计时，已通关缺行或格式损坏明确拒绝 |
| 时间/累计 | 0/59/60/64/65/119秒；VIP上下界、超限丢弃、负时钟；43199→43200整窗和跨多窗；基本尾数与随机累计分别核对 |
| 关卡/权益 | 挑战待结算时按最新通关关；升级使用发奖前Input；礼包到期秒、活动边界/缺行、世界失效；换关保底延续 |
| 幂等/并发 | 同ID同内容重放；同ID异内容；两个ID同expected只有一个成功；角色锁超时；提交后服务端重启；旧回执在权益失效/入口关闭后仍可恢复 |
| 原子性 | 每个资产/计数/回执写点注入失败；零正奖励仍消费版本；升级、截顶、实例生成中途失败无部分资产；回执损坏不重算 |
| 发放范围 | 枚举当前全部可能奖励类型；符文真实实例及随机属性/实例ID重放不变；酒馆满额/部分截顶；满级角色经验、升级附赠分别追溯 |
| 协议/恢复 | 生成无漂移及 TS/Java 互通，能力字段缺失保持只读，丢回包或推送后用常规鉴权快照恢复，重连无重复领取，换号隔离旧连接结果 |
| 同步/事务 | 提交后快照恰好回收期限物品或刷新阵容的嵌套事务；每笔真实写入推进正确revision，无重复或漏通知；历史receipt与最新快照分离 |
| 独立数据库 | 独立H2及独立MySQL复验锁、唯一约束、回滚和并发；不能用纯规则测试代替真实事务 |

## 源码阅读入口

新版路径相对仓库；旧版根为`G:/work/FsGame/Demo/mj/program`。后续核对以对应实现为准。

| 主题 | 实际入口 |
|---|---|
| 现有时钟/选人 | [MainChapterIdleService](../backend/src/main/java/com/funsgamex/mxzg/campaign/MainChapterIdleService.java)、[V17](../backend/src/main/resources/db/migration/V17__main_chapter_idle_clock.sql)、[V18](../backend/src/main/resources/db/migration/V18__main_chapter_idle_lineup.sql) |
| 累计/成功回执 | [MainChapterIdleStateRepository](../backend/src/main/java/com/funsgamex/mxzg/campaign/MainChapterIdleStateRepository.java)、[MainChapterIdleClaimService](../backend/src/main/java/com/funsgamex/mxzg/campaign/MainChapterIdleClaimService.java)、[V24](../backend/src/main/resources/db/migration/V24__main_chapter_idle_accumulation.sql)、[V25](../backend/src/main/resources/db/migration/V25__main_chapter_idle_receipt.sql) |
| 挑战/结算回执 | [MainChapterService](../backend/src/main/java/com/funsgamex/mxzg/campaign/MainChapterService.java)；challenge/settle/authorizedRole，不复用其历史state更新当前Model |
| 纯候选/输入 | [IdleRewardUtils](../backend/src/main/java/com/funsgamex/mxzg/campaign/IdleRewardUtils.java)、[IdleRules](../backend/src/main/java/com/funsgamex/mxzg/campaign/IdleRules.java)、[IdleRewardInputService](../backend/src/main/java/com/funsgamex/mxzg/campaign/IdleRewardInputService.java) |
| 发放/经验 | [MainChapterRewardService](../backend/src/main/java/com/funsgamex/mxzg/campaign/MainChapterRewardService.java)、[RoleExperienceService](../backend/src/main/java/com/funsgamex/mxzg/role/RoleExperienceService.java) |
| 精灵真实实例 | [SpiritRules](../backend/src/main/java/com/funsgamex/mxzg/spirit/SpiritRules.java)、[SpiritInventoryService](../backend/src/main/java/com/funsgamex/mxzg/spirit/SpiritInventoryService.java)、[V23](../backend/src/main/resources/db/migration/V23__spirit_instances.sql)、[同源导出](../tools/export_spirit_rules.py) |
| 版本与最新状态 | [AssetSyncService](../backend/src/main/java/com/funsgamex/mxzg/network/AssetSyncService.java)、[SessionSnapshotService](../backend/src/main/java/com/funsgamex/mxzg/network/SessionSnapshotService.java)、[GameSocketHandler](../backend/src/main/java/com/funsgamex/mxzg/network/GameSocketHandler.java) |
| 客户端边界 | [Protocol](../client/assets/scripts/game/protocol/Protocol.ts)、[GlobalSocket](../client/assets/scripts/kernel/network/GlobalSocket.ts)、[AssetStateBinding](../client/assets/scripts/game/app/AssetStateBinding.ts)、[MainChapterController](../client/assets/scripts/features/battle/MainChapterController.ts) |
| 唯一协议 | [game.proto](../protocol/game.proto)：Frame、Snapshot、MainChapterIdleState，两条挂机领取消息 |
| 旧服务端 | `server/mxzg-server/mxzg-gameserver/src/main/java/com/ayjs/mxzg/gameserver/module/battle/handler/BattleHandler.java:253–280、328–387`；同模块`service/RoleMissionService.java:90–103、155–188、238–257、277–294` |
| 旧按钮/计时 | `client/cocos_mxzg/client/idle/src/layer/battle/BattlePanelLayer.lua:110–115`；同客户端goCoffeeCtr的挂机配置判断 |
| 旧符文实例/酒馆 | `server/mxzg-server/mxzg-gameserver/src/main/java/com/ayjs/mxzg/gameserver/module/backpack/service/processor/ThingType.java:45`、`RuneProcessor.java:54–79`、`TavernProcessor.java:59–78`；`server/mxzg-server/mxzg-config/src/main/java/com/ayjs/mxzg/config/excel/cache/RunesTypeSysCache.java:46–78` |
