# 通用发奖反馈与确认框

召唤、精英碎片合成、主线与挂机共用奖励展示队列。当前开放范围见 [开发进度](development-progress.md)。

召唤回包进入同一奖励队列，先播旧版开场，可点按跳过，再依序打开四星及以上的获得窗，最后按抽取顺序显示全部英雄实例。同名英雄保留独立格。再次召唤回到原奖池和次数，由召唤页按当时的余额及冷却重新核价。积分兑换结果允许查看，下一笔积分仍从召唤页发起。

普通英雄升级由 HeroLevelController 提交英雄实例成长，在英雄详情展示。角色升级从真实角色经验回执投影。[英雄普通升级](hero-lineup-contract.md#普通英雄升级)

## 旧源码依据

旧挂机由BattleHandler的三参数ThingService.add走默认NORMAL，ThingAddEvent经ThingObserver发送5002，BackpackResponse按通知类型打开共用ItemRewardCtr或飘字。主线首通显式SLIENT，正常有战报走胜利页；重登后实际创建BattleLayer会补结算，无战报且非引导时走ItemRewardCtr。不能所有资产增加一律弹窗。ConfirmCtr本来也是共用确认框，挂机只提供满额文案与回调。

阅读旧版入口：`server/mxzg-server/mxzg-gameserver/src/main/java/com/ayjs/mxzg/gameserver/module/backpack/service/ThingService.java`、同模块`observer/ThingObserver.java`，以及`client/cocos_mxzg/client/idle/src/net/BackpackResponse.lua`、`layer/ItemRewardCtr.lua`、`layer/ConfirmCtr.lua`。旧根为AGENTS.md指定的正常工作目录。

旧挂机点击时立即播放收取动作，5002独立打开共用奖励窗。新版从当次成功回包播放收取，实时通知可独立进入通用奖励队列。冷重登只更新当前计时，不补播收取。

主线升级赠钻旧链须另行区分：RoleExpProcessor先调用RoleService.addExp，逐级累计离开等级的mainlevel.reward；升级附赠另以SLIENT发放，再由2014交RoleUpgradeCtr展示升级前后等级及合并奖励。3002首通回包只含first_reward，不含这笔附赠；chapterextrareward是3008独立里程碑领取，首项第15关，旧胜利页的相关文字只是下一目标提示，不能当作前三关已到账奖励。新版沿同源表和 V27 权威已领集合在原 `show_rich` 区域展示下一目标，达标后走独立领取及回执。[里程碑领取](battle-controls.md#主线里程碑领取)

旧 RoleService 的真实升级另发 2014，新版通用 SILENT 保持静默。当前真实角色经验来自主线和挂机，主线用结算回包投影，挂机通过事务后的 POPUP 通知展示。

## 新版完整调用链

1. 业务仍负责资格、请求幂等及持久回执。原资产事务调用RewardGrantService获得真实结果，保存成功回执后调用RewardFeedbackService.publish，参数为该receiptId、角色、提交版本、模式和真实结果。
2. 反馈服务合并items.credited及另列的升级bonuses，并从actual.experience的真实连续前后链提取升级摘要；过滤零量、精确加法并拒绝坏记录。同事务同回执去重，回滚不通知；提交后交付失败不重做资产。SILENT不发展示事件；可见模式只要有正物品或真实升级即可交付，两者均无才跳过。
3. `reward.granted`是Frame字段35的强类型服务端事件。通知携带schemaVersion=1、receiptId、roleId、assetRevision、mode及实际到账items，不含当前钱包；可选`request_id=7`只关联原业务请求，不成为新的发奖/展示身份。新增可选`role_upgrade=8`为RewardRoleUpgrade，运行时`roleUpgrade`只含beforeLevel/afterLevel，后者必须严格更高。挂机传原回执requestId，其他五参publish调用不带此字段。GlobalSocket核对连接与角色，不因此推进状态版本。
4. RewardController 接收实时发奖事件，交给唯一 RewardModel 校验及按回执去重。AssetStateBinding 提交整包后交付已接纳的资产版本。RewardBinding 在版本和主城宿主就绪后依次开窗，先展示新英雄，再展示升级或剩余物品。TIPS 走 GlobalUI.toast。
5. 挂机成功回包触发原页面的收取效果，并把实际奖励送入同一个队列。实时事件与回包使用同一 receiptId 去重，任一先到均可入队。
6. 主线原battleId回执与快照双确认后才进入展示，MainChapterModel提前固定battle/reward归属。新ChapterReceipt.actual复用RewardGrantResult，基础rewards语义不变，前端保留冻结experience链。正常battle先走胜利页，关闭后只选择actual.bonuses作为物品，并保留同笔升级；冷reward首次进主线时选择actual.items实际量及bonuses，升级信息相同。两条路径由原归属只选一次，仍用原battleId及回执版本去重，不把回执伪装成服务端事件；主线不另发一份全量通知与正常附赠投影竞争。没有正物品但真实升级仍可开升级页，两者均无不造空通知；历史缺actual只展示原rewards，不猜附赠或升级。

反馈队列服务于当前会话。普通操作在断线后用快照刷新数据，回包或通知丢失时不追查一次性获得效果。主线首次进入从快照读取待结算 battleId，复用原结算。

现场收取以回执冻结的seconds/maxSeconds决定档位，仅本次新请求携带的原页面显示期可以播放。零实际到账仍可播放收取；无正物品且无真实升级不造空奖励窗。冷恢复、关页及关后重开不补播、不补开主线。资源/节点未就绪或正在战斗/收取时跳过本次动作，不阻止通用反馈，不重领、不再飞一份阵亡资源；关页销毁与迟到回调继续由原生命周期清理。通知的可选requestId不改变发奖资格和事务，重复登记的关联也必须一致；不按requestId另建去重表。

restore、restoreItems 和 restoreActual 把真实结果送入同一队列。all 选择基础实际量和附赠，bonuses 选择附赠，两种投影均保留真实升级。主线结算用展示回调登记最后一个窗口实际打开，准备失败可以重试展示。历史缺少 actual 时展示已记录的奖励。

## 升级信息与只读功能预告

roleUpgrade 由同次经验明细的首尾等级提取并冻结。只有真实升级携带摘要。同一 receiptId 若包含不同升级信息则拒绝，回包及通知正常重复由同一队列去重。

RoleUpgradeView把等级对比、该通知已有的实际奖励和下一功能预告保存在[reward Bundle 的完整预制体](../client/assets/bundles/module/reward/prefabs/RoleUpgradeView.prefab)，复用原资源池与四列SuperScroll。奖励区标题为“本次获得”，避免把基础量误说成升级附赠；奖励视口固定134设计单位并裁剪，冷恢复all超过一行时在本区域滚动，避免遮住下方预告；原RewardView保持原有普通奖励表现。升级页关闭/销毁后才推进同一队列，失败重试、迟到资源、叠窗及换号均沿原生命周期，不新增升级发奖或第二份队列。

负责人已选择旧客户端Lua作为下一功能预告依据。现有配置生成器自动投影`RoleUpgradeFeature`并随登录配置包装载，页面从ProjectConfigStore读取；不手写候选清单，不修改当前OpenCondition导航及实际门槛。候选按旧根原子、parent、type/open筛选，取严格高于历史afterLevel的最小等级，只展示旧名称、说明、图标及等级条件，不打开或开放该功能。旧pairs＋table.sort没有规定同门槛顺序，新版仅稳定保留投影源顺序，不宣称这是旧版保证的优先级。[配置来源](config-pipeline.md#角色升级的旧客户端预告投影)

## 人工修改入口

后端反馈与原回执投影由 [RewardFeedbackService](../backend/src/main/java/com/funsgamex/mxzg/reward/RewardFeedbackService.java) 负责。客户端从 [RewardController](../client/assets/scripts/features/reward/RewardController.ts) 接入，[RewardModel](../client/assets/scripts/features/reward/RewardModel.ts) 维护版本门槛和去重，[RewardBinding](../client/assets/scripts/features/reward/RewardBinding.ts) 处理展示与重试。项目公共组件及通用 Prefab 的入口见 [通用 UI 组件](common-ui-components.md)。

新业务复用原事务及同一反馈服务，选择明确模式；不加模块奖励窗、不从BagAdd猜测奖励。打开确认框使用`GlobalUI.open(ConfirmView, {title, message, onConfirm, onCancel?, confirmText?, cancelText?, showCancel?})`；空标题隐藏标题条，showCancel默认true，单按钮通过Prefab Layout居中。关闭先退订，确定/取消只交付一次。

奖励窗复用 common 原图和原资源池。SuperScroll 四列，每格 124×134，总量不足四格才居中。通用 RewardView 使用无字金边绶带和独立的 `I18nText` 标题 `reward.title`，简中为「恭喜获得」，日语为「獲得おめでとう」。彩带每帧 0.08 秒，播放一次。主体、格子入场和音效由本窗管理，确认与奖励共用 GlobalUI 的模态层。
