# 游戏通信与统一状态契约

游戏业务共用 WebSocket 与 Protobuf。模块 Controller 发送请求和处理回包，View 通过 Controller 发起操作。各入口的开放与验证范围见[开发进度](development-progress.md)。

各玩法的自然日、周界和期次由 `GameClock` 的区服时区统一解释。本文上海日界的示例采用默认 `Asia/Shanghai`。服务端可用 `MXZG_SERVER_TIMEZONE` 配置其他时区，客户端继续用权威 Unix 时间戳处理倒计时。

普通操作每次确认发送一次，资产以在线推送或正常重连鉴权首包为准。同步快照后刷新唯一 Model，成功回包仅用于本次反馈。布阵等服务器阵容版本后出战，战斗按原 battleId 回包和快照确认结算。冷重登首次进入主线才处理快照中的待结算战斗。详见 [断线恢复](reconnect-recovery.md)。

## 原项目初始化依据

旧源码根目录：G:/work/FsGame/Demo/mj/program。

- mxzg-protofiles/protofiles/game/Login.proto 的 1001 仅返回 rid/time/status 等登录确认，不含完整背包。
- client/cocos_mxzg/client/idle/src/net/RoleResponse.lua 的 login 先请求 GReqRoleInfo（2001）；roleInfo 接收并写角色，再发送 GReqBackPackList（5001）。LoadingSceneCtr 等待角色、英雄、背包初始化完成。
- server 的 module/backpack/handler/BackPackHandler.getBackPack 返回完整库存 5001；module/backpack/observer/ThingObserver 监听增加/消耗，在变化时主动发送 GResBackpackGain（5002）。旧 BackpackResponse.backpackGain 更新 Player 与界面。
- 5001 是全量，5002 的 num 是有正负的变化量，并含提示类型（0 静默、1 弹窗、2 文字）。不能把旧版说成完全不发请求的登录首包，也不能把所有变化都交由客户端主动查。

新版把旧版分散初始化请求合并为登录成功的同一条回包；后续仍由服务端主动同步。当前同步采用带持久版本的完整状态，而非无版本增量。通用获得反馈由 `reward.granted` 提供。

## 唯一协议与入口

[game.proto](../protocol/game.proto) 是唯一字段契约，proto2 + 强类型 oneof。入口 /api/v1/game/socket，子协议 mxzg.protobuf.v2；文本、错载荷和超限帧拒绝，不提供 JSON/Base64 回退。生成：node tools/generate_game_protocol.cjs；校验追加 --check；Java 由 Maven 自动生成。

