# 主线播放控制与结算展示

当前开放与验证范围见[开发进度](development-progress.md)。

## 旧规则依据

旧源码根为 `G:/work/FsGame/Demo/mj/program/client/cocos_mxzg/client/idle/src`。

| 项目 | 已核对依据与结论 |
| --- | --- |
| 跳过可见性 | `layer/battle/BattleInfoLayer.lua:setBattleType`读取`config/battletype.lua`；主线type=1的`skip_battle=0`，旧版正常主线隐藏跳过。新版演出控制见下文。 |
| 跳过资格 | `data/BattleData.lua:canSkipBattle`为累计充值大于0或角色等级达到`system.battle_skip_level=50`。该旧规则不参与新版战报的结算判定。 |
| 三档速度 | 实际战报链`comp/BattleReportBaseLayer.lua:updateBattleSpeed`为`speed * 0.25 + 1.5`，即图标三档对应1.5、1.75、2.0。不能套用旧`LuaBattleLayer`另一条链的1.3、1.6、1.9，也不能直接当作1、2、3倍。 |
| 倍速资格 | `BattleData.canChangeSpeed`及`config/goddessvip.lua`：第二档羁绊VIP 1，第三档VIP 5。2026-11-09负责人确认：权威羁绊状态未接入前保留默认档，点击显示条件，不猜测VIP、不扩展羁绊模块。 |
| 胜利窗口 | `net/BattleResponse.lua:chapterEnd`调用`layer/BattleEndCtr.lua`，不是通用`ChapterEndCtr`。正常主线使用旧BattleEnd布局，显示最高伤害英雄、历史经验动画、奖励及确认/倒计时；统计入口已打开独立双方伤害/承伤/治疗窗口，见[战斗统计](#主线战斗统计)。 |
| 胜利倒计时 | `BattleEndLayer.time=5`，初始化先调用`changTimer`减到4，再每秒递减。只对本次确认奖励的正常胜利自动关闭；未确认结算保留恢复说明，不伪造领取成功。 |
| 失败倒计时 | `chapterend/ChapterEndLoseCell.lua`从6立即减为5，每秒递减。失败不播放胜利光效、不开放养成跳转。 |
| 胜利表现 | `BattleEndCtr`使用`chibang`、`effect2.eff_battle_end`及`battle-main-end-1`与`battle-end-1`。光效为已有14帧资源，间隔0.06秒，静态挂点和确认按钮保存在Prefab。 |

## 实现边界

- `BattleInfoUtils`保存已核对的显示规则与640设计宽缩放；不持有账号、权限或资产状态。
- `BattleReplayPreview`仅将正式挑战的战报段按默认1.5倍播放，位移、帧等待、震屏、遮暗与英雄骨骼保持一致。开场、挂机、结算各自保留原时钟；不修改全局导演速度。第二、三档不开放。
- 主线挂机只显示当前阵容的六格静态卡牌。正式挑战仍由原战场显示，切页立即解绑节点并静音，后台依战报步骤估时推进，切回从当前步骤还原。
- 新版玩家实战允许跳过演出。跳过后停止播放，保留未确认的结果，结算关闭后清理。历史回放与 GM 试战独立，跳过演出不改变战果、领取条件或奖励。
- `MainChapterBattleView`仍是唯一播放完成后的结算转交处；`ChapterEndView`只消费确认回执，不发送领奖请求。确认、遮罩关闭和倒计时共用页面关闭入口，不能触发第二次发奖。
- 结算关闭停止两个音源、帧动画、定时器并销毁物品说明；迟到资源不能重新播放。战报结束时隐藏本场信息栏和英雄，结算关闭后恢复挂机。
- 最高伤害使用服务端冻结的`abs(实际血量变化＋护盾吸收)`求和；并列保留名册首个我方英雄，旧战报缺统计时显示缺失。此口径经负责人确认，[护盾疑点](battle-known-issues.md)继续保留。
- `ChapterSettlementUtils`只计算显示排名和经验动画中间帧；经验每0.1秒推进、1秒到达回执终值，跨级门槛读取同源配置，不写角色资产。旧回执缺经验时明确显示缺失。
- 正常主线结算挂到既有`remake-modal`，避免被挂机底部面板盖住；正式战场仍在`main-chapter-field`。最高伤害模型缩放1.065来自旧C++创建的0.5乘Lua的1.5×1.42，不能漏掉原始缩放。
- 异步资源准备期间隐藏主线胜利主体，全部就绪后淡入，避免空文案和默认满经验条闪现。

## 后续复验

网页预览选项的设备名称不保证实际画布尺寸：窗口高度不足或切换设备时应同时记录canvas矩形、引擎frame与visible size。截图、几何检查、真实协议测试分别记录，不把桌面预览当作真机或正式构建验收。正式服用于效果差异参考；游爱只参考便于人工阅读维护的代码组织方式。

负责人已明确不需要横屏；适配和后续画面复验限定竖屏，不为本批扩展公共横屏布局。

## 主线战斗统计

旧 `BattleDetailCtr.lua` 按攻守双方各自的名册顺序横排英雄。红色为输出伤害，黄色为承伤，绿色为治疗。每一项在双方所有英雄中取同一个最大值计算条形比例，全0时条形为0。主线每场只有一份报告，结算倒计时照常运行，统计页独立保留至关闭或会话清理。

旧服务端 `BattleContext.java`、`HeroDo.java` 和 `HeroFightLog.java` 对应三项口径：

| 指标 | 冻结口径 |
| --- | --- |
| 输出伤害 | 累计每次 `abs(实际血量变化＋护盾吸收)`，与胜利页最高伤害共用；护盾疑点见[战斗问题表](battle-known-issues.md#当前未解决) |
| 承伤 | 累计实际减少的血量绝对值，过量伤害截到剩余生命 |
| 治疗 | 按施法者累加修正后的报告量 `reported`，包含溢出治疗并保留符号；负治疗显示负数且条形保持0。受疗血条使用实际变化 `actual` |

`HeroBattleChapterScenario.Result.recoveries` 与伤害动作按引擎执行顺序冻结，`HeroBattleReplayProtocolUtils` 在战报生成时累计三项。治疗演出不播放受击或死亡，技能施法动作和战场特效按旧 `actions.lua:4437–4506` 分开。真实冰晶女巫第二关战报样本为实际/报告治疗均26，我方输出/承伤/治疗为199/169/26，敌方为169/199/0。

`BattleReplayUnit` 随 WebSocket 二进制战报携带可选统计和历史星级。持久旧战报缺失的数值显示「—」；某项有单位缺失时保留该项已知数字，整项条形不绘制。相同模板的多个单位分别显示。由 `BattleReplayUtils` 读取历史字段，`BattleStatisticsUtils` 计算统一比例。`ChapterEndView` 的按钮用已加载战报打开 `BattleDetailLayer`，不发送网络请求。页面的 `@UIRegistry.view` 使用既有弹层宿主。两份横向 SuperScroll、Mask 和胜利标记归 `BattleDetailLayer.prefab`，头像和三条 FILLED 进度条归 `BattleDetailCell.prefab`。

### 历史头像、星级与双方名称

- 开战时冻结 `portrait_icon_id=13`。普通使用 `skin` 星级分段，进化按开战分支和等级取头像，`BattleStatisticsUtils` 经 `GameAssetPathUtils.portrait` 取资源。旧 `HeroLog` 包含 `hero_id/star/fashion_id/evolve`，且旧 `UIMenuItemHero` 可能以当前名册覆盖历史进化。新版始终读取冻结外观，历史星级缺失不借用当前名册。皮肤穿戴尚未接入，缺历史外观时不伪造皮肤。
- 1～5星为相应金星，6～9星为1～4红星，10～13星用高星牌并为11～13星叠数字1～3，14星为觉醒牌。10星以上品质边框用5档。`effect2/eff_hero_star` 13帧，每帧0.12秒，尾帧1.5秒循环。`BattleHeroStarView` 只用于战斗统计 Prefab，静态星行、牌、数字和帧引用均在 Prefab 中维护。`BattleStatisticsUtils.stars/starFrame` 提供显示映射。原图核对入口为 `tools/check_battle_statistics_art.py --legacy`，参数指向旧项目 `res/hd/ccbi-res`。
- 服务端在主线挑战锁内冻结双方名称，持久随战报交付。旧 `BattleHandler.java:272–274` 以 `language[43100+chapter]` 加 `chapterreward.idx` 拼出敌方名。历史缺失时显示「我方/敌方（历史名称未记录）」；显式空串保持为空，不读取当前昵称或当前关卡。区域宽300、字号26及长名称缩放归 Prefab。
- 胜利页按冻结 `portrait_icon_id` 反查同源骨骼。普通分段明确对应 `skin+10000000`，进化使用 `evolve_icon_id→evolve_fashion_id`，58种进化骨骼已有 `stand` 动作。旧字段缺失或映射失败时标注「历史外观缺失」并显示基础模型。大型进化模型的左边界仍待复验。

## 主线里程碑领取

### 配置键与结算边界

旧服务端`BattleHandler.chapterExtraReward`（3008）按原配置idx判断目标已通关且未领，不要求先领更小idx，也不要求当前首通待结算为空。原`rewardIds`是配置ID集合，不能由最大已领ID、列表下标或通关数推导。正常旧客户端只展示最小未领配置项：未达标显示绝对关卡进度，达标按钮直接发送3008，没有另开确认或详情窗。

| 原配置ID / rewardId | 绝对通关目标 | 原配置奖励 |
|---|---:|---|
| 100 | 15 | 英雄10105007 ×1 |
| 150 | 30 | 900102 ×500 |
| 200 | 50 | 900102 ×800 |
| 300 | 80 | 1001012 ×1 |
| 400 | 110 | 英雄10205011 ×1 |
| 500 | 140 | 英雄10105007 ×1 |

六项都从同源 `chapterextrareward` 读取。当前默认挑战范围可达第 15、30、50、80、110、140 关的全部六项里程碑。旧 3008 使用 `NoticeType.SLIENT` 发奖，回包的实际奖励和英雄列表驱动通用获得表现。新版沿用回包触发的方式。独立里程碑、逐关首通和挂机领取共用资产事务、统一快照与通用奖励队列。里程碑由 `rewardId` 和 V28 回执独立识别，首通/逐关领奖沿本身的关卡结算链，挂机使用自己的请求键与累计操作版本。

### 服务端事务与持久回执

[MainChapterMilestoneRules](../backend/src/main/java/com/funsgamex/mxzg/campaign/MainChapterMilestoneRules.java)装配六项原配置，验证目标存在于全局主线目录，并保存`chapter-milestone-v1:<SHA-256>`内容版本。[MainChapterMilestoneService](../backend/src/main/java/com/funsgamex/mxzg/campaign/MainChapterMilestoneService.java)只受理认证角色和一个正`rewardId`，客户端不提交角色、奖励或是否达成。

一项里程碑每个角色只领取一次，因此**roleId＋rewardId本身就是稳定业务键**，无需额外随机requestId。`Frame.id`仍只是单次网络往返编号。新领取在原角色锁及READ_COMMITTED事务内完成：

1. 鉴权、锁角色后重新鉴权，先查同键成功回执。已有结果直接返回，不重新核当前资格、重新读奖励配置或创建英雄。
2. 读取唯一主线状态及V27真实已领集合。已有集合项但没有V28回执时明确返回`MILESTONE_ALREADY_CLAIMED`，不猜旧奖励、不补造成功历史。
3. 对新请求检查配置存在及`maxCleared >= targetChapter`，预检全部奖励的共享发放能力。允许其他已达成项乱序领取，不人为加入客户端排序限制。
4. 调用原`RewardGrantService`，同事务写资产、V27已领集合并通过`AssetSyncService`递增统一revision；任一写点失败全部回滚。
5. 冻结本次实际明细、历史主线状态、目标关卡和规则版本，校验非负安全整数及身份后保存[V28](../backend/src/main/resources/db/migration/V28__main_chapter_milestone_receipts.sql)成功回执。提交后沿原统一状态推送，不另发实时奖励通知。

V28表`game_main_chapter_milestone_receipt`以`role_id/reward_id`为主键，原receiptId唯一，保存assetRevision、原JSON与SHA-256。读取同时核对摘要、列/载荷身份、版本及已领项。JSON只是内部持久格式，网络仍为强类型Protobuf二进制。旧结果不因新配置、英雄成长、缩小challengeLimit或当前资产变化而重算；没有成功回执的失败不占用领取ID。成功回执不设缓存TTL，不能通过删去重记录实现“重新领奖”。

### 唯一协议

契约为[protocol/game.proto](../protocol/game.proto)，沿现有WS子协议`mxzg.protobuf.v2`，没有业务HTTP或库存查询回退。

| 消息 | 请求 | 结果 |
|---|---|---|
| `chapter.milestone.claim` | `ChapterMilestoneClaim { rewardId }` | `ChapterMilestoneReceipt`，重复同键返回原结果 |
| `chapter.milestone.claim.status` | 同一个`ChapterMilestoneClaim { rewardId }` | `{ rewardId, found, receipt? }`，found=false不写资产或集合 |

Frame字段36/37/38分别承载请求、成功回执和查询结果。成功回执格式1包含`rewardId/receiptId/roleId/assetRevision/state/actual/targetChapter/rulesVersion`。`actual`复用原`RewardGrantResult`，不新造奖励计划或第二份资产。锁等待失败为`MILESTONE_BUSY`，资格/未知配置/历史已领分别为明确业务原因，不能把异常当found=false。协议登记与收包入口为[Protocol](../client/assets/scripts/game/protocol/Protocol.ts)、[GameProtocolCodecUtils](../client/assets/scripts/game/protocol/GameProtocolCodecUtils.ts)及[GameSocketHandler](../backend/src/main/java/com/funsgamex/mxzg/network/GameSocketHandler.java)。

V27的`MainChapterState.milestoneProgress`继续是唯一权威已领集合：显式空claimedIds表示真实未领，字段缺失/旧回执null表示未同步。历史receipt.state只用于说明当次提交，不回写最新MainChapterModel，也不用maxCleared补造集合。

### 客户端确认、恢复与常显卡

[MainChapterController](../client/assets/scripts/features/battle/MainChapterController.ts) 接收卡片传入的奖励配置 ID，发送一次领取请求，并把本次成功回包的实际奖励交给通用队列。

服务器在事务内校验资格、记录领取和实际奖励。已领集合及英雄名册由统一快照更新，断线后由正常重连鉴权同步。

奖励队列等待服务端资产版本达到回包版本，再展示本次实际获得的物品及英雄。页面打开时只读当前进度。

普通领取没有客户端持久原单、回执补查或自动重发。若提交成功后丢失直接回包，已领状态以重连后的快照为准。

[MainChapterMilestoneCard](../client/assets/scripts/features/battle/ui/MainChapterMilestoneCard.ts) 按最小未领配置 ID 显示目标模型、名字和进度。达标按钮调用 MainChapterController.claimMilestone，已同步且全部领完后撤卡。战斗期间沿用原显示期隐藏卡片。

### 共享英雄发奖和反馈

第一项奖励是真实item.type=7英雄，不能放进普通背包堆叠。[HeroGrantService](../backend/src/main/java/com/funsgamex/mxzg/hero/HeroGrantService.java)在外层角色锁事务创建独立game_hero：UUID、原模板、等级1、模板原星级、阶段0，并刷新原永久阵容及统一版本。第15关10105007原星级5。旧HeroProcessor奖励链不做召唤入口的容量检查，新版同样允许奖励超过名册显示容量；单笔至多1000实例是整单拒绝的技术保护，不截奖、不自动开放召唤玩法。

`RewardHeroGrant`固定`instanceId/templateId/level/star/stage`。真实新实例列表保存在`RewardGrantResult.heroes=10`及原成功回执，通用`RewardNotice.heroes=9`可复用同类型。解析校验实例ID唯一、成长值合法且同模板实例数量与实际credited对应；回执/通知内容指纹包含这些冻结实例。历史非英雄结果缺该重复字段规范化为空，不能据当前名册猜本次新增。

成功回包由 RewardBinding.restoreActual 投影。共享队列按原 receiptId 去重，优先显示通用 [HeroRewardView](../client/assets/scripts/features/reward/ui/HeroRewardView.ts)，再显示剩余物品或角色升级。高星和低星保留原获得表现，关窗清理音效、骨骼和迟到加载。

里程碑事务静默，控制器用本次成功回包交付通用获得展示。普通战斗胜利后的附赠、冷重登待结算和挂机的实时奖励复用同一展示队列。

验证入口为 `MainChapterMilestoneServiceTest`、`MainChapterMilestoneSocketTest` 及客户端 `chapter-milestone-claim`、`chapter-milestone-card`。重点核验同键并发、乱序资格、原回执冻结、历史已领缺回执、跨角色、发奖与回执同事务回滚、断线重鉴权及常显卡清理。
