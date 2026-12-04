# 项目总计划与下一步

当前可用范围由[开发进度](development-progress.md#当前可用范围)维护。本页记录下一批依赖、玩家验收目标以及修改已开放玩法时需要重跑的用例。

## 开发顺序

V1 封板以[开发进度中的已开放范围](development-progress.md#当前可用范围)为准。已有玩法进入维护与回归，V2 优先完成海外发行和商业化闭环。

1. **V2 Phase 1 海外化底座**。交付四语种分包、内核多语言组件、登录与设置切语、区服时区和系统邮件模板，并用隔离服进行全栈验收。[多语言架构](localization-plan.md)
2. **V2 Phase 2 通用 UI 组件**。交付页签、价格、倒计时、状态、货币、奖励及弹窗复用组件，并在开发 GM 陈列页验收窄屏及多语种布局。[通用 UI 组件维护手册](common-ui-components.md)
3. **V2 方案 A 商业化**。先交付权威交易底座，再依次接入七类变现模块。[商业化排期](#v2-商业化方案-a)

## V2 商业化方案 A

| 阶段 | 交付范围 |
| --- | --- |
| Stage 0 | 统一商品目录与多币种价格，有偿／无偿钻石字段，服务端订单、幂等发货和补单，可插拔沙盒支付，精简活动框架 |
| Stage 1 | ① 充值商城与 VIP 付费线 ② 超值首充 ③ 双月卡 ④ 特权商城 ⑤ 成长／月度基金 ⑥ 每日首充与日周月礼包 ⑦ 限时触发礼包与冒险日记战令 |

Stage 0 验收支付成功、失败、超时、重复回调、补单与资产到账，各渠道通过同一服务端订单对账。Stage 1 逐模块验收购买、限购、到期、领奖、重登和故障恢复。

Stage 0／Stage 1 业务页面必须沿用 [V2 通用 UI 组件](common-ui-components.md#商业化接入与文案门禁)，并将新增商业化模块登记到文案门禁。

## V3 暂缓清单

先知之树、幻境之塔 71 层起、竞技场冠军赛、神装洗炼与符文、精灵养成、时空冒险暂缓进入 V3。常规祈福已接入 VIP7/12 实际抽数，先知召唤对应的既有契约仍随该玩法恢复。祭坛限时货品、重生之叶及高阶培养材料的产出按后续活动和素材来源另排。

幻境之塔已在隔离服连续打通第 1～70 层并实领七档通关奖。第 50 层与第 70 层的 VIP 契约各实领 50 钻。[塔层维护与规则](network-contract.md#幻境之塔)

开发、预览、隔离验证及共享服的分工见[开发机工作流](local-remake-workflow.md)。

每日任务 11「接取 3 个咖啡馆任务」与 VIP4 契约均指向 `main_pub_task`。主城的 `main_cafe` 配置是同一开放条件的别名。每日任务不限星级，VIP4 契约匹配恰好 5 星，VIP9 契约累计至少 4 星。[任务来源](../backend/src/main/resources/gameplay/quest-rules.json) · [VIP 契约配置](../client/assets/bundles/resources/config/goddessmission.json) · [开放配置](../client/assets/bundles/resources/config/opencondition.json)

## 祭坛收口与回归

祭坛阶段已接通遣散、常驻商店 `100400` 的购买和补货、符合条件的 7★ 与 8★ 重生。VIP6 契约 `102800` 和六档遣散成就 `112200`～`112700` 共享成功遣散人数。负责人交接记录了 Hao 个人开发服四项真实写入 4/4 通过。[祭坛规则](network-contract.md#祭坛) · [实机验收](development-progress.md#当前验证与边界)

改动祭坛时，回归受保护英雄、货架版本、资产事务回滚、持久回执重放、重生返包与遣散计数。改动活动来源后，抽验玩家取得重生之叶、重生结算和限时货架。Creator 复验祭坛入口、关页后的回执反馈和奖励显示。[祭坛联调](../backend/src/test/java/com/funsgamex/mxzg/AltarSocketTest.java) · [祭坛客户端检查](../client/tools/altar-check.ts)

阶段修复包含全仓 19 处 Prefab 叠字、`SmithView` 宝石来源按钮比例和 `GameSocketHandler` 未预期异常的脱敏诊断。Creator 抽验受影响界面和宝石来源按钮，长连接诊断变更时复核根因类名、栈帧、脱敏与连接关闭。[阶段修复](development-progress.md#本阶段修复) · [日志回归](../backend/src/test/java/com/funsgamex/mxzg/network/GameSocketHandlerLoggingTest.java)

## 许愿所回归

负责人在 Hao 个人开发服 PID `21688` 上用测试角色 `altar_test_02` 复验常规与高级祈福池、主城红点出现与清除、四叶草商店真实购买及连续关窗。购买使余额从 2070 降至 1770。连续点击 `×` 零报错，服务端标准输出异常 0，标准错误 0 B。[实机复验](development-progress.md#当前验证与边界) · [许愿所规则](network-contract.md#许愿所)

## 公会扩展

大厅、成员、申请、商店、捐献、排行、科技、公会副本、世界 Boss 和公会战匹配已接入。副本与世界 Boss 分别持久保存出战阵容和战报，公会战持久保存每轮对阵和成员资格。[公会大厅](../client/assets/scripts/features/guild/ui/GuildView.ts) · [公会与成员规则](guild-membership.md)

### 公会副本回归

公会副本维护时，以 9004 的入口和 `mxzg-h5-jp` 的 `ClanMissionCtr.lua`、`ClanBossHandler` 为依据。当前日服 7052 按普通挑战直接结算，四档购买规则来自 `clanbossbuy`。修改时沿用副本专用布阵与共享血量，验证挑战、扣费、发奖和任务计数的同事务结算。[公会副本规则与来源](guild-membership.md#公会副本)

修改公共战斗机制后，重跑受影响首领的战报和客户端解析。修改结算时，至少覆盖两名成员接力、并发击杀、重连返回原回执和第 220 位重复结算。[隔离服回归](../backend/src/test/java/com/funsgamex/mxzg/GuildDungeonSocketTest.java) · [守军战报回归](../backend/src/test/java/com/funsgamex/mxzg/guild/GuildDungeonGuardReplayTest.java)

### 世界 Boss 与公会战

- **世界 Boss。** 主城入口已接入区服阶段倒计时。新版同库区服按已部署的 `region_id` 组队。旧跨服组的定期重排及活动结算展示窗待恢复。改动公共战斗或发奖后，重跑 15 组原守军和同组跨服掠夺、组外隔离、离会与跨日结算。[世界 Boss 规则](guild-membership.md#公会世界-boss) · [二进制联调](../backend/src/test/java/com/funsgamex/mxzg/GuildWorldBossSocketTest.java)

#### 公会战回归

本机原项目与日服 `mxzg-h5-jp` 的主城和大厅均打开 `ClanGvgLayer.lua`，三路编队发给 `ClanWar.proto`。赛程读取 `clanwarstage`，阵容读取 `battleformation` 模式 6，匹配与历史由 `ClanWarCrossService` 和 `ClanWarHandler` 处理。9004 的休赛地图和规则窗已核对，规则注明活动期间限制退会，接入时应按匹配后的各个阶段核验触发条件。[9004 对照](https://meltia-jp-staging.funsgamex.com/jp/9004/index.html)

已接入的赛程、三路布阵、自动连战、女神参战和结算规则集中在[公会战维护说明](guild-membership.md#公会战)。修改战斗和阶段切换后，复验前一场的生命与站位继承、每场女神能量清零、重连后打开同一战报，以及邮件和宝箱重复领取。备战与调整阶段的公告仍待与实际效果核对。

### 女神培养的玩法依赖

女神正常养成仍依赖以下 VIP 契约任务，已接通的任务从实际玩家操作累计进度。

| VIP 档位 | 任务 | 原任务 ID | 接入状态 |
|---|---|---|---|
| 4 | 接取 1 个 5 星酒馆任务 | `101800` | 已接酒馆派遣计数 |
| 6 | 遣散 5 名英雄 | `102800` | 已接祭坛遣散计数 |
| 7、12 | 普通祈福池 10、40 次 | `103000`、`105000` | 读取常规池实际抽数，[许愿所](network-contract.md#许愿所) |
| 8 | 先知召唤 2 次 | `103600` | 待接先知召唤 |
| 9 | 接取 10 次至少 4 星的酒馆任务 | `103800` | 已接酒馆派遣计数 |

突破材料 `901502` 的原产出涉及时空冒险、主线进度活动及礼包。精炼材料 `901504` 在现有原表能核对消耗，常规产出待确认。铸魂、洗炼、重置及独立幻化仍需恢复各自的操作和材料来源。

## 副本大厅玩法

| 玩法 | 已接通范围 | 留待复核 |
|---|---|---|
| 日常副本 | 15 级进大厅，金币、经验、英雄、羁绊和精灵各 9 关，支持通关后扫荡 | 后续修改公共战斗机制时回归五类首末关。[日常副本](network-contract.md#日常副本) |
| 永恒梦境 | 25 级开放，原表 1～1500 层可连续挑战；180 档首通止于 900 层。支持助战、增益、累计结算与重连 | 女神参战时的能量继承、旧表一次性治疗及缺失音效待核对。批量复验记录 |
| 勇者试炼 | 30 级进入，普通、精英和噩梦三档共打通 45 场、领取 15 个宝箱，高档次日回退补奖已验证 | 复活与跳过入口待核对。三档复验 |
| 彩虹圣殿 | 35 级开放，按竞技场资格挑战六个神位，支持独立出阵、进化、冷却、占位加成及回放 | 后续改动属性或公会科技时，回归失位、到期和加成刷新。双角色验证 |

### 永恒梦境批量恢复

原表楼层已全部接入。共用技能改动时，按受影响楼层重跑守军实战和玩家连续挑战。守军测试支持 `-Dmxzg.test.dreamland.floor-limit=1500` 与 `-Dmxzg.test.dreamland.guard-replays.from=601`，客户端用 `--dreamland-floors=1500 --dreamland-guards-from=601` 检查同批战报。隔离角色覆盖断线、跨日、首通与重复领取，Creator 抽验新动作和关键领奖。[守军测试](../backend/src/test/java/com/funsgamex/mxzg/dreamland/DreamlandGuardReplayTest.java) · [玩家连战](../backend/src/test/java/com/funsgamex/mxzg/MainChapterSocketTest.java) · [客户端战报检查](../client/tools/game-protocol-check.ts)

## 主城聊天

六个页签已有本服世界、公会、好友私聊、系统公告及按部署分组开放的全服、跨服。原版共用输入区、表情、好友会话栏及只读公告的观察和复验保存在开发进度。后续按目标区服核对频道分组，检查退会、拉黑、断线补读和换号隔离。公会战胜方公告已接本会频道，世界 Boss 公告仍需核对具体事件来源；分享、@ 和动态禁言词库单列。聊天复验 · [通信契约](network-contract.md#聊天频道)

## 黑市与基础功能

道具摊位 `100800` 已接购买、日限购与每日任务，竞技兑换 `100500` 与竞技场商店共用周限购。后续货架按兑换币的实际来源接入交易。铁匠铺普通装备、宝石可以合成，精灵、神装的确认结算仍待恢复。修改酒馆派遣后，回归任务计数 `ACCEPT_TAVERN_TASK`。[黑市](network-contract.md#黑市) · [铁匠铺](network-contract.md#铁匠铺)

## 主线剩余缺口

第 1～550 关已连续开放。第 551～850 关存在两种守军来源：按旧奖励表的三个字段反查会循环使用第 541～550 关守军，敌方表另有 300 组与全局编号对应的递进守军。需负责人确认后核对 541、550、551、560、850 关的映射，再跑连续挑战、结算、通关奖和开放边界。[战斗问题表](battle-known-issues.md#当前未解决) · [通关与里程碑](main-chapter-milestone.md)

## 挂机剩余缺口

普通领取与 20 级基础快速战斗已接通。活动赠次、特权价、活动兑换及过期回收，随实际资格来源恢复。各环境按真实开服日期与活动控制核对领取条件。[领取事务](main-chapter-idle-settlement.md) · [活动维护](idle-activity-maintenance.md)

## 后续初版缺口

- **养成与阶段玩法。** 神装洗炼、符文、宝石外部来源和其余参战加成，分别从配置、角色面板和实际战斗串验。幻境之塔后续从 71 层、排行和通关战报榜继续，竞技场冠军赛从前 128 名晋级和淘汰规则开始。[英雄成长](hero-lineup-contract.md#升星宝石与神装) · [竞技场](network-contract.md#竞技场)
- **双目标发行。** 预计在项目进度约 80% 时分出微信小游戏简中仓库与日服日语仓库。现阶段保留四语分包和既有译文。新增应用键维护简中和日语，英语和繁体中文使用构建期回退。界面复验以简中和日语为准。[多语言架构](localization-plan.md)
- **上线前。** 目标 MySQL 的锁、回滚和并发，正式 CDN、真机前后台、物理弱网和异常退出需分别验收。每批保留玩家入口、服务端回执、资源与协议版本及已验环境，后续可在共享验收服复测。[独立 MySQL](local-remake-workflow.md#独立-mysql) · [资源加载](staged-resource-loading.md)

较早阶段的交付与验证见[项目进度](development-progress.md)，初期决策见历史路线。
