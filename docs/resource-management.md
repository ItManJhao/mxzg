# 资源管理规范

方案 A 按资源的使用范围定目录，按加载时机定图集。先查本页确定素材归属，再看[三段加载与缓存](staged-resource-loading.md)和[背包绑定示例](bag-mvc-maintenance.md#背包自动图集维护入口)。

## 目录与归属

以下路径相对 `client/assets`。`bundles/module` 和 `bundles/resources` 是普通目录，只有下级 Bundle 名和包内路径参与运行时寻址。**禁止跨模块引用私图**。多处复用时，把原图和原 `.meta` 一起迁入共享包，禁止在消费方复制。

| 源目录 | 放置规则 |
| --- | --- |
| `bundles/module/<模块>/{prefabs,ui,bg,standalone}` | `prefabs` 放页面和专用控件，`ui` 放常驻静态小图，`bg` 放独立背景，`standalone` 放超长细条等独立纹理。按需建目录。 |
| `bundles/module/common/ui/{bootstrap-chrome,shared-controls,chrome,gear}` | 依次放启动层 7 张图、跨模块控件、公共面板与品质框、装备与符文。四组分开合图，根目录不放散图和总图集。 |
| `bundles/resources/icons/{item,border,hero,head,skill}` | 依次放物品、默认头像框、英雄、角色头像和技能图标。非默认头像框按编号复用框券物品图。 |
| `bundles/resources/effects/{shader,common,battle,ui}` | `shader/` 放着色器，`common/<特效>/` 放共享序列，`battle/{hit,status,stage,skill}/<特效>/` 放战斗序列，`ui/<领域>/<特效>/` 放界面序列。禁止在模块内自建 `fx/`。 |
| `bundles/resources/{audio,chapter,config,font,maps,spine}` | 分别维护音频、章节、配置、字体、共享地图背景和骨骼。Spine、字体页图随原数据交付。 |

当前 Bundle 的 `priority` 从高到低为 `bootstrap=19`、`font=12`、`common=10`、`icons/effects/audio/config/spine=8`、其余业务包及 `chapter/maps=2`。共享资源归优先级更高的包，避免同级业务包各带一份依赖。黑市与先知商店共用的 `shop_shop_5.png` 归 `common/ui/shared-controls/`，`BlackMarketItemCell.prefab` 仍归 `blackmarket`。新增引用要检查生成包中的实际副本，尤其要追到嵌套 Prefab。

## 自动图集

Creator 3.8.8 使用 W1 A 组参数，W5 配置了 34 份 UI 和 313 份特效 `.pac`。`.pac` 内容为 `{"__type__":"cc.SpriteAtlas"}`，导入器为 `auto-atlas`。只套用 `.pac.meta` 的 `userData`，新图集由 Creator 分配独立 UUID。逐键核对[参数检查器](../client/tools/auto-atlas.cjs)和[小档](../client/assets/bundles/module/common/ui/bootstrap-chrome/BootstrapChromeAtlas.pac.meta)、[大档](../client/assets/bundles/module/common/ui/shared-controls/SharedControlsAtlas.pac.meta)实例。

- `algorithm=MaxRects`、`padding=2`、`allowRotation=false`、`filterUnused=false`。关闭强制正方形和二次幂，开启 `contourBleed`、`paddingBleed`，保留动态帧及原方向。
- `format=png`、`quality=80`、`compressSettings={}`。两轴 `repeat`，缩放 `linear`，`mipfilter=none`，`anisotropy=0`。`removeTextureInBundle`、`removeImageInBundle`、`removeSpriteAtlasInBundle` 均为 `true`。成品中仍可能有独立原件，需分别核对图集页和原图。
- 普通模块有两张及以上 UI 小图时，在 `ui/` 放一份 `<模块名首字母大写>UiAtlas.pac`。`common` 按上表分组。特效只给有实际播放证据的独立末级序列建图集。**禁止在 `effects/` 顶层、父目录或 `shader/` 建总图集，禁止同级多份或父子重叠。**
- `maxWidth` 和 `maxHeight` 先用 `1024×1024`，按实际裁切和间距试排。密集组在小档溢出或实构建拆页时升至 `2048×2048`，再查最终页数。UI 允许核验后多页，战斗和界面特效要求每组单页。W5 的 `skill-103050200-2` 从 7+2 帧调到大档后 9 帧同页。W1 的 `skill-104050203` 用大档仍跨页，下载量增加 1,372,305 B，保留散图。
- **禁止合图**的资源包括 `bg/` 大底、动态 UV 底图（含礼包 200/201/203/204）、`TILED`、自定义材质采样图、超长细条、Spine 与字体页、预估跨页的大技能、单图目录、未证活跃或待定序列。保留原有 33 张 `packable=false` UI 纹理的设置，即使位于覆盖目录也按独立原图验收。

### 隔离 H5 构建与复验

[全量 H5 入口](../client/tools/build-remake-h5.ps1) 在隔离的 Creator 3.8.8 Web Mobile 进程中为图集查询建一次临时索引。按原生顺序查找帧和下级图集，只有依赖完整且无外部用户的单图走反查捷径。共享引用、未知过滤条件仍走 Creator。同时将 `asset-db:query-asset-info` 跨进程查询限流为 32 并发，防止 348 份图集并发加载引发句柄暴涨与 IPC 双向死锁。压缩设置前释放索引。编辑器预览不启用。保留原有图集粒度、裁边、防渗色和编码参数。

用 `-IsolationRoot` 或环境变量 `MXZG_H5_ISOLATION_ROOT` 指定独占、纯 ASCII 的本地绝对目录，首次使用空目录，参数优先。默认仍用 `client/temp/remake-h5-project`。仅健康标记与版本匹配时复用 `client/library` 和 `client/temp`。每次先撤标、清旧输出并同步输入，通过三个钩子、配置包与成品检查并发布后重写 `.mxzg-cache-ok.json`。准备模式、超时或失败后下次冷建。日志每两秒透传已落盘内容，`MXZG_CREATOR_TIMEOUT_MINUTES` 默认 60，超时终止 Creator 进程树。

升级 Creator 或更改图集策略时，先跑 `atlas-index`、`isolated-build`、`build-entry`、`build-cache`，再按[集中构建流程](staged-resource-loading.md#集中构建)用全新和复用目录对照。逐页比对帧 UUID、矩形、PNG 摘要与首包归属，实跑技能和界面请求。构建日志中的图集数可能包含引擎内部模板，以成品帧和页核账。

## 新视觉与 Spine 交付

旧皮继续用 `640×1280`。新视觉按 [Prefab 换皮规格](prefab-layout.md#新梦境换皮规格)制作。核心 UI、文字和可点击区限定在 `750×1334` 安全区。主城、战斗、加载、登录长背景画满 `750×1720` 出血区，平板或折叠屏可横向扩到 `960×1720`。长屏按宽、短屏和平板按高适配，允许裁边，禁止留黑边。交互区避让刘海、胶囊和 Home 条。

### 新角色导出设置

统一使用 **Spine 3.8.99**，禁用 3.8.75 和 4.x。运行时沿用现仓 `spine-3.8`，保留旧版 3.7.94 UI 骨骼与原有动作名。新角色交付骨骼数据、`.atlas` 和一张 PNG。打包纹理时关闭预乘 Alpha（PMA），开启 Bleed。导出骨骼时关闭 Nonessential，开启 Cleanup。

### 复杂度与体积

| 每个角色 | 常规 | 核心 | 硬上限 |
| --- | --- | --- | --- |
| 骨骼数 | 35–60 | 60–90 | ≤100 |
| 网格顶点数 | 300–600 | 600–900 | ≤1,200 |
| 骨骼数据 `.json` | ≤150 KB | ≤250 KB | ≤350 KB |

量产推荐改用 `.skel`，每份 ≤120 KB。插槽 ≤80，三角形 ≤1,600，每个顶点最多绑定 4 根骨骼。禁用 Clipping，使用非默认混合模式的插槽 ≤4，禁止大量使用自由形变（FFD）。

**每个角色严格限一张纹理页，禁止拆成多页。** 常规用 `1024×1024`，核心角色的大翅膀用 `1024×2048`。仅极少数顶配角色可用 `2048×2048`，占比 ≤10%。对称部件镜像复用，翅膀、武器等大件按原尺寸的 0.65×–0.75× 缩小入图。战损皮肤复用正常皮肤的未受损部件，仅替换局部破损贴图。

### 身高与对焦

仅按人形本体量身高，巨翼、长武器不计入。标准身高 800 px，娇小体型 700–750 px，高挑角色及 Boss 900–1000 px。世界原点 `(0,0)` 位于人形底边正中。在胸口（距底边约为本体高度的 60%）强制添加空挂点骨 `anchor_focus`，用于 `226×248` 漫画格居中对焦。

### 皮肤、动作与事件

同时交付 `normal`、`damaged` 两套皮肤。以下时长与事件均按 1X、30 FPS 验收，事件时间从对应动作起点计算。

| 动作 | 时长 | 事件 `"hit"` 时间 |
| --- | --- | --- |
| `idle`（循环） | 2.0–2.5 s | — |
| `hit`（受击） | 0.30–0.40 s | — |
| `skill1` | 1.80–2.00 s | 0.90–0.95 s |
| `skill3` | 1.20–1.40 s | 0.35–0.45 s |
| `attack`（可选） | 0.55–0.70 s | 0.25–0.30 s |

接入时核对皮肤切换、脚底位置、漫画格对焦、透明边缘、动作映射与命中事件时点。

## 资源迁移

1. 先按文件名、目录、动态前缀、主子 UUID 查 TS、Prefab、Scene、动画、材质、配置、导出工具、构建钩子和测试。核对别名、大小写、帧号、尾帧及回退路径。删图还须核对旧版与日服来源。运行、静态、合法配置三类引用均为零且有逐图证据才可删除。未证活跃的 B 级 104 组 1,818 张保留散图。
2. 成对移动文件和原 `.meta`，整目录搬迁时带上目录 `.meta`。保留图像、Texture、SpriteFrame 的 UUID、裁切、九宫格和人工设置。静态绑定按原 UUID 核对。移动 Prefab 等生成输入后运行 `node tools/generate_resources.cjs`，检查索引差异。
3. **业务图片和特效的动态路径只在 [GameAssetPathUtils.ts](../client/assets/scripts/game/config/GameAssetPathUtils.ts) 维护。** 例如 `GameAssetPathUtils.sharedControl("shop_shop_5")` 返回 `common/ui/shared-controls/shop_shop_5`。`GlobalRes` 接收不带扩展名和 `/spriteFrame` 的地址。保持原拼写和编号，例如 `slient`。同步配置与测试，保留缺图、错误路径和重复引用的负例。

## 零债务门禁

提交前在仓库根运行以下命令。类型检查使用 Creator 3.8.8 随附的 TypeScript 5.8.2。

```sh
python tools/resource_audit.py --check
python -m unittest tools/test_resource_audit.py
python tools/project_audit.py
python tools/audit_prefabs.py --check
python tools/export_battle_legacy_actions.py --check
node tools/generate_resources.cjs --check
tsc --noEmit -p client/tsconfig.json
node client/tools/check-project.mjs
python tools/check_docs.py
```

[资源审计](../tools/resource_audit.py)必须输出 `0 new, 0 baseline, 0 stale`。[基线](../tools/resource-governance-baseline.json)固定为 `{"version": 1, "entries": []}`。**禁止把新增违规写入基线绕过检查。** 脚本按 `new` 决定退出码，`stale` 只报告，验收须逐项核对三个计数。

| 规则 | 当前检查范围 |
| --- | --- |
| R01 资源身份 | 不可读目录、大小写冲突、缺失或孤立的 `.meta`、非法或重复主子 UUID、`.pac` 声明、关键开关类型及尺寸和间距边界。完整黄金参数另由客户端测试核验。 |
| R02 依赖闭合 | 序列化文件解析失败、显式 UUID 或子资源悬空、受检 `db://assets/` 路径失效、Spine 或位图字体缺页。排除已登记的引擎内建资源和局部标识。 |
| R03 动态路径 | 规划中的规则，当前 Python 脚本没有独立的 R03 拦截。通过配置与导出核对、客户端专项及真实加载检查动态拼接、缺帧、别名和回退路径。 |
| R04 分包归属 | 静态跨模块引用私图、模块内 `fx/`、模块 UI 散落 `hero-icon_`、`head-icon_`、`skill-icon_`。从 `MainScene.scene` 和 `bootstrap` 追溯首包，拦截触达外部图集时夹带的未用成员。 |
| R05 图集安全 | 递归检查重叠图集、特效父级与 shader 图集、背景、登记的动态 UV、序列化 TILED 和自定义材质、Spine 与字体页、未知尺寸和超限图片。 |
| R06 基线约束 | 拒绝损坏、重复、通配或指纹不符的条目。匹配逻辑仅支持历史 R04 的三类精确明细，当前零存量。 |

R05 核对可读取的原图和导入尺寸。长边 ≥ 1024 px、面积 ≥ 393,216 px² 或加间距后超出图集上限均拦截。只有 `2048×2048` 档的末级 `battle/skill/skill-<数字>/` 内，同名 `_<帧号>.png` 且至少有两个不同帧号的序列免面积判断。其他限制仍生效。

改图后用 Creator 简中和日语预览检查静态绑定、动态取图、九宫格和边缘。再用 [Web Mobile 实构建](staged-resource-loading.md#集中构建)核对首包、跨包重复、页数、独立原图、冷加载、复用和释放。

## 多端发行与分包

**先上日服 Google Play 原生 App 和 DMM Web H5，进度约 80% 后再拆成日服与微信小游戏两个独立仓。禁止在当前主仓提前为微信 4 MB 红线大改脚本或启动字体。**

三端沿用方案 A 的目录、UUID 和业务寻址。Bundle 根 `.meta` 通过 `bundleConfigID` 选配置，构建时用各平台的 `isRemote` 决定本地或远程交付。当前[构建设置](../client/settings/v2/packages/builder.json)中 `remote-assets` 为 `web`、`native`、`miniGame` 均设了 `isRemote=true`，仅 `bootstrap` 使用本地默认配置。以下是发行目标，原生内置清单、后台下载与热更仍需单独实现和验收。

| 平台 | 构建与加载目标 |
| --- | --- |
| DMM Web H5 | 保持轻首屏，按依赖加载远程资源，复用浏览器缓存。 |
| Google Play | 将 1–20 级高频 Bundle 及进城必需依赖分配到原生 `isRemote=false` 的配置，目标为首次进城无需下载额外游戏资源。高阶包保持远程，后台静默下载，按小包热更。 |
| 微信小游戏 | 分仓后单独测量首包，专项拆分 `main/index.js` 与启动字体，再按平台预算调整本地及远程包。当前主仓只做双语 Creator 预览、自动化和 Web Mobile 验收。 |
