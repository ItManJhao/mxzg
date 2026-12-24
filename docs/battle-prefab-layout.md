# 战斗预制体整理与正式服对照

## 战斗飘字

- 日服 `ActionNodeFactory.lua`、`BattleAttrUpdateUtils.lua` 和旧项目对应脚本一致。每道命中在各自目标头顶生成数字，朝阵营外侧弹跳三次，最后淡出。原节奏为 0.3 秒一跳，跳高依次为 100、60、20，随后用 0.7 秒淡出，全部跟随战斗倍速。
- `BattlePage/LayerFloat/FloatDamageRoot/DamageNumberTemplate` 是共享的隐藏模板。播放按每条战报事件创建实例，群攻目标与同目标多段数字可共存。数字用服务端报告值，血条仍读实际增减量。末次数字播完后交付结算，关闭立即取消。
- 位图沿用旧版 `yellow-73` 普攻、`blue-73` 主动技能和 `green-73` 治疗。旧版还使用红字暴击和独立闪避、格挡标识，当前战报未带这些命中类型，播放端不根据伤害值推断。

## 当前主线显示入口

- 正常胜利奖励区在`ChapterEndView.prefab/MainVictoryPanel/MainVictoryRewards`，600×260、顶部锚点，顶边y=260，content顶对齐y=0。四列、间距、边距和Cell仍由SuperContent保存；增加奖励数量只滚动，不把奖励或确认按钮向下推。调整时保持列表位于底板与确认区之间。
- 主线对阵和倍数位置由`BattlePage.prefab/LayerHud/ChapterInfoDock`维护。Dock的Widget贴底并居中，底部留白150；其`ChapterMatchInfoAnchor`与`ChapterTopBarAnchor`分别保存264.5、369.5的局部y。信息栏放在原宝箱上方，VS和姓名底条避开底板上沿，不再放在战场中央。
- `BattlePageUtils.alignChapterInfo`只把Widget目标接到当前战场可见区域，更新约束后将挂点世界坐标换回HUD局部坐标。原视口刷新先更新统一比例，再执行对齐；角色、血条和技能特效不随信息栏迁移。修改布局先改以上Prefab参数，不能再在播放器另加一套位置常量。
- 正式挑战的战报交付后就可播放 ZDKS。轨道达到 70%，且模型和出场图就绪时，双方并行播放 15 帧出场特效。第 9 帧完整播完后开始 1 秒模型渐入，出场和渐入结束才显示血条。后续技能在上一组动作播放时预取。日常副本点击到开场的流程见[战报显示依赖](architecture.md#战报显示依赖与冻结统计)。

## 挂机布局

- MainChapterView 是主线入口。其 BattleHost 位于背景上方、收益面板下方，正式挑战使用 `main-chapter-field` 宿主；胜败结算使用共享 `remake-modal` 宿主。正式战场沿用主页背景和导航，独立演示保留自己的控制项。
- `MainChapterView.prefab/IdleCards` 放我方前后两排，每排三列，使用公共品质框、英雄头像和等级。打开页面和名册变化时读取 `HeroRosterModel.instance.snapshot.mainFormation`，未上阵的格子只留底框。挑战和续播隐藏卡片，结算退出后回到最新阵容。挂机不再滚动背景、播放行军或请求遇敌战报。
- [ComicBattleSlotUtils](../client/assets/scripts/features/battle/utils/ComicBattleSlotUtils.ts) 按阵位号升序匹配两排，1–4 为前排，5–8 为后排。两排先各取中、左、右，第四人补到对排空位。9 号助战仅按公会战战报的 `helper-enter` 接管原阵亡格，单挑双方使用前排中央。正式战斗现阶段仍使用下方 BattlePage，漫画格映射单独验收。
- 主线面板保留挂机时长、宝箱、金币、角色经验、英雄经验速率、关卡进度，以及战力提升、战斗和快速战斗入口。累计与领取读取服务端权威状态，详见[挂机快照与结算](main-chapter-idle-settlement.md)。

## BattlePage 节点契约

| 节点 | 用途 |
|---|---|
| Bg、CampaignFloor | 宫殿远景 map01_B 和地板 map01_F |
| LayerField/AllySlots、EnemySlots | 双方角色模型及其持续特效。Prefab 保存双方各八个正式站位，位置从战报映射 |
| LayerHud/HpBars | 血条、等级、元素和 Buff 行绘制在模型上层，随单位站位移动；Fill 使用水平 FILLED |
| LayerHud/TopBar、ChapterInfoDock | 回合、双方信息及跳过/倍速入口。修改节点名称时同步脚本绑定 |
| LayerFloat、LayerAppear | 真实战报的飘字和出场特效，隐藏模板由播放逻辑按事件使用 |

正式站位沿旧 BattleUtils.getHeroPosition 的高度档位、两列四行和左右镜像。元素图标读取同源 herotype，通过原资源作用域加载 `hero/ui/hero-icon_elem-N/spriteFrame`。Buff 图标使用 Simple，重复实例按实际效果合并显示层数。

## 胜败结算

ChapterEndView 的 MainVictoryPanel 使用旧 BattleEndLayer 胜利布局。最高伤害英雄、头像、经验条、四列奖励及确认按钮在 Prefab 绑定。经验条用水平 FILLED。主线胜利主体资源就绪后统一淡入；原点为 `(-320,-365)` 乘视口比例，普通底板原点为 `(-320,-200)`。主线胜利使用 `chibang/idle`，胜败音效分别为 `battle-end-1/0`。结算读原回执，独立展示与历史重播不创建奖励。

带奖励的正常主线胜利倒计时 4 秒，普通失败为 5 秒，无倒计时的结算由用户关闭。主线胜利统计使用独立弹层，可在结算关闭后继续查看冻结战报；其他已结算玩法按各自窗口归属管理统计。退出时取消页面拥有的监听、动画、音效和在途加载。[战斗操作](battle-controls.md) · [弹窗归属](prefab-layout.md)

### 胜利骨骼坐标换算

最高伤害英雄旧容器为 140×120、中心锚点，骨骼局部为 (70,0)，导入缩放 0.5，外层缩放 2.13。展平到 Prefab 后缩放 1.065，纵向保留 -127.8 位移，挂点为 `HighestHero=(110,607.2)`。横向 70 与容器半宽抵消。[胜利页组件](../client/assets/scripts/features/battle/ui/ChapterEndView.ts)

## 编辑与核对

战斗设计坐标为 640×1280，Fit Height。使用现有 Prefab 与 UUID，遮罩取实际视口。带边框底板同时核对 SpriteFrame 边距、Sliced 模式、目标尺寸及运行时代码覆盖，原 `win-bg_msg-bg` 四边为 10 像素。背景、角色和独立图标保持原图显示规则。修改后运行 `node client/tools/check-project.mjs --suite battle-layout` 核对布局。

正式服录制使用正常倍速和固定窗口，保留原声，从挑战前录到结算关闭，注明关卡、阵容、等级、实际视口和倍速切换。关键帧对照进场、技能、受击、死亡、回合和胜败结算，逐项映射到 Prefab、资源或播放器。伤害公式及概率仍查源码和配置，显示差异见 [战斗问题](battle-known-issues.md)。
