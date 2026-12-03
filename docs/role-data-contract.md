# 角色基础资料契约

更新于 2026-11-20。自身资料、个人空间操作与角色基础资料使用同一账号快照。

## 当前个人空间

- 角色卡片显示服务端公开编号。旧格式按区服号段与六位服内序号拼接，开发一服、二服分别使用 1001、1002。V42 为已有新版角色按区服和创建时间补发，历史时间相同或缺失时用内部 ID 保证排序稳定。协议 `Role.publicId` 用十进制字符串交付，登录、资产、回执仍使用内部 UUID。未取得编号时显示未同步。
- 头像、头像框、形象、贵重标记和称号统一由「装饰更换」打开。点个人空间头像进入头像页，点形象或称号进入对应页，五个外层页签可横滑。英雄展示格使用原星级品质框、星标和右上角等级。
- `role.decorations.list` 返回已解锁头像、已激活头像框及期限、实际累计充值和聊天贵重标记开关。头像从默认资格及持久历史图鉴解锁。头像框分别通过激活与佩戴协议写入，激活检查真实道具并按旧上海自然日规则计算期限，失效后回到默认框。佩戴结果随统一快照刷新顶栏和个人空间。
- 贵重标记保留日服累计充值门槛和属性说明，聊天展示开关随角色持久。仓库原国内版 Excel 的首档与日服不同，对照截图和日服 Excel/Lua，现用日服源表 `config/legacy-client/peerageemblem-jp.xlsx`。配置中的 100 单位显示为 1 pt，首档为 61000 pt。充值、聊天和皮肤获取仍由对应玩法接入。
- 形象沿旧图鉴的最高已获得星级解锁。V41 从已有名册回填可证明的星级，之后发放英雄在同一事务记录历史最高星级。形象页查询 `role.image.list`，提交 `role.image.change`，已选形象从 `Role.basics.imageId` 刷新并随快照恢复。皮肤可预览，解锁仍取决于原皮肤玩法。
- 称号读取现有策划表的 15 项及原美术，`role.titles.list` 返回当前角色真实拥有记录与期限。-1 表示永久，0 表示已回收，正数为到期 Unix 秒。沿旧窗展示属性和取得来源。冠军赛、天梯、组队竞技和超阶赛接通后才能按其原规则发放；旧 Lua 另有魔塔称号 16，当前两份策划 Excel 均未包含该行，保留待核对。
- 设置显示当前区服，可分别关闭音乐和音效。开关在当前设备持久保存。切换账号复用统一退出流程；礼包码和平台公告依赖原服务。
- 二次改名用 `role.name.rename`。优先扣 1 张改名卡，卡不足时扣 888 钻石，价格读取同源表。服务端在同一角色锁事务校验长度、同区重名与费用，再更新名称和资产版本。顶栏和资料窗从同一快照更新；二次改名不新增首次命名赠礼资格。
- 英雄展示读取已保存主线阵容，按站位显示并排除助战。点击可看当前英雄的服务端属性。阵容草稿只在确认出阵后进入展示。
- 公会名称来自 `Role.guildName`。空串显示「未加入」，旧快照缺字段时显示「暂未同步」。加入、退出和重登使用同一份服务端成员关系。[公会同步](network-contract.md#公会成员与申请)

V41 的独立 H2 和 Creator 检查覆盖会话隔离、形象保存、称号期限、改名卡和钻石扣费、阵容属性窗、声音设置和退出重登。

V42 的独立 H2 和 MySQL 8.4 检查覆盖存量回填、同服并发、跨服和重登稳定。V43 的真实 WebSocket 测试覆盖鉴权、头像更换、框激活扣费与重复保护、佩戴快照、到期回收和标记开关重登。Creator 本机 393×852 确认数字编号及英雄格样式、五页签同窗切换、头像与框图片、图鉴模型、日服充值条件及称号列表，复验保存后重登。

## 基础资料历史与原项目依据

旧源码根目录：`G:/work/FsGame/Demo/mj/program`。

- `mxzg-protofiles/protofiles/game/Role.proto`：2001 GResRoleInfo 定义角色资料；2003 修改昵称；2014 角色升级通知。协议声明字段不代表服务端一定赋值。
- `server/mxzg-server/mxzg-gameserver/src/main/java/com/ayjs/mxzg/gameserver/module/role/handler/RoleHandler.java`：getRoleInfo 从角色及关联服务填充 2001；创建/最后登录时间从毫秒转为秒。
- 同目录 `LoginHandler.java`：创角采用 InitUserSysCache 的 level/exp/cup/gold/gem；形象以首抽英雄 star 与 type 拼接；头像/头像框保留初始 0。
- `server/mxzg-server/mxzg-config/src/main/java/com/ayjs/mxzg/config/excel/cache/InitUserSysCache.java`：初始化表行 1–5 对应 gem/gold/exp/level/cup；可选行 6 为初始奖励，不能混同余额。
- `server/mxzg-server/mxzg-gameserver/src/main/java/com/ayjs/mxzg/gameserver/module/role/service/RoleService.java`：addExp 使用 mainlevel 本级门槛，跨级扣除门槛，满级经验清零，并发送 2014 与奖励。本批尚未恢复经验获取、升级和奖励。
- 旧客户端 `client/cocos_mxzg/client/idle/src/net/RoleResponse.lua` 在登录确认后请求 2001，再请求背包 5001；新版按已确认方案合并为统一初始化。

## 本批字段映射

| 旧字段 | 新角色字段 | 含义与来源 |
|---|---|---|
| nick / level / gold / gem | nickname / level / gold / diamonds | 保持现有身份与钱包 |
| exp | basics.experience | 角色本级经验，持久化，不是英雄经验 |
| cup | basics.cup | 奖杯；新角色按 inituser 初始 1000 |
| head_id / image_id / border_id | basics.headId / imageId / borderId | 三个不同资源身份；0 表示尚未设置 |
| lang | basics.language | 最近一次有效的角色语言上报，初值 1。客户端按设备判语，字段不参与本机启动语言选择 |
| create_time / last_request_time | basics.createdAtSeconds / lastLoginAtSeconds | 服务端 Unix 秒；显式登录更新最后登录，网络恢复不更新 |
| mainlevel.exp（派生） | basics.experienceToNextLevel | 当前等级经验门槛，满级 0，不是客户端计算结果 |

当前共享导出 inituser 为等级 1、经验 0、金币/钻石 0、奖杯 1000；mainlevel 等级 1 门槛 120、等级 2 为 360、最高 300。system.first_ordinary_lottery=10304012，herotype 对应星级 4，因此初始形象为 410304012。已逐行比对旧客户端 config/mainlevel.lua 与共享 JSON：全部 300 级经验门槛一致。后端构建直接打包这四张共享导出表，启动严格检查必需配置，不重复手写数值。

V8 为 game_role 增加基础列。已有新版记录保持原 ID、等级和钱包；新增字段无历史证据时保留 0（语言默认 1），不能重置成新角色或伪造创建时间。本批迁移只在隔离测试库验证，日常库尚未应用。

V2 的 `role.setLanguage` 接收当前会话的 `languageId`，允许 1、2、4、5。保存后 `role.basics.language` 随角色快照公开，重登可读回同一值。[设备判语与分包](localization-plan.md#a-计划启动判语)

## 通信与阅读路径

`session.login / session.authenticate / state.changed → 整包校验 → AssetStateBinding → RoleController.onNotify → AccountModel.role → 订阅事件 → View`。

保持 WS＋Protobuf，Role.basics 使用新字段号 7，未复用旧号。没有增加 role.info 查询或写属性接口。后端读取持久角色基础资料并派生等级门槛；资料变更与 revision 在同一角色锁事务内提交，事务提交后由已有统一同步链推送。角色资料与背包校验失败时不得部分更新。

当前主城账号资料增加经验行；头像资源显示与正式服角色详情尚未验收，不能将形象 ID 冒充头像。basics 缺失时显示“未同步”，未知时间不显示为真实日期。

## 2026-11-03 基础资料阶段的缺口

正式渠道身份、创角命名与性别、初始奖励、完整角色详情、头像/头像框选择、改名、经验获取/升级奖励、战力计算、VIP/充值、公会、新手进度、神权/尊贵/称号等未完成。旧协议中未见实际赋值的字段不自行补假数据。以后逐项核对源码、配置及正式服效果，本批不恢复其他模块入口。


## 2026-11-03：角色详情差异核查

本节依据旧源码与当前资源，不把代码核对描述为正式服画面已验收。

| 对照点 | 旧实现与证据 | 当前差异与下一步 |
|---|---|---|
| 主城经验 | MainSceneCtr.setExp 使用 mainlevel.exp 绘制进度条，显示等级 | 当前仅账号信息框显示经验数值；进度条视觉尚未还原 |
| 自身资料入口 | MainSceneCtr.onRole 打开 SettingCtr / SettingLayer.ccbi | 当前账号信息框是阶段实现，不等价于旧设置页 |
| 自身资料内容 | SettingCtr.initData 显示昵称、角色 ID、等级、公会；setHead 显示头像及头像框 | 当前缺头像、头像框与旧版布局；公会依赖暂停模块，不填假值 |
| 出战英雄 | SettingCtr.updateHeroList 读取章节阵容，排除援助位，点击请求英雄简介 | 英雄与阵容尚暂停；本批只记录依赖，不启动 |
| 公开玩家资料 | RoleInfoCtr / RoleInfoLayer.ccbi 使用 2004 GResPlayerDetaile，显示区服昵称、奖杯、战力、公会、阵容与英雄 | 与自身设置页是不同窗口；当前未恢复 2004，不应借此增加自身重复查询 |
| 社交按钮 | RoleInfoCtr 按本人、同服/跨服、好友状态决定好友/私聊/切磋/黑名单按钮 | 依赖好友、聊天、战斗，保持暂停 |
| 外观选择 | SettingChooseCtr 的头像使用 HeadPortrait 协议；头像框用 32001/32002/32003；2011 GReqRoleChangeHead 实际传 image_id/skin_id | 协议名称不能作为字段含义依据；当前只持久化选中 ID，未实现解锁与选择 |
| 二次改名 | ChangeNickCtr 优先使用 consumption_props，否则 nick_change_cost；发送 2020 GReqRoleRename。RoleHandler.renameRole 校验名称、类型、重复并服务端扣费 | 2003 创角相关命名与 2020 二次改名要区分；本批不开放改名，不绕开背包禁用操作 |
| 其他设置 | SettingCtr 按渠道开关显示省市，还连接称号、形象及高级设置 | 逐项核对后恢复，不直接照搬另一项目内容 |

当前仓库已有 `client/assets/prefabs/ui/setting/SettingLayer.prefab` 与 `client/assets/prefabs/ui/role/RoleInfoLayer.prefab`，仅存在资源不代表布局、绑定和交互已验收。本批不改名、不重建 UUID、不启用窗口。后续先恢复自身资料只读布局与已具备字段，再按旧条件恢复写操作；公开资料及关联玩法独立排期。


## 2026-11-03：正式服截图对应的只读详情实现

详情使用原 SettingLayer 的背景和图标，保留 UUID `1aedb5a3-4e33-552f-843c-c419fd8174a4`。资料、设置、改名和装饰选择放在 `role` Bundle，首次命名与新手赠礼在 `login`。界面可对照用户提供的顶部栏与自身资料页。[RoleProfileView](../client/assets/bundles/module/role/prefabs/RoleProfileView.prefab)

- 顶部头像和头像框使用 `headId`、`borderId`；旧资源 head-icon_0 是真实默认头像，不能把 0 理解为不显示。头像资源与英雄图标分开登记，形象仍由 imageId 表达，不混用。
- 头像点击打开资料页，关闭回到原页面；主城和背包共用同一入口。资料由 HomePageBinding 的唯一账号订阅经 HomeView.render 注入，不新增角色查询，也不复制 Model。主城界面入口见 [HomeView](../client/assets/scripts/features/home/ui/HomeView.ts) 和 [HomeView.prefab](../client/assets/bundles/module/home/prefabs/HomeView.prefab)。
- 详情显示真实昵称、完整字符串角色 ID、等级、头像与头像框。公会写“暂未同步”，英雄区写“英雄展示暂未开放”，不伪造未加入公会或三名英雄。
- 头像选择、改名、形象和称号按钮只显示未开放提示。原有退出登录保留在“设置 → 退出登录”，点击设置本身不会退出，也未接入新设置模块。
- 删除临时 AccountButton/AccountPanel 和对应 Home 绑定。预制体静态保存头像 Face/Border、遮罩、详情布局与设置面板；运行时只更新资料、适配整体大小和绑定事件。
- 旧文字导入乱码与 0.5 倍缩放在预制体中修正；原背景包含“个人空间”标题，不额外叠印标题。只读阶段不恢复英雄阵容、公会、战力或其他玩法。

## 2026-11-03：主城经验条

旧源码 MainSceneCtr.lua 166–179 创建 progress-role-exp-bg/progress-role-exp，位于顶部战力节点上方 25/26 单位，水平从左向右填充；1698–1708 的 setExp 使用等级内经验除以 mainlevel[level].exp，无配置时为 0。新版在 CityChromeView.prefab 静态保存两个原资源 Sprite，填充 Sprite 使用水平 FILLED；HomeView 从唯一角色 basics.experience / experienceToNextLevel 刷新，不新增协议或查询。最高级门槛为 0 时显示空条，资料缺失清零，不伪造满条或自行升级。

自动回归覆盖 66/120=55%、升级清零、零门槛、缺失和越界裁切；主城与首页回归、strict/Creator 类型检查通过。Creator 刷新后实际画面位置与填充效果尚待复验。角色修改、公会、英雄等其他模块未开放。
最终验收：Creator 再次导入后，独立测试角色 66/120 的顶部经验条实际显示约 55%，退出登录无清理异常。截图见 images/role-experience-bar-20261103.png。
