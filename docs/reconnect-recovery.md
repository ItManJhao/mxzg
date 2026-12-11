# 断线后的页面与战斗恢复

普通断线按现有连接流程重新鉴权，资产通过统一快照恢复。业务请求由对应 Controller 发送和接收。挂机、独立首通和里程碑每次确认发送一次。主线结算保留原战斗编号与展示所需的回执，布阵等待服务端阵容版本，两者均未接入缺推送后的主动鉴权。


## 先区分两种恢复

| 情况 | 旧版行为 | 新版应保留的边界 |
|---|---|---|
| 同一次应用仍在，短暂断线后自动连上 | 原主场景有效时通常不切页面；已收到战报可继续演出，未收到仍受原等待超时影响 | 鉴权统一快照刷新唯一 Model，保留页面和仍有效的临时交互；不重新挑战、不重播普通写请求 |
| 完整回登录、刷新或重启后进入 | 清旧场景/控制器，默认进主城；首次创建/打开主线页时补领未结算首通，下一次挑战也优先补领 | 不持久恢复旧弹窗栈或动画位置；进入主线页后用原battleId确认，复用通用奖励窗；不因主城就绪提前领取 |
| 顶号、封禁或明确身份失效 | 停游戏，停止自动重连，回登录 | AccountController 与 AssetStateBinding 结束旧身份，丢弃旧请求结果 |
| 挂机行军、遇敌、对话 | 冷进入重新组织演出；累计来自服务器时间，不因原演出丢失而清零 | 从最新快照读挂机累计。宝箱按区服的可信输入与玩家领取开关开放，断线后不自动领取 |

旧源码没有主线跨进程续播、播放帧或原弹窗栈恢复协议。保留原场景是短断线时内存仍在的结果，不能解释为旧版会重建战斗进度。正式服 H5 的故障恢复行为仍需实测。

## 旧版真实调用顺序

以下客户端路径相对 G:/work/FsGame/Demo/mj/program/client/cocos_mxzg/client/idle；服务端路径相对 G:/work/FsGame/Demo/mj/program/server/mxzg-server。

### 短断线自动恢复

1. SocketClient接收失败或关闭后，NetManager每7秒尝试连接；成功时清发送缓存，只重发登录。恢复普通业务缓存的代码已注释，不能照搬成自动重发队列。
2. Native.sendReqLogin发送原登录凭据；RoleResponse.login请求角色信息。
3. RoleResponse.roleInfo在MainScene仍运行时更新余额和经验；没有跨reset_time通常直接返回，不切场景、不重新请求整套初始化。跨重置时间会继续初始化请求，但仍没有重建当前页面的调用。
4. 连接连续失败达到hosts数量乘2后停游戏，弹框确认再回登录，进入清理旧场景的完整登录流程。

依据：frameworks/runtime-src/Classes/AutoRun/NetManager.cpp:42–107、226–271；src/native/Native.lua:421–439；src/net/RoleResponse.lua:28–57、72–145；frameworks/runtime-src/Classes/Model/Game.cpp:108–130、492–505。

旧心跳每5秒检查，20秒未更新发心跳，超过40秒且不在支付时关闭连接；实际条件优先于旁边的旧注释。AppDelegate切后台/前台只停启动画及音频，没有直接重登或切场景。依据：frameworks/runtime-src/Classes/Model/Game.cpp:430–479、frameworks/runtime-src/Classes/AppDelegate.cpp:275–317。等待战报还有7000毫秒超时，见src/comp/BattleReportBaseLayer.lua:72及src/layer/battle/BattleMissionLayer.lua:51。

### 完整重新进入

1. stopTheGame停止网络；Update/Logo流程清角色、控制器和缓存，再进入Loading。
2. 登录初始化分别请求角色、背包、英雄、阵容、关卡和挂机信息。
3. MainSceneCtr.enter默认主城，并登记主线为保留页面类型。addKeepLayer在当前不是该页时直接返回，不创建隐藏BattleLayer。
4. 玩家首次打开主线页时，changeLayer才通过createLayerWithType实例化BattleLayer；其onCreate先创建挂机层，再发送3002主线结算。没有内存战报时，BattleResponse.chapterEnd在非引导状态打开通用ItemRewardCtr；有非nil战报则走原胜利页，但该分支没有严格校验是否属于当场战斗。