| name | 方向 | 数据与作用 |
|---|---|---|
| servers.list | 请求/响应 | 匿名读取 Servers.items 开放区服，读取后关闭目录连接 |
| session.login | 请求/响应 | local 开发身份交换；account/serverId/clientInstanceId → Accepted，其中 session 是凭证、initial 是统一状态 |
| session.authenticate | 请求/响应 | 有效令牌恢复连接；Accepted.initial 已包含统一状态，无额外同步请求 |
| session.heartbeat | 请求/响应 | 已鉴权连接保活，并用回包的 serverTimeMs 校准公共时钟。默认不打印 |
| session.kicked | 服务端事件 | 清理对应账号，停止自动重连，回登录 |
| state.changed | 服务端事件 | 事务提交后的完整 Snapshot；角色、库存、英雄、阵容、主线共用持久 revision |
| role.name.random | 请求/响应 | 获取当前区服可用的随机候选名，回包携带 `nickname` |
| role.name.set | 请求/响应 | 提交 `nickname` 首次命名，昵称与 `Role.first_named` 随统一角色快照更新 |
| role.welcome.claim | 请求/响应 | 空请求领取一次新手赠礼，回包与 `reward.granted` 共用同一奖励回执。领取状态和资产随统一快照更新 |
| reward.granted | 服务端事件 | 原发奖事务提交后的通用显示反馈；沿原业务receiptId去重，不是资产增量 |
| hero.summon | 请求/响应 | `requestId`、奖池 `pool`、次数 `count` 和已确认的最高钻石 `maxDiamonds`。服务端返回抽取顺序、实际英雄和消耗。积分兑换使用同一入口，次数为 1 |
| hero.summon.normal | 请求/响应 | 普通单抽按钮提交 `requestId`。到期优先免费，冷却中按配置扣券。服务端返回本次实际英雄、积分和资产版本，同一编号重放原结果 |
| hero.summon.first | 请求/响应 | 旧免费首抽指令，保留既有编号重试语义，只允许免费首抽 |
| hero.summon.first.status | 请求/响应 | 按同一角色和原 `requestId` 查询成功回执，供断线与重登恢复 |
| hero.level.upgrade | 请求/响应 | `requestId`、英雄实例 `heroId`、原等级 `expectedLevel` 与升级级数 `levels`；服务端计算成本，提交后返回原回执 |
| hero.level.upgrade.status | 请求/响应 | 同一角色按原 `requestId` 查原升级回执 |
| hero.stage.advance | 请求/响应 | `requestId`、英雄实例 `heroId` 和原阶 `expectedStage`。服务端按当前等级、星级和费用校验，返回原进阶回执，统一快照刷新阶级与库存 |
| hero.stage.advance.status | 请求/响应 | 同一角色按原 `requestId` 查进阶回执。重连首包仍直接提供当前成长状态 |
| hero.lock.set | 请求/响应 | `requestId`、实际英雄实例 `heroId` 和目标 `locked`。服务端按角色归属设值，重放返回原回执，新状态由统一快照交付 |
| hero.star.upgrade | 请求/响应 | `requestId`、英雄、原星级、各配方行的素材实例和替代选择。按旧配方结算，回复实际星级和已返还道具，完整资产以统一快照为准 |
| hero.awaken.select | 请求/响应 | V131 的 `401/402`。按角色串行保存 `heroId`、`baseIndex` 和 `specialIndices`，可传 `expectedCostDiamonds`。回执带 `roleId`、`requestId`、`heroId`、`awaken`、`costDiamonds` 和 `assetRevision`。 |
| dragon.status | 请求/响应 | 复用空请求，返回 `DragonState`（403），含角色、资产版本、服务端时间、开放状态与完整圣龙进度。 |
| dragon.shop.buy / dragon.level.up / dragon.room.upgrade / dragon.identify.* / dragon.relic.* | 请求/响应 | 10 个写请求分别用 404–413，统一返回 `DragonReceipt`（414）。详见[圣龙](#圣龙)。 |
| hero.jewel.change | 请求/响应 | 以操作枚举区分单槽、批量和合成，提交所见槽位与原项或目标配方；回执保留本次选择，统一快照携带英雄的已镶宝石 |
| hero.god-equipment.change | 请求/响应 | 真实神装实例和英雄部位；替换时带当前槽内实例，卸下仅传当前占槽实例 |
| hero.god-equipment.draw | 请求/响应 | 单次或十次与玩家确认的钻石上限。神装实例、宝箱进度和普通奖励由同版本快照交付 |
| hero.god-equipment.shop.buy | 请求/响应 | 商品编号、份数和当前上海日周期的结束时间。服务端复核价格、限购和门槛，扣碎片并发放石头或真实神装实例。购买次数随 `godEquipment.shop` 同步 |
| hero.artifact.change | 请求/响应 | 英雄部位、动作及必要的圣器实例或升星素材。激活槽位、持有与装备关系随 `artifacts` 同步。相同请求编号只返原结果 |
| hero.equipment.change | 请求/响应 | `requestId`、`heroId` 和 `action`。单穿使用背包堆叠字符串 ID。单脱使用槽位、穿戴实例 ID 和操作时的原配置 ID。批量穿脱由服务端按当前状态执行 |
| market.list | 请求/响应 | 空请求获取本角色的普通市场货架、刷新次数和成交价 |
| market.buy | 请求/响应 | `requestId`、`shelfVersion`、`productId` 和 `count`；服务端按当前货架结算 |
| market.refresh | 请求/响应 | `requestId` 和 `shelfVersion`；服务端按免费次数及付费配置刷新货架 |
| dungeon.{gold,experience,hero,fetter,spirit}.list | 请求/响应 | 空请求获取对应类型的关卡、每日胜次、下次报价、奖励预览和准入状态 |
| dungeon.{gold,experience,hero,fetter,spirit}.challenge | 请求/响应 | `requestId`、`stageId`、`sweep`、`maxDiamonds`，回包携带原战报或扫荡结果、实际发放及该类型最新次数 |
| formation.power | 请求/响应 | `requestId` 和最多六名当前角色持有的不同英雄 ID；用主阵容评分方式返回 `power`、`assetRevision`，并回显 `requestId`、`heroIds`。空阵容为 0；不保存草稿、不改变历史战力 |
| formation.save | 请求/响应 | 当前角色主线阵容保存；requestId 持久幂等，回执不代替统一快照 |
| chapter.challenge | 请求/响应 | 按服务端当前开放范围挑战（默认连续第 1～850 关），权威输入与持久战报 |
| chapter.claim | 请求/响应 | 指定主线战报的幂等结算；不是挂机宝箱领取 |
| chapter.replay | 请求/响应 | 恢复既有持久战报，不重新计算或发奖 |
| chapter.milestone.claim | 请求/响应 | 以 rewardId 领取达成的里程碑，返回原持久回执和实际到账 |
| chapter.milestone.claim.status | 请求/响应 | 查询同一 rewardId 的原成功回执，冷恢复使用 |
| chapter.firstreward.claim | 请求/响应 | 以绝对关卡号 `chapter` 领取独立通关奖励，同一角色和关卡复用原成功回执 |
| chapter.firstreward.claim.status | 请求/响应 | 查同一绝对关卡号的独立领取回执，用于重登和断线恢复 |
| bag.fragment.combine | 请求/响应 | 每次确认发送一次，携带 `requestId`、`itemId` 和合成次数 `quantity`。服务端校验资格、扣除碎片并生成实例，即时成功回执交通用获得窗 |
| bag.fragment.combine.status | 请求/响应 | 服务端支持按同角色原 `requestId` 查询，供联调和幂等检查。当前玩家端断线后通过鉴权首包更新库存和名册 |
| chapter.idle.encounter | 请求/响应 | 已通关主线的挂机遇敌演出战报，不结算资产 |
| chapter.idle.claim | 请求/响应 | requestId＋expectedOperationVersion → 冻结历史到账；默认开启，受服务器开关和可信输入约束 |
| chapter.idle.claim.status | 请求/响应 | 只查指定requestId的COMMITTED/NOT_FOUND，不查库存、不抽样或创建计时；锁忙不能返回NOT_FOUND |
| battle.preview | 请求/响应 | 当前已保存阵容按全局关卡idx进行开发只读试战；未支持依赖拒绝，不推进通关或发奖 |
| gm.status、gm.grant | 请求/响应 | 非生产默认开启的开发数据准备，production 不装配 |
| gm.level.set、gm.chapter.set | 请求/响应 | 使用持久请求编号设置当前角色等级或下一主线挑战关卡，提交后同步统一快照 |
| gm.time.get、gm.time.set | 请求/响应 | 查询或设置开发进程的游戏时间，设置参数为 Unix 秒，0 恢复系统时间，响应返回 Unix 毫秒和是否有偏移 |

inventory.list、session.sync 已删除业务处理，鉴权后请求返回 UNKNOWN_MESSAGE。未恢复玩法不得借旧 CampaignApi、IdleApi、HeroLevelApi 发请求或通过回调更新资产；这里只列 Protocol.ts 实际登记的消息。

## 信封和业务载荷

`Snapshot.hero_summon=12` 携带两种免费单抽的服务器 Unix 秒、积分兑换门槛和实际点数消耗，以及祈愿资格结束时间。客户端按公共服务器时钟和统一快照显示价格，按服务端回包展示实际获得的英雄。服务端重新核算费用，在同一事务内保存扣款、英雄、积分、保底进度和回执；相同编号及参数重放原结果，变更参数会被拒绝。断线后通过鉴权首包刷新资产。积分检查累计实付和神职等级，祈愿购买随支付接入。

`MainChapterState.firstRewardProgress` 提供独立通关奖励的 `claimedChapters` 与 `eligibleChapters`。服务端以绝对关卡号查表并下发当前可领集合。旧首包缺字段视为尚未同步。领取后同时检查原关卡回执、统一版本和已领集合，里程碑仍用自己的配置 ID 与已领状态。

`HeroFragmentCombineReceipt` 冻结合成次数、实际扣除量与创建的英雄实例。客户端核对原消费参数及统一资产版本后提交通用反馈，库存和名册由快照更新。每次确认只发送一次。断线后鉴权首包刷新资产，服务端保留原请求号回执查询。

`HeroLevelUpgradeReceipt` 保存原请求、角色、英雄、起止等级、配置版本和提交后的资产版本。HeroLevelController 接回包后通知详情展示本次光效，等级、钱包和英雄经验由统一快照更新。

`HeroEquipmentChangeRequest` 的 `EQUIP` 使用背包堆叠的 `equipmentId`，装备部位读取策划配置。`UNEQUIP` 同时核对 `equipmentId`、`slot` 和 `expectedTemplateId`，防止槽位保留实例 ID 时卸下已经换上的装备。`EQUIP_ALL` 和 `UNEQUIP_ALL` 只携带英雄和动作。每笔事务提交背包扣还、槽位和原回执，重复相同请求参数返回原回执，复用请求号却修改参数会被拒绝。

`HeroEquipmentChangeReceipt` 保留原选择、`roleId`、`assetRevision` 和 `changed`。无变化时保留当时的版本。最新槽位与已恢复面板属性随 `Hero.equipment` 和 `Hero.panelStats` 下发。可选 `HeroPanelStats.power` 使用服务端针对当前面板的个人战力，旧快照缺字段时保留未同步状态。普通穿脱无须补查库存。

通用奖励事件为 Frame 字段35 reward_notice，携带 schemaVersion、receiptId、roleId、assetRevision、mode 和实际到账量。可选 request_id=7 关联原请求，role_upgrade=8 携带升级前后等级。GlobalSocket 校验认证连接，RewardController 接收通知，按已提交资产版本和 receiptId 交付共享队列。回执重放或 status 查询不重复发送奖励事件。见 [通用发奖反馈](reward-feedback.md)。

Frame 的 version=1，kind=request/response/event，name 是 Protocol.ts 统一登记的消息标识。id 关联单次请求，不是持久幂等键。成功响应含 ok=true/body，无 error；失败 ok=false/body=null/error。connectionId 标识当前连接，不是资产版本。令牌只在消息体，不放 URL、不打印。

Accepted={connectionId,roleId,serverTimeMs,initial,session?}。统一 Snapshot 包含 role、heroes、inventory、revision，并扩展 timedInventory、heroRoster、mainFormation、mainChapter、mainChapterIdle。协议字段名及是否可选以 game.proto 为准；Codec 向应用提供 camelCase，不把缺失可选状态当作全零或已同步。heroes 是真实名册，空数组表示没有英雄，不是预留字段。

Snapshot字段11为可选TavernPointState tavern_points，解码为tavernPoints={schemaVersion:1,adventureCount,limit}；两数均为非负安全整数，合法超关卡上限不裁回。服务端同一角色锁中读取当前独立余额及已通关上限，初始化/变更后统一推进revision；不能用900401普通库存或reward.granted实际增量当当前点数。客户端缺字段清为未同步，已提供但坏格式拒绝整包；新格式快照同时携带900401库存也拒绝。旧成功回执保持原冻结内容，包括旧actual.stacks中的900401，不能因此回写当前资产。未新增酒馆请求或HTTP查询。

role 包含身份、区服、等级、金币、钻石，以及基础资料 basics（经验、奖杯、头像/形象/头像框、语言、创建/登录秒和当前级经验门槛）；字段依据见[角色基础契约](role-data-contract.md)。inventory 为 Item{itemId,quantity,instanceId?}[]，数量是正整数绝对值，空数组表示已确认没有库存。期限物品使用独立 timedInventory；配置 ID 与持久实例 ID 不混用，实例 ID 保留字符串。revision 来自 game_role.state_revision（V6），是安全整数；不与 BagModel 本地界面 revision、阵容 version 或连接 connectionId 混用。

## 初始化与同步调用链

1. ServerSelectionController 在客户端配置的入口匿名请求 `servers.list`。共享服的条目省略 `Server.socket_url`，个人服的条目携带管理员登记的 WSS 地址。选服后，GlobalSocket 向对应实例发送带有该区服 ID 的 `session.login`；断线后在签发凭证的实例发送 `session.authenticate`。个人服接入与证书配置见[内网打包机交接](intranet-build-handoff.md)。
2. 服务端解析身份，持有角色串行锁完成接管；旧凭证撤销，旧连接收到 kicked。读取数据库一致快照，随成功响应一次返回。
3. GlobalSocket 校验请求、连接、角色与完整数据。AccountController 接纳账号时在同一通知批次调用 AssetStateBinding。
4. AssetStateBinding 在任何模块提交前校验完整角色、普通/期限库存、英雄、阵型、主线/挂机状态、持久版本与当前身份。通过后在同一通知批次把原始帧定向交给 RoleController、BagController、HeroRosterController、MainChapterController 的 onNotify；模块更新唯一 Model 后通知界面，非法整包不得先提交部分资产。
5. 背包打开、切页签、再次开始游戏均不查库存。断线保留已同步数据，重连鉴权首包整体恢复；登出或切服清理旧状态。重复/较旧版本被应用丢弃。

## 公共服务器时间

游戏应用向 GlobalSocket 注入 [GlobalClock](../client/assets/scripts/kernel/core/GlobalClock.ts)。连接校验通过后，登录、鉴权和心跳回包的 `serverTimeMs` 校准同一份时钟。两次回包之间用单调时钟计算经过的毫秒，缺少单调计时器的平台累积引擎帧时间。连接结束后，`nowSeconds()` 返回 `null`，直到新连接完成鉴权。连接代次和请求编号校验同样适用于心跳。

背包期限展示与挂机累计读取 `nowSeconds()`，统一使用 Unix 秒。快照自己的时间字段用于校验同包的期限和累计起点，业务结算以服务端事务时间为准。

## 服务端提交边界

业务用例持有角色行锁，在同一事务修改钱包/库存。RoleRepository、InventoryService 通过 AssetSyncService.changed 同事务递增版本；一事务同角色只递增一次。提交成功才发布 Changed，处理器读取已提交完整状态并发送 state.changed。回滚不会留版本或推送，发送失败不重做业务，重连读数据库恢复。

当前只支持单进程在线表；离线不积压资产事件，完整快照恢复不依赖内存历史。尚无多实例消息协调、生产渠道登录、生产 WSS 发布验收；不得描述为已可上线。任何新增资产写入必须接入此事务出口，不得直接 SQL 改资产绕过版本同步。

## 普通市场

打开市场或连接恢复后，通过认证连接请求 `market.list` 取得权威货架。货架返回原商品配置 ID、实际成交价、奖励数量、已购数量和限购。免费次数、当日已用付费次数、各自上限及两个恢复时刻也由服务端下发。时间为 Unix 秒，免费次数已满时下次恢复时间为 0。

购买和手动刷新核对当前角色与货架版本，使用 `requestId` 保存成功回执。相同编号和参数重试返回原结果，货架变化后按新货架决定下一次操作。回包的 `state` 用于刷新货架，`assetRevision` 对应当时的资产提交。免费刷新沿用当前资产版本。购买和付费刷新后的钱包及库存使用 `state.changed` 或重连首包，成功购买由原事务发送一次 `reward.granted` 打开通用奖励窗。

## 英雄升星与觉醒

`hero.star.upgrade` 沿用原有请求。仅 `heroawaken` 与可升 12★ 正式模板的 58 名交集开放，角色达到 130 级或世界等级达到 110 级即可。升至 13★ 需要同模板 6★、同系 9★ 各一名，后者可用 `901809` 代替，另耗 25,000 进阶石和 40 钻石星痕。升至 14★ 前名册至少已有 3 名 13★ 及以上英雄（含本体），需同模板 6★、任意 10★ 各一名，无替代，另耗 30,000 进阶石和 10 觉醒之魂。

登录、重连和 `state.changed` 的英雄快照中，未选时省略 `Hero.awaken`（字段 14）。选定后基础属性下标 0–3 取一项，特殊属性下标 0–9 取两项，互异且按升序回传。首免可显式报 0，换组消耗 1,000 钻。重复方案拒绝 `HERO_AWAKEN_UNCHANGED`，报价过期拒绝 `HERO_AWAKEN_COST_CHANGED`。同角色同请求号按实例、基础项、有序特殊项和报价重放，异参拒绝 `IDEMPOTENCY_CONFLICT`。角色锁内保存选择、更新战力和资产版本并冻结回执，提交后推送完整快照。已冻结战报与分享镜像保持原值。

## 圣龙

V132 使用 [game.proto](../protocol/game.proto) 的 `GameEnvelope` 字段 403–414。角色 85 级且世界等级至少 1 时，首次查询或首次成功写入建立圣龙档案。门槛前查询返回 `open=false`。登录、读取战力和开战均不自动建档。角色等级与开放条件依据 `main_dragon`（索引 127）。配置由[同源导出脚本](../tools/export_dragon_rules.py)生成。

| 字段 | 操作 | 请求与返回约定 |
| --- | --- | --- |
| 403 | `dragon.status` | 空请求用字段 16，返回 `DragonState`。含服务端秒值、成长与鉴定室进度、活动槽、保底、四格圣物、图鉴、特权截止、商城额度及累计充值。 |
| 404 | `dragon.shop.buy` | `count` 为正整数。鉴定室内的隐藏日商 `102000` 每件消耗 1,800,000 金币，获得破损遗物 `902021`，每日最多 12 件，上海零点重置。道具来源可直达，不增黑市货架。 |
| 405 | `dragon.level.up` | 提交 `expectedLevelIndex`。共 217 档，索引 10、31、62、93、124、155、186 为升阶节点，11、32、63 分别开放第 2、3、4 格圣物。 |
| 406 | `dragon.room.upgrade` | 提交 `expectedRoomLevel` 和 `heroIds`。按档消耗 1–5 名不同的自有 5★ 英雄，排除锁定、上阵、置换与派遣占用。按升级前室速结转两槽进度，返还培养材料并卸装。 |
| 407 | `dragon.identify.start` | `slot` 指定鉴定槽，`remainsId` 指定遗物。槽 1 常开，槽 2 只在投料时校验特权。 |
| 408 | `dragon.identify.speed` | 提交 `slot`、`itemId`、`count`、`autoBuy` 和 `expectedCostDiamonds`，零价也须明示。优先消耗库存，仅按已确认差额购入。 |
| 409 | `dragon.identify.finish` | 只传请求号，按槽 1、2 顺序一次结算所有完成槽。同档共享保底，合并奖励并点亮图鉴。 |
| 410 | `dragon.relic.equip` | `slot`、`relicId`，圣物 ID 为 0 表示卸下。 |
| 411 | `dragon.relic.swap` | `relicIds` 固定 4 项，空位保留 0。按原槽序校验解锁与同种互斥，按净差额更新背包。 |
| 412 | `dragon.relic.upgrade` | `slot`、`relicId`。0 号槽从背包升星，1–4 原位替换。均消耗同种一星圣物与鳞片。 |
| 413 | `dragon.relic.dismantle` | `relicId`、`count`，仅分解背包内未穿戴的圣物，按实际件数返还鳞片。 |
| 414 | `DragonReceipt` | 返回角色、请求号、回执号、操作名、资产版本、完整状态、实扣钻石和奖励明细。 |

写请求均携带 `requestId`。服务端在角色锁内二次鉴权，先按角色和请求号查持久回执，同参重放，异参拒绝 `IDEMPOTENCY_CONFLICT`。英雄材料按 ID 排序，圣物交换保留槽序。资产、角色战力、版本和回执同事务提交。客户端经 `SerialRequestGate` 串行提交，核对角色与资产版本，断线后优先重放未决原单，再补读状态。发奖展示统一消费 `reward.granted`，换号清空模块状态。

### 鉴定与特权

特权商城 `100900` 在 80 级开放，价格为 3,000 分。发放钻石 `900002×300`、`906108×1`、`902023×2`、`902013×1`。有效期自购买时刻起算 604,800 秒，到期可续购。持有道具 `906108` 不能替代权益。到期后禁止槽 2 新投料，已有任务仍可加速与结算。鉴定室 1–6 级速度分别为每秒 10、12、14、16、18、20 点，升至 2–6 级分别校验累充 0、499、3,000、15,000、30,000 分。

剩余秒数按剩余点数除以当前室速向上取整，客户端以 `serverTimeSeconds` 校时，扣除自 `startedAtSeconds` 起累计的点数和已结转的 `speedPoints`，最低为 0。三档保底分别从第 50、17、3 次起可能出金，第 130、40、10 次必出，出金后该档归零。

### 圣龙战报

战报版本沿用 1，`BattleReplay.dragons`（字段 10）缺失或为空时照常播放旧战报。攻守方独立编号 21、22，冻结等级索引、阶段、解锁格数和两组四槽技能及等级。圣龙战力单列在角色总战力中，不叠加英雄面板，不占十二格或女神位，不计存活，不受击、不复活，反伤不扣龙血。

轮首效果与清场后先结算女神，再按存活英雄速度决定双方圣龙顺序，然后进入普通英雄行动。槽位 s 在第 s + 4k 回合出手，空槽跳过。先手终局直接结束。龙技 `skill.begin` 携带 `dragonNextRound`（字段 16），值为本回合加 3，指冷却末回合。镜头锚点取该事件的敌方目标，伤害、治疗和状态分别按真实事件的 `targetId` 展示。延迟效果保留原龙来源。漫画演出与后台续播共用毫秒表，1 秒吐息，2.4 秒交接。遗迹每波重新建立龙演员。挂机与庇护所单挑不接圣龙。

## 时光神殿

V133 在玩法目录第 16 个入口开放，要求角色 32 级、世界等级至少 1。R101 高星置换与 R102 高星回退共用 [game.proto](../protocol/game.proto) 的五个消息字段。操作名决定路由，英雄和材料均传字符串实例 ID。

| 操作 | 请求 | 响应 |
| --- | --- | --- |
| `timeTemple.overview` | 空 | `415 TimeTempleOverview` 含角色、资产版本、源英雄的 `switchBlock` 和 `rollbackBlock` 及可用五星材料 ID。禁用原因空串表示可选。 |
| `timeTemple.rollback.preview` | `416 TimeTemplePreviewRequest` 指定 `heroId` | `417 TimeTemplePreview` 返回角色、资产版本、英雄 ID、退后等级、怀表消耗及合并返还清单。预览不占用材料。 |
| `timeTemple.switch` | `418 TimeTempleRequest` 指定目标模板与材料 ID | `419 TimeTempleReceipt` 返回角色、资产版本、请求 ID、操作名、英雄 ID、结果模板、星级、等级、实扣怀表和空返还清单。 |
| `timeTemple.rollback` | 同 `418`，目标模板填 0，材料列表为空 | 同 `419`，含实际返还明细。成功后由 `reward.granted` 以 `POPUP` 展示。 |

写请求携带 `requestId`、`heroId`、`expectedTemplateId`、`expectedStar`、`expectedEvolutionLevel`、`expectedLevel`、`targetTemplateId`、`materialIds` 与 `expectedWatchCost`。服务端在角色锁内二次鉴权，按角色和请求 ID 查 `game_time_temple_request`。材料排序后校验请求指纹，重试同单只返回原回执，异参拒绝 `IDEMPOTENCY_CONFLICT`。新单复核当前状态与报价。扣发、名册更新、战力重算、资产版本递增和回执同事务提交，再推送资产快照。

- 置换按 `heroswitch` 的 20 行执行。源与目标为 58 个正式模板中的不同模板，限火水木组内或光暗组内。10–13★ 依次消耗 10、20、30、40 枚时光怀表 `901807` 及 5、7、9、11 名目标模板的 5★ 英雄。材料必须属于本人、互异、非源实例、1 级 0 阶且无培养、穿戴、进化或觉醒。源英雄进化非零时不能置换。改模保留星级、等级和等阶，更新目标图鉴最高星。
- 回退按 `heroback` 的 60 行执行。10–12★ 依次消耗 10、20、30 枚怀表。原实例降至 9★，等级取原等级与 200 的较小值，等阶不变，清除 0–3 级进化状态。合并发还本体碎片、系碎片、9★ 傀儡羊 `901809`、适用的升星和进化材料、超限等级的金币和英雄经验，以及从 9★ 升至原星级消耗的进阶石。13★ 不可回退。道具来源 `36` 直达回退签。
- 两项操作都保留原实例 ID、装备、宝石、神装、圣器与已开天赋槽。14★ 或有觉醒记录的英雄不受理。服务端检查源与材料的手锁、阵容、派遣、锁队及先知挂起状态。两项操作均不产生获得、升星或殿堂抢席记录，保留星盘峰值、已发分享和历史战报。

## 英雄皮肤

V134 使用 [game.proto](../protocol/game.proto) 的 `GameEnvelope` 字段 420–425。R10 的皮肤权益属于角色，穿戴记录属于英雄实例。[同源导表](../tools/export_hero_fashion_rules.py)开放 4 款、8 种券和 44 行等级属性，其他 50 种旧券仅可查看基础信息。

| 皮肤 | 英雄模板 | 永久券 | 7 天体验券 | 黑市商品 | 永久店商品 |
| --- | ---: | ---: | ---: | ---: | ---: |
| `30101001` 末日强袭 | 10105008 | 906202 | 906203 | 1 | — |
| `30201211` 梦幻星海 | 10205021 | 906231 | 906232 | 2 | 3303 |
| `30205221` 泳装派对 | 10205022 | 906291 | 906292 | 3 | — |
| `30305001` 精灵盛典 | 10305007 | 906211 | 906212 | 4 | 3308 |

| 操作 | 请求 | 成功结果 |
| --- | --- | --- |
| `heroFashion.state` | `16 Empty` | `420 HeroFashionState` 返回 `roleId`、`assetRevision`、有效权益 `fashions` 和永久店 `shop`。每项权益含 `fashionId`、`templateId`、`level`、`endTimeSeconds`。 |
| `heroFashion.activate` | `421 HeroFashionActivateRequest` 指定所选券 `itemId` | 必须持有对应模板英雄。激活不自动穿戴。体验不可续期，永久可覆盖体验，保留 0 级和已有穿戴。已永久激活不可重复使用。 |
| `heroFashion.equip` | `422 HeroFashionEquipRequest` 指定字符串实例 `heroId` 和 `fashionId` | 穿戴须匹配模板，卸下显式传 0。先知待决期间禁止穿卸。接受先知置换或时光神殿换模后只清除该实例外观，角色权益保留。时光回退保留穿戴。 |
| `heroFashion.upgrade` | `423 HeroFashionUpgradeRequest` 指定 `fashionId` 和 `expectedLevel`，首次传 0 | 仅永久皮肤可强化。升至 1–10 级依次扣 10、12、14、16、18、20、22、24、26、28 枚 `906201`，共 190 枚。 |
| `heroFashion.decompose` | `424 HeroFashionDecomposeRequest` 指定券 `itemId` 和正数量 `quantity` | 每张未用永久券返 48 枚碎片，体验券返 10 枚。按回执实得提示一次，没有额外弹奖。 |

四项写入均带业务 UUID `requestId`，成功统一返回 `425 HeroFashionReceipt`。回执包含 `roleId`、`assetRevision`、`requestId`、`operation`、`fashionId`、`level`、`endTimeSeconds` 和 `fragments`。操作名与请求一致。碎片数在强化时为实扣、分解时为实得，均为正值。

服务端锁角色后二次鉴权，按角色与业务号核对操作和参数。同单重放原回执，异参拒绝。扣发、权益与实例更新、战力重算、递增资产版本及保存回执在同一事务内完成，提交后推送资产快照。断线重放原参，关窗保留在途写单。客户端只接受同角色、与当前资产版本一致的状态。回执先到时等待推送，超时补快照，历史回执不覆盖当前库存、等级和穿戴。

同模板的所有实例共享当前等级整行属性，未穿戴也生效。客户端直接使用名册面板，不重复加成。皮肤 `30205221` 的生命率在 8、9、10 级分别为 600、500、600。永久权益截止秒为 0，体验截止秒为激活时服务器秒加 604800，截止当秒有效。客户端按 `GlobalClock` 在最近一次截止的下一秒重查状态。服务端在查询、有效写入及快照时按需回收，并定时清理到期记录。对应头像回退至 1，形象回退至角色初始配置。个人空间以 `decorations.heads` 和 `images` 返回的实际解锁集合为准。

`Hero.fashion_id` 与 `BattleReplayUnit.fashion_id` 均为可选字段 15，缺失时沿用原外观。英雄分享、助战、冻结队伍与战报以生成当时的外观为准。到期、穿卸或换模不重写历史记录。

### 永久皮肤店

R93 的两个入口共用 `heroFashion.state` 返回的 `shop`。角色达到 `minimumLevel`（24 级）且 `serverDay` 达到 `minimumDay`（第 8 天）时 `open=true`。按上海自然日计算，开服当日为第 1 天，无可信开服时间为第 0 天。双条件未达、仅等级未达、仅开服日未达分别返回 `HERO_FASHION_SHOP_LEVEL_AND_DAY`、`HERO_FASHION_SHOP_LEVEL`、`HERO_FASHION_SHOP_DAY`，对应语言键 79003、79004、79005。

- `blockedFashionIds` 按皮肤编号合并已购、未决占位、持有永久券和已永久激活的权益。仅体验或永久券库存为 0 不构成禁购。下单时服务端再次核验，禁购返回 `HERO_FASHION_SHOP_LIMIT`。
- `sandboxEnabled` 独立于入口门槛。关闭时禁止下单。沙盒商品 `3303` 和 `3308` 每单标价为人民币 4,999 分。正式币种、含税价与平台映射待签定，R93 仍为占位。
- 新单走 `commerce.order.create`，传字符串 `productId`、当前 `catalogVersion` 和 `requestId`。本机按区服、角色和商品保存业务号与目录版本，重登原参取回待付单。沙盒凭证仅存于会话，`commerce.sandbox.confirm` 成功后发 1 张永久券并赠 2,880 钻，失败或取消释放预占。
- `commerce.order.fulfilled`、确认回包和 `commerce.order.sync` 按到账回执去重，仅由 `POPUP` 展示一次奖励。预占、释放和收货后重查皮肤状态。

## 共鸣魔方

V135 在玩法目录第 17 个入口开放 R141 `main_magic_cube`，角色须达 110 级且世界等级至少为 1。仅开放共鸣。[同源规则](../tools/export_magic_cube_rules.py)提供门槛、槽数、消耗和冷却。[协议](../protocol/game.proto)在 `Frame` 的 `oneof` 中新增字段 426–431，以下参数用客户端字段名。

| 操作 | 请求 | 成功响应 |
| --- | --- | --- |
| `magicCube.state` | `16 Empty` | `426 MagicCubeState` |
| `magicCube.place` | `427 MagicCubePlaceRequest` · `requestId`、`slotIndex`、字符串实例 `heroId` | `431 MagicCubeReceipt` |
| `magicCube.remove` | `428 MagicCubeRemoveRequest` · `requestId`、`slotIndex` | 同上 |
| `magicCube.unlock` | `429 MagicCubeUnlockRequest` · `requestId`、`expectedOpenCount` | 同上 |
| `magicCube.clearCooldown` | `430 MagicCubeClearCooldownRequest` · `requestId`、`slotIndex` | 同上 |

- 查询走 `ReadProtocol`，首读直接返回 1 个免费槽，不写库。状态含 `roleId`、`assetRevision`、`openSlots`、`anchorLevel`、`anchorStage`、`guardians` 和完整已开槽 `slots`。槽号从 1 起，空槽省略 `heroId`。手动取下后该槽冷却 86,400 秒，截止前可花 100 钻清除。服务器时间到达 `cooldownUntilSeconds` 当秒即可免费放入，不再受理付费清除。
- 供奉按真实等级降序、独立面板战力降序、实例 ID 升序取前六，只有共鸣后才达标的圣器不计入排序。人数不足时参照归零，不能放入。满六人后取第六名的真实等级和阶段，阶段为 0 仍有效。候选排除供奉、已在槽和先知置换待决源，同模板的不同实例可以共鸣。晋榜或供奉不足时自动退槽，无新增冷却。
- 已开 `n` 槽时，扩槽请求传 `expectedOpenCount=n`，报价取 `unlockCosts[n]`，消耗 `50 × n` 枚共鸣晶石。从 1 槽开至 30 槽共需 21,750 枚。旧报价返回 `MAGIC_CUBE_CHANGED`，客户端重新查状态。
- 四写走 `RoleOperationProtocol`，同一角色共用业务 UUID 去重。相同请求号和原参数重放冻结回执，异参或异操作拒绝 `IDEMPOTENCY_CONFLICT`。角色锁内复核会话，扣发、槽位、资产版本和回执在同一事务提交。回执含 `requestId`、`operation`、`roleId`、`assetRevision` 和 `state`，内外归属及版本必须一致。提交后走统一资产快照，不另发魔方推送。页面可见时，重连或外部资产版本前进触发合并补读，过期读响应及重放回执不能覆盖较新的状态。

### 共鸣等级与冻结边界

`Hero.level`、`Hero.stage` 返回生效值。仅有效槽员携带可选字段 `Hero.resonance`（16），记录 `rawLevel`、`rawStage`。即使真实值与生效值相同也保留标记。生效等级取真实等级和参照等级中的较大值，不按星级等级上限截断。生效阶段取真实阶段与 `min(参照阶段, 自身星数)` 中的较大值。真实养成记录不覆盖。

在槽英雄可作升星主体，不能升级、进阶、充当材料、重生、分解、置换或回退。圣器按生效等级与星级复核，戒指要求 190 级、项链要求 200 级，均需 8★。失去资格后原件退回背包，保留激活槽。勇者试炼自有与派遣英雄按真实 40 级准入，战斗使用生效属性。已生成的战报、分享和派遣镜像不随退槽或供奉变化回写。

## 黑市

**单服差异（V131、V133、V134、V135、V136）**　保留 `shopstall.xlsx` 的原 15 项。[黑市导出脚本](../tools/export_black_market_rules.py)在 R20 黑市的 R34 道具摊 `100800` 追加以下商品，均无神职要求，折扣值 100，消耗钻石 `900002`，上海零点重置。下表所列材料详情直达道具摊。羁绊之心原表未列来源，本服按物品编号补入口。

| 商品 ID | 每份物品 | 出现等级 | 单价（钻） | 每日上限 | 原来源 |
| --- | --- | ---: | ---: | ---: | --- |
| 16 | `901903` 钻石星痕 × 1 | 100 | 200 | 10 | 78 |
| 17 | `902054` 觉醒之魂 × 1 | 100 | 500 | 5 | 99 |
| 18 | `901807` 时光怀表 × 1 | 32 | 200 | 2 | 34 |
| 19 | `906201` 皮肤碎片 × 1 | 1 | 100 | 2 | 86 |
| 20 | `902047` 共鸣晶石 × 100 | 110 | 100 | 5 | 87 |
| 21 | `902036` 羁绊之心 × 2 | 60 | 200 | 5 | 无 |

共鸣晶石来源 87 在单服可直达道具摊第 20 项，不计入 R137 异界冒险的开放进度。

R37 皮肤架 `101500` 从角色 1 级起可交易，独立于[永久皮肤店](#永久皮肤店)的双门槛。4 款体验券每张消耗 20 枚 `906201`，每款每日限购 1 张，上海零点重置，不支持手动刷新。已激活仍可买券，成交记录 `SHOP_BUY(101500)`。

主城建筑 `main_black_market` 和每日任务的「前往」进入同一个页面，默认打开道具货架 `100800`。`black-market.list` 按原商店类型返回等级可见的页签、当前货架版本、刷新时刻、币种、报价和已购数量。商品出现等级和圣职等级要求取自原策划表。道具货架为固定商品，购买次数每天上海时间零点重置。竞技场货架 `100500` 复用竞技商店记录，限购每周一上海时间零点重置。`purchaseLimit=0` 表示不限购。页面在期次到达、切换页签或重连后重新读取货架。

`black-market.buy` 接收 `requestId`、`shopType`、`shelfVersion`、`productId` 和购买次数。服务端校验当前角色、价格、余额、限额和报价期次，在同一个事务中扣费、发货、记录限购及回执。钱包和库存由统一资产快照交付，通用奖励窗沿用 `reward.granted`。相同业务编号和参数只交付同一结果，任务只记录实际成交的数量。

每日任务 9 累计成功购买的 `SHOP_BUY(100800)` 次数。普通市场任务继续累计 `100100`，竞技兑换继续使用自己的货架。其他已显示页签可查看原商品，兑换开放取决于对应玩法和货币来源。

商品和等级取自原策划表 `blackshopconfig`、`shopstall` 和 `shopcontrol`。道具货架第 10 个商品的每期限购依当前表为 1，旧 Lua 快照为 2。神职商品单独读取神职等级，策划门槛为神职 7 级。

## 祭坛

主城祭坛在角色 20 级开放。VIP6 的契约任务 `102800` 和成就 `112200` 至 `112700` 的「前往」使用同一入口，默认打开遣散页。重生另需角色 30 级。

`altar.sacrifice` 一次接收 1 至 10 个英雄实例 ID。`altar.reborn` 只接收一个实例 ID，服务端根据策划表校验 7★ 或 8★ 模板并扣重生之叶。两项都保护手锁、主线阵容、竞技场防守、在途派遣和名册最后一人。删除前清理其他阵容引用并处理穿戴物。遣散按日服星级补贴和实际成长表返还，整批合并后只对灵魂石碎片应用契约 VIP 加成。重生据模板与星级发碎片，并返还成长材料。契约与成就只累计成功遣散的英雄实例数。

`altar.shop.list` 返回交易货币 `900801`、11 档固定商品、货架版本、已购数量和当前英雄保护名单。购买与补货提交当前货架版本，付费补货消耗 4500 灵魂石碎片并重置全部档位的已购数量。限时活动货品和树叶来源由活动模块接入。

四个写入命令都使用角色范围内的 `requestId`。同编号同参数重试返回持久原回执，新编号使用旧货架版本会拒绝。扣费、英雄删除、返包、成交状态、任务计数、回执和资产版本同事务提交。客户端沿提交后的 `state.changed` 或鉴权首包更新资产，奖励反馈使用原回执与统一队列。

## 许愿所

主城 `main_blessingpool`、VIP7 契约 `103000` 与 VIP12 契约 `105000` 共用许愿所入口，默认显示常规池。`blessing.state` 返回角色已开放的盘面、版本、幸运档和免费刷新时点。常规池要求角色 10 级，常规十连还要求女神 VIP3。高级池要求角色 30 级。任一已开放池有免费刷新或可领幸运奖时，主城入口显示红点。

`blessing.refresh` 接收 `requestId`、`poolType` 和 `poolVersion`。两池各自首刷免费，免费刷新后冷却 10800 秒，冷却内付 30 钻换盘并保留原冷却。按 `GameClock` 和 `Asia/Shanghai` 日期自动换盘，主动与跨日换盘均保留幸运值和已领档位。

`blessing.draw` 额外接收抽数 `1` 或 `10`。常规池消耗 1 或 8 枚祈福币 `900701`，高级池消耗 1 或 10 枚高级祈福币 `900702`。盘面先按格内配置抽取奖励，每次抽奖再按各格权重选中格。奇数格每盘最多命中一次，偶数格可重复。抽奖沿用本次盘面，回执返回首个命中格、实际抽数和实际发放奖励。每抽增加 10 幸运值并获得 10 四叶草 `900703`。VIP 契约分别累计 10 和 40 次，计数取常规池的实际抽数。

`blessing.lucky.claim` 提交 `requestId` 和 `rewardId`，服务端按档位确定所属池。每池独立校验 100、300、500、700、1000 五档。领完五档时减去 1000 幸运值、清空已领记录，并保留超出的幸运值。

`blessing.shop.list` 返回独立商店 `100200` 的货架版本、价格、限购和下次自动刷新时点。每期按权重从 23 档无放回选 8 档，每档限购一次，上海时区每日零点重置。`blessing.shop.buy` 和 `blessing.shop.refresh` 均提交货架版本，手动换架消耗 50 四叶草并重置限购。旧盘面和旧货架的写入请求会被拒绝。

五条写入消息以角色和 `requestId` 持久化回执，原参数重放返回原结果。扣费、发奖、幸运值、契约计数、货架状态、回执和资产版本同事务提交，资产走提交后的 `state.changed` 完整快照。盘面、费用、幸运奖和商店货源从原工作簿生成。稀有记录、公告和限时活动留待活动模块接入。

## 铁匠铺

主城 `main_smith_shop` 在角色 5 级开放。装备页读取 `equipmenttype` 的 64 条配方，按武器、头盔、铠甲、鞋子四个部位显示实际背包材料、份数和金币。`smith.forge` 只接收业务编号、目标装备配置和份数，由服务端复核原配方、材料及金币。

角色 25 级或已有累计充值可用装备一键合成。`smith.preview` 按所选部位由低到高预算，保留净产物、总金币和真实资产版本。`smith.forge.all` 按玩家确认的原版本提交。金币、背包、品质成就和原回执在同一事务结算，重放同一编号返回原结果。出货后沿通用快照及 `reward.granted` 反馈实际净产物。

宝石页按攻击、生命、速度分类，复用原宝石合成协议。一键确认附上预览使用的资产版本。正式服可见第 10 星，旧 Lua 有对应配置，当前策划表只到 9 星，当前服务端开放范围按策划表执行，第 10 星的发布数据待确认。

精灵和神装页读取实际快照，支持素材浏览与选择。当前已产出的蓝色精灵可按原配方预览金币、素材经验与下一阶图标，精灵技能图鉴沿用原四档技能配置。精灵经验持久化、属性继承和跨品质结算，以及神装三件同模板升星、费用和选留词条仍待接入。这两个页签的最终合成操作显示当前开放状态。

## 日常副本

金币、经验、英雄、羁绊和精灵共用一组 Protobuf 消息。各自的 `.list` 返回该类型第 1～9 关、当日胜次、上限、下次价格和角色最高历史战力。各关共用所属类型的次数。每行包含原语言键、等级和战力门槛、奖励、通关与准入状态。服务端要求先通过前一关，历史最高主阵容战力严格高于配置门槛。

| 类型 | 开启等级 | 原战场 | 基础产物 | 第 3、4 次 |
|---|---:|---|---|---:|
| 金币 | 15 | `map31` | 金币、英雄进阶石 | 50 钻 |
| 经验 | 17 | `map32` | 英雄经验 | 50 钻 |
| 英雄 | 18 | `map36` | 3～5 星随机英雄碎片道具，依关卡变化 | 50 钻 |
| 羁绊 | 22 | `map38` | 羁绊资源 | 50 钻 |
| 精灵 | 60 | `map39` | 精灵魔力 | 100 钻 |

各类独立拥有两次免费额度，女神 VIP 档位可增加各类付费次数。神职在对应类型的原配置门槛触发增产。金币第 10 关没有奖励行。源表第六类没有旧版服务端枚举和日常副本页签。

各自的 `.challenge` 由服务端锁定角色后完成模拟、扣费、结算、发奖和回执写入。`stageId` 选择要挑战或扫荡的关卡，省略时沿用第 1 关。`maxDiamonds` 限制本次扣除的钻石。战败保留战报，付费场照扣，胜利或成功扫荡才增加该类型胜次并发奖。已通过的关卡才可扫荡，扫荡回包无战报。相同业务编号、类型、关卡和参数返回原回执，切换类型或关卡复用编号会拒绝。查询顶层保留首关字段，结算顶层对应本次关卡。页面打开或重连后确认进度，未确认的操作沿原类型、关卡和编号重试。

`resetAtSeconds` 是上海零点的 Unix 秒，过零点第一秒刷新各类型胜次，最高通关保留。V54 将旧金币首关布尔标记迁成最高通关 0 或 1。V55 将金币的次数、日期、通关和原回执归入 `gold` 类型，经验副本自首次操作单独记录。

战报复用 `BattleReplay`，场景为 `dungeon:<类型>:<关卡号>`。客户端按类型和关卡校验真实守军。扫荡使用通用奖励窗，资产使用 `state.changed` 与鉴权快照。战报播放和关闭结算都无需重复发奖。

## 主线快速战斗

角色 20 级从主线快速战斗按钮进入。 `chapter.quick-battle.info` 读取今日已用次数、剩余报价、上海零点的 Unix 秒和冒险点是否已满。基础规则每次结算 7,200 秒，普通报价依次为 0、50、100、200 钻。确认时 `chapter.quick-battle.claim` 提交 `requestId`、`resetAt` 和 `usedCount`。报价变更需重新确认。

V59 以角色与请求编号保存实际发奖回执。扣费、掉落累计、发奖、快照版本和回执同事务提交，原请求重试返回冻结结果。收益复用挂机算法及公共掉落分窗，宝箱的开始时刻和可领时长独立保留。跨日恢复每日额度，VIP 仍读取成功回执累计。已发布且符合条件的普通挂机活动按原收益规则计算，V103 特权 `100200` 生效时，服务端切换到特权次数与钻石阶梯，资格按本次服务器时刻判断，报价与扣费沿用同一套规则。

## 永恒梦境

角色 25 级从副本大厅进入。服务端默认连续开放原表第 1～1500 层，运营可通过 `mxzg.dreamland.max-floor` 设置区服上限，取值为 1～1500。守军、两种层奖励、增益和首通档使用旧表导出配置。战报使用原地图 `map55` 与 10 回合上限。未编辑梦境阵容时以当前主阵容的普通槽位为草稿，开始前保存独立阵容，连战使用开局冻结的战斗输入。

`dreamland.state` 读取当前角色的状态版本、起点、通关记录、选项、奖励资格和待确认战报。`dreamland.act` 提交 `requestId`、`expectedVersion` 和 `action`。选增益及领首通时提交 `choice`，保存阵容时提交 `formationId` 和 `slots`。服务端按已持久化的阶段判断操作。开局和本次每赢五层后出现三选一，选定增益后开始下一场。确认开放上限的胜场后直接结算。每层沿用同批参战英雄、上一场剩余生命与战斗已支持的触发次数。进度、原战报、实际发奖和回执可经原请求重试或重新鉴权恢复。

等待选增益、继续或确认战报的期限由服务端计算，自动推进与手动操作按角色串行。上海零点先结算已确认场次，再按历史最高通关层回退 10 层，最低从第 1 层挑战。当天首次达到的前五个新楼层使用完整奖励，后续首次达到的楼层使用原表缩减奖励。同一天重打已结算楼层不重复发放。原表首通奖励每 5 层独立领取一次，共 180 档，止于第 900 层。之后继续按原表结算挑战收入。每日任务只累计真实模拟的场次，胜负均计。

`dreamland.assistance` 读取当天派遣、借用、同服双向好友的派遣快照和实际战力上限。`dreamland.act` 的 `DISPATCH_ASSIST` 用 `targetId` 指定自有英雄实例，`SELECT_ASSIST` 用该字段指定好友角色，`CLEAR_ASSIST` 无目标。每日可派遣一人并获得 20,000 金币。仅在未开战时可借用或取消，上限为本人最高英雄战力的 120%。开始时复验借用资格并冻结参战英雄。助战占普通出战格，借用不进入自有名册。

好友支援的两个页签分别显示当前借将和本日派遣，候选按单体战力降序。好友行使用派遣快照，自有行使用名册中服务端提供的单体战力。派遣成功后，已选卡和未派遣红点随回包更新，候选名单仍可查看。首次读取遇断线时，支援窗口保持打开，重新鉴权后补读当日状态。

`dreamland.formation.power` 读取未开战草稿的总战力。客户端提交 `requestId`、`expectedVersion`、`formationId` 和 `slots`，服务端回显请求号、实际梦境版本及分数。预估复用梦境保存时的格位和当天借将校验，将自有英雄与合法借将的冻结属性按主阵容口径计算元素光环。预估不保存站位、不推进梦境，也不写主阵容战力。普通 `formation.power` 仍只读本人英雄。

`dreamland.ranking` 返回本服前 100、本人名次与通关层数、奖励档位和下一次结算时间。同层按达成时间升序排列，旧记录保留层数并标记达成时间未知。上海时间零点冻结前 50 名的奖励，通过系统邮件发放。同一期同一角色的重复投递只产生一封邮件，领取走现有邮箱幂等规则。排程启用后从下一零点开始结算，停机跨过多期时结算最近一期，已经冻结的待发邮件继续补投。

英雄生命与已支持的触发次数随连战保存，女神能量继承依赖女神参战。一次性治疗采用旧增益表与界面说明中的 10% 最大生命，旧服务端接收器保留了被注释的调用，这项效果尚待正式服实测。[规则导出器](../tools/export_dreamland_rules.py)

## 幻境之塔

主城入口在角色 16 级开放。V56 保存幻境专用阵容、精力、扫荡次数、最高通关层和里程碑。首次编辑从主阵容取得草稿，`tower.formation.save` 保存独立阵容并检查预期版本。打开页面或认证恢复后通过 `tower.state` 读取权威进度、相应楼层守军、奖励、上海零点时间和扫荡报价。

`tower.challenge` 挑战下一层，当前覆盖第 1～70 层。战败消耗一把幻境钥匙，满额 20 把，每经过 1800 秒恢复一把。获胜后最高层推进并自动发放该层首通奖励。战报场景为 `tower:<层数>`，使用本项目配置的地图 `map37` 与 15 回合规则。

`tower.sweep` 扫荡已通关的最高层，同一天的报价依次为 0、0、10、20、40 钻。请求提交目标层及确认的最高费用。`tower.milestone.claim` 用配置编号 1～7 分别领取第 10～70 层的七档奖励。V60 保留旧角色已领取的第 10 层记录。原 `milestone` 字段供历史回执解码，新列表由 `milestones` 提供。挑战、扫荡、里程碑共用角色范围内的原请求编号，重试返回冻结结果。VIP5 档和 VIP10 档分别读取最高通关第 50、70 层的真实进度。

塔主界面根据最高通关自动定位到当前层，在左侧显示本层奖励和下一档通关奖。楼层详情展示守军、推荐战力和可点击的奖励图标，再进入塔专用布阵。规则和奖励窗已按 9004 的操作路径核对。Creator 隔离角色已通过主城入口进入第 50 层，完成布阵、实战与通关奖励领取，胜利后自动定位到第 51 层。塔排行、最快与最低战力通关战报、钻石补钥匙仍待接入。[塔页面](../client/assets/scripts/features/tower/ui/TowerView.ts) · [楼层详情](../client/assets/scripts/features/tower/ui/TowerFloorDetailView.ts)

## 勇者试炼

角色 30 级从副本大厅进入，英雄达到 40 级才可编入试炼阵容。普通、精英、噩梦各有 15 场挑战和 5 个宝箱。解锁精英需通关普通，且历史主阵容战力达到 100 万。解锁噩梦需通关精英，且历史主阵容战力达到 180 万。服务端按资格开放选档，确认后锁定当天难度。

上海时间零点重置当日挑战进度、双方血量和奖励累计，历史解锁保留。连续两天选择同一难度时，按旧表节点回退并一次发放被跳过的战斗与宝箱奖励。换档或隔天未参与时从首格开始。以打完前一天最后一场再选回同档为例，精英与噩梦均回退到地图第 5 格，分别补发 710 试炼之血和 48 万金币、1,185 试炼之血和 82 万金币。补发的宝箱同步标为已领，重发选档请求返回原回执。

| 消息 | 请求与回包 |
|---|---|
| `trial.state` | 请求无参。回包包含当天版本、难度、独立阵容、地图节点、已匹配对手的头像与生命、今日产出和最近一场冻结战报 |
| `trial.act` | 请求携带业务请求号、确认过的快照版本和对应操作字段。状态变更和发奖同事务，重试使用原请求号；成功回包带角色、实际发奖和提交版本 |
| `trial.assistance` | 请求无参。返回本日派遣、已借用和可用好友英雄。借将受本人最高单英雄战力的 120% 限制 |
| `trial.shop` / `trial.shop.buy` | 报价返回本周货位与刷新时间。购买提交原货位、份数、报价周期和业务请求号。按试炼之血真实扣费，限购、发货与回执在同一个事务内提交 |

挑战在服务端用冻结守军和当前已保存的试炼阵容运行，双方剩余生命由战报结算并用于后续挑战。旧表 1,000 支机器人队伍均已通过守军技能预检及实战。后续匹配遇到引擎尚未支持的队伍时，当前节点回传 `blocked`，仍可查看实际守军，开战前拒绝操作，之前的战果和奖励正常提交。前端由试炼控制器校验回包、提交唯一 Model，并在重连鉴权成功后补读可见页面。资产随统一快照更新。

旧协议声明了试炼复活，但现有旧版客户端及正式服规则页尚未核实可操作入口、消耗或次数。当前复活限额为 0。旧版跳过战斗按钮的解锁和回放行为待恢复。试炼助战独立保存，同梦境仅共用战斗和展示能力。

## 彩虹圣殿

| 请求 | 作用 |
| --- | --- |
| `rainbow.state` | 读取本服六个神位、实时竞技场名次、失败冷却和独立进攻阵容。占位截止及服务器时间为 Unix 毫秒 |
| `rainbow.lineup.save` | 复用 `FormationSave` 的原请求号、预期版本和站位，返回圣殿独立版本。主阵容保持独立 |
| `rainbow.challenge` | 提交神位编号、进化次数 1、5 或 10 及阵容版本，返回同次战果、真实战报与当前神位。相同请求号重试读取原战报 |
| `rainbow.history` / `rainbow.replay` | 读取该神位最近五场胜利摘要或其中一场的冻结战报。本服同一神位的公开记录可查看 |

35 级从副本大厅进入。彩虹之主、彩虹骑士、彩虹护卫分别要求本服竞技场前 10、20、50 名，席位为 1、2、3 个。挑战读取目标神位当前进化加所选次数对应的六名原守军。每类配置至 1,000 阶，超过上限沿旧规则使用最后一阶。战斗使用 54 号地图和 15 回合上限。

胜利后进化并占位三天。同一角色胜利换位时，旧神位清空并保留进化。攻击与生命加成按三类神位分别为 3%、2%、1%，在占领、夺位和到期后走统一的英雄面板、战力与战斗输入。败北后冷却 20 分钟，已有占位继续计时。系统按原模板给被夺位者及到期者投递通知邮件。

神位、原挑战回执和邮件待投递记录在同服写入事务内维护，阵容使用独立版本。邮件处理独立事务，暂满时保留待发送任务。关闭页面或中断请求不会撤销已提交的神位，在线窗口轮询，重新鉴权后按原请求号补读。挑战史和战报不产生新的资产变化。[规则导出器](../tools/export_rainbow_rules.py)

## 竞技场

主城入口在角色 8 级开放。`arena.state` 读取积分、每日免费次数、挑战券余额、候选和攻防记录。`arena.refresh` 重选候选并保存。旧规则前 5 胜从原表抽取机器人，之后匹配有可用防守队伍的同服玩家。每日三次免费，之后每场消耗一张挑战券。`arena.ticket.buy` 每张 20 钻。

`arena.challenge` 提交业务编号和服务端当前候选。机器人使用原整数 `opponentId`，真人使用 `opponentId=0` 和 `opponentRoleId`。进攻用已保存的主阵容，防守优先专用阵容。 `arena.defense` 读取并在没有可用专用阵容时回退主阵容的普通槽位。 `arena.defense.save` 用业务编号、期望版本、阵型和合法槽位提交，独立于主线布阵与助战。

两类战斗使用 `map54`，上限 20 回合，按原表从第 7 回合起叠加攻击倍率。攻方胜利按双方积分增分，真人守方对应扣分，积分下限为 0。攻方战败双方积分不变。参与次数、赛季进度、攻防记录、消耗与发奖同事务提交，重试返回原回执。 `arena.replay` 仅向实际参与者交付冻结战报。完成原表规定的当期场次后可跳过演出并查看同一份结算。

`arena.ranking` 显示同服积分榜前 50 和个人名次，未上榜返回 `own.rank=0`。 `arena.like` 冻结日界与业务编号，在上海自然日内校验次数和已赞对象，成功发原表金币。 `arena.season` 返回当期结算时间、每日奖励档、赛季奖励档及 10/20/40/60/90/120 六档挑战宝箱。 `arena.chest.claim` 校验期次和已结算场次，胜负均计，同档每赛季一次。

每日按上海零点结算。赛季以可信开服日零点为基准，每七天结算一次。服务端归档排名奖励，通过邮件投递，按原公式重算赛季积分。赛季初次接入从当前期次开始，缺可信开服时间时暂不启用周宝箱和赛季结算。 `arena.shop` 和 `arena.shop.buy` 读取并核对原竞技积分币报价、商品等级、周限购和上海周一刷新时间。V69 保存真人候选、匹配与防守记录，V70 保存结算、宝箱、点赞和兑换回执。冠军赛及前 128 晋级后的独立淘汰赛尚未开放。

最高名次成就沿用旧事件语义。正式战斗结算记录参战双方的真实名次，赛季降分后按最终前十计入历史，评估前 10、3、2、1 名四个档位。历史最佳名次保留，查看榜单不产生进度。

## 公会科技

| 请求 | 作用 |
| --- | --- |
| `guild.technology.info` | 返回角色个人科技的四职业六格、当前阶、下一格报价、重置费用和退款预览 |
| `guild.technology.upgrade` | 校验入会和科技版本，按服务端原表扣金币与公会贡献，点亮当前职业下一格 |
| `guild.technology.reset` | 用全角色共享的下次钻石报价清空所选职业，返还该分支累计金币与公会贡献 |

点亮与重置只接收请求号、职业及确认时的科技版本。重试返回原完成版本与原资产版本，并附带当前科技树。余额、英雄属性和战力由原 `state.changed` 同步，客户端在对应资产版本到达后展示结果。科技成长的百分比使用万分数，速度使用固定整数。活动中的冻结战斗仍按玩法既有快照执行，新开战斗读取其当前状态。

四职业各 60 阶，每阶依序六格。仅跨阶时检查职业等级差，和最低职业的差不可超过 15 阶。起步点亮消耗 18,000 金币和 30 公会贡献。首次重置 500 钻石，随后每次增加 100，最高 1,500，金币和贡献全额返还。按 11 月 26 日负责人确认的正式服规则，退会暂停加成并保留个人进度，重新入会后恢复。[公会科技规则与入口](guild-membership.md#公会科技)

## 公会副本

- `guild.dungeon.info` 按当前认证成员查询共享首领、剩余血量和共享版本，附带六个阶段、该首领的参与与击杀奖励、伤害前三和排名奖励档位。本人阵容、免费次数、可用总次数、剩余可购次数和下一次报价随同返回。新成员读取公会已有进度。
- `guild.dungeon.ranking` 返回当前首领的累计伤害榜、首领编号和本人行。本人未上榜时保留角色资料并返回名次零。伤害相同时按首次结算先后排序。
- `guild.dungeon.formation.save` 复用 `FormationSave` 格式，校验当前角色的可用站位和英雄归属，返回本玩法独立阵容和原请求编号。
- `guild.dungeon.challenge` 携带 `requestId`、`guildId`、`bossId`、`expectedVersion` 和 `formationVersion`。服务端在公会锁内核对身份与版本，按已存残血开战，在同一事务写入共享血量、个人次数、任务、奖励和冻结战报。每场提交推进一次共享版本，其他在线成员收到 `guild.updated` 后重新查询。请求重复时返回已存战报和奖励回执。
- `guild.dungeon.last` 只读取当前公会中本人的最近一笔结算。客户端核对角色和回执，挑战奖励展示等待统一资产版本达到回执记录的版本。击杀和排行的奖励通过邮件发放。
- `guild.dungeon.buy` 在挑战次数用完后按 `guildId`、`resetAtSeconds`、`expectedPurchasedAttempts` 和 `maxDiamonds` 校验报价。每天免费两次，可另购四次，价格依次为 20、30、40、60 钻石。以 Asia/Shanghai 零点重置。扣费和本次次数使用同一事务，重复业务请求返回原扣费，玩家在购买确认后进入出战布阵。

服务端开放原表第 1～220 位首领，血量和伤害使用 64 位数值。击杀第 220 位后重置其生命和伤害排行，仍使用第 220 位首领配置。按收件人、首领与奖励类型去重发奖邮件，换会不重置资格。[公会副本维护](guild-membership.md#公会副本)

## 公会世界 Boss

- `guild.worldboss.schedule` 使用空请求，返回认证角色所在区服的 `stage`、`nextStageTime`、`eligible` 和 `eligibleAtSeconds`。达到入口等级即可查询，开服时间缺失或区服不可用时 `eligibleAtSeconds` 为零。主城使用会话时钟显示秒数，阶段截止、已知开放日及恢复鉴权时补读。
- `guild.worldboss.info` 返回本会活动日、阶段边界、开放资格、首领外观、本人次数和冷却、累计积分、独立阵容与两类名次奖励。`guild.worldboss.formation.save` 复用 `FormationSave`，校验角色拥有的 80 级或以上英雄和已解锁站位。
- `guild.worldboss.challenge` 和 `guild.worldboss.plunder` 携带 `requestId`、`guildId`、`roundStartSeconds` 和 `formationVersion`。掠夺额外携带 `targetRoleId`，服务端校验该轮同组候选。两条命令先处理原业务回执，再校验阶段、次数、冷却和个人阵容。活动轮次锁保护积分和冻结战报的写入，胜利掠夺同步增加攻方积分并扣减守方积分。
- `guild.worldboss.ranking` 按 `GUILD` 或 `PERSONAL` 返回同组前 50 名与本人行。`guild.worldboss.opponents` 返回已校验的候选和实际参战阵容。`guild.worldboss.history` 返回本人攻防记录并清除未读标记。`guild.worldboss.replay` 用记录号读取同轮原战报，访问范围为当场攻守双方。
- `guild.worldboss.last` 返回本人当前同一公会活动日的最近出战回执。战斗和掠夺按 `requestId` 去重，回执归属当前鉴权角色。排名奖励在 20:00 冻结名次、收件人和附件，发件任务逐笔事务完成，可恢复未投递邮件。[活动规则与部署分组](guild-membership.md#公会世界-boss)

## 公会战

- `guild.war.info` 是认证空请求。服务端按角色当前会籍返回活动阶段、下一阶段时间、轮次起点、活跃人数、配对状态和冻结的本人资格。匹配成功时附上对手公开资料及本方 `lineup`，包括路序版本、本人站位与可编辑权限、各路队伍摘要。
- `LOCKED` 和 `REST` 表示未开放与休赛。活动日依次返回 `PREPARE`、`ADJUST`、`FIGHTING`。备战首个成功的后台事务冻结对阵，玩家查询保持只读。客户端主城和地图共用一次读取，在阶段边界与恢复鉴权时更新。
- `guild.war.formation.save` 携带 `requestId`、`guildId`、`roundStartSeconds`、`expectedRevision`、`road`、`formationId`、`slots` 和可选 `goddessId`。服务端在备战期校验冻结名册、阵型、英雄所有权和 80 级门槛。第 9 位额外校验角色的永久助战解锁。选择女神时再次校验真实持有，连同当前培养计算的属性和技能一起冻结。省略或传 0 保留旧幂等摘要。
- `guild.war.order.adjust` 使用同样的轮次和版本，另传 `targetRoleId`、`road` 和从 1 开始的 `sort`。备战期只允许本人，调整期只允许会长、副会长处理本方已报名队伍。20:00 停止接受新写入。
- 两种写入均返回原请求编号、角色、公会、轮次与已提交版本。断线后重发原命令可取回已提交回执，服务端拒绝同一编号改参及旧版本竞争。成功提交后通过 `guild.updated` 通知本会成员，客户端补读完整三路。
- `guild.war.info` 在开战后附上本轮战况和当日宝箱资格。休赛时可返回本会最近一轮已结算战况。服务端每分钟持久化路况、剩余生命及对战记录并发布 `guild.updated`，当前地图和仍打开的战况窗收到后补读。
- `guild.war.road.active` 需要当前 `roundStartSeconds` 及 1 至 3 的 `road`，供当前仍在交战的配对双方读取。返回按路序排序的完整 `ownTeams`、`opponentTeams` 及可选 `currentDuel`。当分钟交手的两队仍在返回队列，窗口将它们显示在顶部，其余条目依次列入候战区。推进到下一分钟时移除上一分钟被淘汰的队伍。
- `guild.war.member.detail` 携带当前 `roundStartSeconds` 和字符串 `memberRoleId`。服务端按当前配对轮次、本方公会及已提交队伍一起查询。成员详情包含角色名、头像与头像框、等级、区服、路序、战力、阵型及所有已上阵英雄的冻结资料。查看正在交手的对局使用 `currentDuel` 中的双方入场快照。
- `guild.war.history` 用 `roundStartSeconds` 和 `road` 读取已归档记录。对抗期间当分钟的对局由实时战况交付，下一次推进时进入历史，结算后可读全场。轮次为 0 取本会最近一轮，路号为 0 取三路。当前会籍必须属于对阵一侧，历史轮次还需在当时冻结名册中。`guild.war.replay` 按 `battleId` 返回同一持久战报，使用 `guild-war:<battleId>` 校验回放场景。
- 第 9 位英雄先在场外等待。到达编号回合时，存活的助战英雄与己方最低编号的阵亡普通位互换，战报记录 `helper-enter`。胜队续战读取实际格位、当前生命、最大生命及增幅。`max-hp` 事件携带新的绝对上限，`finalMaxHp` 保存该场终值。旧战报无动态上限字段时使用开场上限。成员和对局详情中的女神只读报名快照。
- `guild.war.rewards` 是按当前会籍读取的空请求。 `guild.war.reward.claim` 携带 `requestId`、`guildId`、`roundStartSeconds` 和从 1 开始的 `position`。位置、参战资格、原回执与实际奖励在同一事务校验并提交。原请求重放返回原到账与当前盘面，过期不接受新的领取。

## 羁绊女神

- `goddess.info` 返回当前角色的真实女神 VIP、五位女神的持有状态、共享培养状态及四项当前报价。VIP 1、6、8、10、13 按原表自动解锁。养成要求 VIP 13。升级、技能、突破和精炼使用原金币或物品，服务端同时核对生效属性、等级条件与资产余额。
- `goddess.train` 携带 `requestId`、`expectedVersion`、已拥有的女神 `type` 和 `operation`。扣费、培养版本、持久回执及资产版本在同一角色锁事务提交。客户端只更新培养快照，资产由统一快照同步。公会战报名时按选择计算被动并冻结技能。未选择女神的队伍仍获得已解锁的首位女神被动。
- 公会战 `BattleReplay.goddesses` 记录各方独立施法身份。`goddess-energy` 记录回合推进后的真实能量，达到 3 点时技能执行并归零。公会战每场从零开始，下一场沿用英雄生命及站位状态。女神施法在回合开始阶段单独执行。

## 羁绊幻化

V136 在女神殿堂内开放 R112 `main_fetter_Illusion`，角色须达 60 级且世界等级至少为 1。五项操作都检查开放条件，领奖和激活还要求女神 VIP 13、五位女神全部解锁。[规则导出脚本](../tools/export_goddess_fashion_rules.py)生成两端同源的任务、配方、外观及属性表。[协议](../protocol/game.proto)在 `Frame` 的 `oneof` 新增 432–437。

| 操作 | 请求 | 成功响应 |
| --- | --- | --- |
| `goddessFashion.state` | `16 Empty` | `432 GoddessFashionState` |
| `goddessFashion.smelt` | `433 GoddessFashionSmeltRequest` · `requestId`、`recipeId=1`、`quantity` | `437 GoddessFashionReceipt` |
| `goddessFashion.activate` | `434 GoddessFashionActivateRequest` · `requestId`、`type` | 同上 |
| `goddessFashion.claimTask` | `435 GoddessFashionClaimTaskRequest` · `requestId`、`taskId` | 同上，另含 `actual` |
| `goddessFashion.equip` | `436 GoddessFashionEquipRequest` · `requestId`、`type`（0 卸下） | 同上 |

查询走 `ReadProtocol`，不创建记录。状态含 `roleId`、`assetRevision`、已激活的 `activeTypes`、当前 `equippedType`、`tasks` 和 `allGoddessesUnlocked`。任务返回 `taskId`、`progress`、`target`、`claimed`。四项永久任务各领 50 钻，依次为角色 70 级（100100）、幻境之塔通关 100 层（100200，本服替代段位条件）、累计两次升至 10★（100300）、先知召唤累计 20 次（100400）。升星按历史成功回执计，英雄被消耗或回退不抹除进度，置换不计入。

| 激活编号 `type` | 外观 `fashionId` | 独立激活条件 | 全队攻击率和生命率各加 |
| --- | --- | --- | ---: |
| 1 | 10601 | 四项奖励领齐 | 1% |
| 2 | 10701 | 6,000 羁绊灵力 | 3% |
| 3 | 10801 | 10,000 羁绊灵力，按服务表报价 | 5% |

每份以 1 颗羁绊之心 `902036` 熔炼 100 点羁绊灵力 `902037`。一次最多提交持有量与 21,474,836 的较小值，最少一份。背包中的心直达[黑市道具摊](#黑市)，灵力来源 41 直达熔炼。五位女神全解后，未领的达标奖励、可激活首款或灵力足够的未激活款点亮红点。持有心、可购买或已激活未穿戴均不单独点亮。

四写走 `RoleOperationProtocol`。服务端在角色锁内复核会话，先查持久回执再核验新操作条件。四写共用角色内的请求号，重试复用同一小写 UUID 和所有参数，异参或跨操作重号返回 `IDEMPOTENCY_CONFLICT`。扣发、幻化状态、资产版本和回执同事务提交。回执含 `requestId`、`operation`、`roleId`、`assetRevision` 及同角色同版本的 `state`。旧回执不覆盖新状态。资产走统一快照，领奖仅由提交后的通用 `POPUP` 弹奖一次。

激活即永久叠加，三款合计各加 9%，不自动穿戴。穿脱不改战力、技能或培养版本，`GoddessState.equippedFashionId`（23）供在看页面使用。若培养读取在途，穿脱完成后串行补读。公会战成员、对局与技能演出只取报名时的 `GuildWarGoddess.fashionId`（7），缺省时沿用冻结的 `type + skin − 1`。普通场仅在穿戴时记录女神展示快照，攻守双方独立编号 19、20，首末能量均为 0。漫画台只画对应徽章，不追加技能。月神单挑和挂机不追加女神，旧战报仍按版本 1 读取。

## 公会成员与申请

`guild.list` 使用当前登录角色的区服。查询可传名称片段和页码，响应包含建会费用、名称长度、申请冷却和成员状态。有审批权限时才附带本公会的待审申请。

`guild.change` 使用持久业务编号提交 CREATE、UPDATE_NOTICE、APPLY、APPROVE、REJECT、LEAVE、SET_DEPUTY、REMOVE_DEPUTY。服务端从鉴权连接取得操作者，统一检查资格、权限和区服。重复提交同一编号和参数返回当前公会状态，写入和扣费只发生一次。编号已用于其他参数时拒绝。只有会长可更新公告或任免副会长。UPDATE_NOTICE 使用 `guildId` 和 `description`，空串清空公告。两种任免使用 `guildId` 和 `memberId`，成员快照通过 `deputy` 返回职务。

CREATE 可传 0 至 43 的 `badgeId`。旧请求省略该字段时沿用原版 00 徽章与原幂等摘要。公会摘要返回已保存的徽章、等级 `level`、当前经验 `experience` 与本级门槛 `nextLevelExperience`；成员与待审申请可返回角色头像、头像框和当前主阵容战力。旧回包缺少扩展字段时显示未同步，已同步且没有队伍时战力为 0。

公会成功变更后，相关在线角色收到 `guild.updated`。公会页收到后查询。已入会角色首次进主城、重连或公会状态变化时也用 `guild.list` 确认审批提醒，会长有待审申请时点亮公会底栏。钱包与个人空间公会名继续使用 `state.changed` 和鉴权快照。加入和离开由服务端更新角色资料。

顶栏和成员使用同一当前主阵容评分，登录、恢复与 `state.changed` 随角色 `Role.power` 交付；打开成员窗时刷新名单。培养、换装等不会额外向全公会广播，历史战力峰值独立用于副本资格。见[英雄与主线阵容维护契约](hero-lineup-contract.md#当前公开战力)。

`guild.shop.list` 读取当前周的固定商品与个人已兑换数量。`guild.shop.buy` 携带 `requestId`、`guildId`、`productId`、`count`、`resetAtSeconds`，服务端核对成员关系、周周期、限购和余额。限购按角色计算，在上海时间周一零点切换。V63 保存周兑换进度及稳定回执。扣除公会勋章、到账和同步在同一事务内使用统一资产链。

`guild.donation.info` 读取当天捐献档位、经验、个人操作状态和全公会贡献宝箱。`guild.donation.donate`、`guild.donation.claim` 回显 `requestId`，请求还需包含当前 `guildId`、`resetAt` 和 `optionId`。V64 按角色、日期和档位记录回执；捐献扣费、发放勋章、公会经验与贡献点同事务提交。每日上海零点切换，捐献后的 `guild.updated` 让相关成员刷新经验及宝箱资格。购物和捐献的奖励展示统一使用 `reward.granted`。

`guild.ranking` 返回本服正战力前一百及本公会资料。战力采用在会成员的历史最高主阵容战力之和；同分按公会创建时间及 ID 排序。未入会省略 `own`，已入会且榜外通过 `own.rank=0` 表达。

## 主城排行榜

- `ranking.overview` 读取本服主线进度、公会战力和个人战力榜首，以及已开放的跨服公会战力和个人战力榜首。`ranking.list` 根据榜种返回前 50 与本人名次，51 至 100 名仍在独立本人行中显示。本服入口为角色 18 级，跨服为 40 级。
- 本服与跨服个人榜显示当前主线阵容战力。公会榜汇总现有成员的历史峰值。新版跨服范围是部署配置中同区域且启用的区服。旧中心动态分组未迁移，同分按创建时间和持久 ID 排序。
- `ranking.like` 提交榜种、看到的榜首、次日零点时间戳和幂等编号。服务端校验榜首、区服、等级和当前期次，按 Asia/Shanghai 每日每榜只给一次 30000 金币。重复业务编号恢复冻结回执，资产同步和飘字沿用统一奖励入口。被点赞通知与排行榜进度奖励待接。

## 邮件与好友

- `mail.list` 返回当前角色信箱的标题、时间及阅读和附件状态。 `mail.change` 支持打开并标记已读、单领、全领、单删和删除已读。删除须同时满足已读及领取完毕。一键领取也结清纯文字邮件。邮件正文和原附件只随打开操作返回。已领取邮件按原表保留 7 天，待领取的邮件继续保留。
- 邮件只由可信服务端功能投递。提交后以 `mail.changed` 通知当前收件人刷新，主城邮件红点以未读为准。V67 保存信箱和操作回执，附件发放使用共享发奖事务和资产同步。
- V99 系统模板可交付 `titleLangId`、`contentLangId` 和有序 `templateParams`。客户端按所选语种实时格式化。旧邮件读取原有 `title` 与 `content`。打开、领取、附件归属与幂等走相同路径。[邮件本地化](localization-plan.md#系统邮件)
- `friend.state` 返回好友、礼物、申请、黑名单及本期送礼用量。 `friend.search` 按昵称或角色编号搜索同服玩家，空关键词推荐符合条件的在线玩家。 `friend.change` 接收业务编号及操作所需目标，按服务端角色锁、好友关系和期次确认。V68 保存关系、礼物、每日额度和幂等回执，提交后以 `friend.changed` 通知受影响的在线角色刷新。
- 原配置设定好友上限 100、黑名单上限 50、每天赠送上限 100。实际送达每份礼物时发放 3000 金币给发送者。每日前 10 份领取各发放 10000 金币与 10 友情点，后续每份发放 1000 金币。赠领按上海自然日记录，实际送达及新建好友关系分别计入日常和成就。
- 页面渲染基础资源取自旧 `MailLayer`、`MailCell`、`MailInfoLayer` 及 `FriendLayer`、`Friend*Layer`、`Friend*Cell`。邮件沿用四种信封图和通用道具格。好友四页签、好友搜索以及行底图、头像框和友情点图标按旧资源映射。聊天窗可打开好友列表、选人并切换至私聊，好友阵容查看待接。[好友页交互](../client/assets/scripts/features/friend/ui/FriendView.ts)

## 聊天频道

- `chat.overview` 返回六个页签的当前资格、未读数和有效的近期私聊。`chat.history`、`chat.send`、`chat.read` 使用旧频道号 1 系统、2 世界、3 公会、5 私聊、6 跨服、7 全服，省略频道仍默认世界。只有私聊携带对方角色 ID。房间由服务端按当前区服、公会、好友关系或分组计算。全服显示开关为客户端偏好，首次默认关闭。
- 跨服与全服分别读取 `MXZG_CHAT_CROSS_ROOMS`、`MXZG_CHAT_GLOBAL_ROOMS`，格式为逗号分隔的 `区服ID=房间ID`。配置相同房间的区服共享该频道。普通部署的默认分组为空，`local` 仅把 `local-1` 和 `local-2` 分入各自的开发房间。跨服开启等级 23，全服等级 35，公会需要当前成员身份，私聊需要双方仍为好友且未互相屏蔽。
- `chat.history` 取最近一页或按 `beforeId`、`afterId` 翻页，每页至多 30 条。世界、公会、跨服保留各房间最近 100 条，全服 50 条。私聊 50 条、系统 10 条，各自限制为最近七个上海自然日。响应包含当前房间标识、可见末条编号、已读位置、未读与分页状态。换公会或关系变化时重新确认范围，消息编号和游标均用十进制字符串。
- `chat.send` 接收纯文本和幂等编号。服务器填写身份，检查基础发言等级 18、显示长度 102、简中词表和旧数字广告规则。公开频道发言间隔 5 秒，私聊独立于该计时。重试必须匹配原房间和原正文，过期回执不会重新发言。`chat.read` 只推进本房间可见消息的阅读位置。新消息可点亮主城、页签及会话红点，看到最新消息后才确认已读。
- 系统频道只读。旧策划公告 1 用于建会后的世界邀请，2 用于公会审批入会，171 和 172 用于原表标记的主线及幻境领奖。公告在对应业务成功时持久化，客户端用固定编号跳转到公会、主线或幻境。公会战胜方另由结算服务将公告写入本会频道。世界 Boss 已开放，其公告事件仍待接入。[公会战结算](../backend/src/main/java/com/funsgamex/mxzg/guild/GuildWarRewardService.java)
- V72 迁移 V71 的世界消息、发送回执与阅读位置。服务端提交后推送空载荷 `chat.changed`，按房间和接收者范围通知，正文由当前认证角色重新请求。重连按游标补读，冷登录恢复最近页和持久未读。开发协议日志隐藏聊天正文字段。

## 每日任务与成就

- 主城与主线战斗共用 `QuestView`，每日页显示活跃度和五档奖励，成就页显示当前档及真实累计进度。`QuestController` 通过认证通道发送空请求 `quest.list`，并更新唯一 `QuestModel`。服务端按原 `act_achievement` 条件在角色 5 级开放。
- `quest.claim` 只提交 `kind`、原任务或宝箱 `id`、快照的 `resetAt` 和业务幂等键 `requestId`。每日与活跃度以 Asia/Shanghai 的次日零点 Unix 秒为期次，成就永久领取。服务端同事务校验资格、发奖和写入冻结回执，返回最新任务快照与通用奖励通知。每日领取增加原配置 `point`，奖励列表中的活跃道具数量仍按原配置发放。
- 已接入的真实业务在提交后推送 `quest.changed`。客户端合并刷新请求，新达成项按顺序展示顶部横幅，点击跳成就页。登录与重连读取当前任务快照，历史达成静默保留。成就领取后接续原配置的下一档。
- 竞技场最高名次成就以真实排位结算累计。黑市道具购买已接任务 9，原计数和普通市场分别保存。公会副本挑战推进任务 7 和挑战成就，首领击杀推进击杀成就。任务 7 需要当日完成 3 次挑战。酒馆每次成功派遣推进任务 11。祭坛六档成就累计实际遣散的英雄人数。先知召唤、无尽和符文合成等任务等待相应玩法。普通快速战斗每天可用 4 次，日常任务要求 5 次。

## 酒馆派遣

角色 12 级开放。主城咖啡馆、每日任务 11 和 VIP 契约共用入口。客户端打开时发送 `tavern.dispatch.list`，取得任务、余额、刷新次数、刷新报价与次日零点。未派遣任务的结束时刻为 0。进行中的任务使用服务器计算的 Unix 秒结束时间，重登和刷新继续保留。[主城导航](../client/assets/scripts/game/app/HomeFeatureNavigation.ts) · [咖啡馆总览](../client/assets/scripts/features/tavern/ui/TavernDispatchView.ts)

刷新带 `requestId` 与展示时的 `expectedRevision`，依次使用免费次数、刷新券和钻石。派遣传任务与英雄实例，领奖传任务实例。服务端在角色锁内检查资格和报价、扣冒险点、保存派遣与任务计数。领取到期任务时发奖并释放占用英雄，重试恢复原回执。资产通过统一快照交付。[酒馆服务](../backend/src/main/java/com/funsgamex/mxzg/tavern/TavernDispatchService.java) · [协议定义](../protocol/game.proto)

英雄星级使用最低门槛。旧界面按指定阵营和职业精确选择，旧服务端部分条件按编号下限判断。新版派遣的客户端和服务端统一使用界面中显示的精确阵营、职业。酒馆任务本身的星级计数另按契约定义，VIP4 只计 5 星，VIP9 计至少 4 星，每日任务不限星级。

委托卡片展示策划名称、品质、奖励和派遣状态。英雄派遣窗支持元素筛选、手动选人和自动安排，已选英雄逐项匹配派遣要求。自动安排只填写草稿，玩家确认后才提交。一键领取依次提交已完成任务，每个任务使用独立回执，重连时先恢复在途领取。[派遣窗口](../client/assets/scripts/features/tavern/ui/TavernDispatchPickerView.ts) · [派遣控制器](../client/assets/scripts/features/tavern/TavernDispatchController.ts)

当前接入 82 项委托配置，覆盖六个星级。服务端按权重、次数和每日上限筛选可刷新任务。委托 29、49、61 的奖励涉及尚未接通的精灵实例发放，待对应精灵可实际发放后纳入刷新池。限时活动、锁定委托、付费加速和特权仍待接入。[任务导出](../tools/export_tavern_rules.py)

## VIP 契约任务

底栏 VIP 读取 `Snapshot.vip`，随登录、鉴权恢复和 `state.changed` 交付。`level` 是角色持久女神 VIP，`tasks` 是本档任务，每项有原 `id`、`target`、`progress` 与 `claimed`。未接入进度的任务省略 `progress`，已同步且无进度下发 `0`。服务端使用当前角色等级、最高通关、实时英雄名册及已提交高级召唤回执。高级单抽计 1，十连含保底计 10，失败与普通、友情召唤均不计入。

`vip.claim` 请求只提交 `requestId` 与 `taskId`。V53 用角色和任务保证只领一次，原请求重试返回冻结回执。校验资格、发奖、推进统一资产版本、插入领取记录及本档领齐后更新 `goddess_vip` 处于同一角色锁事务。客户端以新快照刷新等级、进度和红点。成功回包的 `notice` 和原 `reward.granted` 服务端通知使用同一回执身份，通用奖励队列只展示一次。

负责人确认新号走日服源码的 VIP0 起步。首档任务为通关主线 3、角色 5 级、拥有一名至少 20 级的英雄、高级召唤 2 次。日服的任务、等级权益、权益文案和女神解锁表与当前四份 Excel 逐字节相同，客户端从登录后的单一配置包读取。VIP1 的首位女神、市场额外付费刷新 5 次和英雄名册容量 25 格均已生效。契约和倍率可预览，战斗倍速权益待接。

VIP1 档的四项任务是主线 20 关、角色 15 级、竞技场已结算 3 场和幻境之塔最高通关 10 层，每项 30 钻，领齐升 VIP2。竞技场胜负均计，塔的里程碑独立于最高通关。

VIP2 档的四项任务是主线 70 关、角色 25 级、累计参与日常副本 1 次和累计获得五星英雄 3 次，每项 30 钻，领齐升 VIP3。五类日常副本共用累计参与进度。已结算的胜局、败局和扫荡各计一次，跨日保留，重复请求和事务回滚均不增加。失败且未扣费的挑战也会发布提交后的快照。任务的「前往」直达日常副本关卡页，五星获得任务前往召唤页。

五星获得按创建时恰为五星的实际发放实例和成功升到五星的回执累计。英雄后来被消耗不会减进度，预言替换不计。V58 和 V58.1 补算原发奖回执及开发发放中的可核实记录，同一实例只补一次。缺少发放证据的历史数据保留原状，不按当前名册或图鉴推算。

VIP3 档的四项任务是主线通关 100 关、高级召唤累计 10 次、快速战斗累计 5 次和幻境之塔最高通关 30 层。每项 40 钻，领齐共 160 钻并升 VIP4。快速战斗在事务成功后累计，幻境里程碑可独立领取。VIP4 档的酒馆计数读取成功派遣的持久回执。VIP5 和 VIP10 的塔层条件读取第 50、70 层的通关进度。[酒馆派遣](#酒馆派遣) · [幻境之塔](#幻境之塔) · [开发计划](restructuring-plan.md#女神培养的玩法依赖)

## 日志与验证

Creator PREVIEW 的 WS接收日志显示协议中文说明、物品种类、itemId/quantity 含义及完整角色/背包实际数据；默认隐藏心跳、关联噪声及凭证，限制长度。日志不参与状态更新。

当前验证与剩余项见[进度](development-progress.md)，模块职责与开发模板见[背包维护指南](bag-mvc-maintenance.md#固定通信与状态模板)。小游戏/原生二进制适配、获得提示表现及正式服逐项对照仍待验收。

## 背包数据身份扩展

Item 增加可选字符串 instance_id=3，item_id=1 仍为配置 ID；不得把二者混用。Snapshot 增加可选 timed_inventory=5，内含逐件 TimedItem 和服务器 Unix 秒。旧协议字段号保持不变；两个方向都使用原 WS+Protobuf v2，未引入新查询。期限清理和身份规则见[背包说明](bag-mvc-maintenance.md#配置-id记录-id-与期限基础2026-11-03)。

单帧限制为 256 KB（262144 字节），前后端编解码和服务端接收统一约束。面板的已纳入来源与剩余来源由 `included_sources` 和 `pending_sources` 标注，详情直接显示服务端面板数值。

## 主线完整目录与新挑战范围

`MainChapterState`追加可选`uint32 challenge_limit=5`，解码为正整数`challengeLimit`。当前真实状态来自服务端可信`mxzg.main-chapter.challenge-limit`，环境变量`MXZG_MAIN_CHAPTER_CHALLENGE_LIMIT`默认 850。850 个关卡配置通过开放范围限制新挑战。登录、state.changed和重新鉴权沿原Snapshot下发，SessionSnapshotService重建最终revision时保留范围与原里程碑集合，不增加请求或第二份主线状态。

缺字段表示范围未同步/历史未记录，不能把Protobuf默认0解释为当前上限，也不能在客户端补9。当前范围缺失时禁全新挑战；已经收到的值必须为正uint32。maxCleared允许高于当前范围，缩限不删除旧进度。客户端发起新挑战使用最新权威Model，服务端只在新挑战分支校验当前配置；原requestId回执先查、pending先结算、原battleId的claim/replay继续恢复，不受新上限阻断。旧持久回执JSON缺challengeLimit保持null，新回执冻结当时状态；历史范围不能覆盖最新已接纳状态。

MainChapterRules 按全局 idx 装配 850 关，用 chapter.note 绑定本关守军。mode/chapter/mission 只供唯一反查。MainChapterService传给战场、进度和持久Details.mission的值统一为全局idx，历史字段名不变。`battle.preview`请求/响应中的mission同样表示全局idx；场景`audit:lineup:<idx>`、`chapter:lineup:<idx>`与`idle:chapter:<idx>`使用严格正十进制索引，保留站位/阵营身份、HP及完整事件校验，不再把三个固定敌方模板当作通用战报契约。挂机仍为最多三名我方、单名怪物初始HP1及仅普攻的既有只读演出，不结算资产。

服务端按实际开放段预检敌方配置、战斗、首通发奖和后续挂机快照。挂机收益配置已覆盖850关，新挑战默认连续第 1～850 关。提高上限前核对连续依赖，玩家资格仍由权威主线状态校验。

第 551～850 关的奖励表重复使用旧三维坐标。服务端按全局索引选择 300 组独立守军，单独按重复坐标反查仍会拒绝。见[主线选敌结论](battle-known-issues.md#已解决问题索引)。

### 第5关纯表现与显示完成边界

战报中的纯表现事件沿原顺序播放，角色与独立特效分别记录完成时机。开场、淡入、取消和特效寿命的调整发生在客户端。现行开场回归见[已解决的显示问题](battle-known-issues.md#已解决问题索引)。

### 第9关场地移动与固定暴击属性依赖

角色的场地位移由客户端解析旧动作，固定暴击的属性变化来自服务端事件。

## 主线里程碑权威进度与下一目标

`MainChapterState`追加可选`milestone_progress=4`，解码为`milestoneProgress={schemaVersion:1,claimedIds:[]}`。claimedIds是旧chapterextrareward配置idx的真实已领集合，采用正整数、唯一ID并排序冻结；旧3008允许乱序领取，因此不能改成lastId、最大已领ID、顺序计数，也不能从maxCleared推断。

V27建立`game_main_chapter_milestone(role_id,reward_id)`，复合主键、角色外键及正数约束保存唯一事实。新版里程碑使用独立领取协议，角色锁内查表为空表示尚未领取；读取不插入占位行、不补默认进度、不递增revision。MainChapterService.current与现有挑战/结算共用角色锁；SessionSnapshotService为对齐最终assetRevision重建子状态时透传同一milestoneProgress，登录、state.changed及重新鉴权继续走原Snapshot，不增加查询请求或Model。

显式schema1且claimedIds空数组表示已同步未领取；可选字段缺失表示该领域尚未同步，不能补为空集合或显示默认第一项。存在但未知格式、重复或非法ID拒绝整包。旧持久回执JSON缺字段保持null，不反查新集合改写历史；新回执State自然冻结当时集合，也不能回写当前状态。胜利页showResult只读取最新已接纳的MainChapterModel.state，与玩法配置中的 ChapterExtraReward及语言投影下一目标，不使用历史receipt.state覆盖最新已领集合。

ChapterMilestoneUtils按配置idx升序选择最小未领项，以绝对目标关卡减当前maxCleared得到非负差值；已达成未领仍停在该项，全部已领清空提示。配置、语言或权威集合缺失时明确显示不可用，不猜奖励。ChapterEndView的完整Prefab已在旧show_rich挂点绑定独立静态RichText；本次获得区域、升级附赠和下一目标分别显示，不把目标当作本次到账。第15关是首个可到达的目标。达标后可在主线常显卡使用独立领取，资格、快照确认与反馈见 [里程碑](battle-controls.md#主线里程碑领取)。

## 主线挂机只读快照

Snapshot.main_chapter_idle（字段9）随登录/鉴权恢复和state.changed统一下发，没有开页查询。MainChapterIdleState提供server_time、started_at（Unix秒）、max_seconds、frequency、reward_stage及rates。rates为每frequency秒的同源基础资源量，前端仅换算每分钟，不是已到账资产。

主线首通结算确认后，关闭胜利和升级窗口，战斗页中央短暂显示英雄经验、角色经验和金币的每分钟收益变化。旧值取上一关的同源基础配置，新值取已经提交的挂机快照。战败、历史战报和单纯返回页面不会触发提示。

新角色从服务器创角时间减去配置初始秒数开始累计。首次受理挑战时在角色锁内持久化同一起点，此后的挑战、结算和重登沿用原时钟。已有通关记录却缺累计时，服务端拒绝结算。已有累计、缺失历史创角时间及回滚重试的处理见[挂机领取事务](main-chapter-idle-settlement.md)。

### 新挂机领取与持久回执

Frame oneof新增31～34，MainChapterIdleState新增可选claim_state=9；不复用已有字段号。领取请求只收规范UUID request_id与显式正expected_operation_version；操作版本沿int64安全整数，实例ID继续字符串。request_id跨超时/重连不变，Frame.id仍只关联一次传输。

Receipt schema1带请求/回执ID、消费版本前后、统一计算秒/原起点/实际秒数/VIP上限/关卡、提交asset_revision、理论量、完整强类型实际到账及经验动画。实际结果明确分开满级/封顶忽略、升级附赠、钱包/库存前后、酒馆上限及真实期限/精灵实例；不塞JSON载荷或当前Snapshot。数据库另存AuditV1完整输入/候选/累计及摘要，未知格式或损坏不重算。

claim_state提供schema_version、operation_version和READ_ONLY/ENABLED，由当前可信领取开关决定；它不是完整收益ready预报，不因登录展示而读取全部权益。缺字段/未知schema不能允许领取；客户端未知schema仅丢弃这项能力并限频记录，旧挂机演出继续。开关 `mxzg.main-chapter.idle-claim-enabled` 默认开启，可设置 `MXZG_MAIN_CHAPTER_IDLE_CLAIM_ENABLED=false` 关闭。玩家通过 MainChapterSession.claimIdle 发起收取，主线模块将页面显示期交给 IdleClaimBinding.begin，不新增协议、队列或资产写入口。点击仍要求已同步ENABLED、旧65秒门槛及真实冒险点状态；满冒险点复用ConfirmView，取消不建journal，确认后再核连接/操作版本。服务端保留60秒受理门槛，不把按钮可点击当作服务端免校验。

服务器在角色锁内再次鉴权，先识别已完成的请求，再检查新请求的开关、版本和输入。服务端保留持久回执和幂等，查询与重放不抽样、不推进版本。玩家确认后 MainChapterController 只提交一次 requestId 和 expectedOperationVersion；普通掉线由重连快照更新资产与累计。成功回包供仍打开的原页面按实际秒数播放收取，实际量与实时奖励事件使用同一 receiptId。活动控制缺失时拒绝计算；本机两服的开服资料及044未发布状态由外部配置提供。详见 [领取事务](main-chapter-idle-settlement.md)。

AssetStateBinding提交任何模块前校验主线与挂机快照；MainChapterController.onNotify校验后提交Model。客户端经过时间只用于显示且封顶，领取实际量始终由服务器在原事务中重新计算。关卡收益使用maxCleared而非下一关，也不使用最近一次通关奖励。


### 挂机选人快照

MainChapterIdleState新增slots（字段7）与lineup_version（字段8）。slots最多三项，复用FormationSlot的hero_id与position；必须是同一统一快照mainFormation的子集，版本必须相同。服务端在角色锁内按主阵容版本持久化随机选择，客户端不得重新抽人或自行改站位。该快照只支持显示，不表示已下发挂机战报或允许领取收益。


## 主线挂机演出协议

### 护盾耗尽移除贯通（2026-11-17）

`BattleReplayEvent.removal_reason`（字段 13）传递移除原因。`shield-depleted` 要求同一阶段的后续事件包含对应目标的命中。客户端校验全部受支持的原因和各自条件，并按实际命中时机移除护盾。当前协议还支持唤醒、引爆及特定技能消耗怒气等原因。[战报校验](../client/assets/scripts/features/battle/utils/BattleReplayUtils.ts)

原始PB顺序保持耗尽移除在对应damage之前，致死时随后才有其他尚存实例的death清理；耗尽事件携带原实例ID、期限及吸收前最后的buffValue，不能要求该值为0。播放器只安排显示依赖：等待对应目标该次命中完成后，移除耗尽实例；同一实例的重施/移除按顺序，不同目标保留并行，death仍等该技能表现完成。实际血条用actualHpChange，飘字用reportedHpChange，统计读取战报冻结值；不修改PB事件顺序，不用当前属性重算。关页/停止使在途旧回调失效，不能在重开后移除新实例。

### 结算展示数据

BattleReplayUnit新增可选total_damage=9、total_taken_damage=10，随不可变战报冻结。输出伤害沿旧HeroFightLog累计abs(actualHpChange+absorbed)，承伤累计实际扣血绝对值。负责人确认沿用该口径，护盾规则疑点继续保留。旧战报缺失统计时显示为缺失，禁止从飘字或当前英雄属性反推。

ChapterReceipt新增可选experience=5，包含发奖事务前后的等级、等级内经验与升级门槛。成功发奖时与settlement_json同事务持久化，重复领取返回原值；历史回执缺失时不补造。客户端先校验整包再提交MainChapterModel，该快照只供结算展示，不能覆盖角色/资产Model。

统计页补充可选total_recovery=11和star=12。治疗沿旧BattleContext.replenish→HeroFightLog.addRecovery，把修正后治疗量记给施法者，包含溢出治疗、保留负号，不能按实际回血或飘字另算。星级来自该场输入，不从当前名册补历史。新战报明确写入0治疗，旧战报缺字段返回null并显示—；双方任一单位缺某项时该项进度条不显示比例，已知数字仍保留。统计页没有新增业务请求，也不触发再次结算。

治疗顺序事件kind=recovery复用actual_hp_change/reported_hp_change/dead字段，不新增字段号。服务端在治疗发生处同时记录累计量与顺序事件，事务失败一并回滚；双方均按原事件顺序验证生命。actual为实际变化，reported为含溢出的旧报告量，dead固定false；拒绝复活、越过死亡边界、超过最大生命或实际量与溢出上限不符的记录。客户端血条使用actual，飘字和统计使用reported，不重算或请求奖励。冰晶女巫 2031301 至 2031303 是直接治疗事件样例。

- `chapter.idle.encounter`：鉴权后空请求，返回 `IdleEncounter`（Frame字段30），包含stage、assetRevision、lineupVersion、强类型BattleReplay。沿用WS＋Protobuf，无HTTP或JSON回退。协议名遵守小写分段规则。
- 服务端在角色锁内读取当前已通关关卡与持久挂机选择，随机取该关卡一条非空怪物配置，首行动序号按0..2抽取后对英雄数量取模。双方只用普攻，怪物初始HP=1；挂机使用旧独立阵型1，保留原站位和元素加成。常规玩家来源随当前连续第 1～850 关进度，挂机仍仅消费原普攻配置；缺配置或未支持分支明确拒绝。
- 场景标识 `idle:chapter:N` 与 `chapter:lineup:N` 挑战战报分开。演出不写主线战报、不领奖、不推进关卡、不增加资产版本。客户端校验完整生命事件链、最多三名我方和一名敌方、普攻类型，以及当前关卡/阵容/资产版本后才播放。
- 此请求只在行军路程到达遇敌点后发出，不查询角色/背包。失败不伪造击杀；下一次行军到遇敌点才重试。页面关闭或进入挑战取消本页演出，连接切换仍由通信和应用层隔离。

`BattleReplayUnit.portrait_icon_id`（字段 13）是可选头像资源 ID。服务端在开战时按星级、进化和穿戴外观冻结。已穿戴时与 `fashion_id`（字段 15）一致，战报版本仍为 1。回看只读原战报，旧报缺头像或资源未收录时回退模板头像，不查当前名册。见[英雄皮肤](#英雄皮肤)和[英雄养成](hero-lineup-contract.md)。

### 主线历史双方名称

BattleReplay追加可选attacker_name=7、defender_name=8，不复用字段号。主线挑战在同一角色锁内读取昵称与同源language章节名，按旧BattleHandler的43100+chapter及全局关卡idx组合敌方名，随战报二进制一次持久化。回看与领奖不重查名称；角色改名不影响历史。旧字段缺失返回null，统计页显示“历史名称未记录”；明确记录的空字符串保留为空。客户端拒绝超过128字符或含控制字符的名称，避免异常协议破坏标签布局。此处说明主线统计的名称来源。其他玩法各自读取冻结战报，旧记录缺失的名称留空。
