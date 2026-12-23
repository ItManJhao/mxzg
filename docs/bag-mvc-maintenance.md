# 背包标准模块：维护与验收入口

图片归属和图集参数见[资源管理规范](resource-management.md)，预载与释放见[分阶段加载](staged-resource-loading.md)。共用物品格归 `common`，背包页面和专用小图归 `bag`。

BagController 处理登录、重连和资产更新协议，接收后提交 BagModel 并发送 BagEvent。普通道具与碎片共用 BagInfoView，精英英雄碎片的「使用」交给 BagController.composeHeroPieces。普通装备与精灵实例分别使用 EquipmentInfoView 和 SpiritInfoView 显示只读详情。

图片放置、自动图集及构建日志操作见[背包自动图集](#背包自动图集维护入口)，详情资源见[物品装备与精灵资源归属](#物品装备与精灵资源归属)。

## 页面和资源：人工修改入口

页面地址、层级、缓存和模态在BagView、BagInfoView、EquipmentInfoView、SpiritInfoView各自@UIRegistry.view定义，GlobalUI通过统一加载器取得Prefab，不在ApplicationPages再登记地址或注入资源包装。配置包由应用登录后统一安装，页面不再声明配置prepare；确有美术资源或装配前置仍按原生命周期处理。LoadingPlan仅决定提前准备哪些资源；预载Prefab不执行页面prepare、不创建页面。BagDefinition、BagPagesUtils、BagResourcesUtils均已移除。

| 修改内容 | 人工入口 |
|---|---|
| 背包结构、背景和列表绑定 | `bundles/module/bag/prefabs/BagView.prefab` |
| 共用物品格子与选中样式 | `bundles/module/common/prefabs/BagItemView.prefab`、`bundles/module/common/ui/shared-controls/backpack_spr-select.png` |
| 页签 | `bundles/module/bag/prefabs/BagTabView.prefab` |
| 普通道具详情面板与内容阻挡 | 同目录BagInfoView.prefab；共享模态参数在BagInfoView的@UIRegistry.view |
| 精灵详情分区、技能圆框与操作按钮外观 | 同目录SpiritInfoView.prefab；共享模态参数在SpiritInfoView的@UIRegistry.view，按钮只提示未开放 |
| 店员外观 | BagView.shopkeeperSkeleton |
| 物品到图标/品质的显示规则 | features/bag/utils/BagItemCatalog.ts |
| 第一、二阶段准备什么 | game/app/LoadingPlan.ts：页面写{page:BagView}等类引用，其他资源/配置显式列目标 |
| 新增资源纳入后台 | 在LoadingPlan.background中列目标，不维护模块清单 |

打开BagView只取得自身预制体及美术依赖，配置同步读取已安装ProjectConfigStore，不在此加载或重建索引。BagInfoView是独立窗口，当前在LoadingPlan.background准备，也可以在LoadingPlan中明确提前加载。SpiritInfoView未加入三段目标，在点击精灵时按需加载其完整Prefab；技能图和属性图通过GlobalRes按实际实例取得，不额外维护模块资源清单。加载同一个bag包的元数据不等于提前下载专用详情。动态显示继续使用原节点作用域和迟到回调保护；后台与前台共享缓存。详细策略见[分阶段加载](staged-resource-loading.md)。

统一取图入口为GlobalRes.getSpriteFrame(owner, source)：source可传包名/包内图片路径（不带/spriteFrame）或完整资源描述，owner决定引用生命周期。已加载直接复用，在途请求合并，失败交给显示层处理。GlobalRes只负责赋图、回退和刷新代次，不再自建图片作用域。直接使用此Promise时，调用方同样需要检查当前显示代次；背包已通过GlobalRes统一处理。

物品配置→图片地址由BagItemCatalog.iconSource(row)处理：遵循item.icon共图声明，支持backpack/和hero-icon/，无显式图标时沿用原ID规则。GameAssetPathUtils 提供图标目录规则；按命名规则补图后无需更新可用清单，实际加载失败由GlobalRes记录路径和原因。品质框通过GameAssetPathUtils.qualityFrame(quality)取得，取消七项重复数组。英雄、技能和历史头像沿用同一套路径规则。

BagView选中最新列表键后按真实实例和物品mode分路：真实精灵调用`GlobalUI.instance.open(SpiritInfoView, { key: item.key })`，普通mode=1装备调用`GlobalUI.instance.open(EquipmentInfoView, { key: item.key })`，其余当前支持的普通或期限物品调用`GlobalUI.instance.open(BagInfoView, { source: "inventory", key: item.key, tab })`。窗口自己按稳定实例键读取Model并监听变化，不由格子传递可过期的属性副本。精灵格子按真实spirit投影隐藏数量并清空旧文字，普通单件物品仍显示数量1；同配置的不同精灵继续各占一格。

SpiritInfoView通过BagItemCatalog.spiritDetail读取精确特性、技能ID及等级，分区显示基础属性、技能名、全文和原技能图；缺配置明确提示，不借用其他实例或相邻等级。来源、合成、重生、分解和装备按钮保留旧位置，当前只显示未开放说明，不发请求。普通BagInfoView继续用于库存普通道具及结算/产物说明的description参数，保留“本次获得”或“产物说明（只读）”，不冒充库存。父页面关闭或切换详情类型时通过GlobalUI关闭旧详情，也取消尚未完成的打开；实例删除或账号重置后详情关闭。

## 已安装配置：直接查询与显示计算

ProjectConfigStore是配置文件和类型化主键索引的唯一所有者。BagItemCatalog保留原文件名与meta，但已改为静态无缓存工具：页面不new、不保存catalog字段，不把四张整表传给构造函数。只取item.mode、语言正文等字段时直接getConfig；需要列表排序、期限显示、精灵属性/技能组合、图标回退等规则时再使用静态显示计算。

```ts
const item = ProjectConfigStore.instance.getConfig(GlobalConfig.Item, itemId);
const face = BagItemCatalog.face(itemId, quantity);
const spiritDetail = BagItemCatalog.spiritDetail(spirit);
const equipmentDetail = EquipmentDetailUtils.read(itemId);
const itemDetail = item ? ItemDetailUtils.read(item, { inventory: true }) : null;
```

SpiritInfoView打开时只记录实例key和监听；刷新时从BagModel取得该实例，再生成显示结果，不加载表或持有第二份配置索引。EquipmentDetailSource已经删除，EquipmentInfoView不再保存六表source；ItemDetailUtils.read直接从ProjectConfigStore查询Language，不接语言整表。评分逐条取整、碎片库存进度、富文本、条件按钮及缺失反馈仍保留，真实库存始终归Model。

ScoreCount.mapping不是其主键idx，套装需要type/num组合；当前按唯一仓库中的只读行匹配，不把属性编号当主键，也不另存页面Map。等价地，结算mainlevel门槛按只读level行查询。搜索列表、当前库存列表、选择和排序结果属于页面投影，战斗单位/血量/Buff映射属于本场运行状态，不能因出现Map或数组就删除。静态查询与加载范围见[配置管线](config-pipeline.md#加载与查询)，本轮画面和发布范围以[开发进度](development-progress.md)为准。

## 固定目录与文件职责

- features/bag/BagController.ts 发送精英碎片合成，处理礼盒使用，登记并接收真实回包和统一库存协议。onInventoryState 提交 BagModel，再通知 BagEvent。
- features/bag/BagModel.ts：唯一库存状态、全量校验与界面 revision，不联网。
- features/bag/utils/BagEvent.ts、data/：界面事件、状态、变更集和物品类型。
- features/bag/ui/：BagView、BagItemView、BagInfoView、SpiritInfoView、BagTabView 和页面登记；BagMount 已退役。
- features/account/RoleController.ts：角色协议入口，提交 AccountModel 中唯一角色资料，不处理登录。
- game/app/AssetStateBinding.ts：应用协调身份、持久版本、角色与背包原子通知。
- game/protocol/Protocol.ts / ProtocolRouter.ts：统一消息目录与真实消息定向分发，不保存玩家资产。

BagApi、BagUpdateCoordinator、bindBagSession已删除；不保留背包查询、其他玩法回包写库存或无版本资产增量入口。2026-11-13将无入口的旧Campaign/Idle/HeroLevel客户端链和PausedFeatures一并退役，后续恢复以真实WS协议与权威状态为准，不能复活旧资产回调。

## 代码阅读与注释约定

按 Protocol → AssetStateBinding → BagController.onNotify → onInventoryState → BagModel.replaceAll → BagEvent → BagView.refreshFromModel 阅读。账号协调在应用层，背包只接收已核验的状态。

本模块维护与后续新增玩法统一遵守[前端简洁与防护分工](development-conventions.md#前端简洁与防护分工)：保留会话隔离、版本快照和关窗清理底线，不再为自家 Protobuf 回包手写逐字段二次校验，不堆砌复述代码的逐字段注释或无意义 `Object.freeze`。

- 服务端 Snapshot.revision 是持久资产版本；BagState.revision 是本地提交序号；BagItemView.revision 是异步贴图代次，三者不得混用。
- BagAdd 表示“新增库存种类”，不能代替旧 5002 的获得弹窗/文字提示；首次同步不播放奖励。
- itemId 是配置 ID。普通堆叠有稳定记录 ID，期限物品与精灵各自使用独立的字符串实例 ID。期限物品逐件展示并由公共时钟驱动倒计时。
- 已删除无人调用的 BagModel.beginSync/fail/applyDelta 和 BagItemDelta，以及无人使用的 query 原因、loading/error 状态与错误字段、BagView 未使用的 Controller 导入。断线提示继续归应用层。库存唯一更新入口为 replaceAll。事件 reason 的 reward/consume 仍被暂停模块签名引用，暂不跨模块删除。
- 普通道具确定后关闭，精灵通过按钮或空白关闭。精英英雄碎片「使用」完成数量选择后可提交合成。其余来源、重生、分解和穿戴按玩法进度恢复。

## 游爱式背包流程与接入前提

参考 SGCtrl 的集中协议登记、onNotify 明确分发、onXxx 更新 Model、通知 View 的阅读路径；内容与规则仍以 mxzg 旧源码为准。独立新版以 Frame.name 字符串作为协议标识，Protocol 集中登记，不为相似外观维护另一套未使用数字号。

在 BagController 查看三条统一状态协议和一条合成协议。session.login、session.authenticate 从 body.initial.inventory 取首包，state.changed 从 body.inventory 取同步，三者统一走 onInventoryState。合成成功回包提供本次获得反馈，库存和英雄仍由统一快照更新。

## 固定通信与状态模板

### 1. 登录统一初始化

AccountApi → GlobalSocket.login/connect → 服务端会话验证与一致读 → 单条 Accepted.initial → AccountController.onInitialized → AssetStateBinding → 两个模块 onNotify → 唯一 Model → 事件 → View。

账号服务管理凭证和登录，账号通道为 Controller 交付当前连接的请求结果。服务端从有效会话决定角色，AssetStateBinding 负责整包归属检查。

### 2. 数据变化由服务端同步

领域事务 → 钱包/库存持久写入 → AssetSyncService.changed（同事务版本）→ 提交成功 → GameSocketHandler.assetsChanged → state.changed → GlobalSocket.onState → AssetStateBinding.apply → RoleController/BagController.onNotify → Model → 事件。

先校验整包，再批量更新角色和库存，最后交付通知；非法库存不能先更新钱包。回滚不发事件，重复/较低持久版本不提交。完整状态代替当前无版本增量，不能从收到的消息盲目累加物品。

### 3. 断线、换号与页面生命周期

断线时页面保留已接纳的 Model 数据；重连鉴权首包刷新当前资产。同一账号的普通操作只发送一次。换号、切服或退出使旧连接失效，并由应用清理旧 Model。被顶号后停止自动重连。

页面打开订阅 BagEvent 并读取 Model；切分类不联网。页面关闭解除自身事件与资源，不销毁模块；应用销毁才解除协议登记。静态布局保持在 Prefab，列表只向 SuperScroll 绑定数据。

### 4. 后续模块恢复前提

先核对旧源码和策划规则，再更新 .proto 与 Protocol。后端完成事务及持久幂等，前端由所属 Controller 集中发送、接收、提交唯一 Model 并通知 View。资产经统一快照恢复，获得弹窗和飘字由真实业务结果交付，不从 BagAdd 推断。

### 5. 必须验证

真实 TS/Java 互通、一次登录首包、空背包、无重复查询；同步完整校验、原子通知、重复/乱序帧、重连、旧连接、顶号、换服；提交后推送与回滚无推送；HTTP 旧路由全部退役；数据库迁移和重启保留数据。当前测试结果与页面复验边界见[进度](development-progress.md)。

### 服务端下发数据怎样查看

Creator 控制台筛选 WS接收。日志显示协议含义、物品种类和 Item{itemId,quantity} 的实际结构，角色与库存同屏打印；默认过滤心跳并隐藏凭证，且有长度限制。日志失败不能影响协议处理。

## 在 Creator 修改 UI

页面：[client/assets/bundles/module/bag/prefabs/BagView.prefab](../client/assets/bundles/module/bag/prefabs/BagView.prefab)。列表在完整页面的Content内：

- `BagView/Content/spr_box/BagScroll`：SuperScroll，Content只绑定一次。
- `BagView/Content/spr_box/BagScroll/view`：UITransform/Mask，手动调整裁剪范围。
- `BagView/Content/spr_box/BagScroll/view/content`：SuperContent，修改布局、列/行、方向、间距、四边距、Cell Prefab与明确的尺寸覆盖开关。
- Cell：[BagItemView.prefab](../client/assets/bundles/module/common/prefabs/BagItemView.prefab)，组件现名 BagItemView；外观/数量字/选中图片在 Cell 内编辑。
- 普通道具详情：[BagInfoView.prefab](../client/assets/bundles/module/bag/prefabs/BagInfoView.prefab)，组件 BagInfoView。
- 精灵详情：[SpiritInfoView.prefab](../client/assets/bundles/module/bag/prefabs/SpiritInfoView.prefab)，组件 SpiritInfoView；标题底图、属性区、技能圆框、文字区域和两行按钮均直接在Prefab编辑，禁止运行时重建布局。
- 页签：[BagTabView.prefab](../client/assets/bundles/module/bag/prefabs/BagTabView.prefab)，组件 BagTabView。

[SuperScroll Inspector 指南](super-scroll-authoring.md)的布局规则和无业务编辑器预览继续有效。当前脚本目录为features/bag，资源目录为bundles/module/bag/prefabs；共用格子归bundles/module/common/prefabs。BagView当前meta UUID为6bfdfd78-65e9-403c-b7c8-7e6cd94ffebb。Prefab内的CompPrefabInfo.fileId不是脚本路径，不因改目录替换；迁移保留UUID的证据见Bundle维护说明。

SuperContent默认启用虚拟化、bufferLines=1，按完整库存投影计算content逻辑尺寸，只给视口和缓冲行分配有限Cell；ScrollView仍管理滚动、惯性与回弹。BagView监听RENDER_ITEM/SELECT_ITEM，onRender调用BagItemView.show只绘制，onSelect处理选中与独立详情，Cell不再保存页面回调。分类回起点、同分类保位及至少20槽/按四补齐仍是背包规则，虚拟池不修改库存。

BagInfoView和SpiritInfoView均作为独立BaseView打开，Prefab只在实际面板内容保留BlockInputEvents；共享模态在各自@UIRegistry.view配置，GlobalUI只用一份节点。SpiritInfoView配置蒙版和空白关闭，不在Prefab另加全屏蒙版。BagView及专用详情布局归Widget与ViewportScale，外根fitVisibleRoot只桥接视口；列表view/content局部缩放须1，原Cell锚点与正缩放保留。refresh(index)只立即刷新可见条目，离屏条目进入视口时再画。

## 旧协议还原清单

旧工作目录 G:/work/FsGame/Demo/mj/program 提供早期源码基线。下表的恢复判断保留核对时的范围，现行入口及展示以本页前文为准。

| 原依据 | 当前差异与推进要求 |
|---|---|
| mxzg-protofiles/protofiles/game/BackPack.proto，ResBackPackItem | 旧 item_id 为数据 ID，item_type 为配置 ID，num 为数量；新版 Item.itemId 保持配置 ID，V7 新增字符串 instanceId，已补持久记录身份与无精度损失传输 |
| 同文件，5010 / ResTimeLimitItem | 独立期限列表包含数据 ID、类型和 end_time；本批已合入登录快照并由服务端读取时回收。逐件展示和权益撤销尚未实现 |
| client/cocos_mxzg/client/idle/src/data/BackpackData.lua，getItemsByPageSign 487–697 行 | 普通道具按 sort 降序，本次恢复；旧 Lua 同权重无次序，配置说明提及物品类型次序，最终需正式服对照。装备增加装备稀有度，碎片按合成条件与 sort，特殊页依实例数据，不能共用普通道具排序 |
| client/cocos_mxzg/client/idle/src/net/BackpackResponse.lua，backpackGain | 5002 同时包含增减与提示：0 静默、1 弹窗、2 文字；还排除英雄、符文、神装等由专用模块更新的数据。当前 state.changed 只有快照，不含演出原因；需另加明确提示载荷和重复消息处理，不能从差值猜演出 |
| server/mxzg-server/mxzg-gameserver/src/main/java/com/ayjs/mxzg/gameserver/module/backpack/observer/ThingObserver.java | 获得事件按业务 NoticeType 发 5002，消耗使用静默负数；当前事务后同步保留资产权威，后续提示应与同一次已提交事务关联 |
| BackPack.proto 5004/5005/5006/5007/5008/5009 | 装备合成、一键合成、开箱、普通/精英英雄碎片、自选礼包；逐项查配置和服务端条件再恢复，不能创建通用“使用成功”接口替代 |
| BackPack.proto 5011/5012/5013/5014 | 道具分解、充值卡、宠物碎片、装备合成日志；目前均未恢复。依赖英雄/宠物的操作在相关模块暂停期间不得开放 |
| mxzg-protofiles/protofiles/game/Role.proto，GResRoleInfo 2001 | 当前仅基础身份、等级、金币与宝石；经验/英雄经验、精力、头像/形象/边框、VIP、创号及服务器时间、军团/引导、虹石/神权等仍有缺口。逐字段核对持久来源，不以固定默认值伪装已还原 |

现行期限配置、逐件格子和倒计时见[期限展示边界](#期限展示边界)。

## 清理边界与类型检查

保留 Controller 协议登记、Model 全量校验/差异、BagEvent 与 View 监听；它们形成实际更新链，不因 IDE 看不到直接调用就删除。保留 Prefab 序列化属性及 meta，不能只按 TypeScript 引用删除。当前只读详情、配置投影、挂载适配和 SuperScroll 都在使用。

client/tsconfig.json 显式声明 ES2017、DOM，并仅纳入 assets 游戏源码；tools 测试按独立检查入口运行。保留 Creator 生成的 ES2015 target，不编辑 temp/tsconfig.cocos.json。skipLibCheck 仅跳过依赖声明文件内部检查，游戏源码仍检查；独立 strict 检查继续执行。

Object.entries 属于 ES2017 API；lib 只声明可用 API，不注入 polyfill，也不决定 Creator 最终构建。若发布目标缺该 API，应改用 Object.keys 加索引读取或按实测补兼容层，不能只提高 lib 掩盖运行时报错。低端机性能与 JS 引擎版本不是同一概念，发布前需目标平台验证。

## 配置 ID、记录 ID 与期限基础（2026-11-03）

旧 BackPackHandler._5001 将 BackPack.id 写入 item_id，将 BackPack.itemId 写入 item_type；ItemProcessor 按配置 ID 查找并叠加 num。所以普通库存也有记录 ID，但不是每一件堆叠道具一个 ID。新版 Item.itemId 保留已发布的配置 ID 含义，新增 instanceId 表示库存记录身份；不能重用 Protobuf 字段号。ID 用字符串传输，禁止 Number(instanceId)。

V7 给普通库存添加稳定记录 ID，不改变原数量；迁移旧记录使用 stack:角色ID:配置ID，新建记录使用 UUID。game_timed_inventory 则每件一条，保存 instance_id、role_id、item_id、effect_type、active_at_seconds、expires_at_seconds，同配置也不合并。

旧 TimeLimitItemProcessor 使用 TimeLimitItem 配置的 valid_time（天），不是 Item.use_value，也不是获得后完整 N×24 小时。公式为服务器激活当天零点 + valid_time×86400 − 1，所有协议时间为 Unix 秒；DateTimeUtil.theDayBreak 使用旧 JVM 默认时区，源码本身不足以证明正式服的实际时区。用户已确认新版所有区服统一 Asia/Shanghai 日切；服务端固定使用该时区，不依赖 JVM 默认值。真实期限奖励由服务端按已接入配置逐件发放。

旧 LimitItemInfoService.selectList 在发送 5010 前删除 endTime<=当前秒的记录；客户端也只显示 end_time>服务器时间的条目。新版统一初始化/恢复及资产快照在角色锁事务内回收已过期记录，同事务更新持久版本，提交后同步；没有新增 5010 查询或业务 HTTP。未接入在线定时扫描及期限权益的到期撤销事件。

Snapshot 新增 timedInventory{items,serverTimeSeconds}；BagModel 将 timedItems 与普通 items 分开保存，整包预校验后一起提交。期限列表独立于普通库存的配置 ID 聚合。普通完整快照的 instanceId、期限载荷为增量可选字段，旧数据缺字段仍可读；实际新后端始终下发记录 ID。

### 期限展示边界

期限规则使用 GlobalConfig.TimeLimitItem 与服务端打包的同源 timelimititem.json。BagModel 保存逐件期限快照，库存包的服务器秒用于校验该包的到期时间。期限格子和详情按字符串 instanceId 区分，同配置的两件物品分别显示。BagView 和 BagInfoView 读取公共 GlobalClock 到达时间后隐藏格子、关闭详情，服务端快照负责更新真实库存。[公共服务器时间](network-contract.md#公共服务器时间)

### 后台恢复与同版本首包

应用层通过 Game.EVENT_HIDE/SHOW 暂停和恢复游戏连接。暂停时公共时钟失效，详情在等待校时期间显示同步提示。返回前台通过 session.authenticate 恢复，鉴权首包即使资产版本相同也会校准服务器时间。服务端接管锁超时返回 BUSY 时，客户端只重试鉴权。


## 2026-11-04 统一隔离边界

背包不发送查询。2026-11-13进一步移除BaseModel、BagModel快照和事件的roleKey；BagModel只校验并保存库存数据，不判断登录身份。AssetStateBinding先校验完整角色归属与持久版本，身份变化时由应用同步关闭旧功能页、弹窗和缓存，再无参重置模块。旧成功/失败回包在连接及账号交付边界被丢弃，不把这项职责转交页面或新增本地身份副本。

通信层隔离迟到回包。应用核对身份、版本和整包数据后调用 onNotify。业务 Controller 保留本次请求关联和必要的连点保护。布阵校验服务器阵容版本，主线结算沿用原战斗编号。页面关闭释放监听和资源。

## 四种库存事件

事件名集中在 [BagEvent.ts](../client/assets/scripts/features/bag/utils/BagEvent.ts)，参数和差异定义见 [BagEventData.ts](../client/assets/scripts/features/bag/data/BagEventData.ts)、[BagChangeSet.ts](../client/assets/scripts/features/bag/data/BagChangeSet.ts)。

| 事件 | 参数 | 派发条件 |
| --- | --- | --- |
| `BagEvent.BagUpdate` / `bag.update` | `revision, reason, initialSync, added, quantityChanged, removed` | 每个已接纳版本提交后派发一次汇总，包括仅期限或精灵实例变化、首次同步和会话重置 |
| `BagEvent.BagAdd` / `bag.add` | `revision, reason, added` | 普通堆叠从无到有，保留新增条目完整数据 |
| `BagEvent.BagRemove` / `bag.remove` | `revision, reason, removed` | 普通堆叠从有到无，保留移除前完整数据。归零由快照省略条目来表达，只产生移除 |
| `BagEvent.BagQuantityChanged` / `bag.quantity-changed` | `revision, reason, quantityChanged`，每项为 `itemId, oldQuantity, newQuantity, delta` | 普通堆叠前后均存在且数量发生增减 |

同类差异在一批内汇总，空类跳过，顺序固定为 Add → Remove → QuantityChanged → Update。首个有效快照的 reason 为 `initial-sync`、initialSync 为 true，三个差异数组为空。会话重置先由应用清空旧 Model，再给出 reason 为 `session-reset` 的空差异汇总，initialSync 为 false。已同步后的状态推送使用 `unknown`，合法空快照可以移除原有普通条目。协议非法零数量、身份失配和不接纳的持久版本在提交前拒绝。重连鉴权重新交付首包并恢复当前权威状态。

独立 `BagEvent.BagSyncStateChanged` / `bag.sync-state-changed` 只携带 `revision, status, synced`，在同步状态变化或会话重置时先于差异派发。事件和差异是只读投影，revision 是 Model 本地提交序号。角色隔离由应用层负责。监听者从 Model 读取绝对库存，资产以已校验快照为准，获得演出来源为真实业务回执或奖励通知。

[BagView.onOpen](../client/assets/scripts/features/bag/ui/BagView.ts) 按 View 目标订阅 BagUpdate 并在初始化时读取 Model。BagSyncStateChanged 只刷新同步提示等相关表现，细分事件供确实需要普通库存局部差异的调用方使用。BaseView 在关闭时统一移除页面目标监听，模块和其他页面订阅继续生效。使用 `session-state-check` 和 `backpack-view-check` 检查整包提交、首次空库存、同批通知、重复与乱序、重连换号及页面重开。

## 物品装备与精灵资源归属

| 真实种类 | 详情和绑定 |
| --- | --- |
| 普通道具 `mode=2`、精英碎片 `mode=8`、英雄材料 `mode=9`、期限 `mode=17` | `bag/prefabs/BagInfoView`。按 `mode/source/use_type/decomposition` 和打开上下文决定内容与操作，`place` 只决定页签。正文使用 Prefab 内 RichText 和独立长文 ScrollView，`ItemDetailUtils.richText` 保留旧 `br`、字面换行与合法字体颜色。库存碎片显示真实持有数/需求数，奖励格显示本次数量，产物候选数量0时隐藏。拼图角标在 `common/ui/shared-controls/backpack_shop-sp`，进度底和填充在 `icons/hero/hero-icon_spr-bg-1` 与 `icons/hero/hero-icon_spr-bg-2`。具体英雄碎片按 `itemId-10000000` 命中 HeroType，`mode=9` 不套用碎片完成度或用 `use_value` 作合成数量。 |
| 普通装备 `mode=1` | `bag/prefabs/EquipmentInfoView` 保存品质、星级、评分、部位、属性和套装槽，1～5星为金星，6星为一颗红星。背包以稳定键读 Model；物品删除、类型变化或换号后关闭。装备按钮提示从英雄槽位操作。基础属性使用 `attrshow.icon`，评分逐条取 `ceil(value × (scorecount.ratio / 10000))` 后求和。套装按 `type/num` 使用2、3、4件档位，背包未穿戴上下文显示0/4，缺配置明确反馈。 |
| 真实精灵实例 `mode=6` | `bag/prefabs/SpiritInfoView` 以 `spirit:instanceId` 读取，格子清空数量。蓝色标题由 `CommonPanel3` 绑定 `common/ui/shared-controls/backpack-info_spr-banner-backpack-2`，技能圆框绑定 `icons/skill/skill-icon_spr-skill-runes-bg-1`。按实例特性和技能等级解析属性图 `common/ui/shared-controls/backpack-info_spr-attr-<属性编号>` 与技能图 `icons/skill/skill-icon_<原图编号>`，分别使用 `GameAssetPathUtils.attributeIcon` 和 `GameAssetPathUtils.skill`。月兔图 `icons/item/backpack_2000002` 沿用物品规则。显示层不重抽或借用其他实例与等级。 |
| 灵器 `mode=18` | 旧版使用 `ArtifactTipsCtr`，例如908101。当前背包走通用详情，专用展示尚待接入。具体属性待原灵器配置及领域恢复。 |

奖励和产物说明的只读详情复用 BagInfoView，保留各自副标题和确认按钮。静态结构、星角和图像绑定写入 Prefab，共享蒙版由 GlobalUI 管理。物品内容图动态读 `icons/item` 或 `icons/hero`。品质框归 `common/ui/chrome`，占位图和页签底图归 `common/ui/shared-controls`。页签切换复用 `BagTabView` 已绑定的两张图，店员由 `BagView.shopkeeperSkeleton` 引用 `spine/shangcheng`。字体沿用 Prefab 已绑定的 font 或本地 bootstrap。已有原图证据包括 [碎片](validation/item-shard-assets-20261114.json)、[普通装备](validation/equipment-detail-assets-20261114.json)、[精灵](validation/spirit-detail-assets-20261114.json)。

## 背包自动图集维护入口

| 内容 | 物理路径（相对 `client/assets`） |
| --- | --- |
| 背包、页签和详情 Prefab | `bundles/module/bag/prefabs` |
| 背包专用小图 | `bundles/module/bag/ui/BagUiAtlas.pac` 同目录 |
| 共用格子 | `bundles/module/common/prefabs/BagItemView.prefab` |
| 选中图 `backpack_spr-select`、详情分隔线 `backpack-info_spr-line`、属性图、页签底图 | `bundles/module/common/ui/shared-controls/SharedControlsAtlas.pac` 同目录 |
| 品质框 `other_rare-0` 至 `other_rare-6` | `bundles/module/common/ui/chrome/ChromeAtlas.pac` 同目录 |
| 背包背景 | `bundles/module/bag/bg/map-bg-backpack-1.jpg` |

1. 按上表放置小图，背景和物品图标不进 UI 图集。移动已有资源时保留原图、`.meta`、主子 UUID 和九宫格设置，按[迁移规程](resource-management.md#资源迁移)核对引用。
2. 把 SpriteFrame 直接绑定到 Prefab 的 Sprite 或脚本属性。动态图通过 GlobalRes 加载，按 `item.icon` 和约定路径补图。新增或移动 Prefab 等索引输入时运行 `node tools/generate_resources.cjs`。
3. 在 Creator 用原图预览布局、透明边缘和九宫格。调整打包参数时选中同目录 `.pac`；构建自动合图，业务代码仍引用原 SpriteFrame。
4. 按[集中构建说明](staged-resource-loading.md#集中构建)执行 `scripts/build-remake-h5.bat`（`client/tools/build-remake-h5.ps1`、`remake-h5.build.json`）。手动构建使用同样的 Web 手机端、竖屏、Remake、全部 Bundle、自动图集、关闭 MD5 与调试选项。

构建日志应包含 `config-package-artifact-v1 v1.10.0` 的 `onBeforeBuild`、`onBeforeCompressSettings`、`onAfterBuild`。逐项核对配置包、启动预载、插屏时长和各 Bundle 产物。`config/ui-atlas-dedupe.json` 的旧删除名单为空，该扩展应报告 0 项删除。实际合页、原图副本与跨包重复要在成品中分别检查。

```sh
node client/tools/check-project.mjs --suite ui-atlas
node client/tools/check-project.mjs --suite common-atlas
node client/tools/bag-build-hook-check.cjs
node client/tools/config-package-build-check.cjs client/build/remake-h5
node client/tools/remote-bundles-check.cjs client/build/remake-h5
node client/tools/ui-atlas-check.cjs --build-output client/build/remake-h5
```

Creator 参数和原图预览机制见 [Creator 3.8 自动图集说明](https://docs.cocos.com/creator/3.8/manual/zh/asset/auto-atlas.html)。
