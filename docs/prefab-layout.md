# Prefab 编辑与审查

[准入清单](../tools/prefab-plan.json)记录参与检查的预制体，[结构与验收报告](prefab-review.json)记录资源指纹、组件绑定及已验画面范围。[人工验收记录](../config/prefab-acceptance.json)按原始 SHA256 绑定视觉与 Inspector 签收，旧签收归 `supersededEntries`。结构报告的 SHA256 按 LF 规范文本生成。改动节点、缩进或 BOM 后需重新核对对应指纹。

## 新梦境换皮规格

旧皮开发期继续使用 `640×1280`，现有 300 份 Prefab 不随规格发布改尺寸。后续新视觉与 L3/L1 换皮采用 `750×1334` 工程设计分辨率，核心 UI、文字和可点击区域放在这块安全区内。主城、战斗、加载、登录等全屏长背景按 `750×1720` 画满出血区，折叠屏和平板可左右扩展到 `960×1720`。背景等比铺满，边缘允许裁切，禁止上下涂黑边。长屏手机按宽适配（`fitWidth`），短屏和平板按高适配（`fitHeight`）。在运行时依据实际安全区动态避让刘海、微信胶囊和底部 Home 条，背景始终延伸到屏幕边缘。

换皮期继续使用独立的 `bundles/module/<模块>/` 和共享的 `bundles/resources/`，禁止跨模块引用私图。按方案 A 分仓，特效和图标默认全项目复用。

| 位置 | 资源与加载约定 |
| --- | --- |
| `bundles/module/<模块>/prefabs/` | 模块 Prefab |
| `bundles/module/<模块>/ui/` | 仅常驻静态 UI 小图。换皮起内置 1 个 `.pac` 自动图集，控制在 `1024×1024` 或 `2048×2048` 内。禁止大背景、平铺 `TILED` 图和特效序列帧 |
| `bundles/module/<模块>/bg/` 或 `bundles/resources/maps/` | `750×1720` 全屏长背景，按需加载，不进 `.pac` |
| `bundles/resources/effects/` | 统一收纳 `shader/`、`common/<特效>/`、`battle/{hit,status,stage,skill}/<特效>/`、`ui/<领域>/<特效>/`。模块不自建 `fx/`，特效 `.pac` 仅置于末级独立特效目录，按需加载，禁止顶层总图集 |
| `bundles/resources/icons/` | 公共图标固定为 `item/`、`border/`、`hero/`、`head/`、`skill/`，统一经 `GameAssetPathUtils.ts` 生成路径 |

换皮时同步清理零引用的历史序列帧。先核对 Prefab、动画轨道、动态加载路径和资源索引，保留仍在使用的 UUID。

## 静态编辑与视口

修改静态布局直接编辑对应完整 Prefab，保留使用中的资产 UUID 与绑定。背景、纸面和列表容器保存为静态节点，HeroBoard 只保留容器和 Widget。固定布局由 Widget 维护，ViewportScale 按可用宽度统一缩放 target。旧页外根 fitVisibleRoot 直接使用所在层的可见尺寸。新页可改用 SafeAreaViewport，内容根按 750×1334 居中完整显示，长背景按 750×1720 等比铺满。两种适配组件只选一种。

Widget、Layout、Mask 在 Prefab 中编辑。业务列表保存静态 view/Mask/content 层级。SuperContent 默认 `virtual=true`、`bufferLines=1`，运行时管理逻辑总量与有限 Cell 节点池，保留 Cell 的锚点与正缩放。view/content 局部缩放须为 1，祖先节点可做等比适配。数据或几何变化保留有效滚动位置，滚动换绑保持惯性，编辑器样板使用原生 Layout。[列表维护](super-scroll-authoring.md)

创造法阵的配方格复用英雄头像格，在 HeroCreationCellView 显示备料数量与颜色。预制体根节点保留 0.78 倍缩放，SuperContent 用这个尺寸计算格位。[法阵头像格](../client/assets/scripts/features/hero/ui/HeroCreationCellView.ts)