依据：src/native/Native.lua:192–219；src/scene/LogoSceneCtr.lua:95–102、750–781；src/scene/LoadingSceneCtr.lua:173–175、213–252；src/scene/MainSceneCtr.lua:889–905、1044–1053、1260–1264；src/config/mainscenepage.lua:233–236；src/layer/battle/BattleLayer.lua:202–207；src/net/BattleResponse.lua:18–46。3002的初始化发送者是实际创建的BattleLayer，RoleResponse只请求3007关卡与3004挂机信息。登记保留类型不能证明登录时已创建该页面。

### 主线胜负、结算和战报

| 节点 | 旧实现 | 恢复含义 |
|---|---|---|
| 3001挑战 | 服务端一次算完整战斗；胜利先保存chapterId和receiveReward，再回战报 | 断线不撤销已经保存的胜利；不能重新挑战来猜上一次是否执行 |
| 3001遇旧待领奖 | 直接调用missionEnd后返回 | 新请求不得绕开上一次未结算奖励直接跨关 |
| 正常演出胜利 | 发3002，每2秒重发，收到BATTLE_END才停止；3002响应后才开胜利页 | 页面确认按钮不承担资产结算；旧无限重试机制不照搬 |
| 3002领取 | 无待领直接忽略；有待领清标志、发首通、回奖励 | 旧版没有持久结果回执，成功后丢响应只能靠重登读当前资产，不能称为可靠反馈恢复 |
| 冷重登后首次打开主线页 | 创建BattleLayer时发送3002补领；没有战报且非引导时走通用奖励窗 | 不要求玩家点击恢复并重看战斗才拿奖励；回主城本身不触发此创建链 |
| 查看旧战报 | 通用3102需显式battle_id/type，主线挑战路径没有保存到该通用链 | 不能把竞技等模块回放当作主线自动续播依据 |

依据：mxzg-gameserver/src/main/java/com/ayjs/mxzg/gameserver/module/battle/handler/BattleHandler.java:253–317、722–755；mxzg-gameserver/src/main/java/com/ayjs/mxzg/gameserver/module/battle/domain/RoleMission.java:21–45；客户端src/layer/battle/BattleMissionLayer.lua:34–51、src/layer/BattleEndCtr.lua:34–61、513–515、src/layer/battle/BattleReportCtr.lua:7、54–67。

挂机3006只是演出战报，3005才按服务器startTime结算；冷进入BattleIdleLayer重置缓存和首场行军，不持久化对话或战斗帧。依据：mxzg-gameserver/src/main/java/com/ayjs/mxzg/gameserver/module/battle/handler/BattleHandler.java:323–410；客户端src/layer/battle/BattleIdleLayer.lua:44–116。

顶号有明确GResOffline→stopTheGame→确认回登录链。旧客户端loginExpired检查已注释，所核旧登录服务只校验签名，不能将新版明确的令牌过期处理称为旧版已存在机制。依据：src/net/RoleResponse.lua:665–724；frameworks/runtime-src/Classes/Model/Game.cpp:445–455；服务端mxzg-gameserver/src/main/java/com/ayjs/mxzg/gameserver/module/role/handler/LoginHandler.java:93–104、137–145。

## 窗口与迟到结果

短断线保留同一有效窗口实例与本场冻结统计。统计独立于结算倒计时，父页只取消自己持有的在途子窗并关闭仍属本页的实例。已经转交的窗口保留当前归属。同一 ID 在途打开只加载一次，框架提交末次参数。节点关闭或销毁后撤销监听，迟到结果不能重新挂接。完整生命周期见 [Prefab 审查](prefab-layout.md)。

