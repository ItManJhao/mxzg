# V2 通用 UI 组件

页面继续由 `BaseView` 和 `GlobalUI` 管理。内核组件只处理通用交互、显示、计时与语言。项目组件以子 Prefab 拖入业务页面，内容、请求、资产变更和关闭行为由宿主负责。静态尺寸、边距、图片和状态节点保存在 Prefab 中。

仅在登录后展示的组件文案归完整语种包。`config/i18n/locales.json` 的 `fullOnlyAppPrefixes` 登记公共组件和陈列页命名空间，启动进度文案仍在首屏语种包。

每个节点只挂一个 `UIRenderer`。角标底图用父节点 `Sprite`，文字用居中的子节点 `Label`。`tools/audit_prefabs.py` 会拦截同节点的多渲染器。旧编队卡片的 `CurrentBadge` 有单独的历史记录，修改该预制体时先拆分底图与文字。

## 内核组件

将以下脚本从 `client/assets/scripts/kernel/framework/ui/` 挂到现有节点。它们不需要项目 Prefab。

| 组件 | 挂载和 Inspector | 调用及生命周期 |
| --- | --- | --- |
| `I18nText` | 与 `Label` 或 `RichText` 同节点。`langKey` 填语言键，`shrink` 为单行 `Label` 启用缩字 | 语种就绪后更新文字与字体。关闭节点时退订，重新启用使用当前语种 |
| `I18nSprite` | 与 `Sprite` 同节点。`pathTemplate` 使用 `{locale}` 占位，例如 `bundles/module/common/ui/banner-{locale}` | 按当前语种和语言清单兜底查找完整地址。隐藏或销毁时结束在途赋图及节点资源持有 |
| `UIButton` | 与 `Button` 同节点。可设 `throttleMs`（默认 300，0 关闭节流）、`playSound`、`grayTargets`、`textTargets`、`disabledTextColor` | `onClick(listener, target?)` 返回幂等退订函数。`setDisabled(disabled)` 同步交互、精灵灰态及文字颜色。声音由应用通过 `UIButton.configureClickSound(handler)` 装配 |
| `UITabGroup` | `tabs` 可在 Inspector 录入，也可用 `configure(tabs, initialKey?)`。每项填 `key`、`button`，按需填 `normalNode`、`selectedNode`、`lockNode`、`redDotAnchor`、`locked` | `select(key, emit = true)` 切换高亮，`selectedKey` 读取当前项。`setLocked(key, locked)` 配合 `onLockedClick` 处理锁定点击。`bindRedDot(key, path)` 绑定红点，传 `null` 清理，`onChange(listener)` 返回退订函数 |
| `CountdownLabel` | 同节点已有 `Label`，或用 `label` 指向目标标签 | `startUntil(serverEpochSeconds, { mode, prefixKey, expiredKey, onExpire })` 只读取已校准服务器时间。`hms` 显示时分秒，`dhms` 加地区化天数。隐藏或销毁会 `stop()` 并取消待交付回调，重新打开时用同一权威截止时间调用 `startUntil` |
| `UIStateSwitch` | `states` 保存各 `{ state, nodes }`，`initialState` 是预制初始态。也可 `configure(states, initialState?)` | `setState(state)` 激活当前组，跨组共享节点保持正确显隐。`currentState` 读取当前态。未知状态返回 `false` |

在页面显示期接入按钮和页签，语种键和资源路径由调用方提供。

```ts
title.langKey = "showcase.title";
title.shrink = true;
banner.pathTemplate = seasonalBannerByLocale;

this.ownListener(action.onClick(() => this.openDetails()));
action.setDisabled(false);
tabs.bindRedDot("rewards", claimableRedDotPath);
this.ownListener(tabs.onChange(key => this.showTab(key)));
tabs.select("rewards", false);

timer.startUntil(offer.endsAt, { mode: "dhms", onExpire: () => this.refreshOffer() });
stateSwitch.setState("claimable");
```

## 项目公共 Prefab

从 `client/assets/bundles/module/common/prefabs/` 拖入子 Prefab，保留其序列化组件绑定。参数类型集中在 `features/common/data/CommonComponentData.ts`。宿主应从当前账号绑定真实模型，页面关闭时由组件撤销显示期监听。

