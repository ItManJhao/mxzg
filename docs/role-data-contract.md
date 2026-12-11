# 角色基础资料契约

自身资料、个人空间操作与角色基础资料使用同一账号快照。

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

## 原项目依据

旧源码根目录：`G:/work/FsGame/Demo/mj/program`。

- `mxzg-protofiles/protofiles/game/Role.proto`：2001 GResRoleInfo 定义角色资料；2003 修改昵称；2014 角色升级通知。协议声明字段不代表服务端一定赋值。
- `server/mxzg-server/mxzg-gameserver/src/main/java/com/ayjs/mxzg/gameserver/module/role/handler/RoleHandler.java`：getRoleInfo 从角色及关联服务填充 2001；创建/最后登录时间从毫秒转为秒。
- 同目录 `LoginHandler.java`：创角采用 InitUserSysCache 的 level/exp/cup/gold/gem；形象以首抽英雄 star 与 type 拼接；头像/头像框保留初始 0。
- `server/mxzg-server/mxzg-config/src/main/java/com/ayjs/mxzg/config/excel/cache/InitUserSysCache.java`：初始化表行 1–5 对应 gem/gold/exp/level/cup；可选行 6 为初始奖励，不能混同余额。
- `server/mxzg-server/mxzg-gameserver/src/main/java/com/ayjs/mxzg/gameserver/module/role/service/RoleService.java`：addExp 使用 mainlevel 本级门槛，跨级扣除门槛，满级经验清零，并发送 2014 与奖励。新版角色升级经验和附赠经权威发奖事务交付，界面使用真实回执。
- 旧客户端 `client/cocos_mxzg/client/idle/src/net/RoleResponse.lua` 在登录确认后请求 2001，再请求背包 5001；新版按已确认方案合并为统一初始化。

## 字段映射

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

V8 为 game_role 增加基础列。已有新版记录保持原 ID、等级和钱包；新增字段无历史证据时保留 0（语言默认 1），不能重置成新角色或伪造创建时间。

V2 的 `role.setLanguage` 接收当前会话的 `languageId`，允许 1、2、4、5。保存后 `Role.basics.language` 随角色快照公开，重登可读回同一值。[设备判语与分包](localization-plan.md#a-计划启动判语)

## 通信与阅读路径

`session.login / session.authenticate / state.changed → 整包校验 → AssetStateBinding → RoleController.onNotify → AccountModel.role → 订阅事件 → View`。

保持 WS＋Protobuf，Role.basics 使用新字段号 7，未复用旧号。没有增加 role.info 查询或写属性接口。后端读取持久角色基础资料并派生等级门槛；资料变更与 revision 在同一角色锁事务内提交，事务提交后由已有统一同步链推送。角色资料与背包校验失败时不得部分更新。

缺少 `basics` 时显示「未同步」，未知时间不显示为真实日期。公开玩家详情与自身资料使用不同入口，旧 2004 `GResPlayerDetaile` 的资料与社交条件不作为自身窗口的补查依据。旧 2003 为创角相关命名，旧 2020 为二次改名。旧 2011 `GReqRoleChangeHead` 的字段为 `image_id/skin_id`，旧头像框使用 32001、32002、32003，字段身份以实际读写为准。

## 主城入口与经验条

资料、设置、改名和装饰选择归 `role` Bundle，首次命名与新手赠礼归 `login`。顶栏与个人空间使用同一账号资料订阅。默认头像使用旧资源 `head-icon_0`，头像和英雄图标分开登记。预制体静态保存头像 Face/Border、遮罩和详情布局，运行时更新资料、适配整体尺寸与绑定事件。[RoleProfileView](../client/assets/bundles/module/role/prefabs/RoleProfileView.prefab) · [首页](../client/assets/scripts/features/home/ui/HomeView.ts)

旧 `MainSceneCtr.setExp` 使用角色当前级经验除以 `mainlevel[level].exp`。新版在 `CityChromeView.prefab` 保存顶部进度条与背景，进度 Sprite 使用水平 FILLED，`HomeView` 从唯一角色快照读取 `basics.experience` 和 `basics.experienceToNextLevel`。资料缺失或满级门槛为 0 时显示空条，结算与升级仍由服务端计算。
