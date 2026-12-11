# 配置与资源维护

运行时入口为 ProjectConfigStore、GameAssetPathUtils 和 GlobalRes，不保存玩家数据，不因 import 预加载美术。开发约束只维护在 [AGENTS.md](../AGENTS.md)。

## 配置来源与生成

策划源在 config/gameconfig/*.xlsx。现有格式：第一行中文说明，第二行导出标记 1/2/3，第三行字段名，第四行起数据；部分表采用类型词。空单元格省略，空表保留 rows: []。system_gate 与 opencondition 是导出投影；三张 maincity JSON 分别使用 main 数组、act 字典、maincityeffect 数组。

1. python tools/export_gameconfig.py 导出原表JSON，保留已有meta UUID；默认共享目录导出成功后自动运行配置包生成器。
2. 涉及当前精灵时，python tools/export_spirit_rules.py --write同步生成服务端规则和唯一客户端派生展示；默认不带--write只检查漂移。
3. [client-schema.json](../config/client-schema.json)维护明确字段、主键、必需性与结构规范。
4. python tools/generate_config.py生成GlobalConfig.ts；--check只核验，不写入。

召唤奖池的星级、英雄权重与保底组改变后，运行 `python tools/export_normal_summon.py --write` 生成服务端规则，再运行 `python tools/export_gameconfig.py` 刷新客户端公示和配置包。概率公示复用同一奖池投影，价格读取 `lotterypoint` 和高级召唤相关配置。省略 `--write` 可检查服务端产物漂移。[奖池导出工具](../tools/export_normal_summon.py)

客户端可查询的类型看 client-schema，共享配置看配置包 manifest，Maven 打包范围看 POM 的 include。导出器与检查直接读取这些输入。新增类型先声明主键、字段和数组元素，再接入实际查询。表头提供源字段注释，派生字段在规范内维护。玩法是否开放另查[当前进度](development-progress.md)。

### 角色升级的旧客户端预告投影

升级页下一功能提示按旧客户端 Lua 投影，导航与实际开放门槛仍使用当前 XLSX。原样输入保存在[opencondition.lua](../config/legacy-client/opencondition.lua)，来源、SHA及覆盖规则由相邻source.json记录。正常`tools/export_gameconfig.py`会自动调用`export_role_upgrade_features.py`的投影能力，按旧重复键最后覆盖、JumpManager父系统集合及type/open规则生成roleupgradefeature.json，随后沿原流程生成配置包。修改输入后仍使用正常导出和`generate_config.py`，不手改生成JSON/GlobalConfig/bin，也不手写34项候选。

此投影只供RoleUpgradeUtils/RoleUpgradeView读取历史afterLevel的下一提示。OpenCondition 仍负责导航和实际门槛。预告为只读展示。相同等级的旧pairs/sort未定义次序，新版保持源定义顺序，不能解释成新增idx业务优先级。统一检查已接`role-upgrade-config`和`role-upgrade-config-rules`；包集合专项从真实目录与LoadingPlan推导，不再硬编码包内表数。

### 主线里程碑配置

`GlobalConfig.ChapterExtraReward` 来自 chapterextrareward.xlsx，随统一配置包提供目标、奖励预览与文案。ChapterMilestoneUtils 结合关卡进度和服务端 milestoneProgress 已领集合选择下一目标。领取由服务端核验资格、发奖并更新快照。[里程碑维护](battle-controls.md#主线里程碑领取)

### 客户端压缩包与源表保留

`tools/generate_config_package.cjs` 生成 config Bundle 的 `game-config.bin`，以 ZIP 字节交给 Creator 的 BufferAsset 导入器。启动时由语言清单确定语种后加载单个启动语言表。源 JSON 及原 meta 继续给 Excel 导出核对和 Maven 读取。公共包排除源语言表、加载提示和语言包。[多语言分包](localization-plan.md#资源分包与读取)

登录后并行请求公共包和当前语种完整包，在内存校验、解压并建立索引。进度条由实际任务完成量推进。Bundle 元数据、启动脚本及 BufferAsset 元数据请求与配置正文分开统计。

ZIP 保留各表相对路径，自动生成的 manifest.json 记录源路径、包内文件名、UTF-8 字节数和 CRC32。版本 `config-v1:<SHA256>` 由规范化后的全部源表、schema 与启动归属生成，包外启动表变化也会更新版本。固定 ZIP 时间保证相同输入得到相同字节。运行时校验启动源、目录、大小、CRC 与 JSON 结构。

直接修改共享JSON，或单独运行会改写共享JSON的定向生成器后，执行：

```powershell
node tools/generate_config_package.cjs --write
node tools/generate_config_package.cjs --check
```

`--write`只在内容变化时更新包、目录过滤和生成解码器；已有源meta、包meta及解码器meta UUID不重造。`--check`只读，默认不带参数也为检查模式。默认Excel共享导出会自动更新这些产物，临时导出与全量离线归档不触碰运行包。专项目令为`node tools/test_config_package.cjs`。

运行时ZIP入口为自动生成的ConfigZip.generated.ts：固定esbuild把fflate 0.8.2浏览器实现仅按strFromU8、strToU8、unzipSync三个出口捆绑为ESM，目标es2017，保留MIT许可；禁止手改生成文件或node_modules。Creator会依据.ts、.mjs和package.json的type判断模块格式，而fflate的browser.js没有type:module，直接交给Creator会被判为CommonJS。生成器采用可再生的项目内 TypeScript ESM。原包声明只用于类型位置，运行时不再导入npm包。该处理遵循[Creator模块规范](https://docs.cocos.com/creator/3.8/manual/zh/scripting/modules/spec.html)及[外部模块预打包示例](https://docs.cocos.com/creator/3.8/manual/en/scripting/modules/example.html)，不新建全局ZIP对象或配置缓存。编译检查不能替代实际预览和发布验收。

生成器根据实际非启动源表的原UUID维护config目录meta中的官方`userData.bundleFilterConfig` Asset排除规则，构建时排除对应散表，保留其他用户过滤。Creator构建前只读检查包、源表和过滤是否一致，过期则拒绝。统一H5入口在复制源文件前生成并检查。[Creator 3.8 Bundle资源过滤](https://docs.cocos.com/creator/3.8/manual/zh/asset/bundle.html#bundle-资源过滤)

构建扩展的配置检查读取生成清单和原 meta，扫描本地与远程 Bundle 的索引和产物，校验配置包与语言资源身份及内容，拒绝已排除的源表进入其他包。解码器的模块登记和依赖也会静态检查。[配置包产物检查](../client/tools/config-package-build-check.cjs)

构建报告以 `codecRuntimeVerified=false` 标记静态解码器检查，运行解包需用实际浏览器核对。配置包、当前语种包、启动表及引擎元数据分别计入请求。

三类挂机活动的未标记gain_chance由tools/export_idle_rules.py定向读取原XLSX，输出backend/src/main/resources/gameplay/idle-activities.json，不恢复客户端活动表、不全局放开未标记列。三表实际sheet均为promotiondragonmarkdrops，按读取结果定位；0概率必须显式存在。工具默认同时检查基础和活动投影，--write统一更新；活动有独立版本，不改变基础idle-rules.json。该活动投影只供服务端计算。

同一服务端活动投影的controls读取016/034首期、持续、清理、间隔、循环及星期参数。016最大轮次取promotiondragonmarkdrops，034取promotionpve真实sheet（promotionpve.csv），不能因同为1就改用pvedrops；034首期保留9999，44无策划循环行。044 兑换配置由可信入口存验，留在服务端。[活动控制维护](idle-activity-maintenance.md)

普通挂机触发器与权重行在投影前显式按原idx升序，沿旧BaseExcelCache及DropGroupSysCache的构建顺序固定随机调用和累计权重区间，不依赖工作表当前行序。交换源表行序不改变产物或版本。完整计算校验 Input 冻结的 idleRulesVersion，拒绝混用版本。

### 最小精灵的规则与展示派生

tools/export_spirit_rules.py只恢复2000002闭包：定向读取runestype、runesability、runeskilltype，并引用item、heroskill和language的真实说明，生成后端`gameplay/spirit-rules.json`及共享目录`spirit-display.json`。默认同时检查两份结果，--write统一更新；客户端只得到能力/技能的只读说明，不接收随机权重或重新生成玩家属性。不要手改两份派生结果，也不全量恢复精灵旧表。

SpiritDisplay 随完整配置包安装。V23 实例的随机结果由服务端持久化，通过 Snapshot.spirit_inventory 传输，前端按实例键读取展示配置。缺展示配置时明确提示。精灵专用详情复用同一展示表。精确等级技能图的来源见[资源证据](validation/spirit-detail-assets-20261114.json)。

语言表 key=# 为注释行，规范显式排除；数字文本语言键可用数字查询。所有有效配置主键均必须唯一；生成器和 ProjectConfigStore 同时拒绝重复键，失败不提交整组。

opencondition.xlsx 的 opencondition 工作表使用两个独立功能标识。

| 源行 / idx | 功能 | atom / 导出 id | 开放等级 |
| --- | --- | --- | --- |
| 88 / 85 | 福利-积天豪礼 | act_recharge_day_reward | 6 |
| 138 / 135 | 积天累充 | act_recharge_accumulated_days | 13 |

两个功能分别按自身条件查询。两行均为 open=5、condition_type=1、world_level=1，导出 open_server_day=0。充值金额、累计天数、活动周期与领奖重置由对应业务规则定义。

背包标签使用 item.xlsx 的 place：0 不在背包显示、1 装备、2 道具、3 碎片、4 特殊（当前页签美术为精灵）。type 是效用类型，不代表背包标签；隐藏显示不删除 Model 中库存，也不影响结算发奖。

## 独立通关奖励与精英碎片

`firstrewardchapter` 和 `elitepieces` 沿共享配置导出。前者按绝对关卡查奖励，后者保留原英雄候选与权重。碎片消耗按 `item.use_value × 合成次数`，领取资格和可抽中候选由后端校验。客户端读取包内配置，进入列表或打开碎片详情时复用已安装的配置和资源池。

## 普通英雄升级

herolevel.xlsx → herolevel.json → client-schema 的 HeroLevel（level、exp_need、gold_need）→ generate_config.py。服务端由 `python tools/export_hero_growth.py --write` 从五张导出表生成 gameplay/hero-growth.json，包含消耗、阶/星上限和四属性。升级按钮读取同一配置包的 herolevel、heroupgrade、herostar、system 及统一快照，计算可升等级和累计费用。服务端根据实际原等级及级数重新校验并扣费。配置版本是内容哈希，回执及新战报记录实际版本，已保存战报保留生成时的数据。[英雄契约](hero-lineup-contract.md#普通英雄升级)

## 英雄养成配置

从仓库根目录运行 `node client/tools/check-project.mjs --suite <专项名>` 即可用策划源表复核对应的已生成文件。只有确需更新时才对相应 Python 工具使用 `--write`。涉及客户端投影的改动还要执行 `node tools/generate_config_package.cjs --write`，确保登录后读取的是同一份新配置。

完整导出 `export_gameconfig.py` 也会调用同一份宝石、圣器和神装图鉴投影，按指定源目录中的多张 Excel 生成客户端 JSON。`client-config-scope` 在临时目录重跑全量导出，逐字节比对当前共享文件。修改服务端规则或商城兑换奖池时，另用下表对应专项核对服务端产物。

| 专项名 | 导出工具 | 核对的产物 |
|---|---|---|
| hero-jewels-generated | [宝石导出](../tools/export_hero_jewels.py) | 两端的 hero-jewels.json，含槽位、合成配方和套装 |
| hero-artifacts-generated | [圣器导出](../tools/export_hero_artifacts.py) | 两端的 hero-artifacts.json，含激活、培养与套装 |
| god-equipment-rules-generated | [神装规则导出](../tools/export_god_equipment_rules.py) | 服务端 god-equipment-rules.json，含实例、套装、词条和探宝奖池 |
| god-equipment-shop-generated | [神装商城导出](../tools/export_god_equipment_shop.py) | 服务端 god-equipment-shop.json 和客户端 hero-god-equipment-catalog.json，兑换奖池只在服务端使用 |

## 加载与查询

    // 登录后配置包已安装，页面同步读取唯一配置仓库。
    const item = ProjectConfigStore.instance.getConfig(GlobalConfig.Item, itemId); // ItemRow | undefined
    const rows = ProjectConfigStore.instance.getConfig(GlobalConfig.Item);        // 稳定只读数组
    const required = ProjectConfigStore.instance.requireConfig(GlobalConfig.Item, itemId);
    const state = ProjectConfigStore.instance.status(GlobalConfig.Item);
    const file = ProjectConfigStore.instance.getFile(GlobalConfig.Item);         // 同一份类型化只读文件，不发请求
    const buff = ProjectConfigStore.instance.getFileByPath("config/buff");  // 未类型化的同一包内文件，不发请求

LoadingPlan是唯一人工加载时机入口：login准备2份启动表；enterGame先执行`{configPackage:true}`，由应用层的 [MainConfigUtils](../client/assets/scripts/game/app/MainConfigUtils.ts) 准备完整配置包，再允许进入主城；background只按现有页面或美术目标继续。原city、hero、heroDetail、inventory四组方法，以及各页面注册中的配置prepare已移除，不再在开页时补下载或扩大模块准备范围。普通资源目标即使类型为JsonAsset，也只加载该资产，不再根据路径隐式提交ProjectConfigStore；需要启动配置时显式使用config目标。“文件已下载”与“配置已校验提交”分别记录完成，同地址实际下载仍由原资源池合并；先加载原始JSON也不能跳过后续显式配置解析，已有回归覆盖。游戏页面直接查询同一仓库，缺必需配置明确失败，不用静默空表或另一套缓存兜底。

业务代码优先用现有GlobalConfig类型查询，尚未类型化的表使用getFileByPath读取同一仓库，不新增路径映射或模块加载清单。CityHubView已移除旧loadConfig注入、三表Promise.all及缺表回退null，直接同步读取三张主城表，未安装时由开页就绪状态明确失败；图片、特效和骨骼的真实异步加载仍保留。MainChapterHeroTalk通过纯查询回调复用ProjectConfigStore的Language主键索引，不再在每个挂机页复制整张语言表建立Map。

ProjectConfigStore是业务配置唯一驻留仓库：启动源复制隔离；解包后的对象直接移交仓库，类型化表逐字段校验、建立唯一主键索引并深冻结，其余包内源表也深冻结并支持按路径同步查询。类型化查询、路径查询和索引共享同一份行对象，不再建立另一套解析结果缓存；临时ZIP字节和解包容器不保存在静态工具中。安装全部校验完成后原子提交，失败、取消或迟到结果保留原先可用快照，成功前不更新包版本。BufferAsset使用现有资源池的临时作用域，成功、失败或取消均在finally撤回持有，不作为应用长期预载目标；撤回引用不等于进程内存立即下降。

getConfig未就绪抛ConfigUnavailable；status区分unloaded/failed，有有效旧表时仍为ready并保留最近错误；已加载空表返回空数组，缺行返回undefined，requireConfig缺行抛ConfigRowMissing。getFileByPath只读已提交路径，不存在时抛ConfigUnavailable，不补发资源请求。启动prepare的version仍隔离迟到请求，应用启动读取器只接受initial；完整包使用manifest内容版本，同版成功安装后重登复用。配置进度来自真实加载、逐表解码和索引准备任务，不是下载字节百分比，也不表示签名验证完成。

旧ConfigDb、GroupedConfig、loadAll、gameCatalog/rosterCatalog/bindTables/lookups已删除。BagItemCatalog和HeroCatalog现在都是无状态静态显示工具：不需要new，不保存配置Map，不由View持有，也不接收页面传来的整张Item/Language表。名称、品质等简单字段直接getConfig；涉及物品分类、期限排序、精灵实例技能、头像回退等真实显示规则时才调用已有工具，不为一次取字段再加包装层。

```ts
// 已安装配置直接查主键；没有当前行时按该页面的缺失语义处理，不触发下载。
const item = ProjectConfigStore.instance.getConfig(GlobalConfig.Item, itemId);
const typePrefix = ProjectConfigStore.instance.getConfig(GlobalConfig.Language, 47086)?.value;

// 需要组合真实实例与配置才能得到显示结果时，复用无状态计算。
const spiritDetail = BagItemCatalog.spiritDetail(spirit);
const heroFace = HeroCatalog.find(hero.templateId);
const equipmentDetail = EquipmentDetailUtils.read(itemId);
const itemDetail = item ? ItemDetailUtils.read(item, { inventory: true }) : null;
```

SpiritInfoView.onOpen只登记当前实例键、按钮和库存监听；refresh从BagModel重读该精灵后调用静态spiritDetail，不再每次打开传四张表建Catalog。EquipmentDetailSource已删除，装备详情不再组装六表参数，EquipmentDetailUtils直接查询同一ProjectConfigStore；ItemDetailUtils.read直接查Language主键，不再传语言整表。仍保留旧评分逐条ceil、套装阈值、富文本和按钮条件等规则，不能将这些计算误删为重复映射。

ProjectConfigStore拥有已安装文件和类型化主键索引，但不表示所有业务字段都是主键：ScoreCount的主键为idx，装备按mapping匹配属性；套装按type/num组合筛选；未类型化mainlevel仍从同一只读文件按level匹配。当前这些查询直接匹配只读行，不在页面重建Map，也不将属性编号当成ScoreCount主键。页面搜索/筛选列表、库存投影、布阵草稿、战斗单位/血量/Buff及本场表现资源Map有各自运行职责，继续保留。

## 类型化资源

GameAssetPathUtils 按目录和原始文件名生成图片路径，GlobalRes 统一加载与赋图。CommonUiResources、ResourceCatalog和config/resource-catalog.json已删除。ResourceTypes只保存类型契约，ResourceAssetsUtils/ResourcePool负责请求合并与持有释放。

```ts
GlobalRes.setSprite(iconNode, GameAssetPathUtils.ui("common", "other_rare-4"));
const frame = await GlobalRes.getSpriteFrame(ownerNode, GameAssetPathUtils.ui("hero", "hero-icon_elem-1"));
const target = ResourceAssetsUtils.describe("spine", "jiemian", "SkeletonData");
```

静态图片优先直接绑定Prefab。动态缺图在实际加载失败时记录路径/原因，候选默认图由调用方指定。直接getSpriteFrame返回Promise，失败交给调用方处理；不承诺未加载资源同步可取。

LoadingPlan显式配置三个阶段。tools/generate_resources.cjs只生成Prefab UUID身份索引和PrefabPlanUtils准入，不扫描图片、不生成模块资源描述；运行加载没有UUID地址回退。保留Prefab序列化引用和原UUID。[resource-missing.json](../config/resource-missing.json)仅为历史审计。

ResourceAssetsUtils复用ResourcePool的请求去重、失败重试、持有计数与关闭隔离；作用域退出只撤回自己的引用，由引擎按现有依赖和引用决定回收，不强制releaseAsset。页面实例与闲置Prefab回收已实现，阶段美术预加载和活动实例继续受保护；完整纹理内存预算、真实CDN下载和长期性能测量尚待完成，具体参数见[加载与缓存维护](staged-resource-loading.md)。

## 美术追溯

资源迁入的源包、stem、尺寸和映射集中在 [asset-provenance.json](asset-provenance.json)，只用于追溯。当前资源以资源/meta、生成目录和序列化引用为准。物品图标使用 item.icon 的显式路径与共享图声明，保留仍由配置引用的地址。Spine、帧动画、字体及音频按现有导入器维护；不重铸 UUID，不为规范化键名改原图文件名。素材版权与渠道包体仍需独立验收。