| 组件 | Prefab 地址 | 公开 API 与用途 |
| --- | --- | --- |
| `CommonPanel1` | `common/prefabs/CommonPanel1` | 无关闭钮的羊皮底板与吊牌。背包与英雄名册用实例的 `I18nText.langKey` 指定标题 |
| `CommonDialogShell` | `common/prefabs/CommonPanel2` | 带关闭钮的羊皮弹窗。可将业务节点挂入 `contentSlot`，静态页直接绑定母版按钮。动态调用方可用 `configure({ titleKey?, titleText?, ruleKey?, onClose })` 接管按钮，提供 `ruleKey` 后使用共用 `RulesView`，避免重复监听 |
| `CommonPanel3` | `common/prefabs/CommonPanel3` | 暗棕详情底板和品质横幅。自动排版的详情将母版挂在首行内，用 Widget 对齐外层面板，避免背景占用一整行 |
| `CurrencyBar` | `common/prefabs/CurrencyBar` | `bindAccount(account)` 后 `configure([{ itemId, showAdd?, onAdd? }])`。最多 3 槽。金币 `900001` 和钻石 `900002` 读 `AccountModel`，其他币种读 `BagModel`。资产和语种变化自动刷新。`LocalizedNumberUtils.formatCompact(amount)` 提供简繁日万／亿单位与英语 K／M／B，缩写截到一位小数 |
| `PriceButton` | `common/prefabs/PriceButton` | `configure(data, onClick?)`。`realMoney` 接收地区化 `price`、可选 `originalPrice` 和 `discount`。`currency` 接收 `itemId`、`amount`、`affordable`，不足时数字变红并仍交付点击。`free` 支持 `textKey`、`redDotPath` 或 `showRedDot(visible)`。`done` 支持 `textKey`，整按钮置灰并禁止点击 |
| `RewardStrip` | `common/prefabs/RewardStrip` | `configure([{ itemId, quantity, badgeKey? }], onClick?)`。复用 `BagItemView` 和 `BagItemCatalog`，点击回传该奖励。`wrap` 控制换行或单行。重新配置会复用物品格并清理旧回调 |

业务页面配置子 Prefab 时，将实际商品数据和操作交给相应的控制器。下面的回调位于对应页面内。

```ts
shell.configure({ titleKey: "showcase.title", onClose: () => this.close() });
shell.contentSlot.addChild(content);

currencies.bindAccount(account);
currencies.configure([{ itemId: 900002, showAdd: true, onAdd: () => this.openWallet() }]);

buy.configure({ kind: "realMoney", price: offer.localizedPrice,
    originalPrice: offer.localizedOriginalPrice, discount: offer.discountLabel }, () => this.buyOffer(offer.id));
redeem.configure({ kind: "currency", itemId: 900002, amount: offer.amount,
    affordable: offer.affordable }, () => this.tryRedeem(offer.id));
claim.configure({ kind: "free", textKey: "commonUi.free", redDotPath: claimableRedDotPath }, () => this.claimOffer());
soldOut.configure({ kind: "done", textKey: "commonUi.done" });
rewards.configure(offer.rewards, item => this.previewItem(item.itemId));
```

## 商业化接入与文案门禁

V2 Stage 0／Stage 1 提交时，对应的通用弹窗壳、货币、价格、奖励、页签、状态和倒计时必须使用这些现有组件。适用范围覆盖充值商城与 VIP 付费线、超值首充、双月卡、特权商城、成长／月度基金、每日首充与日周月礼包、限时触发礼包与冒险日记战令。商店和领取入口仍由业务页面和服务端权威状态决定。既有 V1 页面按改动范围维护。

新增可见文案优先复用 [词表和分包约定](localization-plan.md)，新键在 `config/i18n/ui-strings.json` 补齐四语种。`config/i18n/locales.json` 的 `v2SourceFiles` 登记本轮公共组件与陈列页脚本，避免将同一目录下既有 V1 页面误纳入检查。下一批新增独立商业化模块时，将其脚本目录相对 `client/assets/scripts` 的路径加入 `v2SourceDirectories`。组件脚本展示语言键，玩法专属静态图片、样式、挂点和动态参数由宿主装配。

修改语言键后运行 `node tools/generate_config_package.cjs --write` 与 `node tools/check_i18n.cjs`。新增或替换子 Prefab 时同步 `tools/prefab-plan.json`，保留已有 UUID，并运行 `python tools/audit_prefabs.py --check` 和 `node client/tools/check-project.mjs`。审计确认绑定和结构，视觉以 Creator 预览验收。

## Creator 陈列验收

刷新 Cocos Creator 资源并点击「预览」。登录「Hao 个人开发服」的 `i18n_verify_01`，进入主城按 F9，再选「通用组件预览」。入口要求角色已登录且测试服启用开发 GM。通过登录页或设置页切换简体中文、English、日本語，分别再次打开陈列页。

检查弹窗标题、关闭和规则说明，核对货币数字与加号反馈。尝试普通页签、红点页签和锁定页签，观察短时和跨日倒计时，切换四种显隐状态。检查奖励图标、品质框、数量和角标。依次尝试真钱价、余额不足、免费和已售罄按钮，并切换普通按钮灰态。另在登录和设置页核对长英文按钮内边距、当前语种高亮、确认框正文居中以及进入主城时的特效进度标题。
