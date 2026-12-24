# 开发写法与阅读约定

约束入口见 [AGENTS.md](../AGENTS.md)，架构与目录见[项目架构](architecture.md)，功能用语见[业务术语](../GLOSSARY.md)。

## 三种参考各负责什么

| 参考 | 用途 | 不应替代的内容 |
|---|---|---|
| mxzg 旧客户端、服务端、策划表 | 确认玩法、规则、消耗、奖励、状态、流程、资源与配置含义 | 不能只看旧 UI 就猜服务端规则 |
| [9004 正式服对照入口](https://meltia-jp-staging.funsgamex.com/jp/test/index.html) | 使用负责人提供的测试会话核对布局、交互、动画与反馈 | 通用数值规则以源码、策划配置和已确认的决定为准 |
| G:/游爱/trunk | 模块名称、明确方法、收包→更新数据→通知界面的阅读路径 | 不复制玩法、协议编号、Sproto、Laya 类或全局管理框架 |

参考源码（相对 G:/游爱/trunk）：`src/game/main/model/SGModel.ts`、`src/game/main/controller/SGCtrl.ts`、`src/game/main/view/sg/SpiritGameMainView.ts`。SGModel 的 setData/setRecord、SGCtrl 的 onNotify 分发与明确业务方法、View 的 onShow/onHide 成对监听，是值得借鉴的可读性。mxzg 原源码路径和固定版本见 架构核查。

## 一次操作应当怎样读

```text
View 的点击方法
  → 本模块 Controller 的明确业务方法
  → AccountOperations → GlobalSocket.requestFrame
  → 后端处理入口 → 业务用例 / 规则 / 持久化
  → 连接和账号层校验回包、会话及版本
  → 本模块 Controller.onNotify 按协议处理
  → 更新唯一 Model（涉及多个资产时统一提交）
  → 发送明确事件
  → View 读取 Model 刷新
```

普通按钮从 View 找到所属 Controller 的同名操作。普通召唤、碎片合成、英雄升级都返回 `void`。以 `HeroRosterController.summon()` 为例，免费或券够就调用 `AccountOperations.send`，成功回包从本模块的 `onNotify` 进入获得展示。请求编号和会话交付归公共通道，名册和余额从统一快照更新。[英雄控制器](../client/assets/scripts/features/hero/HeroRosterController.ts) · [发包入口](../client/assets/scripts/features/account/AccountOperations.ts)

MainChapterController 管理挑战、结算、战报、挂机及通关领奖。IdleClaimBinding 处理宝箱点击与确认，RewardController 接发奖推送，RewardBinding 负责展示。试战和 GM 发放分别找 BattlePreviewController、GmController。[主线](../client/assets/scripts/features/battle/MainChapterController.ts)

| 遇到的问题 | 在哪里处理 |
|---|---|
| 旧连接上的回包、回执或发奖明细属于其他角色 | `GlobalSocket` 核对连接、请求编号和协议声明的角色归属。 |
| 在途请求期间退出或重新登录 | AccountController 结束原会话的交付，Controller 继续使用当前账号的 AccountOperations。 |
| 断线时普通操作可能已成功 | 重新鉴权的首包更新当前角色状态。普通点击只发送一次，用户随后根据服务器数据决定下一步。 |
| 关闭页面时图片仍在加载、同一个格子已用于另一名英雄、战报仍在播放 | View 或播放器撤销自己的展示任务，在关闭时解除监听。 |

账号变化时 AssetStateBinding 关闭旧角色页面并重置各模块。同角色连接恢复时刷新统一快照。背包页面打开或切换页签直接读取 BagModel。布阵等待保存过的阵容版本，战斗仍按原战斗编号接续结算。

## 方法、排版与注释

手写代码的文件头、方法、属性和构造依赖说明按[仓库约束](../AGENTS.md#注释简洁性与错误处理)执行。配置查询和展示转换可用静态工具。涉及订阅、网络请求、缓存或会话的对象使用实例，由实际拥有者负责初始化与释放。

维护装备和材料选择页时，沿 View → Controller → Model 查找玩家操作。跨模块的通知在同一批次完成后读取最新状态。页面的关闭清理与账号的会话撤销分别验证。

## 前端简洁与防护分工

项目坚持**服务端强防护、客户端简洁可控**的分工，避免前端因过度防御变得冗长难读：

| 维度 | 必须保留的防护底线 | 明确禁止的过度防护 / 样板膨胀 |
| --- | --- | --- |
| **服务端（权威边界）** | 参数合法性、数值范围、条件准入、防刷、事务原子性、持久幂等键、角色归属与并发锁全部由服务端严格校验。 | 不得因简化前端而放松任何服务端校验。 |
| **前端通信与协议层** | 只校验信封版本、帧大小、Protobuf 解码成功、连接 ID 与当前登录角色归属；资产快照校验角色与版本号。 | **禁止**为自家服务端 Protobuf 回包再手写逐字段的范围、UUID、数组去重、业务不变量二次校验（不新增 `GameProtocolCodecUtils.validateXxx` 类业务字段校验）。 |
| **前端 Controller** | 保持与游爱 `SGCtrl` 一致的直白链路：业务动作发请求 → `onNotify` 提交唯一 Model 并 `emit`；换号重置会话。 | **禁止**在各玩法 Controller 中复制粘贴整套 `inFlight` / `pending` / `reloadAfterReplay` 状态机，也禁止对底层已按 `frame.id` 关联的回包反复核对业务字段一致性；防连点与统一失败提示收口到 `BaseController` / `AccountOperations`。 |
| **前端 View** | 展示态清晰可读；显示期事件、定时器与异步资源挂载统一纳入 `BaseView` 生命周期在 `onClose` 自动清理。 | **禁止**在每个 View 里手写十几行全字段非空 `throw`、重复实现 `bindClick`/`fitPanel`；优先复用 `BaseView` 公共方法。 |
| **类型、不可变性与注释** | 用 TypeScript 静态类型与 `readonly` 约束数据结构；注释聚焦意图、状态归属与复杂边界。 | **禁止**在业务事件、局部渲染数据上滥用运行时 `Object.freeze`；**禁止**对 TS 类型已明确的内部数据反复做 `typeof` / `Number.isSafeInteger` / `Array.isArray` 判型；**禁止**为显而易见的一行逻辑写复述代码的冗长注释。 |

既有历史模块按“触碰即顺手收敛、或按专项架构批次清理”推进，不因一条规范一次性大面积改动无关业务文件；**所有新增或重构的前端代码必须严格遵守本节约束。**

## 9377 前端框架在本项目的用法

参考客户端位于 `G:/work/FsGame/Demo/9377_client`。`src/game` 包含 Laya 游戏工具，`src/sdk` 按运行宿主分发渠道接口。维护时可以从下列 MXZG 调用入口追踪已经采用的做法。

| 9377 参考实现 | 本项目的入口与使用场景 |
| --- | --- |
| `mod/account/view/ServerListView.ts` 把选区和选服分别交给两张列表处理 | [选服弹窗](../client/assets/scripts/features/account/ui/ServerPickerView.ts) 在打开时订阅两张列表的 `SELECT_ITEM`，关窗时解除。格子只画状态。滚动复用或目录更新后，点击取得格子当时绑定的区服。 |
| `mod/role/RoleEquipView.ts` 将背包和装备事件交给同一绘制回调 | [装备选择](../client/assets/scripts/features/hero/ui/HeroEquipmentPickerView.ts) 和[铁匠铺材料选择](../client/assets/scripts/features/smith/ui/SmithPickerView.ts) 首次打开立即绘制。后续多个 Model 通知共用 `BaseView.createRefreshListener` 返回的同一回调，等本批通知全部交付后读取最新状态。若期间关窗，该次绘制随显示期取消。 |
| `base/uibase/UISource.ts` 按资源地址查询引用数 | [Creator 预览诊断](../client/assets/scripts/game/app/DevelopmentPreview.ts) 可在开关窗口前后查询同一张图片，观察通用资源池中有多少个作用域持有它。操作方式见下文的 F8 说明。 |
| `GDateUtils` 分开处理持续时间和日期 | 竞技场、试炼、公会、英雄神装商店和主城市场的刷新倒计时共用[时长工具](../client/assets/scripts/kernel/core/GlobalTimeUtils.ts)。到期时各商店仍按自己的规则更新货架，服务器时间取自 `GlobalClock`。 |
| `FormatStr` 按顺序填入策划文案参数 | [配置文案格式化](../client/assets/scripts/kernel/config/ConfigTextUtils.ts) 用于布阵阵营光环、铁匠铺精灵技能冷却和 VIP 权益。`%%` 显示一个百分号，插入的名称保留原文。各模块按 MXZG 原有配置决定参数顺序与单位。 |
| `GameStorage` 区分本地设置的作用域 | 音乐、音效、聊天收听和竞技场跳过战斗使用[设备偏好](../client/assets/scripts/kernel/core/DevicePreference.ts)。存储受限时本次运行仍能切换，已有设置沿用旧键与编码。账号凭证由账号模块管理。 |
| `IDeviceInfo` 从当前宿主读取显示环境 | [设备诊断](../client/assets/scripts/kernel/network/DeviceInfoUtils.ts) 在预览 F8 和登录页、主城打开失败时记录 Cocos 报告的平台、系统、语言和当前窗口物理像素。转屏后重新取值，窗口未就绪时尺寸为 `null`。 |

**渠道 SDK 的接入条件**

| 9377 的实现 | 源码中实际可用的能力 | MXZG 接入条件 |
| --- | --- | --- |
| 普通 H5 的 `PCLogin` | 本地测试登录，支付方法为空，分享和广告使用固定成功回调 | 内网 H5 沿用现有账号会话。发行 H5 需要确认渠道提供的网页授权方式，并由服务端校验身份。 |
| 微信小游戏的 `Wx9377SDK` | 通过微信宿主和 9377 SDK 调用登录、支付、激励视频、分享、客服及订阅 | 准备本游戏的 AppID、测试账号和实际使用的业务配置，如广告位、订阅模板等。在小游戏实包逐项验证成功、取消、失败和不可用状态。 |
| 原生 App 的 `ConchSDK` | 通过随原应用打包的 `JYGamesSDK` 桥接登录、支付、角色上报等能力 | 确定 Android 或 iOS 的首发渠道和原生 SDK，给 Cocos 包提供对应桥接，并用渠道测试包联调。 |

首个渠道优先打通身份校验、切号和断线恢复，再接支付下单、服务端验单和幂等发货。广告、分享和客服按实际玩法入口及渠道能力接入。设备语言只用于诊断，游戏显示语言和翻译进度见[多语言推进方案](localization-plan.md)。端侧目标和待定的渠道决策见[产品要求](product-requirements.md)。

红点聚合继续使用 `GlobalRedDot`，界面数字缩写使用 `GlobalUiUtils`。9377 的 `RedDotMgr` 与现有订阅重叠，`GGameUtils.numberFormat` 的「万」位显示阈值和小数位也与 MXZG 不同。`UrlUtils` 使用 9377 的 FairyGUI 包名、道具表和图标目录，`GColorUtils` 的品质色来自其策划规则。MXZG 的图标继续按自己的资源索引加载，品质色按自己的界面与配置核对。

## 每个功能的还原流程

1. 在旧源码、配置及正式服中确认入口、前置条件、正常/失败流程、内容和表现；保存来源版本与观察条件。
2. 列出当前实现与原版的差异，区分未实现、已发现错误、版本冲突、已确认本地化/平台差异。缺数据不是简化规则的理由。
3. 明确契约和状态归属，再按本指南实现；已有正确实现保留，临时子集不当成完整还原。
4. 验证真实请求、回包、资产、重登和异常恢复；再在相同视口、对应状态下比较正式服画面与交互。随机掉落比较规则与约束，不能为得到相同截图伪造数据。
5. 记录代码是否完成、规则是否一致、效果是否一致以及三端/人工维护验收，分别说明，不用一个“完成”掩盖未验项。

当旧客户端、旧服务端、配置与正式服有实质冲突，或修改会影响玩家规则/内容/效果时，带具体证据和选项向用户确认。在问题未澄清前继续独立工作，不把自己的猜测写成已确认需求。

## 角色基础资料与阵容

角色基础资料由账号 Model 持有，库存和英雄名册各自拥有玩家状态。布阵窗口的本地草稿、服务端已保存阵容和保存回执分别归属页面、名册和保存模块。字段与调用路径见[角色资料](role-data-contract.md)、[英雄与布阵](hero-lineup-contract.md)和[背包通信模板](bag-mvc-maintenance.md#固定通信与状态模板)。

## 账号界面与窗口打开规范

- 独立业务窗口必须使用 BaseView、同名 Prefab、GlobalUI 注册与打开/关闭。不得在主城手动 instantiate 角色弹窗、维护第二套 show/hide 和销毁逻辑。
- 页面静态参数集中在各View的@UIRegistry.view：id、Prefab地址、层级、缓存、模态及prepare配置前置不在ApplicationPages重复登记。prepare由GlobalUI实际开页时执行，阶段预加载只准备目标资源，不调用页面前置或实例化页面。UIRegistry.bindViewRuntime仅注入createBinding和确需变化的hostId，撤销后恢复页面定义；ApplicationPages只装配登录和主城的页面交互及宿主，ApplicationResources只调度LoadingPlan，不增加各页取址包装。
- 模态在页面注册的ViewSpec设置`modal:{mask,closeOnOutside}`，仅用于Popup。省略表示不拦截外部；mask=false使用透明拦截，mask=true显示统一蒙版；closeOnOutside独立控制空白是否关闭。GlobalUI动态共用一份节点，关窗或隐藏后向下恢复仍显示窗口的模态，禁止在每份Prefab再放独立蒙版或挂ModalLayer。实际面板背景保留BlockInputEvents，避免内容点击触发外部关闭；只承载坐标的大节点不要盲加阻挡。布阵草稿与结算沿既有关闭生命周期处理，GM/技能台使用mask=true、closeOnOutside=false。
- RoleProfileView 在类上登记 `role-profile`，Prefab 位于 `bundles/module/role/prefabs`，沿用 SettingLayer 的 UUID。主城点击头像经 HomePageBinding 转给 ApplicationPages 打开资料窗。窗口显示时订阅 AccountModel，关闭时退订，切换角色会取消在途开窗。
- AccountLoginView 是登录页面，ServerPickerView 是选服弹窗，两者都由 GlobalUI 管理。ServerCellView 是列表子组件；LoginArtwork 是登录页面适配组件；LoginLayoutUtils 和 RolePortraitUtils 是无状态辅助，不要求一一对应独立窗口。
- 服务器和区域两列均为 SuperScroll → view/Mask → content/SuperContent。Prefab 保存 cellPrefab、尺寸、间距和方向；View 只 setData，不销毁重建所有格子、不计算格子坐标或 content 高度。
- LoadingLayer/BootChrome 是启动加载流程，用于资源准备、进度和提示；AccountLoginView 负责账号、选服与进入。共享背景或尺寸计算不代表同一界面。启动层独立管理不构成业务弹窗绕过 GlobalUI 的例外。
- 验收分别记录结构/自动检查与 Creator 实际效果；未实际打开不能声称完成视觉验收。

## 预制体节点命名

- 新增或修改的 Prefab/Scene 节点使用有业务含义的英文名称，禁止中文节点名；例如 CloseButton、HeroTabButton、SearchInput、StatusLabel。界面展示文字和源码注释仍使用中文。重命名时检查节点路径、动画轨道与代码查找，保留资源 UUID 和组件绑定；旧模块在涉及修改时逐步整改，不批量改动无关模块。

### 完整页面、Widget与统一比例

标准羊皮底板、带关闭钮的二级弹窗和暗棕详情分别嵌套 [CommonPanel1、CommonPanel2、CommonPanel3](common-ui-components.md)。业务实例只覆盖根尺寸和位置、标题语言键及可选按钮显隐。换皮统一修改母版的底图、吊牌与样式。页签、列表和玩法内容在业务 Prefab 内编辑，保留原有脚本绑定。

固定尺寸、定位、上下留白和拉伸优先使用Widget。需要窄屏整体缩小时，在完整页面外根绑定ViewportScale的target内容容器、designWidth=640、maxScale=1；它只按可用宽度计算统一比例，不按页面名称修补坐标或维护机型表。外根 fitVisibleRoot 直接从父层读取视口尺寸，不与另一份全屏Widget竞争根位置。动态列表的content仍由SuperContent排版，不加竞争尺寸或位置的Widget。

英雄、背包、产物说明和胜利奖励的列表由所属页面订阅 SuperContent 的渲染与选择事件，关闭时解除订阅。以英雄列表为例，页面用 setData 传入格子数据，点击持有英雄按实例 ID 打开详情，点击图鉴按当前筛选后的条目顺序打开只读介绍。[英雄列表交互](../client/assets/scripts/features/hero/ui/HeroListView.ts) · [滚动列表维护](super-scroll-authoring.md)

SuperContent默认virtual=true、bufferLines=1，逻辑总量与池节点量分开；保留原Cell锚点/正缩放，view/content局部缩放须1且无旋转，祖先适配可用。滚动只换绑范围、不停止惯性；数据/视口/几何改变才完整保位，refresh(index)离屏延迟绘制。编辑器样板仍用原生Layout。千/万条夹具与相关专项通过不等于浏览器、真机帧率或长期GPU内存验收。

## 日志分层、颜色和失败处理

现状：kernel/core/GlobalLog保留环形缓冲及旧入口，新增LogLayer、classified和warnOnce，集中管理职责层颜色。openView归框架层，默认蓝色#4ea1ff；kernel/framework/ui/UIOpenLogUtils由GlobalUI等调用。业务模块原有GlobalLog日志已显式分类，应用装配和框架调用也已迁移；少量底层直接console异常入口仍待逐一核对后迁移。

### 分类按职责，不按页面名称

| 所属层 | 标识建议 | 固定颜色 | 典型来源 |
|---|---|---|---|
| 应用层 | APP | 紫色 #B388FF | 启动装配、登录后协调、AssetStateBinding |
| 模块层 | MODULE | 绿色 #66BB6A | Hero/Bag/Role等Controller、Model、View及业务Utils |
| 框架层 | FRAMEWORK | 蓝色 #4EA1FF | GlobalUI、页面栈、事件派发、通用资源生命周期 |
| 平台通信层 | PLATFORM | 青色 #26C6DA | WebSocket、Protobuf、平台适配、网络收发 |
| 配置资源层 | CONFIG | 金色 #D4A72C | 配置解析/引用校验、资源目录查找与配置生成结果 |
| 开发工具层 | DEV | 灰色 #90A4AE | GM开发诊断、测试宿主与编辑器辅助 |

GlobalUI打印“打开HeroInfoView”仍是框架层蓝色；HeroInfoView打印“英雄技能配置缺失”属于模块层/Hero；配置加载器自身报告同一缺表属于配置资源层。业务调用点明确传所属层与来源，不按路径字符串自动猜测。只在真正负责处理失败的一层记录一次，避免同一错误在两层重复打印。

分层、来源、级别是三个维度。建议纯文本形态为`[mxzg][MODULE][HeroSkillUtils][error] 时间 内容`。debug/info常规文本沿分类色；warn/error保留分类前缀色，级别可额外使用橙色#FFB74D/红色#EF5350并走相应控制台通道。不能让错误把所属层信息覆盖掉；也不能只靠颜色辨识错误。无CSS控制台（Node/部分小游戏环境）保留完整文本，不输出裸%c或颜色控制字符。

色板/枚举统一放GlobalLog相关核心，不由每个模块维护。现有UI打开蓝色行为保留；迁移时兼容环形缓冲、纯文本format、订阅和收包脱敏。业务不直接调用console；日志核心、不可依赖核心的启动兜底及独立工具可按边界使用。后端继续使用现有Java日志体系，以分类标签对应上述职责，不要求把浏览器CSS输出搬到Java。

### 打印与中止不是同一件事

| 情况 | 日志与行为 |
|---|---|
| 正常开窗、状态同步完成 | info/debug，记录必要来源与耗时，不抛异常 |
| 可恢复展示缺配置/资源 | warn/error一次，返回明确缺失结果或中止本页打开；View展示缺失/失败状态，不造默认属性 |
| 非法协议、角色归属错误、资产不一致 | 拒绝整包/回滚；在接收边界记录一次，保留异常原因，不能仅打印后继续提交Model |
| 无法安全继续的配置缺失/程序不变量 | 中止该流程，保留throw或明确失败结果，上层负责统一记录与反馈 |

[英雄技能展示](../client/assets/scripts/features/hero/utils/HeroSkillUtils.ts)是可恢复缺失的例子。找不到技能展示配置时，它按技能 ID 和预览等级记录一次模块警告，返回带缺失说明的格子，并禁用该技能的说明入口。

重复刷新按来源/稳定错误码/配置键去重或限频；退出或会话切换按需要清理限频状态。网络日志仍脱敏凭证，默认不显示心跳，有界截断；任何日志故障不得导致业务失败。用户可见提示由View/Controller的失败流程负责，不直接将开发堆栈弹给玩家。

## 应用装配与资源生命周期

新增或迁移素材前，先按[资源管理规范](resource-management.md)核对目录、UUID、动态地址和提交前检查。

- MainApp 负责启动、根页面切换和场景生命周期。AccountComposition 建立会话，ApplicationModules 接好各模块的依赖，ApplicationPages 绑定登录、主城页面和宿主。各页通过自身的 @UIRegistry.view 登记。ApplicationResources 调度三段 LoadingPlan 并持有阶段资源，DevelopmentPreview 管理开发入口。
- PageHost 下按 PageLayer、ChromeLayer、WindowLayer、OverlayLayer 分层。页面根直接平级挂载，顶底栏由主城管理生命周期并独立挂在 ChromeLayer。弹窗和遮罩只进 WindowLayer。新页面可在根上挂 SafeAreaViewport，分别绑定居中的内容与长背景。
- GlobalUI 在预制体加载完成后复查打开意图。切页取消时释放已挂载但尚未就绪的页面。旧页关闭异常留在框架日志，故障实例直接释放。
- 页面在 `onClose` 解除显示期监听，依附父页的弹窗使用 `openChild`。Creator 销毁父组件前可能已销毁子节点并清空子组件的 `node` 引用，销毁回调解绑时先判定实际节点是否仍可用。
- 操作反馈统一调用 GlobalUI.toast，由 GlobalToast 复用 MainScene.scene 的三个 ApplicationNotice 提示槽。登录前和独立技能台同样可用。每条反馈独立上浮和消失，满槽后依次播放。业务奖励按已确认的回执编号防重。页面正文保留加载进度、玩法状态和固定说明。换号调用 clear，应用销毁调用 dispose。已由 GlobalUI 报告的开窗异常无需再次提示。
- 动态图片复用原ResourcePool。GlobalRes.setSprite只保留当前显示及本轮在途候选作用域；同图/相同在途请求复用，新图赋值后释放旧显示，null、失效与销毁撤回拥有者，失败按候选回退。getSpriteFrame(owner)仍显式持有至owner销毁，不能用setSprite(null)撤回该引用；不直接releaseAll或释放其他页面引用。
- ResourcePool 成功结果只持有一次引擎引用；最后拥有者退出时 decRef，全部拥有者离开后才完成的加载也须回收。在途 Promise 与已加载缓存分开，失败可重试。
- GlobalUI 管理已关闭的页面实例，PrefabLoader 单独管理模板。最后一个实例销毁后，模板开始计算闲置时间。应用定期淘汰闲置模板，应用销毁时清空加载器缓存。登录计划和主城底板各自持有的资源可复用至应用退出。具体上限和维护频率见[缓存参数](staged-resource-loading.md#人工维护入口与缓存边界)。
- 开发预览 F8 输出 Lifecycle，包含设备环境、通用资源池、Prefab 缓存、UI、框架事件、EventScope、已登记原生计时器和引擎资产数。`device.windowPixels` 记录引擎取得的当前窗口物理尺寸。资源计数不代表 JS 堆或 GPU 显存；Home/Hero/Feature 的预热池未逐项汇入通用池计数，Cocos Scheduler/Tween 及未迁移的旧加载器也不在该计时器统计范围内。
- 查单张图片时，在 Creator 预览地址追加 `?inspectSprite=login/ui/choose-server_spot-normal`（地址已有参数时用 `&`），打开选服窗和关窗后各按一次 F8。`SpriteOwnership` 日志的 `owners` 是当前持有该图的作用域数。`pending` 表示加载尚未返回，`retained` 表示已加载且由池持有，`untracked` 表示当前池里没有这张图的记录。
- 验收先预热页面，再重复打开/返回同一基线页面，比较作用域、监听、在途打开和计时器；资源数首次上涨不算泄漏，持续上涨须查明。模拟测试通过不代替 Creator 真机内存验收。

- 启动音乐使用独立作用域，寿命可以长于logo节点；stopMusic必须停止音源、解除clip并拒绝迟到加载。播放节点上的图片/字库/音效/效果资产使用loadPath或loadForNode，禁止新增无拥有者的全局成功/失败缓存。
- 目录描述与动态路径按bundle、loadPath、资源类型去重，uuid只用于定位元数据，不能造成同一资源重复池记录。Spine原包由节点持有，运行时转换副本按使用节点共享，最后使用节点销毁才销毁副本；关闭加载中的节点必须结束调用方等待。

## 战斗规则与验收资料

本轮修改按实际涉及的关卡、技能和奖励验收。已确认的规则、现行问题和历次样本分别查[战斗控制](battle-controls.md)、[待复验问题](battle-known-issues.md)和战斗实现与验收笔记。