战场的 16 个 Buff 行挂在对应血条节点。出阵页视口宽 568，英雄列表四列。出阵头像的点击归所属阵位，空子 Button 不应截获事件。[战斗布局](battle-prefab-layout.md) · [布阵维护](hero-lineup-contract.md#主线阵容页面维护)

弹窗模态在 ViewSpec 配置 `{mask, closeOnOutside}`。省略时不拦截，`mask=false` 透明拦截，`mask=true` 显示蒙版，空白关闭由 `closeOnOutside` 独立控制。GlobalUI 共用一份模态节点，Prefab 只在实际内容背景保留 BlockInputEvents。布阵与结算沿各自的关闭流程，GM 与技能台仅用按钮关闭。

## 当前弹窗打开与关闭归属（2026-11-16）

模态拦截和父子生命周期分别由页面注册、GlobalUI处理，保持完整Prefab和原UUID。单实例Popup如果应随父页关闭，直接用`GlobalUI.openChild(this, ChildView, args)`；父页关闭时，自己的在途打开会失效，已显示子窗会关闭，迟到资源不能重新挂载。同id详情后来被其他父页或普通`open`接管时，旧父页不再持有它，不能按全局id误关其他用途的窗口。

切分类或切详情类型时，父页可调用`GlobalUI.closeChildren(this)`，只关闭当前仍归本页持有的子窗。父页关闭、子窗关闭和归属转交的登记由`BaseView.onViewClose`复用EventScope，支持提前解除，避免每次开详情积累父页监听；已关父页的迟到调用在接管前拒绝。同id在途打开只挂载一次，末次参数由框架提交，禁止在调用方`open(...).then(...)`里再次`runOpen`。页面只提交当前选择，不另建详情打开/重开链。

需独立保留的弹层仍使用普通`open`。主线胜利页的 BattleDetailLayer 独立于结算倒计时；它的关闭按钮和视口监听仅在`onBind`登记，`onOpen`只展示本场冻结名称、头像及统计，重复打开同实例不重绑静态监听。子节点可能先销毁时，退订检查原节点有效性。

## 坐标与命名

BagView 样板根尺寸 640×960、锚点 (0,0)、位置 (-320,-480)。页面根位置按 (anchor-0.5)×size 居中；中心锚点页面自然为 (0,0)。子节点使用各自坐标，顶部/底部锚点、进度条、Cell、红点和特效节点不机械转换。逻辑设计尺寸 640×1280，部分主城/背景为 720×1280；可见视口与安全区由既有适配处理，不混淆坐标层。

页面资源与实际 View 同名；Cell、子视图按绑定组件命名，Common 组件用 Shell 类名；纯组合资源不新增空类。22 组映射及 UUID 见 [改名清单](../config/prefab-renames.json)。改名后重新生成资源目录，同步计划、动态路径、嵌套资源、动画和检查工具。

主城建筑由 CityPosition 定义，x/y 按父节点左下空间解释。背景视差滚动属于动态画面，顶底栏在 CityChromeView 的 Inspector 和脚本字段维护。维护入口见 [背包](bag-mvc-maintenance.md)、[通用列表](super-scroll-authoring.md) 和 [出阵](hero-lineup-contract.md#主线阵容页面维护)。

## 检查与视觉边界

运行 `python tools/audit_prefabs.py` 更新报告，追加 `--check` 核验与源码一致。`node client/tools/check-project.mjs --suite prefab-review` 核对结构，综合检查另覆盖 Prefab/Scene 的脚本 UUID、序列化索引和保留清单。逐项签收范围见 [Prefab 审查报告](prefab-review.json) 与 [人工验收记录](../config/prefab-acceptance.json)。

Creator 按 640×1280、360×800、960×1280 检查实际 Canvas 尺寸，沿登录选服、主城、英雄与背包、出阵、战斗结算和返回检查重复开关、点击区、遮罩、滚动、层级、详情归属、换号及迟到响应。未开放资源可独立查看静态结构，动态内容和业务行为随所属页面验收。Inspector 复核定位底板、关闭按钮或 ScrollView 的 view/content，微调字段后保存，再恢复并保存重开，检查绑定和 Missing Script，保留其他编辑。

## 继续有效的美术与安全区约定

羊皮纸窗口按可见宽度适配，空间足够时 ViewportScale 比例为 1，窄屏仅缩小。720 宽的背景通过 Prefab 的 Widget 独立铺满。安全区逻辑使用 640×1280 设计常量，实际可见尺寸由 visibleFit 读取。核对九宫格 SpriteFrame 边距、Sprite 模式和目标尺寸，美术来源见 [asset-provenance.json](asset-provenance.json)。
