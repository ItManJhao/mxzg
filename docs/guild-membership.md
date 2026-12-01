# 公会成员与大厅玩法

角色达到 18 级且所在区服世界等级达到 1 后，可以从底栏进入公会。未入会时显示「推荐、创建、查找」三个页签。点击「加入」直接提交申请。入会后显示公会大厅与可滚动公告，成员和申请列表各自打开独立窗口，退会在成员窗内二次确认。

## 规则

- 创建扣 100 钻石。创建者是该公会的首位成员和会长，一级公会容量为 15。公会名称在所属区服内唯一。
- 建会表单初始随机选中一枚原版徽章，可从徽章窗更换。选中的编号随建会事务保存，并在推荐、搜索与大厅复用。V52 为现有公会保存原版 00 徽章。
- 公会名按负责人确认的日服服务端上限 64 校验。当前策划表和日服旧界面上限均为 25。同一套角色名称校验计算显示长度，ASCII 和 Latin-1 字符计 1，其余字符计 2。客户端展示服务端给出的公会名上限。
- 入会必须经审批。申请通过后，服务端清理此角色在其他公会尚未处理的申请。公会列表只搜索当前区服。
- 通常成员可主动退出，两小时期限过后才能重新申请。仍有其他成员时会长不能退出。会长独自退出会解散公会。
- 会长可编辑、清空公告，保存后按原公会通知流程刷新在线成员，重登读取服务端的已存公告。普通成员保留只读权限。
- V61 保存公会等级和本级经验。新公会从 1 级、0/750 经验、15 人起步；门槛与容量取旧等级表，公会捐献提供经验。