## 当前实现入口

| 能力 | 职责 |
|---|---|
| 连接与重新鉴权 | `GlobalSocket` 负责正常重连、前后台和连接代次 |
| 身份 | `AccountController` 与账号连接通道向当前登录交付响应，退出和换号后撤销旧结果 |
| 权威角色、背包、主线和阵容 | `AssetStateBinding` 校验并批量提交统一登录首包、重新鉴权首包和 `state.changed`。各 Controller 更新自己的 Model |
| 主线协议与奖励 | `MainChapterController` 处理挑战、结算、战报、挂机和独立通关奖励。`MainChapterSession` 负责装配，`IdleClaimBinding` 负责宝箱点击和满额确认 |
| 阵容 | `FormationController` 发送保存、记录成功版本，`HeroRosterModel` 持有快照中的权威阵容。`FormationView` 管理未提交草稿 |
| 通用反馈与窗口 | 通用奖励队列按回执编号去重，等对应资产版本和界面就绪后展示。页面关闭时清理自己的监听和子窗 |

开发入口在本机保存登录令牌、有效期和签发区服路由。服务端令牌有效期为一小时。凭证仍有效时，普通重连和冷启动可恢复同一角色。令牌失效后，登录页继续预填最近使用的开发账号，玩家点「开始游戏」重新登录。显式清除本机会话会删除凭证与预填记录。

同一浏览器的标签页共享凭证缓存。旧页被同令牌接管时停止重连并返回登录页，新页可继续使用该凭证。旧凭证过期或被拒时按原令牌清理，已经写入的新凭证继续保留。[会话装配](../client/assets/scripts/game/app/AccountComposition.ts) · [账号服务](../client/assets/scripts/features/account/AccountController.ts)

## 主线结算

1. 正常演出结束后，主线控制器按原 `battleId` 结算。在当前应用内等到同一编号的 SETTLED 回包与足够新的统一快照后确认，原结算历史的余额和经验只用于展示。正常胜利页显示基础奖励与经验，关闭后将原回执的附赠交通用奖励。
2. 收到 SETTLED 回包但缺状态推送时，等后续正常推送或重新连接后的鉴权首包。缺回包时，玩家可返回主线确认原结算。主线不为丢包主动重连、发送新挑战或自动重取回执。
3. 冷登录先到主城。只在首次打开主线页且首包仍有当前待结算编号时，才按该编号结算。其实际基础量和附赠由通用奖励窗展示一次，和正常胜利页的归属互斥。已提交且服务端已清待结算时，冷首包会恢复真实资产，应用没有原编号和历史展示内容。
4. 通用奖励已排队但未显示时，可以通过原入口重试展示。开窗成功才确认展示，关页清理本页视觉状态，重复快照及通用奖励通知不会再开同一结果。

`ChapterReceipt.actual` 保存新结算的实际发放及升级附赠，老回执缺明细时展示原 `rewards`。第15关里程碑是独立领取，直接用真实回包交付通用奖励。

## 布阵保存

点击确认只发送一次草稿。成功回包记录服务器阵容版本，等正常推送或重连首包中的权威阵容达到该版本才结束等待。没有成功回包时，提示查看同步的阵容。快照保持唯一权威，没有客户端持久原单、查询回执、主动补快照或自动重发。

未保存草稿在同一窗口和阵容版本下可保留，离开页面清理本页提交后出战意图。只在原点击仍然有效且最新阵型、站位与草稿匹配时继续一次出战。冷重登重建页面，显示完整快照下发的阵容。

## 普通领取后的断线

挂机、首通和里程碑由 Controller 处理一次即时请求，正常推送与鉴权首包更新已领状态、钱包和库存。领到的即时回包可以正常进入通用反馈。挂机同笔实时奖励通知仍可进入队列，按原回执编号去重。原回包与通知都丢失时，重连恢复实际资产，没有旧结果补播。更多例子见[挂机累计与领取](main-chapter-idle-settlement.md)。