依据为项目旧服务端 `ClanHandler` 的创建、申请、审批和退出入口，以及 `ClanService` 的容量、申请清理和冷却检查。开放条件和初始容量使用策划表投影，由 [export_guild_rules.py](../tools/export_guild_rules.py) 生成并检查。公会变更和个人空间同步见[通信契约](network-contract.md#公会成员与申请)。

## 代码入口

| 职责 | 入口 |
|---|---|
| 推荐、查找与大厅 | [GuildView](../client/assets/scripts/features/guild/ui/GuildView.ts) |
| 建会与徽章选择 | [GuildCreateView](../client/assets/scripts/features/guild/ui/GuildCreateView.ts)、[GuildBadgePickerView](../client/assets/scripts/features/guild/ui/GuildBadgePickerView.ts) |
| 名称、宣言与查找名称编辑 | [TextInputView](../client/assets/scripts/features/common/ui/TextInputView.ts) |
| 成员、退会与审批 | [GuildMemberView](../client/assets/scripts/features/guild/ui/GuildMemberView.ts)、[GuildApprovalView](../client/assets/scripts/features/guild/ui/GuildApprovalView.ts) |
| 公会状态与已认证请求 | [GuildController](../client/assets/scripts/features/guild/GuildController.ts)、[GuildModel](../client/assets/scripts/features/guild/GuildModel.ts) |
| 准入、扣费及成员事务 | [GuildService](../backend/src/main/java/com/funsgamex/mxzg/guild/GuildService.java)、[V51 成员迁移](../backend/src/main/resources/db/migration/V51__guild_membership.sql)、[V52 徽章迁移](../backend/src/main/resources/db/migration/V52__guild_badge.sql) |
| 公会商店 | [GuildShopService](../backend/src/main/java/com/funsgamex/mxzg/guild/GuildShopService.java) 扣除勋章、校验个人周限购并发放物品 |
| 捐献与贡献宝箱 | [GuildDonationService](../backend/src/main/java/com/funsgamex/mxzg/guild/GuildDonationService.java) 结算个人捐献、公会经验和每日贡献 |
| 公会科技 | [GuildTechnologyView](../client/assets/scripts/features/guild/ui/GuildTechnologyView.ts)、[GuildTechnologyService](../backend/src/main/java/com/funsgamex/mxzg/guild/GuildTechnologyService.java)、[V82 科技迁移](../backend/src/main/resources/db/migration/V82__guild_technology.sql) |
| 公会副本 | [GuildDungeonController](../client/assets/scripts/features/guild/GuildDungeonController.ts)、[GuildDungeonService](../backend/src/main/java/com/funsgamex/mxzg/guild/GuildDungeonService.java)、[V83 副本](../backend/src/main/resources/db/migration/V83__guild_dungeon.sql)、[V84 次数购买](../backend/src/main/resources/db/migration/V84__guild_dungeon_purchase.sql)、[V85 排名轮次](../backend/src/main/resources/db/migration/V85__guild_dungeon_ranking_cycle.sql)、[V86 邮件资格](../backend/src/main/resources/db/migration/V86__guild_dungeon_prize_claim.sql) |
| 公会世界 Boss | [GuildWorldBossController](../client/assets/scripts/features/guild/GuildWorldBossController.ts)、[GuildWorldBossService](../backend/src/main/java/com/funsgamex/mxzg/guild/GuildWorldBossService.java)、[V87 数据迁移](../backend/src/main/resources/db/migration/V87__guild_world_boss.sql) |
| 公会战赛程与匹配 | [GuildWarView](../client/assets/scripts/features/guild/ui/GuildWarView.ts)、[GuildWarController](../client/assets/scripts/features/guild/GuildWarController.ts)、[GuildWarService](../backend/src/main/java/com/funsgamex/mxzg/guild/GuildWarService.java)、[V88 活跃时间](../backend/src/main/resources/db/migration/V88__role_activity.sql)、[V89 配对](../backend/src/main/resources/db/migration/V89__guild_war_matching.sql) |
| 本服公会排行 | [GuildRankingService](../backend/src/main/java/com/funsgamex/mxzg/guild/GuildRankingService.java) 汇总成员历史战力并返回本会名次 |

公会副本、世界 Boss 与公会战的旧版入口、先后顺序和多人验收见[项目总计划](restructuring-plan.md)。

## 公会副本

从公会大厅的「公会副本」进入。首屏展示六个阶段各自的锁定、交战和通关状态，以及当前首领、共享生命百分比、伤害前三和参与与击杀奖励。点击奖励格可查看物品详情。右侧详情打开完整伤害榜，榜尾固定本人名次。左侧可预览当前首领的排名奖励档位。

点击挑战先进入副本独立布阵。每天有两次免费挑战，用完后可依次花 20、30、40、60 钻石购买一次，确认成功后打开布阵。主窗的「剩余可用次数」包含购买后尚未使用的次数，次数在上海零点重置。首领生命由公会共享，出战按上一场保存的生命开始。击杀推进首领并按本轮个人累计伤害发放排名邮件。挑战增加每日任务进度，击杀增加成就进度。

界面与交互参考 9004 测试服，规则同时核对本机 `mxzg-h5-jp` 提交 `11f119e8` 的 `ClanMissionCtr.lua`、伤害榜和排名奖励窗口，以及版本库内的 `clanboss`、`clanbossbuy`、`clanbossrankreward` 策划表。[正式服对照入口](https://meltia-jp-staging.funsgamex.com/jp/9004/index.html)

原表第 1～220 位首领均可挑战。第 220 位击杀后以满血开始新一轮，伤害榜从该轮重新累计。同一位首领对每名角色的击杀邮件和排名邮件各至多发放一次，换会后仍保留领取记录。每次挑战都结算参与奖励。首领属性、技能替换和奖励由策划表导出。[策划表导出](../tools/export_guild_dungeon_rules.py) · [公会副本协议](network-contract.md#公会副本)

首领击杀的公会历史条目随通用公会历史功能接入。

## 公会世界 Boss

达到 18 级且区服活动已开放的角色可看到主城右上世界 Boss 图标。公会成员可从图标或公会大厅进入，未入会角色可以查看阶段倒计时，点击图标会提示加入公会。区服以可信开服日期计算开放日。开服当天计为第 1 天，第 3 天进入预告并在 08:00 开始挑战。每天按上海时间 00:00 预告、08:00 挑战、14:00 掠夺、20:00 结算，午夜切换轮次。挑战和掠夺各 3 次，间隔 120 秒，独立阵容只可选达到 80 级的英雄。首领每天按原 15 位配置轮换。[9004 对照](https://meltia-jp-staging.funsgamex.com/jp/9004/index.html) · [策划规则导出](../tools/export_guild_world_boss_rules.py)

主城图标下方显示挑战或掠夺阶段的剩余时间。预告倒数到挑战开始，当天结算后显示「已结束」。旧日服主城脚本在挑战和掠夺时倒数到本轮结束，新版按 9004 主城画面显示当前阶段的截止时间。取消掠夺布阵会返回原候选列表。公会和个人奖励页显示当前名次对应的奖励，名次结算后通过邮件发放。

伤害按每 100 点向上折算 1 积分。掠夺候选从同组其他公会的参赛玩家中选取，守方使用上次挑战时冻结的阵容。掠夺获胜时按结算前积分计算对方的 25% 并向上取整，两边同一事务增减。20:00 冻结个人与公会名次，符合资格的成员经邮件收取奖励。结算前退会清除该角色本轮积分和参赛资格，本轮已用次数仍保留。[通信契约](network-contract.md#公会世界-boss)

本部署按本库启用区服的 `region_id` 分组。旧交叉服的周期重排及跨实例活动仍有待接入。用同组两个区服、组外区服和可控时钟验证近邻候选、跨会攻防、榜单、奖励和次日轮换。[独立联调](../backend/src/test/java/com/funsgamex/mxzg/GuildWorldBossSocketTest.java)

## 公会战

达到 18 级的公会成员可从大厅打开公会战地图。区服开服零点加三个自然日后开放，活动日可从主城直接进入，返回公会大厅。三条道路、双方城堡、四座动态传送门与右侧规则、战果入口按 9004 休赛画面和日服原资源布置。[9004 对照](https://meltia-jp-staging.funsgamex.com/jp/9004/index.html)

每周二、四、六按上海时间零点匹配。最近三天内至少五名成员有记录的公会优先参与。显式登录、恢复鉴权、长在线心跳和下线更新活跃时间，与角色最后登录字段及资产版本各自保存。匹配按启用区服的 `region_id` 分组，优先给战力较高的公会选择此前未交手的对手。最后一会可与低活跃公会补配，仍找不到对手时轮空。

双方和成员名单在同一事务内保存。后续入会的成员可以查看当前对阵，本轮资格由冻结名册决定。备战期内可以补跑未完成的匹配，19:00 以后停止生成本轮新对阵。地图可查看休赛、配对、轮空、对手和自身资格。[匹配回归](../backend/src/test/java/com/funsgamex/mxzg/guild/GuildWarMatchingTest.java)

备战期可选择左、中、右任一路，保存独立出战阵容。出战英雄需达到 80 级，第 9 助战位还需角色已永久解锁。首次报名默认选择人数最少的一路，人数相同时优先左路。点击本方城池查看三路队伍，可打开本会已报名成员的详情，查看提交时冻结的资料、战力及全套出战英雄。备战成员可拖动本人的队伍。19:00 至 20:00 由会长、副会长移动本方已报名队伍，20:00 停止写入。移动队伍保留已冻结的英雄与属性，下一轮可复用上次阵容预设。[通信契约](network-contract.md#公会战) · [布阵回归](../backend/src/test/java/com/funsgamex/mxzg/guild/GuildWarLineupTest.java)

20:00 起按路序自动对战。每路每分钟结算一场，当前战况显示当分钟的真实对局和双方按路序排列的完整候战队伍。点击当前对局或历史记录可查看冻结阵容并播放原战报。一路剩下的唯一一方占路，双方无队均失去该路。占路更多的一方获胜，占路相同则两会均判负。每分钟的进度与原战报一起持久化。已配对公会从开战至当天午夜禁止退会，轮空公会可正常退出。[对战回归](../backend/src/test/java/com/funsgamex/mxzg/guild/GuildWarBattleTest.java)

第 9 位英雄先在场外等待。每个编号回合开始时，存活的助战英雄可与己方编号最小的阵亡普通位交换，并按旧 `helperbuff` 的星级档为本方最多六名存活场上英雄增加攻击。胜队将实际换位结果和每名英雄的剩余生命带入同路下一场。[助战接替与结算](../backend/src/main/java/com/funsgamex/mxzg/guild/GuildWarBattleService.java)

胜负邮件送给结算时仍在本会的成员。胜方获得 666 公会勋章和 50,000 金币，负方获得 400 公会勋章和 30,000 金币。获胜公会收到本会频道公告。各会按本轮实际出战人数生成共享战果宝箱，出战成员可选一个未开启的格子。同一格只允许成功领取一次，结算当日午夜过期。轮空不发邮件和宝箱。[奖励配置与回归](../backend/src/test/java/com/funsgamex/mxzg/guild/GuildWarRewardTest.java)

同一路续战同时继承实际生命、动态最大生命和已应用的增幅。固定生命入场规则下，增加上限不会补血，重复触发同一已继承增幅也不会再次增加上限。战报区分上限变更与治疗，血条按当前上限计算。旧存档仍可续战。[助战与生命回归](../backend/src/test/java/com/funsgamex/mxzg/guild/GuildWarAssistPersistenceTest.java)

备战可选择已拥有的女神。报名同时冻结英雄加成、女神技能等级与外观，后续培养只影响新保存的阵容。每场开战时女神能量清零，编号回合开始后累计 1 点，达到 3 点释放技能。女神使用独立施法位置，战斗目标仍从场上英雄中选取。[女神通信与培养边界](network-contract.md#羁绊女神)

## 公会科技

成员从大厅右上方的科技卡片进入，可切换战士、法师、牧师和坦克。依序点亮六边形科技树的六格，保留各职业累计属性，重置只清除所选职业。逐格成本、末格属性和重置档位来自旧 `clanskillbase`、`clanskillability`、`clanskillresetgem` 和 `system`，其中战士、法师第六格为增伤，牧师为减伤，坦克为免控。[规则导出器](../tools/export_guild_technology_rules.py) · [通信契约](network-contract.md#公会科技)

正式服的科技说明写明退会暂停加成并保留进度，早期 `ClanReceivers` 直接读取个人科技。11 月 26 日按负责人确认使用正式服规则。升级和重置时按职业重新计算实际英雄属性，主阵战力投影、统一资产快照与新开战斗使用相同属性输入。建会、审批入会和退出也立即更新当前战力。[在线状态与战斗验证](validation/development-history-20261130.md#11-月-26-日公会科技)

## 日服布局对照

日服项目的 `web-jpn/jp-overlay/src/layer/clan/ClanLayer.lua` 定义了三页签、独立成员与申请窗口和大厅切换，原 `ClanUncreateLayer.ccb`、`ClanInfoLayer.ccb`、`ClanMemberLayer.ccb`、`ClanRankLayer.ccb` 提供布局。背景与配乐复用项目已有 `maps/ui/map-bg-clan-1` 和 `audio/clan-1`，大厅标题、入口和徽章使用本项目原图。审批及成员行显示服务端的昵称、等级、头像和头像框。

名称、宣言和查找名参考日服 `web-jpn/build/jp_input.js` 的共用输入浮层：点击字段时打开独立输入窗，取消不改值，确认只回填目录页的草稿。查找仍需另点「查找」，建会仍在原按钮发起并由服务端扣费。默认宣言仅用于展示和首次编辑预填，未确认编辑时不作为公告写入。新版沿用已确认的公会名上限 64 和稳定分页，不照抄旧 Lua 的 25 或旧推荐列表的随机排序。

大厅左侧显示等级、经验和人数，右侧显示宣言卡。成员可打开公会科技、副本、世界 Boss、公会战、商店、捐献和排行。任务和历史仍为灰态。公告编辑复用现有单行浮层。成员窗显示人数、头像、等级、职务和当前主阵容战力，黄底标本人。会长可在成员行任免副会长，实际人数上限随公会等级变化。申请名单由会长查看。在线状态、成员贡献列、转让和自动接任待接入。

商店复用原有三列卡片和周限购。原 `shopclan` 的 17 个货位中，16 个可兑换。精灵 `2000003` 的实例规则尚未接入，原货位显示「暂未开放」。捐献每天选一个档位，`20,000` 金币、`100` 钻石或 `300` 钻石分别获得 `100/250/800` 公会勋章和 `50/100/200` 公会经验及每日贡献。日贡献积满 `1000/2000/3000` 开放三个可个人领取的宝箱。公会排行显示本服前三、前百名单和本公会名次。旧服务按战力更新时间打破同分，新版使用已有的公会创建时间及 ID 作为稳定顺序。

## 验证

隔离 H2 的公会、WebSocket 与角色资料专项共 46 项通过。两个真实连接走通建会、扣款重试、查找、申请、审批通知、重连首包以及退会后的公会名清除。独立 MySQL 8.4 应用从含旧角色数据的 V3 迁移到 V51，完成查找、建会和申请审批。应用重启后再次确认成员关系、扣费去重和统一快照，再验证退会。

结构检查覆盖三页签、徽章窗、公会大厅、成员窗和审批窗。独立 WebSocket 与 H2 领域回归共 8 项通过，覆盖徽章创建、查找、重登、旧请求与编号越界，以及名单头像字段。MySQL 8.4 的 V52 迁移、建会与重启后徽章恢复通过。

切页清理修复后，已重跑隔离双角色 WebSocket 和公会客户端回归。查询在途时切走，迟到回包与重连消息不会继续查询，重开时读取新目录。Creator 独立 H2 预览用两个 18 级角色走通建会、查找、申请、会长在背包页收到审批红点、审批窗冻结与恢复后切页、批准后红点熄灭、成员窗退会与冷重登。个人空间在加入后同步公会名，退会及重登均显示「未加入」。物理设备前后台和超长公告未在此样本覆盖。
